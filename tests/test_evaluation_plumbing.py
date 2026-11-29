"""Independent fixtures only: no competition cases or paid API calls."""
import base64
import copy
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
from multimodal import attach_images
from run_trace import RunTrace

PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=')

def dataset():
    return {'cases': [{'id': 'FIXTURE', 'messages': [
        {'message_id': 'm1', '发送时间': '2026-01-01T10:00:00', '角色': '买家', 'message_text': 'Please inspect this photo.', 'scene_major': 'ANSWER', 'chat_content': 'FUTURE ANSWER'},
        {'message_id': 'future', '发送时间': '2026-01-03T10:00:00', 'message_text': 'FUTURE ANSWER'},
        {'message_id': 'm2', '发送时间': '2026-01-01T10:01:00', 'message_text': 'Thank you.'},
    ], 'orders': [
        {'订单号': 'o1', '下单时间': '2025-12-31T10:00:00', '实付金额(元)': 100, '发货时间': '2026-01-02T10:00:00', '物流单号': 'FUTURE TRACKING', '订单状态': 'FINAL'},
        {'订单号': 'o2', '下单时间': '2026-01-02T10:00:00'},
        {'订单号': 'o3'},
    ], 'tickets': [
        {'工单号': 't1', '创建时间': '2026-01-01T09:00:00', '处理方案': 'FUTURE ANSWER', '工单状态': 'FINAL', '补发物流单号': 'FUTURE TRACKING'},
        {'工单号': 't2', '创建时间': '2026-01-02T10:00:00'},
        {'工单号': 't3'},
    ], 'attachments': [
        {'messageId': 'm1', 'time': '2026-01-01T10:00:00'},
        {'messageId': 'future', 'time': '2026-01-03T10:00:00'},
        {'messageId': 'm2', 'time': '2026-01-02T10:00:00'},
    ]}]}

def answer():
    return {'customer_concern': 'Inspect photo', 'intent': {'label': 'enquiry', 'explanation': 'Asked to inspect', 'evidence_ids': ['m1']}, 'emotion': {'label': 'neutral', 'intensity': 'low', 'explanation': 'Neutral wording', 'evidence_ids': ['m1']}, 'outstanding_issue': 'Needs verification', 'service_priority': {'level': 'medium', 'explanation': 'Needs human verification', 'evidence_ids': ['m1']}, 'potential_risk': {'level': 'low', 'triggers': [], 'explanation': 'No explicit risk', 'evidence_ids': ['m1']}, 'suggested_action': {'steps': ['Verify evidence'], 'verification_needed': []}, 'draft_reply': 'I will check this.', 'evidence': [{'id': 'm1', 'supports': 'Photo enquiry'}], 'missing_information': [], 'safety_notes': []}

class PlumbingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.assets = self.root / 'evaluation/assets'
        self.assets.mkdir(parents=True)
        (self.assets / 'fixture.png').write_bytes(PNG)
        self.row = {'case_id': 'FIXTURE', 'message_id': 'm1', 'status': 'frozen', 'synthetic': False, 'file': 'fixture.png', 'sha256': hashlib.sha256(PNG).hexdigest()}
        self.write_manifest([self.row])
        self.loader = patch.object(backend, 'load_dataset', return_value=dataset())
        self.loader.start()
        self.addCleanup(self.loader.stop)

    def write_manifest(self, rows):
        (self.assets / 'image_manifest.json').write_text(json.dumps({'images': rows}), encoding='utf-8')

    def prepared(self):
        return backend.prepare_case('FIXTURE', 'm2')

    def test_cutoff_excludes_future_unknown_and_final_fields(self):
        p = self.prepared()
        self.assertEqual([m['evidence_id'] for m in p['messages']], ['m1', 'm2'])
        self.assertEqual([m['evidence_id'] for m in p['orders']], ['o1'])
        self.assertEqual([m['evidence_id'] for m in p['tickets']], ['t1'])
        self.assertEqual([m['evidence_id'] for m in p['attachments']], ['m1'])
        self.assertEqual(p['orders'][0]['实付金额(元)'], 100)
        text = json.dumps(p)
        for forbidden in ('FUTURE', 'FINAL', 'ANSWER', 'scene_major', 'chat_content'):
            self.assertNotIn(forbidden, text)

    def test_cutoff_required_and_must_belong_to_case(self):
        for cutoff in (None, 'other'):
            with self.assertRaises(ValueError): backend.prepare_case('FIXTURE', cutoff)

    def test_real_bytes_and_binding(self):
        p, parts, audit = attach_images(self.root, self.prepared())
        self.assertTrue(p['attachments'][0]['available'])
        self.assertEqual(base64.b64decode(parts[1]['image_url']['url'].split(',')[1]), PNG)
        self.assertEqual(audit[0]['sha256'], self.row['sha256'])
        p, parts, _ = attach_images(self.root, self.prepared(), 'text')
        self.assertEqual(parts, [])
        self.assertFalse(p['attachments'][0]['available'])

    def test_other_case_and_future_mapping_not_read(self):
        rows = [{**self.row, 'case_id': 'OTHER', 'file': 'missing.png'}, {**self.row, 'message_id': 'future', 'file': 'missing.png'}]
        self.write_manifest(rows)
        self.assertEqual(attach_images(self.root, self.prepared())[1], [])

    def test_rejects_unfrozen_modified_traversal_and_undisclosed(self):
        for change in ({'status': 'draft'}, {'sha256': 'wrong'}, {'file': '../outside.png'}, {'synthetic': True}, {'synthetic': None}):
            with self.subTest(change=change):
                self.write_manifest([{**self.row, **change}])
                with self.assertRaises(ValueError): attach_images(self.root, self.prepared())

    def test_duplicate_binding_rejected(self):
        self.write_manifest([self.row, self.row])
        with self.assertRaises(ValueError): attach_images(self.root, self.prepared())

    def fake_client(self, outputs, requests):
        def create(**kwargs):
            requests.append(kwargs)
            output = outputs.pop(0)
            if isinstance(output, Exception): raise output
            return NS(id='fake', model='fixture-model', usage=NS(prompt_tokens=10, completion_tokens=5, total_tokens=15), choices=[NS(message=NS(content=json.dumps(output)), finish_reason='stop')])
        return NS(chat=NS(completions=NS(create=create)))

    def test_generation_review_retry_images_and_trace(self):
        requests = []
        client = self.fake_client([answer(), {}, answer()], requests)
        with patch.object(backend, 'ROOT', self.root), patch.object(backend, 'qwen_config', return_value=('SECRET', 'https://example.invalid', 'fixture-model')), patch.object(backend, 'OpenAI', return_value=client):
            result = backend.analyse_case('FIXTURE', 'm2')
        self.assertEqual(len(requests), 3)
        for request in requests:
            parts = request['messages'][1]['content']
            self.assertEqual(base64.b64decode(parts[-1]['image_url']['url'].split(',')[1]), PNG)
        trace = json.loads(next((self.root / 'evaluation/runs').glob('*/trace.json')).read_text(encoding='utf-8'))
        self.assertEqual(trace['known_usage']['total_tokens'], 45)
        self.assertEqual(result['usage']['total_tokens'], 45)
        self.assertEqual(trace['status'], 'completed')
        for key in ('initial_analysis', 'reviewed_analysis', 'guardrail_audit', 'post_guardrails', 'final_response'):
            self.assertIn(key, trace['stages'])
        self.assertNotIn('SECRET', json.dumps(trace))
        self.assertNotIn('base64,', json.dumps(trace))
        self.assertIn('evaluation/assets/image_manifest.json', trace['file_hashes'])

    def test_api_failure_is_logged_without_error_secret(self):
        trace = RunTrace(self.root, 'FIXTURE', 'm2', 'text')
        client = self.fake_client([RuntimeError('SECRET')], [])
        with self.assertRaises(RuntimeError) as caught: trace.complete(client, model='fixture')
        trace.finish(error=caught.exception)
        saved = trace.path.read_text(encoding='utf-8')
        self.assertNotIn('SECRET', saved)
        self.assertFalse(trace.data['usage_complete'])
        self.assertEqual(trace.data['status'], 'failed')

if __name__ == '__main__': unittest.main()
