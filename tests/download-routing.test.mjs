import assert from 'node:assert/strict';
import test from 'node:test';
import { routeDownloads } from '../cloud/download-routing.mjs';

const expectedDirect = [
  'DOMAIN-SUFFIX,duolingo.cn,DIRECT',
  'DOMAIN-SUFFIX,baidustatic.com,DIRECT',
  'DOMAIN-SUFFIX,mmstat.com,DIRECT',
  'DOMAIN-SUFFIX,tanx.com,DIRECT',
  'DOMAIN-SUFFIX,effirst.com,DIRECT',
  'DOMAIN-SUFFIX,cmpassport.com,DIRECT',
  'DOMAIN-SUFFIX,getui.com,DIRECT',
  'DOMAIN-SUFFIX,miaozhen.com,DIRECT',
  'DOMAIN-SUFFIX,shujupie.com,DIRECT',
  'DOMAIN-SUFFIX,fengkongcloud.com,DIRECT',
  'DOMAIN-SUFFIX,snssdk.com,DIRECT',
  'DOMAIN-SUFFIX,amemv.com,DIRECT',
  'DOMAIN,duolingo.com,DIRECT',
  'DOMAIN,www.duolingo.com,DIRECT',
  'DOMAIN,zh-cn.duolingo.com,DIRECT',
  'DOMAIN,api.duolingo.com,DIRECT',
  'DOMAIN,api2.duolingo.com,DIRECT',
  'DOMAIN,ios-api-2.duolingo.com,DIRECT',
  'DOMAIN,android-api.duolingo.com,DIRECT',
  'DOMAIN,gs-loc-cn.apple.com,DIRECT',
];

