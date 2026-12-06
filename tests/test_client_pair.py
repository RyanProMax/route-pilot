import base64
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from devices.control import apply
from devices.registry import Registry

class ClientPairTests(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.registry = Registry(self.root/'devices')
        self.old = self.registry.create('Current','clash')
        self.vless = self.root/'xray.json'
        self.original_vless = {'inbounds':[{'protocol':'vless','streamSettings':{'security':'reality'},'settings':{'clients':[]}}]}
        self.vless.write_text(json.dumps(self.original_vless))
        self.quic = self.root/'quic.json'
        self.original_quic = {'auth':{'type':'userpass','userpass':{self.old['id']:'not-a-credential'}}}
        self.quic.write_text(json.dumps(self.original_quic))
        self.settings = {'xray_config':str(self.vless),'xray_service':'xray'}
        self.ids = {'clash':'a'*24,'shadowrocket':'b'*24}
        self.job = {'id':'1'*32,'action':'create','device_id':'c'*24,
                    'credential':{'id':'c'*24,'label':'Test','client':'pair','created':1},
                    'payload':{'label':'Test','members':self.ids}}
        def fake_render(_,device,settings):
            id=device['id']
            return {'clash.yaml':json.dumps({'proxies':[{'type':'hysteria2','id':id}]}),
                    'shadowrocket.txt':'hysteria2://'+id,'rules.conf':'rules'}
        for target,kwargs in [
            ('devices.client_pair.QUIC_CONFIG',{'new':self.quic}),
            ('devices.client_pair.apply_xray',{'side_effect':lambda data,path,_:path.write_text(json.dumps(data))}),
            ('devices.client_pair.build_profiles',{'side_effect':fake_render})]:
            ctx=patch(target,**kwargs);ctx.start();self.addCleanup(ctx.stop)

    def execute(self,job):
        return apply(self.registry,self.settings,self.root/'control',job)

    def test_pair_profiles_are_distinct_and_revoke_does_not_remove_other_users(self):
        with patch('devices.client_pair.restart_quic') as restart:
            first=self.execute(self.job)
            self.assertEqual(self.execute(self.job),first)
            self.assertEqual(restart.call_count,1)
            self.assertNotIn('credential',first['members'][0])
            self.assertEqual(json.loads(first['files']['clash.yaml'])['proxies'][0]['id'], self.ids['clash'])
            self.assertEqual(base64.b64decode(first['files']['shadowrocket.txt']).decode(),'hysteria2://'+self.ids['shadowrocket'])
            rotated=self.execute({**self.job,'action':'rotate','id':'2'*32,'payload':{'members':self.ids}})
            self.assertNotEqual(first['token'],rotated['token'])
            self.assertEqual(first['files'],rotated['files'])
            self.assertEqual(restart.call_count,1)
            stopped=self.execute({**self.job,'action':'revoke','id':'3'*32,'payload':{'members':self.ids}})
            self.assertTrue(all(row['revoked'] for row in stopped['members']))
            self.assertNotIn('files',stopped)
            self.assertEqual([d['id'] for d in self.registry.devices()],[self.old['id']])
            self.assertEqual(json.loads(self.quic.read_text()),self.original_quic)

    def test_failed_quic_update_rolls_back_both_services_and_registry(self):
        with patch('devices.client_pair.restart_quic',side_effect=[RuntimeError('restart failed'),None]):
            with self.assertRaises(RuntimeError):
                self.execute(self.job)
        self.assertEqual(json.loads(self.vless.read_text()),self.original_vless)
        self.assertEqual(json.loads(self.quic.read_text()),self.original_quic)
        self.assertEqual([d['id'] for d in self.registry.devices(True)],[self.old['id']])
