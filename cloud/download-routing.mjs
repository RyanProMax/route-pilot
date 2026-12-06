// Verified direct routes. Never broaden the .com exception to other hosts.
const suffix = 'duolingo.cn';
const exact = [
  'duolingo.com', 'www.duolingo.com', 'zh-cn.duolingo.com',
  'api.duolingo.com', 'api2.duolingo.com',
  'ios-api-2.duolingo.com', 'android-api.duolingo.com',
  'gs-loc-cn.apple.com',
];
const quicSni = 'tokyo-quic.routepilot.invalid';
const quicParams = { up: '20 Mbps', down: '80 Mbps', ports: '30000-40000', 'hop-interval': 30 };
const exactHosts = new Set(exact);
const futuSuffixes = new Set(['futunn.com', 'futu5.com']);
const directRules = [`DOMAIN-SUFFIX,${suffix},DIRECT`, ...exact.map(host => `DOMAIN,${host},DIRECT`)];
const sameRoute = line => {
  const [kind, domain] = line.split(',', 2).map(part => part.trim().toLowerCase());
  return (kind === 'domain-suffix' && domain === suffix) || (kind === 'domain' && exactHosts.has(domain));
};
function routedRules(rows, token) {
  const final = rows.find(line => line.trim().split(',')[0].toUpperCase() === token);
  if (!final) return null;
  const target = final.split(',')[1]?.trim();
  const proxy = target && !/^(DIRECT|REJECT(?:-.*)?|PASS|COMPATIBLE)$/i.test(target);
  const futuRules = proxy ? [...futuSuffixes].map(host => `DOMAIN-SUFFIX,${host},${target}`) : [];
  return [...directRules, ...futuRules, ...rows.filter(line => {
    if (sameRoute(line)) return false;
    const [kind, domain] = line.split(',', 2).map(part => part.trim().toLowerCase());
    return !(proxy && kind === 'domain-suffix' && futuSuffixes.has(domain));
  })];
}

function clash(content) {
  const profile = JSON.parse(content);
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return content;
  let changed = false;
  if (Array.isArray(profile.proxies)) {
    for (const proxy of profile.proxies) {
      if (!proxy || typeof proxy !== 'object' || proxy.type !== 'hysteria2' || proxy.sni !== quicSni) continue;
      for (const [key, value] of Object.entries(quicParams)) {
        if (proxy[key] === value) continue;
        proxy[key] = value;
        changed = true;
      }
    }
  }
  const rules = profile.rules;
  const validRules = Array.isArray(rules) && rules.length && rules.every(rule => typeof rule === 'string');
  const routed = validRules ? routedRules(rules, 'MATCH') : null;
  if (routed) {
    if (routed.length !== rules.length || routed.some((rule, i) => rule !== rules[i])) changed = true;
    profile.rules = routed;
    const dns = profile.dns;
    // Only extend an existing known domestic resolver policy; do not guess a resolver or touch other domains.
    const policy = dns?.['nameserver-policy'];
    const domestic = policy?.['+.cn'] ?? dns?.['direct-nameserver'];
    if (policy && typeof policy === 'object' && !Array.isArray(policy) &&
        ((Array.isArray(domestic) && domestic.length > 0 && domestic.every(x => typeof x === 'string')) ||
         (typeof domestic === 'string' && domestic))) {
      for (const host of ['+.'+suffix, ...exact]) {
        if (JSON.stringify(policy[host]) === JSON.stringify(domestic)) continue;
        policy[host] = domestic;
        changed = true;
      }
    }
  }
  if (!changed) return content;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  return JSON.stringify(profile, null, 2).replaceAll('\n', eol) + (content.endsWith('\n') ? eol : '');
}

function shadowrocket(content) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(eol);
  const headers = lines.map((line,i) => /^\s*\[rule\]\s*$/i.test(line) ? i : -1).filter(i => i >= 0);
  if (headers.length !== 1) return content;
  const start = headers[0] + 1;
  const next = lines.findIndex((line,i) => i >= start && /^\s*\[[^\]]+\]\s*$/.test(line));
  const end = next < 0 ? lines.length : next;
  const rules = lines.slice(start, end);
  const routed = routedRules(rules, 'FINAL');
  return routed ? [...lines.slice(0,start), ...routed, ...lines.slice(end)].join(eol) : content;
}

export function routeDownloads(fileName, content) {
  if (typeof content !== 'string') return content;
  try {
    if (fileName === 'clash.yaml') return clash(content);
    if (fileName === 'rules.conf') return shadowrocket(content);
  } catch {
    // Leave unknown profile formats untouched.
  }
  return content;
}
