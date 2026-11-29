"""One complaint, many customers: rule-based signals across conversations. No model call, no paid call."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import pattern_watch as pw  # noqa: E402

MASK = 'reaction:CR40401:2507H32'      # the face-mask batch two sample customers reacted to


class Signals(unittest.TestCase):
    def setUp(self):
        self.store = tempfile.TemporaryDirectory()
        self.addCleanup(self.store.cleanup)
        env = patch.dict(os.environ, {'CLEARREPLY_PATTERN_STORE': self.store.name})
        env.start()
        self.addCleanup(env.stop)
        self.found = {s['id']: s for s in pw.signals()}


    def test_one_report_alone_raises_nothing(self):
        everyone = pw._cases()
        with patch.object(pw, '_cases', return_value=[c for c in everyone if c['id'] != 'S10003']):
            self.assertNotIn(MASK, {s['id'] for s in pw.signals()})



    def test_held_out_test_cases_never_appear(self):
        seen = {r['case_id'] for s in self.found.values() for r in s['reports']} | {o['case_id'] for s in self.found.values() for o in s['others_in_data']}
        self.assertFalse(seen & pw.HELD_OUT)





if __name__ == '__main__':
    unittest.main()
