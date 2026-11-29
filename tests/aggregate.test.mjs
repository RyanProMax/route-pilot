import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {database} from './d1.mjs';
import {normalizeWindows,aggregateStatements,validateWindowSequence,readAggregates,invalidateAggregateCache,applyAggregates} from '../cloud/aggregate.mjs';
import { publicSummary } from '../cloud/public-status.mjs';
const token='test-aggregate-credential-long-enough-abc';
const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),v=>v.toString(16).padStart(2,'0')).join('');
test('VPS schema2 authenticates, writes one aggregate row, preserves last sample time and freezes legacy cron at cutover',async()=>{
 const {default:worker}=await import('../cloud/worker.mjs');
 const {sql,DB}=database();for(const name of ['0002_connection_history.sql','0003_device_history.sql'])sql.exec(readFileSync(new URL('../cloud/migrations/'+name,import.meta.url),'utf8'));
 const now=Math.floor(Date.now()/1000),start=Math.floor(now/1200)*1200-1200;
 const metrics={memory_used:50,memory_total:100,disk_used:30,disk_total:100,load1:0.1,cpu_count:1,uptime_seconds:100,xray_restarts:0,connections:4,proxy_service:'active',cpu_percent:2,devices:1,month_tx_bytes:100,
 security:{ssh_ports:[22],public_tcp_ports:[443],ufw_active:true,fail2ban_active:true,sshd_jail_active:true,reporter_sandboxed:true,banned_count:0,passwordauthentication:'no',kbdinteractiveauthentication:'no',permitrootlogin:'no',legacy_packages:Object.fromEntries(['wireguard','wireguard-tools','tinyproxy','tinyproxy-bin','shadowsocks-libev'].map(k=>[k,false]))}};
 const w={start,connections:{samples:20,peak:8,device_peak:2},last:{schema:1,ts:start+1140,metrics}};
 const env={DB,REPORT_SHA256:hash,PORT:'443',IPV4:'192.0.2.1',AGGREGATE_START:String(start)};
 const req=body=>new Request('https://test/api/report',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json','cf-connecting-ip':'192.0.2.1'},body:JSON.stringify(body)});
 const before=sql.prepare('SELECT total_changes() n').get().n;
 const response=await worker.fetch(req({schema:2,ts:now,windows:[w]}),env);assert.equal(response.status,200);assert.equal((await response.json()).last_window,start);
 assert.equal(sql.prepare('SELECT total_changes() n').get().n,before+1);
 assert.equal(sql.prepare('SELECT count(*) n FROM samples').get().n,0);
 const stored=JSON.parse(sql.prepare('SELECT payload FROM aggregate_windows').get().payload);assert.equal(stored.last.ts,start+1140);assert.equal(Object.hasOwn(stored,'observedEgress'),false); assert.equal(Object.hasOwn(stored,'checks'),false);
 const status=await publicSummary(DB,'24h',now,100);assert.equal(status.lastReport,start+1140);assert.equal(status.freshFor,1500);assert.deepEqual(status.checks.map(c=>c.id),['connections']); assert.equal(status.checks[0].devices,1);
 await worker.scheduled({scheduledTime:now*1000,cron:'* * * * *'},env);assert.equal(sql.prepare('SELECT total_changes() n').get().n,before+1);
 assert.equal((await worker.fetch(req({schema:2,ts:now,ackOnly:true}),env)).status,200);assert.equal(sql.prepare('SELECT total_changes() n').get().n,before+1);
 assert.equal((await worker.fetch(req({schema:2,ts:now,windows:[w]}),env)).status,200);assert.equal(sql.prepare('SELECT total_changes() n').get().n,before+1);
 const invalid=structuredClone(w);invalid.start+=1200;invalid.last.ts=invalid.start-1;
 assert.equal((await worker.fetch(req({schema:2,ts:now,windows:[invalid]}),env)).status,400);
});
