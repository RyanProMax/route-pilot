"""Routing/DNS precedence and client export, without private profiles or network."""
import json
import sys
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'skills/fixed-ip-vpn/scripts'))
import routing

class CommunityRouting(unittest.TestCase):
    def profile(self,source=None):
        return routing.apply({'proxy-groups':[{'name':'Fixed','proxies':['Node']}],
                              'proxies':[{'name':'Node','type':'reject'}]},source)

    def test_explicit_rules_keep_order_before_community(self):
        source=['DOMAIN,allowed.example.cn,DIRECT','DOMAIN-SUFFIX,example.cn,REJECT',
                'DOMAIN-SUFFIX,private.example,Personal','MATCH,DIRECT']
        rules=self.profile(source)['rules']
        indexes=[rules.index(x) for x in source[:2]+['DOMAIN-SUFFIX,private.example,Fixed',
                 'RULE-SET,routepilot-cn,DIRECT','GEOIP,CN,DIRECT,no-resolve','MATCH,Fixed']]
        self.assertEqual(indexes,sorted(indexes))

    def test_dns_runs_keep_overlapping_exceptions_and_keywords(self):
        source=['DOMAIN-SUFFIX,hoyoverse.com,DIRECT','DOMAIN-SUFFIX,cn,DIRECT',
                'DOMAIN,allowed.example.cn,DIRECT','DOMAIN-SUFFIX,example.cn,Foreign',
                'DOMAIN-KEYWORD,douyin,DIRECT','MATCH,Fixed']
        c=self.profile(source); providers=c['rule-providers'];policy=c['dns']['nameserver-policy']
        def resolve(host):
            for key,servers in policy.items():
                provider=providers[key.removeprefix('rule-set:')]
                for rule in provider.get('payload',[]):
                    kind,value=rule.split(',')
                    if ((kind=='DOMAIN' and host==value) or
                        (kind=='DOMAIN-SUFFIX' and (host==value or host.endswith('.'+value))) or
                        (kind=='DOMAIN-KEYWORD' and value in host)):
                        return servers
            return None
        self.assertEqual(resolve('api.hoyoverse.com'),routing.FOREIGN_DNS)
        self.assertEqual(resolve('webstatic.mihoyo.com'),None) # Reaches shared community provider.
        self.assertEqual(resolve('video.douyinvod.com'),routing.DOMESTIC_DNS)
        self.assertEqual(resolve('api.bilibili.tv'),routing.FOREIGN_DNS)
        self.assertEqual(next(iter(policy)), 'rule-set:routepilot-dns-0')
        self.assertEqual(list(policy)[-1],'rule-set:routepilot-cn')

    def test_resources_are_bounded_and_fail_closed(self):
        p=self.profile();provider=p['rule-providers'][routing.CN_PROVIDER]
        self.assertEqual((provider['format'],provider['interval'],provider['proxy']),('mrs',86400,'Fixed'))
        self.assertTrue(provider['url'].startswith('https://'))
        self.assertNotIn('DIRECT',p['proxy-groups'][0]['proxies'])
        self.assertNotIn('fallback',p['dns'])
        self.assertNotIn('skip-cert-verify',json.dumps(p))
        for reference in ['RULE-SET,unknown,DIRECT','RULE-SET,routepilot-cn,Foreign','GEOSITE,cn,DIRECT']:
            with self.assertRaises(ValueError):self.profile([reference])
        self.assertEqual(self.profile(['RULE-SET,routepilot-cn,DIRECT'])['rules'].count('RULE-SET,routepilot-cn,DIRECT'),1)

    def test_shadowrocket_shares_source_and_order_without_mihomo_syntax(self):
        source=['DOMAIN-SUFFIX,ads.example,REJECT','DOMAIN,personal.example,DIRECT','MATCH,Fixed']
        clash=self.profile(source)['rules'];sr=routing.shadowrocket(source)
        lines=sr.split('[Rule]\n')[1].splitlines()
        expected=[x.replace(',Fixed',',PROXY') for x in clash]
        expected=[('DOMAIN-SET,'+routing.CN_SHADOWROCKET+',DIRECT') if x.startswith('RULE-SET,')
                  else x.replace('MATCH,','FINAL,') for x in expected]
        self.assertEqual(lines,expected)
        self.assertIn('direct-dns-server = https://dns.alidns.com/dns-query',sr)
        self.assertNotIn('nameserver-policy',sr)
        self.assertNotIn('mrs',sr)
        self.assertLess(len(sr),150000)
        with self.assertRaises(ValueError):routing.shadowrocket(['PROCESS-NAME,browser,DIRECT'])
