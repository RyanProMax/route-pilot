import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { database } from "./d1.mjs";
import { privateAPI, digest, decrypt } from "../cloud/private-api.mjs";
const origin = "https://status.example.com",
  now = Math.floor(Date.now() / 1000);
async function setup() {
  const { sql, DB } = database(),
    session = randomBytes(32).toString("hex"),
    control = randomBytes(36).toString("base64url");
  sql
    .prepare(
      "INSERT INTO rp_accounts(id,email,role,created) VALUES('admin','admin@example.com','admin',?)",
    )
    .run(now);
  sql
    .prepare(
      "INSERT INTO rp_sessions(hash,account_id,expires) VALUES(?,'admin',?)",
    )
    .run(await digest(session), now + 3600);
  const env = {
    DB,
    APP_ORIGIN: origin,
    INSTANCE_ID: "test",
    INSTANCE_NAME: "Test",
    CONTROL_SHA256: await digest(control),
    SUBSCRIPTION_KEY: randomBytes(32).toString("base64"),
  };
  const headers = {
    cookie: "__Host-routepilot=" + session,
    origin,
    "content-type": "application/json",
  };
  const call = (path, body, extra = {}, at = now) =>
    privateAPI(
      new Request(origin + path, {
        method: body === undefined ? "GET" : "POST",
        headers: { ...headers, ...extra },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      env,
      at,
    );
  const agent = (path, body, at = now) =>
    call(
      "/private/control/" + path,
      body,
      { authorization: "Bearer " + control },
      at,
    );
  return { sql, env, call, agent, control };
}
const id = () => randomBytes(16).toString("hex");
test("only the administrator can read Cloudflare usage and the response is private", async () => {
  const { call, sql } = await setup();
  try {
    const path = "/private/cloudflare-usage";
    assert.equal((await call(path, undefined, {cookie:""})).status, 401);
    assert.equal((await call(path, {})).status, 405);
    const response = await call(path);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.deepEqual(await response.json(), {status:"unconfigured"});
  } finally { sql.close(); }
});
test("admin and control roles are separate; malformed and cross-origin requests fail closed", async () => {
  const { sql, call, agent } = await setup();
  try {
    assert.equal(
      (await call("/private/console", undefined, { cookie: "" })).status,
      401,
    );
    assert.equal(
      (
        await call(
          "/private/credentials",
          { requestId: id(), action: "create", label: "A", client: "clash" },
          { origin: "https://elsewhere.example" },
        )
      ).status,
      403,
    );
    assert.equal(
      (await call("/private/control/poll", { credentials: [] })).status,
      401,
    );
    assert.equal((await call("/private/credentials", null)).status, 400);
    assert.equal((await agent("poll", null)).status, 400);
    assert.equal(
      (await agent("poll", { credentials: [{ id: "../../../etc" }] })).status,
      400,
    );
    assert.equal(
      (
        await call("/private/credentials", {
          requestId: id(),
          action: "exec",
          command: "whoami",
        })
      ).status,
      400,
    );
    sql.exec("UPDATE rp_accounts SET role='viewer'");
    assert.equal((await call("/private/console")).status, 401);
    sql.exec("UPDATE rp_accounts SET role='admin',disabled=1");
    assert.equal((await call("/private/console")).status, 401);
  } finally {
    sql.close();
  }
});
test("credential lifecycle: idempotent queue, encrypted export, rotation and complete revocation", async () => {
  const { sql, env, call, agent } = await setup();
  try {
    const requestId = id(),
      create = {
        requestId,
        action: "create",
        label: "Laptop",
        client: "clash",
      };
    assert.equal((await call("/private/credentials", create)).status, 202);
    assert.equal((await call("/private/credentials", create)).status, 202);
    assert.equal(sql.prepare("SELECT count(*) n FROM control_jobs").get().n, 1);
    let job = (await (await agent("poll", { credentials: [] })).json()).job;
    const device = {
      id: job.device_id,
      label: "Laptop",
      client: "clash",
      created: now,
      revoked: false,
    };
    const files = {
      "clash.yaml": "private-node-uuid",
      "shadowrocket.txt": "private-node",
      "rules.conf": "private-rules",
    };
    let token = randomBytes(32).toString("base64url");
    let ack = {
      id: job.id,
      lease: job.lease,
      ok: true,
      credential: device,
      token,
      files,
    };
    assert.equal((await agent("ack", ack)).status, 200);
    assert.equal((await agent("ack", ack)).status, 200);
    let row = sql.prepare("SELECT * FROM subscriptions").get();
    assert(!JSON.stringify(row).includes(token));
    assert(!JSON.stringify(row).includes(files["clash.yaml"]));
    assert.equal((await decrypt(row, env))._token, token);
    let consoleResponse = await call("/private/console");
    assert.match(consoleResponse.headers.get("cache-control"), /no-store/);
    let consoleText = await consoleResponse.text();
    assert(!consoleText.includes(token));
    assert(!consoleText.includes("private-node"));
    let access = await call(
      "/private/credentials/" + device.id + "/access",
      {},
    );
    assert.equal(access.status, 200);
    assert((await access.json()).urls["clash.yaml"].includes(token));
    assert.equal(
      (
        await call(
          "/private/credentials/" + device.id + "/access",
          {},
          { origin: "https://bad.example" },
        )
      ).status,
      403,
    );
    assert.equal(
      await (await call("/sub/" + token + "/clash.yaml")).text(),
      files["clash.yaml"],
    );
    assert.equal((await call("/sub/" + token + "/_token")).status, 404);
    const old = token;
    await call("/private/credentials", {
      requestId: id(),
      action: "rotate",
      deviceId: device.id,
    });
    job = (await (await agent("poll", { credentials: [device] })).json()).job;
    token = randomBytes(32).toString("base64url");
    ack = { ...ack, id: job.id, lease: job.lease, token };
    assert.equal((await agent("ack", ack)).status, 200);
    assert.equal((await call("/sub/" + old + "/clash.yaml")).status, 404);
    assert.equal((await call("/sub/" + token + "/clash.yaml")).status, 200);
    await call("/private/credentials", {
      requestId: id(),
      action: "revoke",
      deviceId: device.id,
    });
    assert.equal((await call("/sub/" + token + "/clash.yaml")).status, 404);
    job = (await (await agent("poll", { credentials: [device], manageVersion:1 })).json()).job;
    assert.equal(
      (
        await agent("ack", {
          id: job.id,
          lease: job.lease,
          ok: true,
          deactivated:[device.id],
        })
      ).status,
      200,
    );
    assert.equal(
      sql.prepare("SELECT ciphertext FROM subscriptions").get().ciphertext,
      "",
    );
    assert.equal(
      sql.prepare("SELECT revoked FROM managed_credentials").get().revoked,
      1,
    );
    assert.equal(
      (await call("/private/credentials/" + device.id + "/access", {})).status,
      404,
    );
    // Delayed stale inventory must not resurrect a revoked identity.
    await agent("poll", { credentials: [device] });
    assert.equal(
      sql.prepare("SELECT revoked FROM managed_credentials").get().revoked,
      1,
    );
  } finally {
    sql.close();
  }
});
test("expired leases cannot commit a profile or mark failed work as successful", async () => {
  const { sql, agent, call } = await setup();
  try {
    await call("/private/credentials", {
      requestId: id(),
      action: "create",
      label: "Tablet",
      client: "shadowrocket",
    });
    const first = (await (await agent("poll", { credentials: [] })).json()).job;
    assert.equal(
      (await (await agent("poll", { credentials: [] })).json()).job,
      null,
    );
    const second = (
      await (await agent("poll", { credentials: [] }, now + 121)).json()
    ).job;
    const payload = {
      ok: true,
      credential: {
        id: first.device_id,
        label: "Tablet",
        client: "shadowrocket",
        created: now,
        revoked: false,
      },
      token: randomBytes(32).toString("base64url"),
      files: { "clash.yaml": "a", "shadowrocket.txt": "b", "rules.conf": "c" },
    };
    assert.equal(
      (
        await agent(
          "ack",
          { id: first.id, lease: first.lease, ...payload },
          now + 121,
        )
      ).status,
      409,
    );
    assert.equal(
      sql.prepare("SELECT count(*) n FROM subscriptions").get().n,
      0,
    );
    assert.equal(
      (
        await agent(
          "ack",
          {
            id: second.id,
            lease: second.lease,
            ok: false,
            error: "unexpected secret",
          },
          now + 122,
        )
      ).status,
      200,
    );
    const job = sql.prepare("SELECT * FROM control_jobs").get();
    assert.equal(job.state, "failed");
    assert.equal(job.error, "apply_failed");
    assert.equal(
      (
        await agent(
          "ack",
          { id: first.id, lease: second.lease, ...payload },
          now + 123,
        )
      ).status,
      200,
    );
    assert.equal(
      sql.prepare("SELECT count(*) n FROM subscriptions").get().n,
      0,
    );
  } finally {
    sql.close();
  }
});

test("name-only creation provisions a private client pair; legacy agent cannot pick it up", async () => {
  const {sql,call,agent} = await setup();
  const path='/private/credentials';
  const token=randomBytes(32).toString('base64url');
  const files={'clash.yaml':'CV profile','shadowrocket.txt':'SR nodes','rules.conf':'SR rules'};
  try {
    const req={requestId:id(),action:'create',label:'New customer'};
    assert.equal((await call(path,req)).status,202);
    assert.equal((await call(path,req)).status,202);
    assert.equal((await (await agent('poll',{credentials:[]})).json()).job,null);
    const {job}=await (await agent('poll',{credentials:[],pairVersion:1})).json();
    const parent={...job.credential,revoked:false};
    assert.equal(parent.client,'pair');
    const members=Object.entries(job.payload.members).map(([client,id])=>({id,client,label:'Client '+id,created:now,revoked:false}));
    assert.equal(new Set([parent.id,...members.map(m=>m.id)]).size,3);
    const ack={id:job.id,lease:job.lease,ok:true,credential:parent,members,token,files};
    assert.equal((await agent('ack',{...ack,members:[members[0],members[0]]})).status,400);
    assert.equal((await agent('ack',ack)).status,200);
    assert.equal((await agent('ack',ack)).status,200);
    const result=await (await call(path+'/'+parent.id+'/access',{})).json();
    assert.equal(result.urls['clash.yaml'],origin+'/sub/'+token+'/clash.yaml');
    assert.equal(await (await call('/sub/'+token+'/clash.yaml')).text(),'CV profile');
    assert.equal(await (await call('/sub/'+token+'/shadowrocket.txt')).text(),'SR nodes');
    assert.equal((await call(path,{requestId:id(),action:'revoke',deviceId:members[0].id})).status,409);
    const consoleData=await (await call('/private/console')).json();
    assert.deepEqual(consoleData.credentials.map(r=>r.label),['New customer']);
    assert.deepEqual(consoleData.credentials[0].clientUsage.map(x=>x.client),['shadowrocket','clash']);
    assert.equal((await call(path,{requestId:id(),action:'rename',deviceId:parent.id,label:'Renamed'})).status,202);
    const rename=(await (await agent('poll',{credentials:members,pairVersion:1})).json()).job;
    assert.deepEqual(rename.payload.members,job.payload.members);
    assert.equal((await agent('ack',{...ack,id:rename.id,lease:rename.lease,credential:{...parent,label:'Renamed'}})).status,200);
    assert.equal((await call(path,{requestId:id(),action:'revoke',deviceId:parent.id})).status,202);
    assert.equal((await call('/sub/'+token+'/clash.yaml')).status,404);
    const revoke=(await (await agent('poll',{credentials:members,pairVersion:1,manageVersion:1})).json()).job;
    assert.equal((await agent('ack',{id:revoke.id,lease:revoke.lease,ok:true,deactivated:[members[0].id]})).status,400);
    assert.equal((await agent('ack',{id:revoke.id,lease:revoke.lease,ok:true,deactivated:members.map(x=>x.id)})).status,200);
    assert.deepEqual(sql.prepare('SELECT revoked FROM managed_credentials ORDER BY id').all().map(r=>r.revoked),[1,1,1]);
    assert.equal((await call(path,{requestId:id(),action:'delete',deviceId:parent.id})).status,202);
    const deletion=(await (await agent('poll',{credentials:members,pairVersion:1,manageVersion:1})).json()).job;
    assert.equal(deletion.action,'delete');
    assert.equal((await agent('ack',{id:deletion.id,lease:deletion.lease,ok:true,deactivated:members.map(x=>x.id)})).status,200);
    assert.deepEqual((await (await call('/private/console')).json()).credentials,[]);
  } finally { sql.close(); }
});

test("expiring profiles cut off at the deadline and permanent stays valid", async () => {
  const {sql,call,agent} = await setup();
  const path='/private/credentials';
  const deadline=now+240;
  const files={'clash.yaml':'cv','shadowrocket.txt':'sr','rules.conf':'rules'};
  const token=randomBytes(32).toString('base64url');
  try {
    assert.equal((await call(path,{requestId:id(),action:'create',label:'Expiry',expiresAt:now+1})).status,400);
    assert.equal((await call(path,{requestId:id(),action:'create',label:'Expiry',expiresAt:deadline})).status,202);
    assert.equal((await (await agent('poll',{credentials:[],pairVersion:1})).json()).job,null);
    const {job}=await (await agent('poll',{credentials:[],pairVersion:1,expiryVersion:1})).json();
    const group={...job.credential,revoked:false};
    const members=Object.entries(job.payload.members).map(([client,id])=>({id,client,label:'Client '+id,created:now,revoked:false}));
    assert.equal(job.payload.expiresAt,deadline);
    assert.equal((await agent('ack',{id:job.id,lease:job.lease,ok:true,credential:group,members,token,files})).status,200);
    for(const format of ['clash.yaml','shadowrocket.txt','rules.conf']){
      assert.equal((await call('/sub/'+token+'/'+format,undefined,{},deadline-1)).status,200);
      assert.equal((await call('/sub/'+token+'/'+format,undefined,{},deadline)).status,404);
    }
    assert.equal((await call(path+'/'+group.id+'/access',{}, {},deadline)).status,404);
    assert.equal((await call(path,{requestId:id(),action:'set_expiry',deviceId:group.id,expiresAt:null},{},deadline)).status,409);
    const result=await (await call('/private/console',undefined,{},deadline)).json();
    assert.equal(result.credentials[0].expired,true);
    const update={requestId:id(),action:'set_expiry',deviceId:group.id,expiresAt:null};
    assert.equal((await call(path,update,{},now+10)).status,202);
    const task=(await (await agent('poll',{credentials:members,pairVersion:1,expiryVersion:1},now+10)).json()).job;
    assert.equal(task.action,'set_expiry');
    assert.deepEqual(task.payload.targets.sort(),members.map(x=>x.id).sort());
    assert.equal((await agent('ack',{id:task.id,lease:task.lease,ok:true,expiresAt:null},now+10)).status,200);
    assert.equal((await call('/sub/'+token+'/clash.yaml',undefined,{},deadline)).status,200);
  } finally { sql.close(); }
});


test("stop includes the retained legacy identity and both linked client identities", async()=>{
  const {sql,call,agent}=await setup();
  const legacy='a'.repeat(24),s='b'.repeat(24),c='c'.repeat(24);
  try{
    for (const [id,label,client] of [[legacy,'Ryan','clash'],[s,'Client S','shadowrocket'],[c,'Client C','clash']])
      sql.prepare("INSERT INTO managed_credentials(id,label,client,created,updated) VALUES(?,?,?,?,?)").run(id,label,client,now,now);
    sql.prepare("INSERT INTO credential_client_usage VALUES(?,?,'shadowrocket'),(?,?,'clash')").run(legacy,s,legacy,c);
    assert.equal((await call('/private/credentials',{requestId:id(),action:'revoke',deviceId:legacy})).status,202);
    assert.equal((await (await agent('poll',{credentials:[],pairVersion:1,expiryVersion:1})).json()).job,null);
    const {job}=await (await agent('poll',{credentials:[],manageVersion:1})).json();
    assert.deepEqual([...job.payload.targets].sort(),[legacy,s,c]);
    assert.equal((await agent('ack',{id:job.id,lease:job.lease,ok:true,deactivated:[legacy,s,c]})).status,200);
  }finally{sql.close();}
});
