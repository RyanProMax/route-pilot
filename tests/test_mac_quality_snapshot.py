import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'ops'))
from mac_quality_snapshot import extend, open_db


class QualitySpeedCarryTest(unittest.TestCase):
    def test_carries_when_not_scheduled_but_not_after_failure_or_offline(self):
        with tempfile.TemporaryDirectory() as directory:
            db_path = Path(directory) / 'test.sqlite3'
            start = 1700000000 // 3600 * 3600
            with open_db(db_path) as db:
                db.executemany('INSERT INTO samples(slot,verified,speed,youtube_ttfb,https_ok,speed_attempted) VALUES(?,?,?,?,?,?)', [
                    (start, 1, 14.9, 400, 2, 1),
                    (start + 1200, 1, None, 300, 2, 0),
                    (start + 3600, 1, None, 500, 2, 1),
                    (start + 4800, 1, None, 600, 2, 0),
                ])
            w = {'start': start, 'width': 1200, 'at': start + 6000, 'checks': []}
            extend({'windows': {'24h': w}}, db_path)
            speed, delay, stability = w['checks']
            self.assertEqual(speed['values'][:5], ['14.9 Mbps', f'14.9 Mbps|{start}', None, None, None])
            self.assertEqual(speed['at'], start)
            self.assertEqual(speed['value'], '14.9 Mbps')
            self.assertEqual(delay['values'][:5], ['400 ms', '300 ms', None, '500 ms', '600 ms'])
            self.assertEqual(stability['values'][2], None)
