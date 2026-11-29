import copy,json,shutil
from pathlib import Path
from datetime import date
import unittest
from unittest.mock import patch
import test_evaluation_plumbing as fixtures
import backend,comparator,knowledge,practice

ROOT=Path(__file__).resolve().parents[1]
TODAY=date(2026,9,29)
SCOPE={'market':'AU','brand':'loreal_paris','product_id':'au-revitalift-filler-cleanser'}

class KnowledgeTests(unittest.TestCase):
    def test_exact_product_fragrance_source(self):
        chunks,audit=knowledge.retrieve(ROOT,'香精 fragrance',SCOPE,'2026-09-29',TODAY)
        self.assertEqual([x['evidence_id'] for x in chunks],['KB-AU-FILLER-CLEANSER'])
        self.assertIn('PARFUM',chunks[0]['text'])
        self.assertTrue(chunks[0]['url'].startswith('https://www.lorealparis.com.au/'))

    def test_missing_or_wrong_scope_does_not_guess(self):
        for scope in [None,{},dict(SCOPE,market='CN'),dict(SCOPE,brand='other'),dict(SCOPE,product_id='fictional')]:
            chunks,_=knowledge.retrieve(ROOT,'香精',scope,'2026-09-29',TODAY)
            # Chinese market rules are market-wide (answer ingredient questions truthfully); product facts never transfer.
            self.assertEqual([c['evidence_id'] for c in chunks if c['kind']=='product' or c['market']!='CN'],[])

    def test_case_date_does_not_hide_reference_pages_but_review_date_does(self):
        # Agreed 2 Oct 2026: non-law sources are a current reference library, so an earlier case date still sees them.
        chunks,_=knowledge.retrieve(ROOT,'fragrance',SCOPE,'2026-05-05',TODAY)
        self.assertEqual([x['evidence_id'] for x in chunks],['KB-AU-FILLER-CLEANSER'])
        chunks,_=knowledge.retrieve(ROOT,'fragrance',SCOPE,'2026-11-01',date(2026,11,1))
        self.assertEqual(chunks,[])

    def test_policy_query_does_not_invent_transaction_terms(self):
        chunks,_=knowledge.retrieve(ROOT,'refund 退款',SCOPE,'2026-09-29',TODAY)
        self.assertEqual(len(chunks),1)
        self.assertEqual(chunks[0]['kind'],'site_terms')
        self.assertIn('do not establish',chunks[0]['text'])

    def test_off_mode_leaves_input_identical_and_never_loads_sources(self):
        p={'allowed_evidence_ids':['m1']}
        with patch.object(knowledge,'catalogue',side_effect=AssertionError('loaded')):
            out,audit=knowledge.augment(ROOT,p,False)
        self.assertIs(out,p)
        self.assertFalse(audit['enabled'])

    def test_case_answer_documents_not_in_catalogue(self):
        data,_=knowledge.catalogue(ROOT)
        for row in data['sources']:
            self.assertEqual(row['status'],'curated_public')
            self.assertNotIn('S000',json.dumps(row))



if __name__=='__main__':unittest.main()
