"""Routing/DNS precedence and client export, without private profiles or network."""
import json
import sys
from pathlib import Path
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'skills/fixed-ip-vpn/scripts'))
import routing


class CommunityRouting(unittest.TestCase):
    def profile(self, source=None):
        return routing.apply({
            'proxy-groups': [{'name': 'Fixed', 'proxies': ['Node']}],
            'proxies': [{'name': 'Node', 'type': 'reject'}],
            'tun': {'enable': True, 'stack': 'gvisor'},
        }, source)

    def test_explicit_rules_keep_order_before_community(self):
        source = [
            'DOMAIN,allowed.example.cn,DIRECT',
            'DOMAIN-SUFFIX,example.cn,REJECT',
            'DOMAIN-SUFFIX,private.example,Personal',
            'MATCH,DIRECT',
        ]
        rules = self.profile(source)['rules']
        indexes = [rules.index(x) for x in source[:2] + [
            'DOMAIN-SUFFIX,private.example,Fixed',
            'RULE-SET,routepilot-cn,DIRECT',
            'GEOIP,CN,DIRECT',
            'MATCH,Fixed',
        ]]
        self.assertEqual(indexes, sorted(indexes))
        self.assertNotIn('GEOIP,CN,DIRECT,no-resolve', rules)

    def test_dns_runs_keep_overlapping_exceptions_and_keywords(self):
        source = [
            'DOMAIN-SUFFIX,hoyoverse.com,DIRECT',
            'DOMAIN-SUFFIX,futunn.com,DIRECT',
            'DOMAIN-SUFFIX,futu5.com,DIRECT',
            'DOMAIN-SUFFIX,cn,DIRECT',
            'DOMAIN,allowed.example.cn,DIRECT',
            'DOMAIN-SUFFIX,example.cn,Foreign',
            'DOMAIN-KEYWORD,douyin,DIRECT',
            'MATCH,Fixed',
        ]
        c = self.profile(source)
        providers = c['rule-providers']
        policy = c['dns']['nameserver-policy']

        def resolve(host):
            for key, servers in policy.items():
                provider = providers[key.removeprefix('rule-set:')]
                for rule in provider.get('payload', []):
                    kind, value = rule.split(',')
                    if ((kind == 'DOMAIN' and host == value) or
                        (kind == 'DOMAIN-SUFFIX' and (host == value or host.endswith('.' + value))) or
                        (kind == 'DOMAIN-KEYWORD' and value in host)):
                        return servers
            return None

        self.assertEqual(resolve('api.hoyoverse.com'), routing.FOREIGN_DNS)
        self.assertEqual(resolve('www.futunn.com'), routing.FOREIGN_DNS)
        self.assertEqual(resolve('www.futuhk.com'), routing.FOREIGN_DNS)
        self.assertEqual(resolve('www.moomoo.com'), routing.FOREIGN_DNS)
        self.assertEqual(resolve('api2.cursor.sh'), routing.FOREIGN_DNS)
        self.assertEqual(resolve('relay.t3.codes'), routing.FOREIGN_DNS)
        self.assertEqual(resolve('cpro.baidustatic.com'), routing.DOMESTIC_DNS)
        self.assertEqual(resolve('config2.cmpassport.com'), routing.DOMESTIC_DNS)
        self.assertEqual(resolve('webstatic.mihoyo.com'), None)  # Reaches shared community provider.
        self.assertEqual(resolve('video.douyinvod.com'), routing.DOMESTIC_DNS)
        self.assertEqual(resolve('api.bilibili.tv'), routing.FOREIGN_DNS)
        self.assertEqual(next(iter(policy)), 'rule-set:routepilot-dns-0')
        self.assertEqual(list(policy)[-1], 'rule-set:routepilot-cn')

    def test_futu_process_rules_and_apple_shadowed_cleanup(self):
        source = [
            'DOMAIN,testflight.apple.com,Foreign',
            'DOMAIN-SUFFIX,apple.com,Foreign',
            'DOMAIN-SUFFIX,icloud.com,Foreign',
            'DOMAIN-SUFFIX,apple.com,DIRECT',
            'DOMAIN-SUFFIX,icloud.com,DIRECT',
            'DOMAIN-SUFFIX,futunn.com,DIRECT',
            'MATCH,Fixed',
        ]
        prof = self.profile(source)
        rules = prof['rules']
        self.assertEqual(prof['tun']['stack'], 'mixed')
        self.assertTrue(prof['tcp-concurrent'])
        self.assertTrue(prof['unified-delay'])
        self.assertTrue(prof['sniffer']['enable'])

        cidr_idx = rules.index('IP-CIDR6,fe80::/10,DIRECT,no-resolve')
        opend_idx = rules.index('PROCESS-NAME,Futu_OpenD,Fixed')
        geoip_idx = rules.index('GEOIP,CN,DIRECT')
        self.assertGreater(opend_idx, cidr_idx)
        self.assertLess(rules.index('AND,((NETWORK,UDP),(DST-PORT,7844)),REJECT'), geoip_idx)
        self.assertLess(rules.index('DOMAIN,conncn.webtcp.futunn.com,REJECT'), rules.index('DOMAIN-SUFFIX,futunn.com,Fixed'))
        self.assertLess(rules.index('DOMAIN,conncn.platform.futunn.com,REJECT'), rules.index('DOMAIN-SUFFIX,futunn.com,Fixed'))
        self.assertLess(rules.index('DOMAIN,qquote.futunn.com,REJECT'), rules.index('DOMAIN-SUFFIX,futunn.com,Fixed'))
        self.assertLess(rules.index('DOMAIN,cdnquote.futunn.com,REJECT'), rules.index('DOMAIN-SUFFIX,futunn.com,Fixed'))
        self.assertLess(rules.index('DOMAIN,openquotenew-1251001049.cos.ap-guangzhou.myqcloud.com,REJECT'), rules.index('DOMAIN-SUFFIX,futunn.com,Fixed'))
        self.assertLess(rules.index('DOMAIN,report.futunn.com,REJECT'), rules.index('DOMAIN-SUFFIX,futunn.com,Fixed'))
        self.assertLess(rules.index('DOMAIN,www.futuhainan.com,REJECT'), rules.index('DOMAIN-SUFFIX,futunn.com,Fixed'))
        self.assertLess(rules.index('DOMAIN,futu.cn,REJECT'), rules.index('DOMAIN-SUFFIX,futunn.com,Fixed'))
        self.assertLess(rules.index('DOMAIN,www.futu.cn,REJECT'), rules.index('DOMAIN-SUFFIX,futunn.com,Fixed'))
        for cn_cidr in ['106.55.66.0/23', '119.91.244.0/23', '43.142.232.0/24', '121.5.97.0/24', '114.132.29.193/32', '42.194.153.46/32']:
            idx = rules.index(f'IP-CIDR,{cn_cidr},REJECT,no-resolve')
            self.assertGreater(idx, cidr_idx)
            self.assertLess(idx, opend_idx)
            self.assertLess(idx, geoip_idx)
        for ov_cidr in ['119.28.37.0/24', '43.162.186.0/24', '43.162.190.0/24', '43.132.105.206/32', '43.153.234.0/24', '43.132.138.0/24', '124.156.236.0/24', '43.153.165.37/32']:
            idx = rules.index(f'IP-CIDR,{ov_cidr},Fixed,no-resolve')
            self.assertGreater(idx, cidr_idx)
            self.assertLess(idx, opend_idx)
            self.assertLess(idx, geoip_idx)
        self.assertNotIn('DOMAIN-SUFFIX,apple.com,Fixed', rules)
        self.assertNotIn('DOMAIN-SUFFIX,icloud.com,Fixed', rules)
        self.assertIn('DOMAIN-SUFFIX,apple.com,DIRECT', rules)
        self.assertIn('DOMAIN,testflight.apple.com,Fixed', rules)
        self.assertNotIn('DOMAIN-SUFFIX,futunn.com,DIRECT', rules)
        self.assertIn('DOMAIN-SUFFIX,futunn.com,Fixed', rules)
        self.assertIn('DOMAIN-SUFFIX,futuhk1.com,Fixed', rules)
        self.assertIn('DOMAIN,collect.us.moomoocrypto.com,Fixed', rules)

    def test_resources_are_bounded_and_fail_closed(self):
        p = self.profile()
        provider = p['rule-providers'][routing.CN_PROVIDER]
        self.assertEqual((provider['format'], provider['interval'], provider['proxy']), ('mrs', 86400, 'Fixed'))
        self.assertTrue(provider['url'].startswith('https://'))
        self.assertNotIn('DIRECT', p['proxy-groups'][0]['proxies'])
        self.assertNotIn('fallback', p['dns'])
        self.assertNotIn('skip-cert-verify', json.dumps(p))
        self.assertEqual(p['dns']['direct-nameserver'], ['https://223.5.5.5/dns-query', 'https://1.12.12.12/dns-query'])
        for reference in ['RULE-SET,unknown,DIRECT', 'RULE-SET,routepilot-cn,Foreign', 'GEOSITE,cn,DIRECT']:
            with self.assertRaises(ValueError):
                self.profile([reference])
        self.assertEqual(self.profile(['RULE-SET,routepilot-cn,DIRECT'])['rules'].count('RULE-SET,routepilot-cn,DIRECT'), 1)

    def test_shadowrocket_shares_source_and_order_without_mihomo_syntax(self):
        source = ['DOMAIN-SUFFIX,ads.example,REJECT', 'DOMAIN,personal.example,DIRECT', 'MATCH,Fixed']
        clash = self.profile(source)['rules']
        sr = routing.shadowrocket(source)
        lines = sr.split('[Rule]\n')[1].splitlines()
        self.assertIn('PROCESS-NAME,Futu_OpenD,Fixed', clash)
        self.assertIn('AND,((NETWORK,UDP),(DST-PORT,7844)),REJECT', clash)
        self.assertNotIn('PROCESS-NAME,', sr)
        self.assertNotIn('AND,', sr)
        expected = [x.replace(',Fixed', ',PROXY') for x in clash if not x.startswith(('PROCESS-NAME,', 'AND,'))]
        expected = [
            ('DOMAIN-SET,' + routing.CN_SHADOWROCKET + ',DIRECT') if x.startswith('RULE-SET,') else x.replace('MATCH,', 'FINAL,')
            for x in expected
        ]
        self.assertEqual(lines, expected)
        self.assertIn('direct-dns-server = https://dns.alidns.com/dns-query, https://doh.pub/dns-query', sr)
        self.assertNotIn('nameserver-policy', sr)
        self.assertNotIn('mrs', sr)
        self.assertLess(len(sr), 150000)
        with self.assertRaises(ValueError):
            routing.shadowrocket(['PROCESS-NAME,browser,DIRECT'])


if __name__ == '__main__':
    unittest.main()
