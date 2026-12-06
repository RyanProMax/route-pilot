import test from 'node:test';
import assert from 'node:assert/strict';
import { featuredQuotas, sortAccounts } from '../web/src/cloudflare-usage-model.mjs';
import { retainUsageHistory } from '../cloud/cloudflare-usage.mjs';

const day=86_400_000, now=Date.parse('2026-11-29T16:10:00Z');
const metric=(title,used,limit=100)=>({product:'Workers',title,window:'day',used,limit});
const titles=metrics=>metrics.map(metric=>metric.title);

test('priority is the most used account quota, never a sum of unlike limits',()=>{
  const snapshot=metrics=>({metrics});
  const rows=sortAccounts([
    {name:'domain',snapshot:null},
    {name:'paw',snapshot:snapshot([metric('requests',800,1000),metric('builds',34)])},
    {name:'trendbeak',snapshot:snapshot([metric('requests',96),metric('reads',9000,10000)])},
    {name:'missing',snapshot:snapshot([metric('requests',null)])},
  ]);
  assert.deepEqual(rows.map(a=>a.name),['trendbeak','paw','domain','missing']);
  assert.equal(rows[0].top.title,'requests');
  assert.equal(rows[0].warnings,2);
});

test('show current alerts first, then four strongest real recently sampled quotas; no-history fallback uses current',()=>{
  const metrics=['urgent','older','query','build','db','zero']
    .map((title,i)=>metric(title,[95,1,6,7,8,0][i]));
  const recent=[{at:now-day,metrics:[metric('older',77),metric('query',63),metric('build',23),metric('db',11)]},
    {at:now-5*day,metrics:[metric('zero',99)]}];
  assert.deepEqual(titles(featuredQuotas(metrics,recent,now)),['urgent','older','query','build']);
  assert.deepEqual(titles(featuredQuotas(metrics,[],now)),['urgent','db','build','query']);
  const warnings=Array.from({length:6},(_,i)=>metric(String(i),90+i));
  assert.equal(featuredQuotas(warnings,[],now).length,6);
  assert.deepEqual(featuredQuotas([metric('zero',0),metric('unknown',null)],[],now),[]);
});

test('retains up to three preceding days, ignores invalid measurements and avoids fake backfill',()=>{
  const recent=Array.from({length:5},(_,i)=>({at:now-(i+1)*day,metrics:[metric('reads',i)]}));
  const previous={at:now-day+1000,metrics:[{...metric('rows',5),projects:[{private:'not copied'}]},metric('missing',null)]};
  const samples=retainUsageHistory(recent,previous,{at:now},now);
  assert.deepEqual(samples.map(s=>s.at),[now-day+1000,now-2*day,now-3*day]);
  assert.deepEqual(samples[0].metrics,[metric('rows',5)]);
  assert.deepEqual(retainUsageHistory([],null,{at:now},now),[]);
  assert.deepEqual(retainUsageHistory([],previous,previous,now),[]);
  assert.deepEqual(retainUsageHistory([],previous,{at:now},now),[{at:previous.at,metrics:[metric('rows',5)]}]);
});