const futuDomains = [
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
const futuExact = ['collect.us.moomoocrypto.com'];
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
const futuProcesses = ['Futu_OpenD', 'Futubull', 'FutuNiuniu', 'FTNN', 'moomoo'];
const clashReject = ['AND,((NETWORK,UDP),(DST-PORT,7844)),REJECT'];
const extraProxyDomains = [
  'cursor.sh', 'cursor.com', 'cursorvm.com',
  'oaistatic.com', 'oaiusercontent.com', 'x.ai', 'perplexity.ai',
  't3.codes', 't3coderelay.com', 'openrouter.ai', 'huggingface.co', 'ghcr.io',
  'okx.com', 'bybit.com', 'coinbase.com', 'kraken.com', 'bitget.com',
  'interactivebrokers.com', 'ibkr.com', 'tradingview.com', 'wise.com', 'stripe.com',
];

const futuReject = () => futuRejectDomains.map(d => `DOMAIN,${d},REJECT`);
const futu = target => [
  ...futuDomains.map(d => `DOMAIN-SUFFIX,${d},${target}`),
  ...futuExact.map(d => `DOMAIN,${d},${target}`),
];
const futuCidrs = target => [
  ...futuCnRejectCidrs.map(c => `IP-CIDR,${c},REJECT,no-resolve`),
  ...futuOverseasCidrs.map(c => `IP-CIDR,${c},${target},no-resolve`),
];
const proc = target => futuProcesses.map(p => `PROCESS-NAME,${p},${target}`);
const extraProxy = target => extraProxyDomains.map(d => `DOMAIN-SUFFIX,${d},${target}`);

test('download preserves existing credentials and non-overridden routing on legacy profile, even when a broader provider comes first', () => {
  const untouched = [
    'RULE-SET,global,Tokyo',
    'DOMAIN-SUFFIX,duolingo.com,Tokyo',
    'DOMAIN,invite.duolingo.com,Tokyo',
    'GEOIP,CN,DIRECT',
    'MATCH,Tokyo',
  ];
  const input = {
    dns: { 'nameserver-policy': { '+.cn': ['domestic'], 'other.example': ['old'] } },
    proxies: [{ uuid: 'dummy-id' }],
    rules: [
      untouched[0],
      'DOMAIN-SUFFIX,duolingo.cn,Tokyo',
      untouched[1],
      'DOMAIN,API2.DUOLINGO.COM,Tokyo',
      'DOMAIN-SUFFIX,FUTUNN.COM,DIRECT',
      ...untouched.slice(2),
    ],
  };
  const out = routeDownloads('clash.yaml', JSON.stringify(input) + '\n');
  const migrated = JSON.parse(out);
  assert.deepEqual(migrated.rules, [
    ...expectedDirect,
    ...clashReject,
    ...futuReject(),
    ...futu('Tokyo'),
    ...futuCidrs('Tokyo'),
    ...proc('Tokyo'),
    ...extraProxy('Tokyo'),
    ...untouched,
  ]);
  assert.equal(migrated.dns['nameserver-policy']['+.duolingo.com'], undefined);
  assert.deepEqual(migrated.dns['nameserver-policy']['api2.duolingo.com'], ['domestic']);
  assert.deepEqual(migrated.dns['nameserver-policy']['other.example'], ['old']);
  assert.deepEqual(migrated.proxies, input.proxies);
  assert.equal(routeDownloads('clash.yaml', out), out);
});

test('Shadowrocket only touches the rule section, omits PROCESS-NAME, normalizes GEOIP CN, and preserves CRLF', () => {
  const lines = [
    '[General]',
    'ipv6 = true',
    '[Rule]',
    'GEOIP,CN,DIRECT,no-resolve',
    'DOMAIN-SUFFIX,duolingo.cn,PROXY',
    'DOMAIN-SUFFIX,duolingo.com,PROXY',
    'DOMAIN-SUFFIX,futu5.com,DIRECT',
    'FINAL,RoutePilot',
    '[Host]',
    'x = 1.2.3.4',
    '',
  ];
  const out = routeDownloads('rules.conf', lines.join('\r\n'));
  assert.deepEqual(out.split('\r\n'), [
    ...lines.slice(0, 3),
    ...expectedDirect,
    ...futuReject(),
    ...futu('RoutePilot'),
    ...futuCidrs('RoutePilot'),
    ...extraProxy('RoutePilot'),
    'GEOIP,CN,DIRECT',
    lines[5],
    ...lines.slice(7),
  ]);
  assert.ok(!out.includes('PROCESS-NAME,'));
  assert.ok(!out.includes('AND,'));
  assert.ok(!out.includes('GEOIP,CN,DIRECT,no-resolve'));
  assert.ok(out.indexOf('DOMAIN,conncn.webtcp.futunn.com,REJECT') < out.indexOf('DOMAIN-SUFFIX,futunn.com,RoutePilot'));
  assert.ok(out.indexOf('IP-CIDR,106.55.66.0/23,REJECT,no-resolve') < out.indexOf('GEOIP,CN,DIRECT'));
  assert.ok(out.indexOf('IP-CIDR,119.28.37.0/24,RoutePilot,no-resolve') < out.indexOf('GEOIP,CN,DIRECT'));
  assert.equal(routeDownloads('rules.conf', out), out);
});

test('returns raw files for unknown formats, non-rules text and node lists', () => {
  for (const [path, input] of [
    ['clash.yaml', 'rules: [MATCH,Proxy]'],
    ['clash.yaml', '{}'],
    ['rules.conf', '[Rule]\n# invalid'],
    ['shadowrocket.txt', 'mock-bare-subscription'],
    ['other', 'unchanged'],
  ]) {
    assert.equal(routeDownloads(path, input), input);
  }
});

test('does not change Futu when the profile has no proxy fallback, and never adds IP rules', () => {
  const ipRule = 'IP-CIDR,203.0.113.4/32,DIRECT,no-resolve';
  const oldFutu = 'DOMAIN-SUFFIX,futunn.com,DIRECT';
  for (const [file, raw] of [
    ['clash.yaml', JSON.stringify({ rules: [oldFutu, ipRule, 'MATCH,DIRECT'] })],
    ['rules.conf', ['[Rule]', oldFutu, ipRule, 'FINAL,DIRECT'].join('\n')],
  ]) {
    const updated = routeDownloads(file, raw);
    assert.ok(updated.includes(oldFutu));
    assert.equal(updated.split(ipRule).length, 2);
    assert.ok(!updated.includes('futu5.com'));
  }
});

test('upgrades full Route Pilot Clash profile: Hysteria2, fallback, stack/sniffer, DNS rebuild, Futu process placement, and shadowed Apple removal', () => {
  const input = {
    mode: 'rule',
    ipv6: true,
    tun: { enable: true, stack: 'gvisor', 'auto-route': true },
    proxies: [
      {
        name: 'tokyo-QUIC-IPv6', type: 'hysteria2', server: '2001:db8::2', port: 443,
        password: 'id:secret', sni: 'tokyo-quic.routepilot.invalid', fingerprint: 'abc',
        'skip-cert-verify': false, up: '20 Mbps', down: '80 Mbps', ports: '30000-40000', 'hop-interval': 30,
      },
      { name: 'other-hy2', type: 'hysteria2', server: '2001:db8::9', port: 443, sni: 'other.invalid', up: '4 Mbps', down: '24 Mbps' },
    ],
    'proxy-groups': [
      {
        name: '东京 · 自动切换',
        type: 'fallback',
        proxies: ['tokyo-QUIC-IPv6', 'tokyo-Direct-IPv6'],
        url: 'https://www.gstatic.com/generate_204',
        interval: 30,
        timeout: 4000,
        lazy: false,
      },
    ],
    dns: {
      enable: true,
      'direct-nameserver': ['https://dns.alidns.com/dns-query', 'https://doh.pub/dns-query'],
      'proxy-server-nameserver': ['https://dns.alidns.com/dns-query', 'https://doh.pub/dns-query'],
      nameserver: ['https://1.1.1.1/dns-query', 'https://8.8.8.8/dns-query'],
      'nameserver-policy': {
        'rule-set:routepilot-dns-0': ['https://dns.alidns.com/dns-query', 'https://doh.pub/dns-query'],
        'rule-set:routepilot-cn': ['https://dns.alidns.com/dns-query', 'https://doh.pub/dns-query'],
        'gs-loc-cn.apple.com': ['https://dns.alidns.com/dns-query', 'https://doh.pub/dns-query'],
      },
      'fake-ip-filter': ['*.lan', 'localhost', '+.qq.com'],
    },
    'rule-providers': {
      'routepilot-cn': { type: 'http', behavior: 'domain', format: 'mrs', url: 'https://example.test/cn.mrs' },
      'routepilot-dns-0': { type: 'inline', behavior: 'classical', payload: ['DOMAIN-SUFFIX,futunn.com'] },
    },
    rules: [
      'IP-CIDR,127.0.0.0/8,DIRECT,no-resolve',
      'IP-CIDR6,fe80::/10,DIRECT,no-resolve',
      'DOMAIN,testflight.apple.com,东京 · 自动切换',
      'DOMAIN,apps.apple.com,东京 · 自动切换',
      'DOMAIN-SUFFIX,apple.com,东京 · 自动切换',
      'DOMAIN-SUFFIX,icloud.com,东京 · 自动切换',
      'DOMAIN-SUFFIX,apple.com,DIRECT',
      'DOMAIN-SUFFIX,icloud.com,DIRECT',
      'DOMAIN-SUFFIX,futunn.com,DIRECT',
      'DOMAIN-SUFFIX,futuhk.com,DIRECT',
      'RULE-SET,routepilot-cn,DIRECT',
      'GEOIP,CN,DIRECT,no-resolve',
      'MATCH,东京 · 自动切换',
    ],
  };

  const out = routeDownloads('clash.yaml', JSON.stringify(input) + '\n');
  const parsed = JSON.parse(out);

  assert.deepEqual(parsed.proxies[0], {
    name: 'tokyo-QUIC-IPv6', type: 'hysteria2', server: '2001:db8::2', port: 443,
    password: 'id:secret', sni: 'tokyo-quic.routepilot.invalid', fingerprint: 'abc',
    'skip-cert-verify': false, up: '30 Mbps', down: '100 Mbps',
    ports: '30000-40000', 'hop-interval': 90,
  });
  assert.deepEqual(parsed.proxies[1], input.proxies[1]);
  assert.deepEqual(parsed['proxy-groups'][0], {
    name: '东京 · 自动切换',
    type: 'fallback',
    proxies: ['tokyo-QUIC-IPv6', 'tokyo-Direct-IPv6'],
    url: 'https://www.gstatic.com/generate_204',
    interval: 60,
    timeout: 3000,
    'max-failed-times': 3,
    lazy: false,
  });

  assert.equal(parsed.tun.stack, 'mixed');
  assert.equal(parsed['unified-delay'], true);
  assert.equal(parsed['tcp-concurrent'], true);
  assert.equal(parsed['keep-alive-idle'], 15);
  assert.equal(parsed['keep-alive-interval'], 15);
  assert.equal(parsed.sniffer.enable, true);
  assert.equal(parsed.sniffer['override-destination'], false);

  // Private CIDRs AND Futu reject/overseas CIDRs stay ahead of PROCESS-NAME Futu rules and GEOIP CN.
  const cidrIdx = parsed.rules.indexOf('IP-CIDR6,fe80::/10,DIRECT,no-resolve');
  const opendIdx = parsed.rules.indexOf('PROCESS-NAME,Futu_OpenD,东京 · 自动切换');
  const geoipIdx = parsed.rules.indexOf('GEOIP,CN,DIRECT');
  assert.ok(parsed.rules.includes('AND,((NETWORK,UDP),(DST-PORT,7844)),REJECT'));
  assert.ok(cidrIdx >= 0 && opendIdx === cidrIdx + 1);
  assert.ok(parsed.rules.indexOf('DOMAIN,conncn.webtcp.futunn.com,REJECT') < parsed.rules.indexOf('DOMAIN-SUFFIX,futunn.com,东京 · 自动切换'));
  assert.ok(parsed.rules.indexOf('DOMAIN,conncn.platform.futunn.com,REJECT') < parsed.rules.indexOf('DOMAIN-SUFFIX,futunn.com,东京 · 自动切换'));
  assert.ok(parsed.rules.indexOf('DOMAIN,qquote.futunn.com,REJECT') < parsed.rules.indexOf('DOMAIN-SUFFIX,futunn.com,东京 · 自动切换'));
  assert.ok(parsed.rules.indexOf('DOMAIN,cdnquote.futunn.com,REJECT') < parsed.rules.indexOf('DOMAIN-SUFFIX,futunn.com,东京 · 自动切换'));
  assert.ok(parsed.rules.indexOf('DOMAIN,openquotenew-1251001049.cos.ap-guangzhou.myqcloud.com,REJECT') < parsed.rules.indexOf('DOMAIN-SUFFIX,futunn.com,东京 · 自动切换'));
  for (const cnCidr of ['106.55.66.0/23', '119.91.244.0/23', '43.142.232.0/24', '121.5.97.0/24', '114.132.29.193/32']) {
    const idx = parsed.rules.indexOf(`IP-CIDR,${cnCidr},REJECT,no-resolve`);
    assert.ok(idx >= 0 && idx < opendIdx && idx < geoipIdx);
  }
  for (const ovCidr of ['119.28.37.0/24', '43.162.186.0/24', '43.162.190.0/24', '43.153.234.0/24', '43.132.138.0/24', '124.156.236.0/24', '43.153.165.37/32']) {
    const idx = parsed.rules.indexOf(`IP-CIDR,${ovCidr},东京 · 自动切换,no-resolve`);
    assert.ok(idx >= 0 && idx < opendIdx && idx < geoipIdx);
  }

  // Shadowed Apple proxy rules removed, direct kept, explicit overseas exact rules kept.
  assert.ok(!parsed.rules.includes('DOMAIN-SUFFIX,apple.com,东京 · 自动切换'));
  assert.ok(!parsed.rules.includes('DOMAIN-SUFFIX,icloud.com,东京 · 自动切换'));
  assert.ok(parsed.rules.includes('DOMAIN-SUFFIX,apple.com,DIRECT'));
  assert.ok(parsed.rules.includes('DOMAIN-SUFFIX,icloud.com,DIRECT'));
  assert.ok(parsed.rules.includes('DOMAIN,testflight.apple.com,东京 · 自动切换'));
  assert.ok(parsed.rules.includes('DOMAIN,apps.apple.com,东京 · 自动切换'));
  assert.ok(parsed.rules.includes('DOMAIN,gs-loc-cn.apple.com,DIRECT'));
  assert.ok(parsed.rules.includes('GEOIP,CN,DIRECT'));
  assert.ok(!parsed.rules.includes('GEOIP,CN,DIRECT,no-resolve'));

  // Fast IP-DoH + rebuilt nameserver-policy places all Futu suffixes on foreign DNS.
  assert.deepEqual(parsed.dns['direct-nameserver'], ['https://223.5.5.5/dns-query', 'https://1.12.12.12/dns-query']);
  assert.deepEqual(parsed.dns['proxy-server-nameserver'], ['https://223.5.5.5/dns-query', 'https://1.12.12.12/dns-query']);
  assert.ok(parsed.dns['fake-ip-filter'].includes('+.push.apple.com'));
  assert.equal(parsed.dns['nameserver-policy']['gs-loc-cn.apple.com'], undefined);

  const policy = parsed.dns['nameserver-policy'];
  const providers = parsed['rule-providers'];
  const dnsFor = hostSuffix => {
    for (const [k, servers] of Object.entries(policy)) {
      if (k === 'rule-set:routepilot-cn') continue;
      const payload = providers[k.replace(/^rule-set:/, '')]?.payload ?? [];
      if (payload.includes(`DOMAIN-SUFFIX,${hostSuffix}`)) return servers;
    }
    return null;
  };
  assert.deepEqual(dnsFor('futunn.com'), ['https://1.1.1.1/dns-query', 'https://8.8.8.8/dns-query']);
  assert.deepEqual(dnsFor('futuhk.com'), ['https://1.1.1.1/dns-query', 'https://8.8.8.8/dns-query']);
  assert.deepEqual(dnsFor('moomoo.com'), ['https://1.1.1.1/dns-query', 'https://8.8.8.8/dns-query']);
  assert.deepEqual(dnsFor('cursor.sh'), ['https://1.1.1.1/dns-query', 'https://8.8.8.8/dns-query']);
  assert.deepEqual(dnsFor('apple.com'), ['https://223.5.5.5/dns-query', 'https://1.12.12.12/dns-query']);
  assert.deepEqual(policy['rule-set:routepilot-cn'], ['https://223.5.5.5/dns-query', 'https://1.12.12.12/dns-query']);

  assert.equal(routeDownloads('clash.yaml', out), out);
  assert.equal(routeDownloads('shadowrocket.txt', 'aHlzdGVyaWEyOi8vZXhhbXBsZQo=\n'), 'aHlzdGVyaWEyOi8vZXhhbXBsZQo=\n');
});
