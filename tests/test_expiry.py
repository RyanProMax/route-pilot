import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from devices.registry import Registry
from devices.expiry import schedule,sweep

class ExpiryTests(unittest.TestCase):
    def test_sweep_removes_both_transports_and_preserves_others(self):
        with tempfile.TemporaryDirectory() as scratch:
            root=Path(scratch);r=Registry(root/'registry');a=r.create('Clash','clash');b=r.create('Rocket','shadowrocket')
            keep=r.create('Permanent','clash')
            xray=root/'xray.json';quic=root/'quic.json'
            xray.write_text(json.dumps({'inbounds':[{'protocol':'vless','streamSettings':{'security':'reality'},'settings':{'clients':[]}}]}))
            quic.write_text(json.dumps({'auth':{'type':'userpass','userpass':{d['id']:'fixture' for d in (a,b,keep)}}}))
            settings={'xray_config':str(xray),'xray_service':'xray'}
            assert schedule(r,'f'*24,[a['id'],b['id']],200,now=100) is None
            schedule(r,keep['id'],[keep['id']],170,now=100)
            schedule(r,keep['id'],[keep['id']],None,now=150)
            with patch('devices.expiry.QUIC_CONFIG',quic),patch('devices.expiry.restart_quic') as quic_restart,patch(
                'devices.expiry.apply_xray',side_effect=lambda cfg,path,service:path.write_text(json.dumps(cfg))) as xray_restart:
                self.assertEqual(sweep(r,settings,now=199),0)
                self.assertEqual(sweep(r,settings,now=200),1)
                self.assertEqual(sweep(r,settings,now=201),0)
                self.assertEqual(quic_restart.call_count,1);self.assertEqual(xray_restart.call_count,1)
                self.assertEqual([d['id'] for d in r.devices()],[keep['id']])
                self.assertEqual(list(json.loads(quic.read_text())['auth']['userpass']),[keep['id']])
                with self.assertRaises(ValueError): schedule(r,'f'*24,[a['id'],b['id']],None,now=201)
