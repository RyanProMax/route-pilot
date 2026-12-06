import {routeDownloads} from '../cloud/download-routing.mjs';
import assert from 'node:assert/strict';
import {database} from './d1.mjs';
import {randomBytes,createCipheriv} from 'node:crypto';
import {test} from 'node:test';
import {privateAPI,digest,usageStatements,hostLoad} from '../cloud/private-api.mjs';

function setup() {
  const {sql,DB}=database();
  return {sql,env:{DB,INSTANCE_ID:'node-1',SUBSCRIPTION_KEY:randomBytes(32).toString('base64')}};
}
function req(path,options={}) {return new Request('https://status.example.com'+path,options);}
function envelope(env,id,token,files) {
  return digest(token).then(token_hash=>{
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(env.SUBSCRIPTION_KEY,'base64'),iv);
    cipher.setAAD(Buffer.from(`route-pilot:v1:${env.INSTANCE_ID}:${id}:${token_hash}`));
    return {id,token_hash,iv:iv.toString('base64'),ciphertext:Buffer.concat([cipher.update(JSON.stringify(files)),cipher.final(),cipher.getAuthTag()]).toString('base64')};
  });
}
const post=(body,authorization)=>({method:'POST',headers:{'Content-Type':'application/json',...(authorization?{authorization:'Bearer '+authorization}:{})},body:JSON.stringify(body)});

// Mirrors Verge Rev's prfitem.rs + help::parse_str for ASCII response headers:
// debug-format HeaderValue, trim outer quotes, prefer filename*, then decode UTF-8.
function vergeName(header) {
  const debug = JSON.stringify(header).replace(/^"+|"+$/g, '');
  const params = new Map(debug.split(';').map(part => {
    const value = part.trim(), split = value.indexOf('=');
    return [value.slice(0, split), value.slice(split + 1)];
  }));
  return params.has('filename*') ? decodeURIComponent(params.get('filename*')).split("''").at(-1)
    : params.get('filename')?.replace(/^"+|"+$/g, '');
}

test('subscription metadata survives Verge parsing without changing encrypted profiles or download headers', async () => {
  assert.notEqual(vergeName('attachment; filename="clash.yaml"'), 'clash.yaml');
  const {sql,env}=setup();
  try {
    const token=randomBytes(32).toString('base64url'), id='c'.repeat(24);
    const files={'clash.yaml':'proxies: []\n','shadowrocket.txt':'c3ludGhldGlj\n','rules.conf':'[Rule]\nFINAL,DIRECT\n'};
    const row=await envelope(env,id,token,files);
    sql.prepare('INSERT INTO subscriptions(id,token_hash,ciphertext,iv,revoked,updated) VALUES(?,?,?,?,0,1)').run(id,row.token_hash,row.ciphertext,row.iv);
    for (const name of ['东京节点', "Tokyo (JP)! O'Hare *", undefined]) {
      env.INSTANCE_NAME=name;
      for (const [file,body] of Object.entries(files)) {
        const get=await privateAPI(req('/sub/'+token+'/'+file),env,100);
        const head=await privateAPI(req('/sub/'+token+'/'+file,{method:'HEAD'}),env,100);
        assert.equal(get.status,200);assert.equal(head.status,200);assert.equal(head.body,null);
        assert.equal(await get.text(),routeDownloads(file,body));
        const disposition=get.headers.get('content-disposition'), ext=file.split('.').at(-1);
        assert.match(disposition,/^[\x20-\x7e]+$/);assert(!disposition.includes('"'));assert(!disposition.includes('\\'));
        assert(disposition.startsWith(`attachment; filename=route-pilot.${ext}; filename*=UTF-8''`));
        assert.equal(vergeName(disposition),`route-pilot · ${name || 'node-1'}.${ext}`);
        for(const key of ['content-disposition','content-type','cache-control','profile-update-interval'])assert.equal(head.headers.get(key),get.headers.get(key));
        assert.match(get.headers.get('cache-control'),/no-store/);assert.equal(get.headers.get('profile-update-interval'),'24');
      }
    }
    assert.equal(sql.prepare('SELECT ciphertext FROM subscriptions WHERE id=?').get(id).ciphertext,row.ciphertext);
    assert.equal((await privateAPI(req('/sub/'+token+'/clash.yaml',{method:'POST'}),env,100)).status,404);
  } finally {sql.close();}
});

