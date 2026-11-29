"""Extra retrieval-scope checks for Section 6. Local data only; no Qwen calls."""
import glob
import json
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import knowledge

ROOT = Path(__file__).resolve().parents[1]
TODAY = date(2026, 9, 29)
AU = {'market': 'AU', 'brand': 'loreal_paris'}
FILLER = dict(AU, product_id='au-revitalift-filler-cleanser')
POWER_AGE = dict(AU, product_id='au-men-expert-power-age-cleanser')
INGREDIENT_QUERY = '这款洁面含香精或酒精吗 cleanser fragrance alcohol ingredient'


def ids(chunks):
    return [c['evidence_id'] for c in chunks]


class KnowledgeScopeTests(unittest.TestCase):
    def test_unidentified_product_gets_no_product_facts(self):
        for scope in (dict(AU), dict(AU, product_id=None), dict(AU, product_id='')):
            chunks, _ = knowledge.retrieve(ROOT, INGREDIENT_QUERY, scope, '2026-09-29', TODAY)
            self.assertFalse([c for c in chunks if c['kind'] == 'product'], scope)

    def test_products_never_receive_each_others_facts(self):
        filler, _ = knowledge.retrieve(ROOT, INGREDIENT_QUERY, FILLER, '2026-09-29', TODAY)
        power, _ = knowledge.retrieve(ROOT, INGREDIENT_QUERY, POWER_AGE, '2026-09-29', TODAY)
        self.assertEqual([c for c in ids(filler) if c.startswith('KB-AU-') and 'CLEANSER' in c], ['KB-AU-FILLER-CLEANSER'])
        self.assertEqual([c for c in ids(power) if c.startswith('KB-AU-') and 'CLEANSER' in c], ['KB-AU-POWER-AGE-CLEANSER'])

    def test_development_cases_never_receive_australian_sources(self):
        """Since 2 Oct 2026 the case date no longer hides non-law sources, so scope must: competition cases use the
        Chinese rule scope and never receive Australian product, contact or website-terms pages."""
        for case_id, cutoff in backend.DEFAULT_DEMO_CUTOFFS.items():
            when = backend.prepare_case(case_id, cutoff)['cutoff_time']
            chunks, _ = knowledge.retrieve(ROOT, INGREDIENT_QUERY + ' refund 退款 contact 联系 电话', knowledge.DEFAULT_RULE_SCOPE, when, TODAY)
            self.assertFalse([c['evidence_id'] for c in chunks if c['market'] != 'CN'], (case_id, when))

    def test_site_terms_are_never_presented_as_refund_policy(self):
        data, _ = knowledge.catalogue(ROOT)
        terms = [row for row in data['sources'] if row['kind'] == 'site_terms']
        self.assertTrue(terms)
        for row in terms:
            self.assertIn('Not an approved refund policy', row['limitations'])
        self.assertIn('Do not treat website terms as transaction policies', knowledge.RAG_PROMPT)

    def test_no_reference_answer_text_in_knowledge_base(self):
        """No 30-character run of the knowledge base appears in the evaluation reference documents (read only)."""
        data, _ = knowledge.catalogue(ROOT)
        kb = ' '.join(r['title'] + ' ' + r['summary'] + ' ' + r['limitations'] + ' ' + ' '.join(r['keywords']) for r in data['sources'])
        windows = {kb[i:i + 30] for i in range(len(kb) - 29)}
        files = glob.glob(str(ROOT / 'evaluation/owner-review-v1/*.md')) + [str(ROOT / 'evaluation/YOUXUAN_REFERENCE_DRAFTS.md')]
        for name in files:
            if not Path(name).is_file():
                continue
            text = Path(name).read_text(encoding='utf-8')
            overlap = [text[i:i + 30] for i in range(len(text) - 29) if text[i:i + 30] in windows]
            self.assertEqual(overlap, [], name)


if __name__ == '__main__':
    unittest.main()
