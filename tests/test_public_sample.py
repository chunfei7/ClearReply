"""The public sample data: 20 fictional chats that show every part of the demo. No Qwen calls."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import backend
import pattern_watch
import result_reuse

SHIPPED = sorted(p.stem for p in (ROOT / 'demo/saved-analyses').glob('*.json'))


class SampleData(unittest.TestCase):
    def test_twenty_fictional_chats_for_one_made_up_shop(self):
        cases = json.loads((ROOT / 'dist/data.json').read_text(encoding='utf-8'))['cases']
        self.assertEqual(len(cases), 20)
        self.assertEqual({m['店铺'] for c in cases for m in c['messages']}, {'清答示例美妆店'})

    def test_each_customer_alert_has_two_reporters_and_its_other_buyers(self):
        with tempfile.TemporaryDirectory() as store, patch.dict('os.environ', {'CLEARREPLY_PATTERN_STORE': store}):
            found = {s['kind']: s for s in pattern_watch.signals()}
        self.assertEqual(set(found), {'wrong_shade', 'reaction', 'missing_item'})
        self.assertEqual([r['case_id'] for r in found['wrong_shade']['reports']], ['S10004', 'S10005'])
        self.assertEqual([o['case_id'] for o in found['wrong_shade']['others_in_data']], ['S10006', 'S10007', 'S10008'])
        self.assertEqual([r['case_id'] for r in found['reaction']['reports']], ['S10002', 'S10003'])
        self.assertEqual([r['case_id'] for r in found['missing_item']['reports']], ['S10013', 'S10014'])


class ShippedAnalyses(unittest.TestCase):
    def test_five_chats_ship_with_a_saved_analysis(self):
        self.assertEqual(SHIPPED, ['S10001', 'S10002', 'S10004', 'S10010', 'S10011'])

    def test_they_open_without_a_key_or_a_saved_run_of_your_own(self):
        with tempfile.TemporaryDirectory() as empty, patch.object(result_reuse, 'STORE', Path(empty)), \
                patch.dict('os.environ', {'DASHSCOPE_API_KEY': '', 'DASHSCOPE_BASE_URL': '', 'DASHSCOPE_WORKSPACE_ID': ''}):
            for case_id in SHIPPED:
                with self.subTest(case=case_id):
                    saved = result_reuse.saved(case_id, None, 'mapped', False, workflow='multi-agent-v2')
                    self.assertIsNotNone(saved)
                    self.assertTrue(saved['analysis']['draft_reply'])
            self.assertIsNone(result_reuse.saved('S10003', None, 'mapped', False, workflow='multi-agent-v2'))

    def test_a_shipped_analysis_is_not_used_for_another_cut_off(self):
        record = json.loads((ROOT / 'demo/saved-analyses/S10001.json').read_text(encoding='utf-8'))
        components = dict(record['components'], cutoff_message_id='S10001-M1')
        self.assertIsNone(result_reuse.demo_pack(components))

    def test_the_wrong_refund_amount_is_caught_against_the_records(self):
        import case_clock
        import reply_facts
        case = next(c for c in backend.load_dataset()['cases'] if c['id'] == 'S10001')
        found = {f['id'] for f in reply_facts.check('查到已经为您退款26.8元，退款已经到账了。', case_clock.facts(case, 0))}
        self.assertIn('refund_amount', found)
        self.assertIn('refund_arrival', found)


if __name__ == '__main__':
    unittest.main()
