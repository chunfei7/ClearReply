"""Follow-up board (Section 5). Temporary store; no Qwen calls."""
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import followups
import result_reuse

CASE = 'S10001'
CASES = {c['id']: c for c in backend.load_dataset()['cases']}
MSG = CASES[CASE]['messages'][0]['message_id']


class FollowupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        for target, value in ((followups, root / 'followups/followups.json'), (result_reuse, root / 'reuse')):
            p = patch.object(target, 'STORE', value)
            p.start()
            self.addCleanup(p.stop)
        # The closing rule (a customer who has not recovered keeps the case open) is tested in test_case_clock.py.
        import recovery_check
        p = patch.object(recovery_check, 'for_case', return_value=None)
        p.start()
        self.addCleanup(p.stop)

    def add(self, **extra):
        return followups.create({'case_id': CASE, 'reason': 'Refund not received after a week', **extra})

    def test_create_starts_in_needs_review_with_history(self):
        item = self.add(ai_priority='high', ai_risk='medium', evidence_ids=[MSG], run_id='RUN-1')
        self.assertEqual(item['status'], 'needs_review')
        self.assertEqual(item['ai_suggestion'], {'priority': 'high', 'risk': 'medium', 'run_id': 'RUN-1'})
        self.assertEqual(item['commitments'], [])
        self.assertIn('AI suggestion', item['history'][0]['change'])
        self.assertTrue(followups.STORE.is_file())

    def test_unknown_case_and_unknown_evidence_rejected(self):
        with self.assertRaises(ValueError):
            followups.create({'case_id': 'NOPE', 'reason': 'x'})
        with self.assertRaises(ValueError):
            self.add(evidence_ids=['not-in-this-case'])

    def test_reason_required(self):
        with self.assertRaises(ValueError):
            followups.create({'case_id': CASE, 'reason': '  '})

    def test_only_one_open_item_per_case(self):
        first = self.add()
        with self.assertRaises(FileExistsError) as dup:
            self.add()
        self.assertEqual(str(dup.exception), first['id'])

    def test_resolving_requires_closing_note(self):
        item = self.add()
        with self.assertRaises(ValueError):
            followups.update({'id': item['id'], 'status': 'resolved'})
        done = followups.update({'id': item['id'], 'closing_note': 'Refund confirmed by payment team; customer informed.', 'status': 'resolved'})
        self.assertEqual(done['status'], 'resolved')
        self.assertTrue(any('resolved' in h['change'] for h in done['history']))
        self.add()  # a new open item is allowed once the old one is resolved

    def test_commitments_are_staff_entered_with_valid_dates(self):
        item = self.add()
        with self.assertRaises(ValueError):
            followups.update({'id': item['id'], 'add_commitment': {'text': 'Call back', 'due_date': 'tomorrow'}})
        item = followups.update({'id': item['id'], 'add_commitment': {'text': 'Update the customer after checking refund records', 'due_date': '2026-10-03'}})
        self.assertEqual(item['commitments'][0]['entered_by'], 'staff')
        item = followups.update({'id': item['id'], 'commitment_done': {'index': 0, 'done': True}})
        self.assertTrue(item['commitments'][0]['done'])
        item = followups.update({'id': item['id'], 'add_commitment': {'text': 'No date yet'}})
        self.assertEqual(item['commitments'][1]['due_date'], '')

    def test_owner_status_and_next_action_are_logged(self):
        item = self.add()
        item = followups.update({'id': item['id'], 'owner': 'Youxuan', 'status': 'in_progress', 'next_action': 'Check refund records'})
        changes = ' | '.join(h['change'] for h in item['history'])
        self.assertIn('Owner set', changes)
        self.assertIn('in_progress', changes)
        self.assertIn('not executed', changes)

    def test_suggestions_come_from_saved_high_priority_results_not_on_board(self):
        result_reuse.STORE.mkdir(parents=True)
        record = {'saved_utc': '2026-10-01T00:00:00+00:00', 'result': {'case_id': CASE, 'run_id': 'R1', 'analysis': {
            'service_priority': {'level': 'high', 'evidence_ids': [MSG]}, 'potential_risk': {'level': 'medium', 'evidence_ids': []},
            'outstanding_issue': 'Refund delayed'}}}
        (result_reuse.STORE / ('a' * 64 + '.json')).write_text(json.dumps(record), encoding='utf-8')
        low = {'saved_utc': '2026-10-01T00:00:00+00:00', 'result': {'case_id': 'S00002', 'analysis': {
            'service_priority': {'level': 'low'}, 'potential_risk': {'level': 'low'}}}}
        (result_reuse.STORE / ('b' * 64 + '.json')).write_text(json.dumps(low), encoding='utf-8')
        suggestions = followups.suggestions()
        self.assertEqual([s['case_id'] for s in suggestions], [CASE])
        self.assertEqual(suggestions[0]['evidence_ids'], [MSG])
        self.add()
        self.assertEqual(followups.suggestions(), [])

    def test_http_routes(self):
        def call(path, payload):
            handler = backend.ServiceStudioHandler.__new__(backend.ServiceStudioHandler)
            body = json.dumps(payload).encode()
            handler.path = path
            handler.headers = {'Content-Length': str(len(body))}
            handler.rfile = io.BytesIO(body)
            sent = {}
            handler.send_json = lambda status, data: sent.update(status=int(status), data=data)
            handler.do_POST()
            return sent
        created = call('/api/followups/create', {'case_id': CASE, 'reason': 'x'})
        self.assertEqual(created['status'], 200)
        self.assertEqual(call('/api/followups/create', {'case_id': CASE, 'reason': 'x'})['status'], 409)
        self.assertEqual(call('/api/followups/update', {'id': 'missing'})['status'], 404)
        self.assertEqual(call('/api/followups/update', {'id': created['data']['item']['id'], 'status': 'resolved'})['status'], 400)


if __name__ == '__main__':
    unittest.main()
