import { strict as a } from 'node:assert';
import { test } from 'node:test';
import { macQuality } from '../cloud/web-quality.mjs';
import { composeShadowrocket, shadowrocketProfile } from '../cloud/shadowrocket-profile.mjs';
import { createHash } from 'node:crypto';
const ids=['quality-speed','quality-delay','quality-stability'];
const widths={'24h':1200,'7d':8400,'30d':36000};
const quality=()=>{
 const at=Math.floor(Date.now()/1000);
 return {at,windows:Object.fromEntries(Object.entries(widths).map(([r,width])=>[r,{at,width,start:(Math.floor(at/width)-71)*width,
  checks:ids.map(id=>({id,status:'unknown',at:null,latency:null,rate:null,value:null,history:Array(72).fill('unknown'),values:Array(72).fill(null)}))}]))};
};
test('quality upload is scoped, rejects arbitrary or replayed data, and reader returns validated samples',async()=>{
 const key='a'.repeat(64), digest=createHash('sha256').update(key).digest('hex'); let row=null;
 const env={WEB_QUALITY_SHA256:digest,QUALITY_DB:{prepare:()=>({first:()=>row,bind:(at,payload)=>({run:()=>{if(!row||row.at<at)row={at,payload};}})})}};
 const req=(data,token=key)=>new Request('https://example.test/quality/tokyo.json',{
  method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)});
 const snapshot=quality();
 a.equal((await macQuality(req(snapshot,'0'.repeat(64)),env)).status,401);
 a.equal((await macQuality(req({...snapshot,secret:'private'}),env)).status,400);
 a.equal((await macQuality(req(snapshot),env)).status,200);
 const next=await macQuality(new Request('https://example.test/quality/tokyo.json'),env);
 a.deepEqual(await next.json(),snapshot);
});
const uri='vless://11111111-1111-4111-8111-111111111111@proxy.example:443?type=tcp&security=reality&sni=tls.example&pbk='+ 'B'.repeat(43)+'&sid=abcd&flow=xtls-rprx-vision';
const rules='[General]\nipv6 = true\n\n[Rule]\nGEOIP,CN,DIRECT\nDOMAIN-SUFFIX,example.org,PROXY\nFINAL,PROXY\n';
test('profile includes REALITY node, routes and explicit named fallback',()=>{
 const profile=composeShadowrocket(btoa(uri+'\n'+uri.replace('proxy.example','[2001:db8::1]')),rules);
 a.match(profile,/\[Proxy\][\s\S]*xtls=2[\s\S]*publicKey=/);
 a.match(profile,/\[Proxy Group\][\s\S]*RoutePilot-1, RoutePilot-2/);
 a.match(profile,/GEOIP,CN,DIRECT[\s\S]*DOMAIN-SUFFIX,example.org,RoutePilot\nFINAL,RoutePilot/);
 a.throws(()=>composeShadowrocket(btoa(uri.replace('tcp','ws')),rules));
});
test('profile uses existing bearer validation; neither invalid nor revoked downloads return any part',async()=>{
 const base='https://example.test/profile/'+'a'.repeat(43)+'/shadowrocket.conf';
 let ok=true;
 const env={ROUTEPILOT_SERVER:{fetch:request=>{
  const path=new URL(request.url).pathname;
  if(!ok && path.endsWith('rules.conf')) return new Response(null,{status:404});
  return new Response(path.endsWith('rules.conf')?rules:btoa(uri));
 }}};
 const response=await shadowrocketProfile(new Request(base),env);
 a.equal(response.status,200); a.match(response.headers.get('Cache-Control'),/no-store/);
 a.match(await response.text(),/FINAL,RoutePilot/);
 a.equal((await shadowrocketProfile(new Request(base+'?q=1'),env)).status,404);
 ok=false;
 const bad=await shadowrocketProfile(new Request(base),env);
 a.equal(bad.status,404); a.equal(await bad.text(),'');
});

test('profile preserves the pinned QUIC option alongside VLESS',()=>{
 const pin='6'.repeat(64);
 const profile=composeShadowrocket(btoa(`hysteria2://example-user:example-auth@[2001:db8::2]:443?sni=proxy.example&pinSHA256=${pin}\n`+uri),rules);
 a.match(profile,/hysteria2,\[2001:db8::2\]:?[,]443,auth=example-user:example-auth/);
 a.match(profile,new RegExp('pinSHA256='+pin));
 a.match(profile,/RoutePilot-2=vless/);
});
