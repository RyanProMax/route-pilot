export const quotaKey = metric => JSON.stringify([metric.product, metric.title, metric.window]);
const ratio = metric => metric && Number.isFinite(metric.used) && metric.used >= 0 &&
  Number.isFinite(metric.limit) && metric.limit > 0 ? metric.used / metric.limit : null;
export const urgent = metric => (ratio(metric) ?? -1) >= .8;

export function quotaSummary(metrics = []) {
  const measured = metrics.filter(metric => ratio(metric) !== null);
  return { top: measured.reduce((best, metric) =>
    !best || ratio(metric) > ratio(best) ? metric : best, null),
    warnings: measured.filter(urgent).length };
}

export function sortAccounts(accounts) {
  return accounts.map(account => ({...account, ...quotaSummary(account.snapshot?.metrics)}))
    .sort((a,b) => (ratio(b.top) ?? -1) - (ratio(a.top) ?? -1) || b.warnings - a.warnings ||
      a.name.localeCompare(b.name));
}

export function featuredQuotas(metrics, recent = [], now = Date.now()) {
  const high = new Map();
  for (const sample of recent) {
    if (!Number.isFinite(sample.at) || sample.at >= now || now - sample.at > 4 * 86400000) continue;
    for (const metric of sample.metrics ?? []) {
      const value = ratio(metric);
      if (value === null) continue;
      const key = quotaKey(metric);
      high.set(key, Math.max(high.get(key) ?? 0, value));
    }
  }
  const score = metric => high.get(quotaKey(metric)) ?? ratio(metric) ?? 0;
  const sorted = metrics.filter(metric => urgent(metric) || score(metric) > 0)
    .sort((a,b) => Number(urgent(b)) - Number(urgent(a)) ||
      (urgent(a) && urgent(b) ? ratio(b) - ratio(a) : score(b) - score(a)));
  return sorted.slice(0, Math.max(4, sorted.filter(urgent).length));
}
