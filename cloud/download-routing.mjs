// Verified direct routes. Never broaden the duolingo.com exception to other hosts.
const directSuffixes = [
  'duolingo.cn',
  'baidustatic.com',
  'mmstat.com',
  'tanx.com',
  'effirst.com',
  'cmpassport.com',
  'getui.com',
  'miaozhen.com',
  'shujupie.com',
  'fengkongcloud.com',
  'snssdk.com',
  'amemv.com',
];
const exact = [
  'duolingo.com', 'www.duolingo.com', 'zh-cn.duolingo.com',
  'api.duolingo.com', 'api2.duolingo.com',
  'ios-api-2.duolingo.com', 'android-api.duolingo.com',
  'gs-loc-cn.apple.com',
];
const futuSuffixList = [
  'futunn.com', 'futu5.com', 'futuhk.com', 'futuhk1.com', 'futuhk2.com', 'futuhongkong.com',
  'futufin.com', 'futustatic.com', 'futuholdings.com', 'futusg.com', 'futuau.com', 'futuca.com',
  'futujp.com', 'futumy.com', 'futuopen.com', 'futuimg.com', 'futucdn.com', 'futu.cn', 'futu.hk',
  'futu.com', 'futu.link', 'futu0.com', 'futu1.com', 'futu2.com', 'futu3.com', 'futu4.com',
  'futu6.com', 'futu7.com', 'futu8.com', 'futu9.com', 'futuhn.com', 'futuinc.com', 'futuniuniu.com',
  'futubull.cn', 'futuchain.com', 'futuesop.com', 'ftesop.com', 'futuhkapp.com', 'fututrade.com',
  'fututrustee.com', 'futuoa.com', 'futubos.com', 'futuie.com', 'futuhainan.com', 'ftnn.com',
  'moomoo.com', 'moomooimg.com', 'moomooapp.com', 'moomoocn.com', 'moomoo.com.hk',
  'moomoobull.com', 'moomooequity.com', 'moomootrustee.com', 'moomoo.sg', 'moomoo.us',
  'moomoo.jp', 'moomoo.com.au', 'moomoo.ca', 'moomoo.my',
];
const futuExactList = ['collect.us.moomoocrypto.com'];
const futuRejectDomains = [
  'conncn.webtcp.futunn.com', 'conncn.platform.futunn.com',
  'qquote.futunn.com', 'cdnquote.futunn.com',
  'openquotenew-1251001049.cos.ap-guangzhou.myqcloud.com',
  'report.futunn.com', 'www.futuhainan.com', 'futu.cn', 'www.futu.cn',
];
const futuCnRejectCidrs = [
  '1.14.242.0/23', '1.15.158.0/24', '14.152.91.0/24', '42.193.128.0/24', '42.194.152.0/24',
  '42.194.153.46/32', '43.142.232.0/24', '43.145.30.0/24', '43.145.32.151/32', '49.234.241.0/24',
  '81.71.250.219/32', '101.33.192.94/32', '106.55.66.0/23', '106.55.175.86/32', '106.55.219.21/32',
  '111.230.119.0/24', '111.230.214.0/24', '114.132.29.193/32', '119.29.48.0/23', '119.91.244.0/23',
  '119.147.110.0/24', '121.5.97.0/24', '122.188.44.139/32', '124.95.136.140/32', '159.75.57.7/32',
  '159.75.57.118/32', '162.14.10.0/24', '175.178.207.0/24', '183.60.225.0/24', '193.112.84.0/24',
  '193.112.225.66/32', '193.112.234.0/24', '193.112.239.142/32',
];
const futuOverseasCidrs = [
  '119.28.37.0/24', '119.28.38.0/24', '43.162.186.0/24', '43.162.187.0/24', '43.162.190.0/24', '43.153.233.0/24',
  '124.156.233.0/24', '43.153.191.0/24', '101.32.198.0/24', '47.243.118.180/32', '47.243.107.98/32',
  '8.218.30.161/32', '18.166.204.203/32', '18.162.38.24/32', '18.163.254.94/32', '47.57.180.81/32',
  '34.226.76.162/32', '54.172.233.156/32', '43.152.182.46/32', '119.28.218.0/23', '38.65.217.0/24',
  '43.130.30.0/24', '43.130.170.0/24', '43.132.105.206/32', '43.132.107.0/24', '43.135.64.0/24', '43.135.82.0/24',
  '43.160.156.0/24', '49.51.78.0/23', '119.28.141.0/24', '119.28.183.0/24', '124.156.124.0/24',
  '124.156.234.0/24', '129.226.79.0/24', '129.226.111.0/24', '170.106.48.0/23', '170.106.62.0/24',
  '43.134.158.106/32', '43.132.138.0/24', '119.28.201.30/32', '49.51.77.113/32', '43.153.234.0/24',
  '43.153.249.33/32', '43.163.17.229/32', '170.106.201.0/24', '43.132.106.6/32', '43.132.106.8/32',
  '124.156.236.0/24', '43.153.165.37/32',
];
const futuProcessList = ['Futu_OpenD', 'Futubull', 'FutuNiuniu', 'FTNN', 'moomoo'];
const clashRejectRules = ['AND,((NETWORK,UDP),(DST-PORT,7844)),REJECT'];
const extraProxySuffixList = [
  'cursor.sh', 'cursor.com', 'cursorvm.com',
  'oaistatic.com', 'oaiusercontent.com', 'x.ai', 'perplexity.ai',
  't3.codes', 't3coderelay.com', 'openrouter.ai', 'huggingface.co', 'ghcr.io',
  'okx.com', 'bybit.com', 'coinbase.com', 'kraken.com', 'bitget.com',
  'interactivebrokers.com', 'ibkr.com', 'tradingview.com', 'wise.com', 'stripe.com',
];
const appleShadowedProxy = new Set([
  'domain-suffix,aaplimg.com',
  'domain-suffix,apple.co',
  'domain-suffix,apple.com',
  'domain-suffix,apple-cloudkit.com',
  'domain-suffix,appstore.com',
  'domain-suffix,cdn-apple.com',
  'domain-suffix,icloud.com',
  'domain-suffix,icloud-content.com',
  'domain-suffix,me.com',
  'domain-suffix,mzstatic.com',
  'domain,www-cdn.icloud.com.akadns.net',
]);
const privateCidrs = new Set([
  'ip-cidr,127.0.0.0/8',
  'ip-cidr,10.0.0.0/8',
  'ip-cidr,172.16.0.0/12',
  'ip-cidr,192.168.0.0/16',
  'ip-cidr,169.254.0.0/16',
  'ip-cidr6,::1/128',
  'ip-cidr6,fc00::/7',
  'ip-cidr6,fe80::/10',
]);
const quicSni = 'tokyo-quic.routepilot.invalid';
const quicParams = { up: '30 Mbps', down: '100 Mbps', ports: '30000-40000', 'hop-interval': 90 };
const fallbackParams = { interval: 60, timeout: 3000, 'max-failed-times': 3, lazy: false };
const clashSniffer = {
  enable: true,
  'force-dns-mapping': true,
  'parse-pure-ip': true,
  'override-destination': false,
  sniff: {
    HTTP: { ports: [80, '8080-8880'] },
    TLS: { ports: [443, 8443] },
    QUIC: { ports: [443, 8443] },
  },
  'skip-domain': ['Mijia Cloud', '+.push.apple.com'],
};
const oldDomesticDns = ['https://dns.alidns.com/dns-query', 'https://doh.pub/dns-query'];
const fastDomesticDns = ['https://223.5.5.5/dns-query', 'https://1.12.12.12/dns-query'];
const foreignDnsDefault = ['https://1.1.1.1/dns-query', 'https://8.8.8.8/dns-query'];
const fakeIpFilterExtras = [
  '*.lan', '*.local', 'localhost',
  '+.qq.com', '+.qpic.cn', '+.qlogo.cn', '+.weixin.com', '+.wechat.com',
  'time.*.com', 'ntp.*.com', '+.ntp.org.cn',
  '+.msftconnecttest.com', '+.msftncsi.com', 'captive.apple.com',
  '+.push.apple.com', '+.stun.*.*', '+.stun.*.*.*',
];

