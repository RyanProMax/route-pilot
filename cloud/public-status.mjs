import { readAggregates, applyAggregates } from './aggregate.mjs';
// The public projection only reads typed measurements. Operational messages and reports stay private.
import { hostLoad } from './private-api.mjs';
export const windows = { "24h": 1200, "7d": 8400, "30d": 36000 };

function connectionRange(count) {
  if (!Number.isSafeInteger(count) || count < 0) return null;
  if (count < 10) return "<10";
  if (count < 30) return "<30";
  if (count < 50) return "<50";
  if (count < 100) return "<100";
  return "≥100";
}

export async function publicSummary(db, window, now, planGB) {
  return (await publicSummaries(db, [window], now, planGB))[window];
}

export async function publicSummaries(db, ranges, now, planGB) {
  const bounds = ranges.map(window => {
    const width = windows[window];
    return { window, width, start: (Math.floor(now / width) - 71) * width };
  });
  // Read current measurements once and retain each window's original resolution.
  const [reports, ...histories] = await db.batch([
    db.prepare("SELECT ts, json_extract(metrics, '$.cpu_percent') AS cpu_percent, json_extract(metrics, '$.load1') AS load1, json_extract(metrics, '$.memory_used') AS memory_used, json_extract(metrics, '$.memory_total') AS memory_total, json_extract(metrics, '$.disk_used') AS disk_used, json_extract(metrics, '$.disk_total') AS disk_total, json_extract(metrics, '$.connections') AS connections, json_extract(metrics, '$.devices') AS devices, json_extract(metrics, '$.month_tx_bytes') AS usedBytes FROM reports ORDER BY minute DESC LIMIT 1"),
    ...bounds.map(({width,start})=>db.prepare("SELECT bucket, samples, peak, device_peak FROM connection_buckets WHERE width=? AND bucket>=? AND bucket<?").bind(width,start,start+72*width))
  ]);
  const start=Math.min(...bounds.map(b=>b.start));
  const aggregate=await readAggregates(db,'vps',start);
  applyAggregates(aggregate,bounds,reports,histories);
  return Object.fromEntries(bounds.map(({window,width,start},index)=>[window,
    summarize(width,start,now,planGB,reports,histories[index])
  ]));
}
function summarize(width,start,now,planGB,reports,connections) {
  const checks=[];
  const report = reports.results[0];
  const currentConnections = report && now - report.ts <= (report.freshFor??150) ? connectionRange(report.connections) : null;
  const connectionHistory = Array(72).fill(null);
  const deviceHistory = Array(72).fill(null);
  let connectionSamples = 0;
  const connectionHealth=Array(72).fill("unknown");
  for (const bucket of connections.results) {
    connectionHistory[(bucket.bucket - start) / width] = connectionRange(bucket.peak);
    deviceHistory[(bucket.bucket - start) / width] = Number.isSafeInteger(bucket.device_peak) ? bucket.device_peak : null;
    connectionSamples += bucket.samples;
    const slot=(bucket.bucket-start)/width;
    const expected=Math.max(1,Math.ceil((Math.min(now,bucket.bucket+width)-bucket.bucket)/60));
    connectionHealth[slot]=bucket.aggregated&&bucket.samples<expected?'unknown':'ok';
  }
  checks.push({
    id: "connections",freshFor:report?.freshFor??150,cadence:report?.cadence??60,status: currentConnections === null ? "unknown" : "ok",
    at: report?.ts ?? null, latency: null, rate: null, samples: connectionSamples,
    value: currentConnections, values: connectionHistory, deviceHistory,
    devices: currentConnections !== null && Number.isSafeInteger(report?.devices) && report.devices >= 0 ? report.devices : null,
    history: connectionHealth
  });
  const month = new Date(now * 1000).toISOString().slice(0, 7);
  const freshTraffic = report && now - report.ts <= (report.freshFor??150) &&
    new Date(report.ts * 1000).toISOString().startsWith(month) &&
    Number.isSafeInteger(report.usedBytes??report.month_tx_bytes) && (report.usedBytes??report.month_tx_bytes) >= 0 &&
    Number.isSafeInteger(planGB) && planGB > 0;
  const traffic = freshTraffic ? {
    month, planGB, remainingGB: Math.round(Math.max(0, planGB - (report.usedBytes??report.month_tx_bytes) / 1e9))
  } : null;
  return { at: now, start, width,freshFor:report?.freshFor??150,cadence:report?.cadence??60,checks, lastReport: report?.ts ?? null,
    connections: currentConnections, traffic, load:hostLoad(report ?? {},report?.ts,now,report?.freshFor??150),
    events: [] };
}
