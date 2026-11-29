// Closed, ordered 20-minute VPS resource and connection summaries.
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export function normalizeWindows(windows, source, now) {
  if(source!=='vps' || !Array.isArray(windows) || windows.length>16) throw Error('windows');
  let previous=-1;
  return windows.map(w=>{
    if(!integer(w?.start,now-31*86400,now-1200)||w.start%1200||w.start<=previous) throw Error('window time');
    previous=w.start;
    const c=w.connections;
    if(!c||!integer(c.samples,0,20)||!integer(c.peak,0,1e9)||(c.device_peak!==null&&!integer(c.device_peak,0,1e9))
       || w.last==null && c.samples>0) throw Error('connections');
    return {start:w.start,connections:{samples:c.samples,peak:c.peak,device_peak:c.device_peak},last:w.last??null};
  });
}
export function aggregateStatements(db,source,windows) {
  return windows.map(w=>db.prepare('INSERT INTO aggregate_windows(source,start,payload) VALUES(?,?,?) ON CONFLICT DO NOTHING')
    .bind(source,w.start,JSON.stringify(w)));
}
export async function lastWindow(db,source) {
  const row=await db.prepare('SELECT start FROM aggregate_windows WHERE source=? ORDER BY start DESC LIMIT 1').bind(source).first();
  return row?.start??null;
}
export async function validateWindowSequence(db,source,windows,now) {
  const last=await lastWindow(db,source);
  let previous=last;
  for(const w of windows) {
    if(last!==null&&w.start<=last)continue;
    // A queue older than retention may resume at the first retained window.
    if(previous!==null&&previous>=now-31*86400&&w.start!==previous+1200)throw Error('window gap');
    previous=w.start;
  }
}

export function aggregateRead(db,source,start) {
  return db.prepare('SELECT start,payload FROM aggregate_windows WHERE source=? AND start>=? ORDER BY start').bind(source,start);
}
export async function latestAggregate(db,source) {
  const row=await db.prepare('SELECT payload FROM aggregate_windows WHERE source=? ORDER BY start DESC LIMIT 1').bind(source).first();
  return row?JSON.parse(row.payload):null;
}
export function applyAggregates(records,bounds,reports,connections) {
  for(const record of records.results??records){
    const w=typeof record.payload==='string'?JSON.parse(record.payload):record;
    if(w.last && (!reports.results[0]||w.last.ts>reports.results[0].ts)) {
      reports.results[0]={ts:w.last.ts,...w.last.metrics,metrics:JSON.stringify(w.last.metrics),freshFor:1500,cadence:1200};
    }
    bounds.forEach((b,index)=>{
      if(!w.connections?.samples)return;
      const bucket=Math.floor(w.start/b.width)*b.width;
      if(bucket<b.start||bucket>=b.start+72*b.width)return;
      let row=connections[index].results.find(r=>r.bucket===bucket);
      if(!row){row={bucket,samples:0,peak:0,device_peak:null};connections[index].results.push(row);}
      row.aggregated=true;row.samples+=w.connections.samples;row.peak=Math.max(row.peak,w.connections.peak);
      if(w.connections.device_peak!==null)row.device_peak=Math.max(row.device_peak??0,w.connections.device_peak);
    });
  }
}

const rowCaches=new WeakMap();
export function invalidateAggregateCache(db,source){rowCaches.get(db)?.delete(source);}
export async function readAggregates(db,source,start){
  let cache=rowCaches.get(db);if(!cache){cache=new Map();rowCaches.set(db,cache);}
  const key=source,now=Date.now(),hit=cache.get(key);
  if(hit&&hit.until>now&&hit.start<=start)return {results:hit.rows.filter(r=>r.start>=start)};
  const [result]=await db.batch([aggregateRead(db,source,start)]);
  cache.set(key,{until:now+300000,start,rows:result.results});
  return result;
}
