import base64
import json
import unittest
from ops.split_profile_credentials import split_profiles

class SplitProfilesTest(unittest.TestCase):
    def test_split_preserves_rules_proxies_and_pins(self):
        parent='a'*24
        old='0'*8+'-0000-4000-a000-'+'0'*12
        old_auth=parent+':old'
        nodes=f'hysteria2://{old_auth}@[2001:db8::2]:443/?sni=example.com&pinSHA256=123#QUIC\nvless://{old}@192.0.2.1:443/?flow=vision#A\nvless://{old}@[2001:db8::1]:443/?flow=vision#B'
        c={'proxies':[{'type':'hysteria2','password':old_auth},{'type':'vless','uuid':old},{'type':'vless','uuid':old}], 'rules':['MATCH,fallback']}
        data={'clash.yaml':json.dumps(c),'shadowrocket.txt':base64.b64encode(nodes.encode()).decode(),'rules.conf':'same','_token':'unmodified'}
        accounts={k:{'id':a*24,'uuid':a*8+'-0000-4000-a000-'+a*12,'quic':a*43} for k,a in [('clash','c'),('shadowrocket','b')]}
        result=split_profiles(data,parent,accounts)
        out=base64.b64decode(result['shadowrocket.txt']).decode().strip()
        self.assertEqual(out,nodes.replace(parent+':old','b'*24+':'+'b'*43).replace(old,accounts['shadowrocket']['uuid']))
        new=json.loads(result['clash.yaml'])
        self.assertEqual(new['rules'],c['rules'])
        self.assertEqual(new['proxies'][0]['password'],'c'*24+':'+'c'*43)
        self.assertEqual(new['proxies'][1]['uuid'],accounts['clash']['uuid'])
        self.assertEqual(result['rules.conf'],data['rules.conf'])
        self.assertEqual(result['_token'],data['_token'])
