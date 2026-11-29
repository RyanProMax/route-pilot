export type State = 'ok' | 'degraded' | 'down' | 'unknown';
export type Key = 'heartbeat' | 'service' | 'egress' | 'edge4' | 'edge6' | 'link' | 'connections' | 'quality-speed' | 'quality-delay' | 'quality-stability';
export const ranges = ['24h', '7d', '30d'] as const;
export type Range = typeof ranges[number];
export type Instance = { id: string; name: string; country?: string };
type PingCounts = { sent: number; received: number };
export type Item = {
  id: Key; status: State; at: number | null; latency: number | null; rate: number | null;
  freshFor?: number; intervals?: ({ meanLatency: number | null; connectRate?: number | null; replyRate: number | null; ipv6ReplyRate?: number | null; ping?: PingCounts } | null)[]; history: State[]; value?: string | null; values?: (string | null)[];
  devices?: number | null; deviceHistory?: (number | null)[];
};
export type Summary = {
  load?: import('./load').HostLoad | null;
  at: number; start: number; width: number; freshFor?: number; lastReport: number | null;
  traffic?: { month: string; remainingGB: number; planGB: number } | null;
  checks: Item[]; events: { id: Key; status: State; at: number }[];
};
export type StatusBundle = { instanceId: string; windows: Record<Range, Summary> };
export type InitialData = {
  instances: Instance[]; bundle: StatusBundle | null; instanceError: boolean;
  error: boolean; completedAt: number;
};

