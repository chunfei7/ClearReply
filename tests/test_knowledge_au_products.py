"""Extra official L'Oréal Paris Australia product pages and the preview route. No Qwen calls."""
import io
import json
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import knowledge

ROOT = Path(__file__).resolve().parents[1]
TODAY = date(2026, 10, 2)
NEW = {'au-revitalift-filler-ha-serum': 'KB-AU-FILLER-HA-SERUM',
       'au-revitalift-filler-water-cream': 'KB-AU-FILLER-WATER-CREAM',
       'au-revitalift-filler-eye-serum': 'KB-AU-FILLER-EYE-SERUM'}
QUERY = 'fragrance alcohol ingredient how to use 香精 酒精 成分 用法 hyaluronic 玻尿酸'


def product_ids(product_id):
    scope = {'market': 'AU', 'brand': 'loreal_paris', 'product_id': product_id}
    chunks, _ = knowledge.retrieve(ROOT, QUERY, scope, '2026-10-02', TODAY)
    return [c['evidence_id'] for c in chunks if c['kind'] == 'product']


class AuProductTests(unittest.TestCase):
    def test_each_product_only_gets_its_own_page(self):
        for product, source in NEW.items():
            self.assertEqual(product_ids(product), [source], product)

    def test_unidentified_product_gets_no_product_page(self):
        self.assertEqual(product_ids(None), [])

    def test_case_date_does_not_hide_product_page_but_review_date_does(self):
        scope = {'market': 'AU', 'brand': 'loreal_paris', 'product_id': 'au-revitalift-filler-eye-serum'}
        chunks, _ = knowledge.retrieve(ROOT, QUERY, scope, '2026-05-05', TODAY)
        self.assertEqual([c['evidence_id'] for c in chunks if c['kind'] == 'product'], ['KB-AU-FILLER-EYE-SERUM'])
        chunks, _ = knowledge.retrieve(ROOT, QUERY, scope, '2026-05-05', date(2026, 11, 3))
        self.assertEqual(chunks, [])

    def test_fragrance_facts_are_stated_carefully(self):
        data, _ = knowledge.catalogue(ROOT)
        rows = {r['id']: r for r in data['sources']}
        self.assertIn('fragrance free', rows['KB-AU-FILLER-EYE-SERUM']['summary'])
        self.assertIn('PARFUM / FRAGRANCE', rows['KB-AU-FILLER-WATER-CREAM']['summary'])
        self.assertIn('alcohol-free', rows['KB-AU-FILLER-HA-SERUM']['limitations'])
        for source in NEW.values():
            self.assertTrue(rows[source]['url'].startswith('https://www.lorealparis.com.au/'))

    def test_competition_cases_never_get_au_product_pages(self):
        for case_id, cutoff in backend.DEFAULT_DEMO_CUTOFFS.items():
            out, audit = knowledge.augment(ROOT, backend.prepare_case(case_id, cutoff), True)
            self.assertFalse([i for i in audit['matched_ids'] if i.startswith('KB-AU-')], case_id)


class PreviewRouteTests(unittest.TestCase):
    def call(self, payload):
        handler = backend.ServiceStudioHandler.__new__(backend.ServiceStudioHandler)
        body = json.dumps(payload).encode()
        handler.path = '/api/knowledge-preview'
        handler.headers = {'Content-Length': str(len(body))}
        handler.rfile = io.BytesIO(body)
        sent = {}
        handler.send_json = lambda status, data: sent.update(status=int(status), data=data)
        handler.do_POST()
        return sent


    def test_unknown_product_rejected(self):
        self.assertEqual(self.call({'query': 'x', 'product_id': 'made-up-product'})['status'], 400)


if __name__ == '__main__':
    unittest.main()
