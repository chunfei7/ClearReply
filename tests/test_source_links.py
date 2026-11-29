"""Read-only checks that displayed facts point to the right source records. No Qwen calls."""
import json
import sys
import unittest
from collections import Counter
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend

DATA = json.loads((backend.ROOT / 'dist/data.json').read_text(encoding='utf-8'))


def records(case):
    return case['messages'] + case['orders'] + case['tickets']


class SourceLinkTests(unittest.TestCase):
    def test_evidence_ids_unique_within_each_case(self):
        for case in DATA['cases']:
            counts = Counter(backend.source_id(r) for r in records(case))
            self.assertFalse([i for i, n in counts.items() if n > 1], case['id'])

    def test_messages_belong_to_their_case(self):
        for case in DATA['cases']:
            for message in case['messages']:
                self.assertEqual(str(message['会话ID']), case['id'])

    def test_linked_orders_and_tickets_match_the_conversation(self):
        for case in DATA['cases']:
            order_refs = {str(m['关联订单号']) for m in case['messages'] if m.get('关联订单号')}
            ticket_refs = {str(m['关联工单号']) for m in case['messages'] if m.get('关联工单号')}
            orders = {str(o['订单号']) for o in case['orders']}
            tickets = {str(t['工单号']) for t in case['tickets']}
            self.assertEqual(orders, order_refs, case['id'])
            self.assertEqual(tickets, ticket_refs, case['id'])
            for ticket in case['tickets']:
                if ticket.get('关联订单号'):
                    self.assertIn(str(ticket['关联订单号']), orders, (case['id'], ticket['工单号']))

    def test_timeline_entries_point_to_a_record_in_the_same_case(self):
        for case in DATA['cases']:
            for entry in case['timeline']:
                self.assertIn(entry['source'], records(case), (case['id'], entry['title']))
                times = [v for k, v in entry['source'].items() if '时间' in k]
                self.assertIn(entry['time'], times, (case['id'], entry['title']))

    def test_attachments_point_to_records_in_the_same_case(self):
        for case in DATA['cases']:
            message_ids = {str(m['message_id']) for m in case['messages']}
            for attachment in case['attachments']:
                if attachment.get('messageId'):
                    self.assertIn(str(attachment['messageId']), message_ids, case['id'])

    def test_model_evidence_maps_to_the_displayed_source_row(self):
        """For every development case at its cutoff, each evidence ID the model may cite opens the same sheet row the UI shows."""
        cases = {c['id']: c for c in DATA['cases']}
        for case_id, cutoff in backend.DEFAULT_DEMO_CUTOFFS.items():
            prepared = backend.prepare_case(case_id, cutoff)
            shown = {backend.source_id(r): r for r in records(cases[case_id])}
            self.assertTrue(set(prepared['allowed_evidence_ids']) <= set(shown), case_id)
            for group in ('messages', 'orders', 'tickets'):
                for item in prepared[group]:
                    record = shown[item['evidence_id']]
                    self.assertEqual(item['source'], f"{record['_sheet']}:{record['_row']}", (case_id, item['evidence_id']))


if __name__ == '__main__':
    unittest.main()