async function readJSON(path: string, signal?: AbortSignal, onServerError?: (signal: AbortSignal) => Promise<unknown>) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 15_000);
  try {
    const response = await fetch(path, { signal: controller.signal });
    if (response.status >= 500 && onServerError && !controller.signal.aborted) return await onServerError(controller.signal);
    if (!response.ok) throw Error('Status unavailable');
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export async function readInstances(signal?: AbortSignal): Promise<Instance[]> {
  const entries: Instance[] = await readJSON('/instances.json', signal);
  if (!validInstances(entries)) throw Error('Invalid instances');
  if (!signal?.aborted) saveSnapshot('instances', entries);
  return entries;
}

function validInstances(entries: Instance[]) {
  return !(!Array.isArray(entries) || !entries.length || entries.some(instance =>
    !instance || !/^[a-z][a-z0-9-]{0,39}$/.test(instance.id) || typeof instance.name !== 'string' || !instance.name ||
    (instance.country !== undefined && !/^[A-Z]{2}$/.test(instance.country))
  ) || new Set(entries.map(instance => instance.id)).size !== entries.length);
}

export async function readStatus(instanceId: string, signal?: AbortSignal): Promise<StatusBundle> {
  const prefix = '/status/' + instanceId + '/';
  const qualityRead = instanceId === 'tokyo' ? readQuality(signal) : Promise.resolve(null);
  const next: StatusBundle = await readJSON(prefix + 'all.json', signal, async fallbackSignal => {
    const entries = await Promise.all(ranges.map(async range => {
      const summary = await readJSON(prefix + range + '.json', fallbackSignal);
      if (summary?.instanceId !== instanceId) throw Error('Invalid status');
      return [range, summary];
    }));
    return {instanceId, windows: Object.fromEntries(entries)};
  });
  if (!validStatus(next, instanceId)) throw Error('Invalid status');
  const quality = await qualityRead;
  if (quality) for (const range of ranges) {
    const to = next.windows[range], from = quality?.windows?.[range];
    if (!to.checks.some(item => item.id.startsWith('quality-'))) {
      for (const id of ['quality-speed','quality-delay','quality-stability'] as const) {
        const item = from?.checks.find(check => check?.id === id);
        if (!item || !Array.isArray(item.history) || !Array.isArray(item.values)) continue;
        const offset = from && from.width === to.width ? (to.start - from.start) / to.width : NaN;
        const index = (i:number) => i + offset;
        const aligned = !!item && Number.isInteger(offset) && Math.abs(offset)<72;
        const history = Array.from({length:72}, (_,i) => aligned && to.start+i*to.width<=to.at ? item.history[index(i)] ?? 'unknown' : 'unknown');
        const values = Array.from({length:72}, (_,i) => aligned && to.start+i*to.width<=to.at ? item.values?.[index(i)] ?? null : null);
        const sample = aligned && item.at !== null && item.at <= to.at ? item : null;
        to.checks.push({id, at:sample?.at??null,status:sample?.status??'unknown',value:sample?.value??null,latency:null,rate:null,history,values});
      }
    }
  }
  const previous = cachedStatus(instanceId);
  if (previous && previous.windows['24h'].at > next.windows['24h'].at) return previous;
  if (!signal?.aborted) saveSnapshot('status:' + instanceId, next);
  return next;
}

async function readQuality(signal?: AbortSignal): Promise<Pick<StatusBundle,'windows'> | null> {
  const cancel = new AbortController();
  const abort = () => cancel.abort();
  const timer = setTimeout(abort, 2200);
  signal?.addEventListener('abort', abort, { once:true });
  if (signal?.aborted) abort();
  try {
    const data = await readJSON('/quality/tokyo.json', cancel.signal);
    if (!data?.windows || !ranges.every(r=>Array.isArray(data.windows[r]?.checks))) return null;
    return data;
  } catch { return null; }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}

const states = ['ok', 'degraded', 'down', 'unknown'];
const widths: Record<Range, number> = { '24h': 1200, '7d': 8400, '30d': 36000 };
const keys: Key[] = ['heartbeat', 'service', 'egress', 'edge4', 'edge6', 'link', 'connections', 'quality-speed', 'quality-delay', 'quality-stability'];
const timestamp = (value: number) => Number.isFinite(value) && value >= 0 && value <= Date.now() / 1000 + 300;
const nullableNumber = (value: number | null) => value === null || Number.isFinite(value);
function validPing(counts?: PingCounts) {
  return counts === undefined || !!counts && Number.isSafeInteger(counts.sent) && counts.sent > 0 &&
    Number.isSafeInteger(counts.received) && counts.received >= 0 && counts.received <= counts.sent;
}
function validStatus(next: StatusBundle, instanceId: string) {
  return !!next && next.instanceId === instanceId && ranges.every(key => {
    const summary = next.windows?.[key];
    return summary && timestamp(summary.at) && timestamp(summary.start) && summary.width === widths[key] &&
      summary.start <= summary.at && summary.at <= summary.start + summary.width * 72 &&
      (summary.lastReport === null || timestamp(summary.lastReport)) &&
      (!summary.load || ['cpu', 'memory', 'disk', 'load1'].every(key => nullableNumber(summary.load![key as keyof NonNullable<Summary['load']>]))) &&
      Array.isArray(summary.checks) && summary.checks.length <= keys.length && summary.checks.every(item =>
        item && keys.includes(item.id) && states.includes(item.status) && (item.at === null || timestamp(item.at)) &&
        nullableNumber(item.latency) && nullableNumber(item.rate) &&
        (!item.intervals || Array.isArray(item.intervals) && item.intervals.length <= 72 &&
          item.intervals.every(interval => interval === null ||
            interval && validPing(interval.ping) && nullableNumber(interval.meanLatency) && [interval.connectRate, interval.replyRate, interval.ipv6ReplyRate].every(
              rate => rate == null || Number.isFinite(rate) && rate >= 0 && rate <= 100))) &&
        Array.isArray(item.history) && item.history.length <= 72 && item.history.every(state => states.includes(state)) &&
        (!item.values || Array.isArray(item.values) && item.values.every(value => value === null || typeof value === 'string')) &&
        (!item.deviceHistory || Array.isArray(item.deviceHistory) && item.deviceHistory.every(nullableNumber))) &&
      Array.isArray(summary.events) && summary.events.every(event =>
        event && keys.includes(event.id) && states.includes(event.status) && timestamp(event.at));
  });
}

const SNAPSHOT_TTL = 24 * 60 * 60 * 1000;
const PREFIX = 'routepilot:public:v1:';
function saveSnapshot(key: string, value: unknown) {
  try { sessionStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: Date.now(), value })); } catch { /* Storage is optional. */ }
}
function loadSnapshot(key: string): unknown {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const { savedAt, value } = JSON.parse(raw);
    if (!Number.isFinite(savedAt) || savedAt > Date.now() || Date.now() - savedAt > SNAPSHOT_TTL) {
      sessionStorage.removeItem(PREFIX + key); return null;
    }
    return value;
  } catch { return null; }
}
export function cachedStatus(instanceId: string): StatusBundle | null {
  const cached = loadSnapshot('status:' + instanceId) as StatusBundle;
  try { return validStatus(cached, instanceId) && Date.now() - cached.windows['24h'].at * 1000 <= SNAPSHOT_TTL ? cached : null; } catch { return null; }
}

export function cachedInitialData(): InitialData | null {
  const cachedInstances = loadSnapshot('instances') as Instance[];
  if (validInstances(cachedInstances)) {
    const cached = cachedStatus(cachedInstances[0].id);
    if (cached) return { instances: cachedInstances, bundle: cached, instanceError: false, error: false, completedAt: 0 };
  }
  return null;
}

export async function readInitialData(signal?: AbortSignal): Promise<InitialData> {
  const cached = cachedInitialData();
  if (cached) return cached;
  let instances: Instance[] = [];
  let bundle: StatusBundle | null = null;
  let instanceError = false, error = false;
  try { instances = await readInstances(signal); } catch { instanceError = true; }
  if (instances.length) {
    try { bundle = await readStatus(instances[0].id, signal); } catch { error = true; }
  }
  return { instances, bundle, instanceError, error, completedAt: Date.now() };
}
