import assert from 'node:assert/strict';
import test from 'node:test';
import {routeDownloads} from '../cloud/download-routing.mjs';
const expected = ['DOMAIN-SUFFIX,duolingo.cn,DIRECT',
  'DOMAIN,duolingo.com,DIRECT','DOMAIN,www.duolingo.com,DIRECT','DOMAIN,zh-cn.duolingo.com,DIRECT',
  'DOMAIN,api.duolingo.com,DIRECT','DOMAIN,api2.duolingo.com,DIRECT',
  'DOMAIN,ios-api-2.duolingo.com,DIRECT','DOMAIN,android-api.duolingo.com,DIRECT',
  'DOMAIN,gs-loc-cn.apple.com,DIRECT'];

const futu = (target) => ['DOMAIN-SUFFIX,futunn.com,' + target, 'DOMAIN-SUFFIX,futu5.com,' + target];

test('download preserves existing credentials and non-overridden routing, even when a broader provider comes first',()=>{
  const untouched=['RULE-SET,global,Tokyo','DOMAIN-SUFFIX,duolingo.com,Tokyo','DOMAIN,invite.duolingo.com,Tokyo','GEOIP,CN,DIRECT','MATCH,Tokyo'];
  const input={dns:{'nameserver-policy':{'+.cn':['domestic'],'other.example':['old']}},proxies:[{uuid:'dummy-id'}],rules:
    [untouched[0],'DOMAIN-SUFFIX,duolingo.cn,Tokyo',untouched[1],'DOMAIN,API2.DUOLINGO.COM,Tokyo','DOMAIN-SUFFIX,FUTUNN.COM,DIRECT',...untouched.slice(2)]};
  const out=routeDownloads('clash.yaml',JSON.stringify(input)+'\n');
  const migrated=JSON.parse(out);
  assert.deepEqual(migrated.rules,[...expected,...futu('Tokyo'),...untouched]);
  assert.equal(migrated.dns['nameserver-policy']['+.duolingo.com'],undefined);
  assert.deepEqual(migrated.dns['nameserver-policy']['api2.duolingo.com'],['domestic']);
  assert.deepEqual(migrated.dns['nameserver-policy']['other.example'],['old']);
  assert.deepEqual(migrated.proxies,input.proxies);
  assert.equal(routeDownloads('clash.yaml',out),out);
});

test('Shadowrocket only touches the rule section and preserves remaining settings and CRLF',()=>{
  const lines=['[General]','ipv6 = true','[Rule]','GEOIP,CN,DIRECT','DOMAIN-SUFFIX,duolingo.cn,PROXY',
    'DOMAIN-SUFFIX,duolingo.com,PROXY','DOMAIN-SUFFIX,futu5.com,DIRECT','FINAL,RoutePilot','[Host]','x = 1.2.3.4',''];
  const out=routeDownloads('rules.conf',lines.join('\r\n'));
  assert.deepEqual(out.split('\r\n'),[...lines.slice(0,3),...expected,...futu('RoutePilot'),lines[3],lines[5],...lines.slice(7)]);
  assert.equal(routeDownloads('rules.conf',out),out);
});

test('returns raw files for unknown formats, non-rules text and node lists',()=>{
  for(const [path,input] of [['clash.yaml','rules: [MATCH,Proxy]'],['clash.yaml','{}'],
    ['rules.conf','[Rule]\n# invalid'],['shadowrocket.txt','mock-bare-subscription'],['other','unchanged']])
    assert.equal(routeDownloads(path,input),input);
});

test('does not change Futu when the profile has no proxy fallback, and never adds IP rules',()=>{
  const ipRule = 'IP-CIDR,203.0.113.4/32,DIRECT,no-resolve';
  const oldFutu = 'DOMAIN-SUFFIX,futunn.com,DIRECT';
  for (const [file, raw] of [
    ['clash.yaml', JSON.stringify({rules:[oldFutu, ipRule, 'MATCH,DIRECT']})],
    ['rules.conf', ['[Rule]',oldFutu,ipRule,'FINAL,DIRECT'].join('\n')],
  ]) {
    const updated = routeDownloads(file, raw);
    assert.ok(updated.includes(oldFutu));
    assert.equal(updated.split(ipRule).length, 2);
    assert.ok(!updated.includes('futu5.com'));
  }
});

test('upgrades tokyo Hysteria2 Clash parameters while preserving credentials and leaving other nodes or shadowrocket.txt untouched', () => {
  const input = {
    proxies: [
      {
        name: 'tokyo-QUIC-IPv6', type: 'hysteria2', server: '2001:db8::2', port: 443,
        password: 'id:secret', sni: 'tokyo-quic.routepilot.invalid', fingerprint: 'abc',
        'skip-cert-verify': false, up: '4 Mbps', down: '24 Mbps',
      },
      { name: 'other-hy2', type: 'hysteria2', server: '2001:db8::9', port: 443, sni: 'other.invalid', up: '4 Mbps', down: '24 Mbps' },
    ],
    rules: ['MATCH,Tokyo'],
  };
  const out = routeDownloads('clash.yaml', JSON.stringify(input) + '\n');
  const parsed = JSON.parse(out);
  assert.deepEqual(parsed.proxies[0], {
    name: 'tokyo-QUIC-IPv6', type: 'hysteria2', server: '2001:db8::2', port: 443,
    password: 'id:secret', sni: 'tokyo-quic.routepilot.invalid', fingerprint: 'abc',
    'skip-cert-verify': false, up: '20 Mbps', down: '80 Mbps',
    ports: '30000-40000', 'hop-interval': 30,
  });
  assert.deepEqual(parsed.proxies[1], input.proxies[1]);
  assert.ok(parsed.rules.includes('DOMAIN,gs-loc-cn.apple.com,DIRECT'));
  assert.equal(routeDownloads('clash.yaml', out), out);
  assert.equal(routeDownloads('shadowrocket.txt', 'aHlzdGVyaWEyOi8vZXhhbXBsZQo=\n'), 'aHlzdGVyaWEyOi8vZXhhbXBsZQo=\n');
});