const directSuffixSet = new Set(directSuffixes);
const exactHosts = new Set(exact);
const futuSuffixes = new Set(futuSuffixList);
const futuExactSet = new Set(futuExactList);
const futuRejectDomainSet = new Set(futuRejectDomains);
const futuCnRejectCidrSet = new Set(futuCnRejectCidrs);
const futuOverseasCidrSet = new Set(futuOverseasCidrs);
const extraProxySuffixes = new Set(extraProxySuffixList);
const futuProcessesLower = new Set(futuProcessList.map(p => p.toLowerCase()));
const clashRejectRuleSet = new Set(clashRejectRules.map(r => r.toLowerCase()));
const directRules = [
  ...directSuffixes.map(host => `DOMAIN-SUFFIX,${host},DIRECT`),
  ...exact.map(host => `DOMAIN,${host},DIRECT`),
];

const parseRule = line => {
  const parts = line.split(',').map(p => p.trim());
  const kind = (parts[0] ?? '').toLowerCase();
  const value = (parts[1] ?? '').toLowerCase();
  const action = (parts[2] ?? '').trim();
  return { parts, kind, value, action, key: `${kind},${value}` };
};

const isDirectOrBuiltin = target => /^(DIRECT|REJECT(?:-.*)?|PASS|COMPATIBLE)$/i.test(target);

