"""Every chat can be analysed; without a reviewed cut-off the AI reads up to the customer's last message. No Qwen calls."""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import backend

MANIFEST_FILE = ROOT / 'evaluation/case_manifest.json'     # optional: absent in the public sample data
MANIFEST = json.loads(MANIFEST_FILE.read_text(encoding='utf-8-sig'))['cases'] if MANIFEST_FILE.is_file() else []
HELD = {c['case_id']: c['cutoff_message_id'] for c in MANIFEST if c['split'] != 'development'}
CASES = backend.load_dataset()['cases']


class AnalyseAnyChat(unittest.TestCase):
    def test_a_chat_with_no_reviewed_cut_off_uses_the_customers_last_message(self):
        seen = 0
        for case in CASES:
            if case['id'] in backend.DEFAULT_DEMO_CUTOFFS or case['id'] in HELD:
                continue
            last = [m for m in case['messages'] if m['角色'] == '买家'][-1]
            with self.subTest(case=case['id']):
                self.assertEqual(backend.prepare_case(case['id'])['cutoff_message_id'], str(last['message_id']))
            seen += 1
        self.assertEqual(seen, len(CASES) - len(backend.DEFAULT_DEMO_CUTOFFS) - len(HELD))

    def test_reviewed_cut_offs_are_kept(self):
        for case_id, cutoff in backend.DEFAULT_DEMO_CUTOFFS.items():
            self.assertEqual(backend.prepare_case(case_id)['cutoff_message_id'], cutoff)


if __name__ == '__main__':
    unittest.main()
