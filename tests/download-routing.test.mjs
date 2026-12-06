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
  'futunn.com', 'futu5.com', 'futuhk.com', 'futufin.com',
  'futustatic.com', 'futuholdings.com', 'futusg.com', 'futuau.com',
  'futuca.com', 'futujp.com', 'futumy.com', 'futuopen.com',
  'futuimg.com', 'futucdn.com', 'futu.cn', 'ftnn.com',
  'moomoo.com', 'moomooimg.com', 'moomoo.sg', 'moomoo.us',
  'moomoo.jp', 'moomoo.com.au', 'moomoo.ca', 'moomoo.my',
];
const futuProcesses = ['Futu_OpenD', 'Futubull', 'FutuNiuniu', 'FTNN', 'moomoo'];
const extraProxyDomains = [
  'cursor.sh', 'cursor.com', 'cursorvm.com',
  'oaistatic.com', 'oaiusercontent.com', 'x.ai', 'perplexity.ai',
  't3.codes', 't3coderelay.com', 'openrouter.ai', 'huggingface.co', 'ghcr.io',
  'okx.com', 'bybit.com', 'coinbase.com', 'kraken.com', 'bitget.com',
  'interactivebrokers.com', 'ibkr.com', 'tradingview.com', 'wise.com', 'stripe.com',
];

const futu = target => futuDomains.map(d => `DOMAIN-SUFFIX,${d},${target}`);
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
    ...futu('Tokyo'),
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
    ...futu('RoutePilot'),
    ...extraProxy('RoutePilot'),
    'GEOIP,CN,DIRECT',
    lines[5],
    ...lines.slice(7),
  ]);
  assert.ok(!out.includes('PROCESS-NAME,'));
  assert.ok(!out.includes('GEOIP,CN,DIRECT,no-resolve'));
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

  // Private CIDRs stay ahead of PROCESS-NAME Futu rules.
  const cidrIdx = parsed.rules.indexOf('IP-CIDR6,fe80::/10,DIRECT,no-resolve');
  const opendIdx = parsed.rules.indexOf('PROCESS-NAME,Futu_OpenD,东京 · 自动切换');
  assert.ok(cidrIdx >= 0 && opendIdx === cidrIdx + 1);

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