function routedRules(rows, token, { includeProcess = false } = {}) {
  const final = rows.find(line => line.trim().split(',')[0].toUpperCase() === token);
  if (!final) return null;
  const target = final.split(',')[1]?.trim();
  const proxy = Boolean(target && !isDirectOrBuiltin(target));

  const normalizedRows = rows.map(line =>
    /^geoip\s*,\s*cn\s*,\s*direct\s*,\s*no-resolve$/i.test(line.trim()) ? 'GEOIP,CN,DIRECT' : line
  );

  const directAppleKeys = new Set();
  for (const line of normalizedRows) {
    const { key, action } = parseRule(line);
    if (appleShadowedProxy.has(key) && action.toUpperCase() === 'DIRECT') {
      directAppleKeys.add(key);
    }
  }

  const filtered = normalizedRows.filter(line => {
    const { kind, value, action, key } = parseRule(line);
    if ((kind === 'domain-suffix' && directSuffixSet.has(value)) || (kind === 'domain' && exactHosts.has(value))) {
      return false;
    }
    if (!proxy) return true;
    if (kind === 'domain' && (futuRejectDomainSet.has(value) || futuExactSet.has(value))) return false;
    if (kind === 'domain-suffix' && (futuSuffixes.has(value) || extraProxySuffixes.has(value))) return false;
    if (kind === 'ip-cidr' && (futuCnRejectCidrSet.has(value) || futuOverseasCidrSet.has(value))) return false;
    if (includeProcess && kind === 'process-name' && futuProcessesLower.has(value)) return false;
    if (includeProcess && clashRejectRuleSet.has(line.trim().toLowerCase())) return false;
    if (appleShadowedProxy.has(key) && directAppleKeys.has(key) && !isDirectOrBuiltin(action)) return false;
    return true;
  });

  const clashReject = includeProcess && proxy ? clashRejectRules : [];
  const futuRejectDomainRules = proxy ? futuRejectDomains.map(host => `DOMAIN,${host},REJECT`) : [];
  const futuDomainRules = proxy
    ? [...futuSuffixList.map(host => `DOMAIN-SUFFIX,${host},${target}`), ...futuExactList.map(host => `DOMAIN,${host},${target}`)]
    : [];
  const futuCidrRules = proxy
    ? [
        ...futuCnRejectCidrs.map(cidr => `IP-CIDR,${cidr},REJECT,no-resolve`),
        ...futuOverseasCidrs.map(cidr => `IP-CIDR,${cidr},${target},no-resolve`),
      ]
    : [];
  const extraProxyRules = proxy ? extraProxySuffixList.map(host => `DOMAIN-SUFFIX,${host},${target}`) : [];
  const processRules = includeProcess && proxy ? futuProcessList.map(proc => `PROCESS-NAME,${proc},${target}`) : [];

  let lastPrivateIdx = -1;
  if (processRules.length) {
    for (let i = 0; i < filtered.length; i++) {
      if (privateCidrs.has(parseRule(filtered[i]).key)) lastPrivateIdx = i;
    }
  }

  let body;
  if (processRules.length && lastPrivateIdx >= 0) {
    body = [
      ...directRules,
      ...clashReject,
      ...futuRejectDomainRules,
      ...futuDomainRules,
      ...futuCidrRules,
      ...extraProxyRules,
      ...filtered.slice(0, lastPrivateIdx + 1),
      ...processRules,
      ...filtered.slice(lastPrivateIdx + 1),
    ];
  } else {
    body = [
      ...directRules,
      ...clashReject,
      ...futuRejectDomainRules,
      ...futuDomainRules,
      ...futuCidrRules,
      ...processRules,
      ...extraProxyRules,
      ...filtered,
    ];
  }

  const seen = new Set();
  const deduped = [];
  for (const line of body) {
    const trimmed = line.trim();
    if (!trimmed) {
      deduped.push(line);
      continue;
    }
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    deduped.push(line);
  }
  return { rules: deduped, proxy, target };
}

