const widths = {'24h':1200,'7d':8400,'30d':36000};
const metrics = {
  'quality-speed': /^(出口未核验|\d{1,4}\.\d Mbps)$/,
  'quality-delay': /^(出口未核验|\d{1,5} ms)$/,
  'quality-stability': /^(出口未核验|\d{1,3}\.\d%（\d{1,4}\/\d{1,4}）)$/,
};
const states = new Set(['unknown','ok','degraded','down']);
const reply = (data, status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function valid(payload, now) {
  if (!Number.isSafeInteger(payload?.at) || Math.abs(now-payload.at)>120 ||
      Object.keys(payload.windows??{}).length !== 3) return false;
  return Object.entries(widths).every(([range,width])=>{
    const w=payload.windows[range];
    return w?.width===width && w.start===(Math.floor(payload.at/width)-71)*width &&
      w.at===payload.at && Object.keys(w).sort().join(',')==='at,checks,start,width' &&
      Array.isArray(w.checks) && w.checks.length===3 && new Set(w.checks.map(m=>m?.id)).size===3 &&
      w.checks.every(m=>m && Object.hasOwn(metrics,m.id) && states.has(m.status) &&
        Object.keys(m).sort().join(',')==='at,history,id,latency,rate,status,value,values' &&
        (m.at===null || Number.isSafeInteger(m.at) && m.at>=w.start && m.at<=w.at) &&
        m.latency===null && m.rate===null && (m.value===null || typeof m.value==='string' && metrics[m.id].test(m.value)) &&
        m.history?.length===72 && Array.isArray(m.history) && m.history.every(x=>states.has(x)) &&
        m.values?.length===72 && Array.isArray(m.values) && m.values.every((x,i)=>{
          if (x===null || typeof x==='string' && metrics[m.id].test(x)) return true;
          if (m.id!=='quality-speed' || typeof x!=='string') return false;
          const carry=/^\d{1,4}\.\d Mbps\|(\d{10})$/.exec(x);
          const age=w.start+i*w.width-Number(carry?.[1]);
          return !!carry && age>0 && age<=3900;
        }));
  });
}
async function limitedJSON(request) {
  const stream=request.body?.getReader();
  if(!stream) throw Error();
  const decoder=new TextDecoder(); let text='', bytes=0;
  for (;;) {
    const {value,done}=await stream.read();
    if(done) break;
    bytes+=value.byteLength;
    if(bytes>32768) { await stream.cancel(); throw Error(); }
    text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}
export async function macQuality(request,env) {
  if(request.method==='GET') {
    try {
      const row=await env.QUALITY_DB.prepare('SELECT payload FROM rp_web_quality WHERE id=1').first();
      if(!row) return reply({error:'Not available'},404);
      return new Response(row.payload,{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}});
    } catch { return reply({error:'Not available'},503); }
  }
  if(request.method!=='POST') return reply({error:'Method not allowed'},405);
  const value=request.headers.get('Authorization')??'';
  if(!env.WEB_QUALITY_SHA256 || !/^Bearer [a-f0-9]{64}$/.test(value)) return reply({error:'Unauthorized'},401);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value.slice(7)))),v=>v.toString(16).padStart(2,'0')).join('');
  if(digest!==env.WEB_QUALITY_SHA256) return reply({error:'Unauthorized'},401);
  let data;
  try {
    data=await limitedJSON(request);
    if(!data || Object.keys(data).sort().join(',')!=='at,windows' || !valid(data,Math.floor(Date.now()/1000))) throw Error();
  } catch { return reply({error:'Invalid snapshot'},400); }
  await env.QUALITY_DB.prepare('INSERT INTO rp_web_quality (id,at,payload) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET at=excluded.at,payload=excluded.payload WHERE excluded.at>rp_web_quality.at').bind(data.at,JSON.stringify(data)).run();
  return reply({accepted:true});
}