test('independent encrypted subscriptions, rotation, revocation and tamper rejection',async()=>{
  const {sql,env}=setup();
  try {
    const management=randomBytes(32).toString('hex');env.PROVISION_SHA256=await digest(management);
    const a=randomBytes(32).toString('base64url'),b=randomBytes(32).toString('base64url');
    const idA='a'.repeat(24),idB='b'.repeat(24);
    const ea=await envelope(env,idA,a,{'clash.yaml':'private-A'}),eb=await envelope(env,idB,b,{'clash.yaml':'private-B'});
    assert.equal((await privateAPI(req('/private/manage/publish',post(ea)),env,100)).status,401);
    for(const e of [ea,eb])assert.equal((await privateAPI(req('/private/manage/publish',post(e,management)),env,100)).status,200);
    for(const [token,content] of [[a,'private-A'],[b,'private-B']]) {
      const r=await privateAPI(req('/sub/'+token+'/clash.yaml'),env,100);
      assert.equal(await r.text(),content);assert.match(r.headers.get('cache-control'),/no-store/);
      assert.equal((await privateAPI(req('/sub/'+token+'/clash.yaml?x=1'),env,100)).status,404);
      assert.equal((await privateAPI(req('/sub/'+token+'/clash.yaml',{method:'HEAD'}),env,100)).body,null);
    }
    assert(!JSON.stringify(sql.prepare('SELECT * FROM subscriptions').all()).includes('private-A'));
    const swapped={...ea,id:idB};assert.equal((await privateAPI(req('/private/manage/publish',post(swapped,management)),env,100)).status,400);
    const rotated=randomBytes(32).toString('base64url');
    await privateAPI(req('/private/manage/publish',post(await envelope(env,idA,rotated,{'clash.yaml':'private-A'}),management)),env,101);
    assert.equal((await privateAPI(req('/sub/'+a+'/clash.yaml'),env,101)).status,404);
    await privateAPI(req('/private/manage/revoke',post({id:idA},management)),env,102);
    assert.equal((await privateAPI(req('/sub/'+rotated+'/clash.yaml'),env,102)).status,404);
    assert.equal(await (await privateAPI(req('/sub/'+b+'/clash.yaml'),env,102)).text(),'private-B');
  } finally{sql.close();}
});

test('usage is idempotent, monotonic and rejects unbounded or malformed identities',async()=>{
  const {sql,env}=setup();
  try {
    const ts=Date.UTC(2026,10,5)/1000;
    const row={id:'a'.repeat(24),label:'Phone',revoked:false,online:true,month:'2026-11',uplink:20,downlink:40,since:ts-60,gaps:0};
    for(const [time,up] of [[ts,20],[ts,20],[ts-1,90],[ts+60,10]]) {
      for(const q of usageStatements(env.DB,[{...row,uplink:up}],time))await q.run();
    }
    const stored=sql.prepare('SELECT * FROM credential_usage').get();assert.equal(stored.uplink,20);assert.equal(stored.downlink,40);
    assert.throws(()=>usageStatements(env.DB,[row,row],ts));
    assert.throws(()=>usageStatements(env.DB,[{...row,id:'secret-uuid'}],ts));
    assert.throws(()=>usageStatements(env.DB,[{...row,uplink:-1}],ts));
    assert.throws(()=>usageStatements(env.DB,[{...row,month:'2026-10'}],ts));
    assert.deepEqual(hostLoad({cpu_percent:5,memory_used:20,memory_total:100,disk_used:50,disk_total:200,load1:.1},ts,ts),{cpu:5,memory:20,disk:25,load1:.1});
    assert.equal(hostLoad({},ts,ts+151),null);
  } finally {sql.close();}
});

test('all credentials share Futu routing without replacing their selected proxy or node-only file', async () => {
  const {sql,env}=setup();
  try {
    for (const [prefix, group] of [['d','Tokyo'],['e','Existing Proxy']]) {
      const id=prefix.repeat(24), token=randomBytes(32).toString('base64url');
      const old=['DOMAIN-SUFFIX,futunn.com,DIRECT','DOMAIN-SUFFIX,futu5.com,DIRECT','GEOIP,CN,DIRECT'];
      const payload={
        'clash.yaml':JSON.stringify({rules:[...old,'MATCH,'+group]}),
        'rules.conf':'[Rule]\n'+[...old,'FINAL,'+group].join('\n')+'\n',
        'shadowrocket.txt':'unchanged-node-only'
      };
      const row=await envelope(env,id,token,payload);
      sql.prepare('INSERT INTO subscriptions(id,token_hash,ciphertext,iv,revoked,updated) VALUES(?,?,?,?,0,1)').run(id,row.token_hash,row.ciphertext,row.iv);
      for (const kind of ['clash.yaml','rules.conf','shadowrocket.txt']) {
        const response=await privateAPI(req('/sub/'+token+'/'+kind),env,100);
        assert.equal(response.status,200);
        const body=await response.text();
        if (kind==='shadowrocket.txt') { assert.equal(body,payload[kind]); continue; }
        for (const domain of ['futunn.com','futu5.com']) {
          assert.ok(body.indexOf('DOMAIN-SUFFIX,'+domain+','+group)>=0);
          assert.ok(body.indexOf('DOMAIN-SUFFIX,'+domain+','+group)<body.indexOf('GEOIP,CN,DIRECT'));
          assert.ok(!body.includes('DOMAIN-SUFFIX,'+domain+',DIRECT'));
        }
      }
      assert.equal(sql.prepare('SELECT ciphertext FROM subscriptions WHERE id=?').get(id).ciphertext,row.ciphertext);
    }
  } finally { sql.close(); }
});