function buildDnsPolicies(compiledRules, domestic, foreign) {
  const policy = {};
  const providers = {};
  let previous = null;
  for (const rule of compiledRules) {
    const parts = rule.split(',').map(p => p.trim());
    const kind = parts[0];
    if (kind === 'RULE-SET' && parts[1]) {
      policy['rule-set:' + parts[1]] = [...domestic];
      previous = null;
    } else if ((kind === 'DOMAIN' || kind === 'DOMAIN-SUFFIX' || kind === 'DOMAIN-KEYWORD') && parts.length >= 3) {
      const direct = parts[2].toUpperCase() === 'DIRECT';
      if (!previous || previous.direct !== direct) {
        const name = 'routepilot-dns-' + Object.keys(providers).length;
        providers[name] = { type: 'inline', behavior: 'classical', payload: [] };
        policy['rule-set:' + name] = direct ? [...domestic] : [...foreign];
        previous = { direct, name };
      }
      providers[previous.name].payload.push(`${parts[0]},${parts[1]}`);
    }
  }
  return { policy, providers };
}

const isValidResolverList = value =>
  (Array.isArray(value) && value.length > 0 && value.every(x => typeof x === 'string')) ||
  (typeof value === 'string' && value.length > 0);

function clash(content) {
  const profile = JSON.parse(content);
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return content;
  let changed = false;

  const tokyoQuicNames = new Set();
  if (Array.isArray(profile.proxies)) {
    for (const proxy of profile.proxies) {
      if (!proxy || typeof proxy !== 'object' || proxy.type !== 'hysteria2' || proxy.sni !== quicSni) continue;
      if (typeof proxy.name === 'string') tokyoQuicNames.add(proxy.name);
      for (const [key, value] of Object.entries(quicParams)) {
        if (proxy[key] === value) continue;
        proxy[key] = value;
        changed = true;
      }
    }
  }

  if (Array.isArray(profile['proxy-groups']) && tokyoQuicNames.size > 0) {
    for (const group of profile['proxy-groups']) {
      if (!group || typeof group !== 'object' || group.type !== 'fallback' || !Array.isArray(group.proxies)) continue;
      if (!group.proxies.some(name => tokyoQuicNames.has(name))) continue;
      for (const [key, value] of Object.entries(fallbackParams)) {
        if (group[key] === value) continue;
        group[key] = value;
        changed = true;
      }
    }
  }

  const ruleProviders = profile['rule-providers'];
  const hasProviderObj = ruleProviders && typeof ruleProviders === 'object' && !Array.isArray(ruleProviders);
  const hasRoutePilotProviders = Boolean(
    hasProviderObj &&
      ('routepilot-cn' in ruleProviders || Object.keys(ruleProviders).some(key => key.startsWith('routepilot-dns-')))
  );
  const hasRoutePilotCore = tokyoQuicNames.size > 0 || hasRoutePilotProviders;

  if (hasRoutePilotCore) {
    for (const [key, value] of [
      ['unified-delay', true],
      ['tcp-concurrent', true],
      ['keep-alive-idle', 15],
      ['keep-alive-interval', 15],
    ]) {
      if (profile[key] !== value) {
        profile[key] = value;
        changed = true;
      }
    }
    if (JSON.stringify(profile.sniffer) !== JSON.stringify(clashSniffer)) {
      profile.sniffer = structuredClone(clashSniffer);
      changed = true;
    }
    if (profile.tun && typeof profile.tun === 'object' && !Array.isArray(profile.tun) && profile.tun.stack === 'gvisor') {
      profile.tun.stack = 'mixed';
      changed = true;
    }
  }

  const rules = profile.rules;
  const validRules = Array.isArray(rules) && rules.length && rules.every(rule => typeof rule === 'string');
  const routed = validRules ? routedRules(rules, 'MATCH', { includeProcess: true }) : null;
  if (routed) {
    if (routed.rules.length !== rules.length || routed.rules.some((rule, i) => rule !== rules[i])) changed = true;
    profile.rules = routed.rules;

    const dns = profile.dns;
    if (dns && typeof dns === 'object' && !Array.isArray(dns)) {
      if (JSON.stringify(dns['direct-nameserver']) === JSON.stringify(oldDomesticDns)) {
        dns['direct-nameserver'] = [...fastDomesticDns];
        changed = true;
      }
      if (JSON.stringify(dns['proxy-server-nameserver']) === JSON.stringify(oldDomesticDns)) {
        dns['proxy-server-nameserver'] = [...fastDomesticDns];
        changed = true;
      }
      if (Array.isArray(dns['fake-ip-filter']) && hasProviderObj && 'routepilot-cn' in ruleProviders) {
        const mergedFilter = [...new Set([...dns['fake-ip-filter'], ...fakeIpFilterExtras])];
        if (JSON.stringify(mergedFilter) !== JSON.stringify(dns['fake-ip-filter'])) {
          dns['fake-ip-filter'] = mergedFilter;
          changed = true;
        }
      }

      const policy = dns['nameserver-policy'];
      const domesticCandidate = dns['direct-nameserver'] ?? policy?.['+.cn'];
      if (hasRoutePilotProviders) {
        const domestic = isValidResolverList(domesticCandidate)
          ? (Array.isArray(domesticCandidate) ? domesticCandidate : [domesticCandidate])
          : [...fastDomesticDns];
        const foreign = isValidResolverList(dns.nameserver)
          ? (Array.isArray(dns.nameserver) ? dns.nameserver : [dns.nameserver])
          : [...foreignDnsDefault];
        const { policy: nextPolicy, providers: nextDnsProviders } = buildDnsPolicies(routed.rules, domestic, foreign);
        const keptProviders = {};
        for (const [k, v] of Object.entries(ruleProviders)) {
          if (!k.startsWith('routepilot-dns-')) keptProviders[k] = v;
        }
        const nextRuleProviders = { ...keptProviders, ...nextDnsProviders };
        if (JSON.stringify(ruleProviders) !== JSON.stringify(nextRuleProviders)) {
          profile['rule-providers'] = nextRuleProviders;
          changed = true;
        }
        if (JSON.stringify(policy) !== JSON.stringify(nextPolicy)) {
          dns['nameserver-policy'] = nextPolicy;
          changed = true;
        }
      } else if (policy && typeof policy === 'object' && !Array.isArray(policy)) {
        // Legacy profile without routepilot-dns-* inline providers: extend existing domestic/foreign entries cleanly.
        const domestic = policy?.['+.cn'] ?? dns?.['direct-nameserver'];
        if (isValidResolverList(domestic)) {
          for (const host of [...directSuffixes.map(s => '+.' + s), ...exact]) {
            if (JSON.stringify(policy[host]) === JSON.stringify(domestic)) continue;
            policy[host] = Array.isArray(domestic) ? [...domestic] : domestic;
            changed = true;
          }
        }
        if (routed.proxy && isValidResolverList(dns.nameserver)) {
          for (const host of [...futuSuffixList, ...extraProxySuffixList].map(s => '+.' + s)) {
            if (JSON.stringify(policy[host]) === JSON.stringify(dns.nameserver)) continue;
            policy[host] = Array.isArray(dns.nameserver) ? [...dns.nameserver] : dns.nameserver;
            changed = true;
          }
        }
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
  const headers = lines.map((line, i) => (/^\s*\[rule\]\s*$/i.test(line) ? i : -1)).filter(i => i >= 0);
  if (headers.length !== 1) return content;
  const start = headers[0] + 1;
  const next = lines.findIndex((line, i) => i >= start && /^\s*\[[^\]]+\]\s*$/.test(line));
  const end = next < 0 ? lines.length : next;
  const rules = lines.slice(start, end);
  const routed = routedRules(rules, 'FINAL', { includeProcess: false });
  return routed ? [...lines.slice(0, start), ...routed.rules, ...lines.slice(end)].join(eol) : content;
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
