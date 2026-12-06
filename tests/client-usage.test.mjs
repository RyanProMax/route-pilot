import assert from 'node:assert/strict';
import {test} from 'node:test';
import {database} from './d1.mjs';
import {withClientUsage,hasSplitUsage} from '../cloud/client-usage.mjs';

test('only two format rows; validated history is shown once and residual is only in the total',async()=>{
 const {DB,sql}=database();
 for (const [id,client] of [['parent','clash'],['s','shadowrocket'],['c','clash']])
  sql.prepare('INSERT INTO managed_credentials(id,label,client,created,updated) VALUES(?,?,?,?,?)').run(id,id,client,100,100);
 sql.exec("INSERT INTO credential_client_usage VALUES('parent','s','shadowrocket'),('parent','c','clash')");
 const source=[{id:'parent',label:'Ryan',at:10,uplink:2,downlink:100,online:true},{id:'s',at:11,uplink:4,downlink:5,gaps:1},{id:'c',at:null}];
 assert.equal(await hasSplitUsage(DB,'parent'),true);
 assert.equal(await hasSplitUsage(DB,'s'),true);
 assert.equal(await hasSplitUsage(DB,'unrelated'),false);
 const [r,...other]=withClientUsage(source,sql.prepare("SELECT *,CASE client WHEN 'shadowrocket' THEN 10 ELSE 80 END history_downlink,0 history_uplink,9 history_at FROM credential_client_usage").all());
 assert.equal(other.length,0);assert.equal(r.id,'parent');assert.equal(r.label,'Ryan');
 assert.equal(r.uplink,6);assert.equal(r.downlink,105);assert.equal(r.at,11);assert.equal(r.gaps,1);
 assert.deepEqual(r.clientUsage.map(x=>[x.client,x.downlink]),[['shadowrocket',15],['clash',80]]);
 assert.throws(()=>sql.exec("INSERT INTO credential_client_usage VALUES('parent','parent','clash')"));
});
