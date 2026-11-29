"""Step 17b: Chinese consumer-rights and cosmetics-safety rules. Local data only; no Qwen calls."""
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import knowledge

ROOT = Path(__file__).resolve().parents[1]
TODAY = date(2026, 10, 2)
CN = {'market': 'CN'}
RULE_IDS = {'KB-CN-CPL-25', 'KB-CN-CPL-24', 'KB-CN-7DAY-MEASURES', 'KB-CN-ECL-20', 'KB-CN-COSMETIC-ADR'}


def ids(query, scope=CN, as_of='2026-05-05', today=TODAY):
    chunks, _ = knowledge.retrieve(ROOT, query, scope, as_of, today)
    return [c['evidence_id'] for c in chunks]


class CatalogueTests(unittest.TestCase):
    def test_rule_rows_are_official_and_dated(self):
        data, _ = knowledge.catalogue(ROOT)
        rows = [r for r in data['sources'] if r['id'] in RULE_IDS]
        self.assertEqual({r['id'] for r in rows}, RULE_IDS)
        for row in rows:
            self.assertIn(row['kind'], knowledge.RULE_KINDS)
            self.assertTrue(knowledge.approved_url(row['url']), row['id'])
            self.assertTrue(row['url'].split('/')[2].endswith('.gov.cn'))
            date.fromisoformat(row['effective_from'])
            self.assertIsNone(row['product_id'])
            self.assertTrue(row['limitations'])

    def test_rule_versions_checked_for_case_date(self):
        """Agreed 17b rule: each copied law version was in force on the case date (5 May 2026)."""
        data, _ = knowledge.catalogue(ROOT)
        for row in (r for r in data['sources'] if r['kind'] in knowledge.RULE_KINDS):
            check = row.get('in_force_check') or {}
            self.assertEqual(check.get('case_date'), '2026-05-05', row['id'])
            self.assertEqual(check.get('result'), 'in force on case date', row['id'])
            self.assertLessEqual(date.fromisoformat(row['effective_from']), date(2026, 5, 5), row['id'])
        seven_day = next(r for r in data['sources'] if r['id'] == 'KB-CN-7DAY-MEASURES')
        self.assertEqual(seven_day['effective_from'], '2020-10-23')

    def test_only_laws_are_filtered_by_case_date(self):
        product = {'kind': 'product', 'verified_on': '2026-10-02', 'effective_from': '2030-01-01'}
        self.assertEqual(knowledge.available_from(product), date.min)
        law = {'kind': 'law', 'verified_on': '2026-10-02', 'effective_from': '2019-01-01'}
        self.assertEqual(knowledge.available_from(law), date(2019, 1, 1))

    def test_unofficial_hosts_rejected(self):
        for url in ('http://www.gov.cn/x', 'https://example.com/x', 'https://gov.cn.example.com/x'):
            self.assertFalse(knowledge.approved_url(url), url)


class RetrievalTests(unittest.TestCase):

    def test_rules_apply_from_effective_date_not_check_date(self):
        # Checked on 2 Oct 2026, but in force since 2014-2022, so available for a May 2026 case.
        self.assertIn('KB-CN-COSMETIC-ADR', ids('脸过敏红肿', as_of='2026-05-05'))
        # Not yet in force: the adverse-reaction rules began on 2022-10-01.
        self.assertNotIn('KB-CN-COSMETIC-ADR', ids('脸过敏红肿', as_of='2022-09-30'))
        self.assertNotIn('KB-CN-ECL-20', ids('快递丢件', as_of='2018-12-31'))

    def test_review_date_still_enforced(self):
        self.assertEqual(ids('快递丢件', today=date(2026, 11, 3)), [])

    def test_market_scope_required(self):
        self.assertEqual(ids('快递丢件', scope={'market': 'AU'}), [])
        self.assertEqual(ids('快递丢件', scope=None), [])

    def test_china_scope_never_returns_product_facts(self):
        found = ids('这款洁面有香精和酒精吗 cleanser fragrance alcohol ingredient 成分')
        self.assertFalse([i for i in found if i.startswith('KB-AU-')])

    def test_au_product_scope_does_not_receive_china_rules(self):
        scope = {'market': 'AU', 'brand': 'loreal_paris', 'product_id': 'au-revitalift-filler-cleanser'}
        self.assertFalse([i for i in ids('退货 快递 过敏', scope=scope, as_of='2026-09-29', today=date(2026, 9, 29)) if i.startswith('KB-CN-')])


    def test_rag_prompt_limits_use_of_rules(self):
        for phrase in ('来源不决定客户是否符合条件', '不替代店铺政策', '草稿只说会核实什么', '不得据此承诺结果、拒绝客户或指责客户'):
            self.assertIn(phrase, knowledge.RAG_PROMPT)


PART_B = {'KB-CN-CPLIR-PROMISE', 'KB-CN-CPLIR-LIVESTREAM', 'KB-CN-CPLIR-REFUND', 'KB-CN-ONLINE-TRADE', 'KB-CN-7DAY-REFUND',
          'KB-CN-CPL-20-22', 'KB-CN-CPL-52', 'KB-CN-CPL-INJURY', 'KB-CN-COURIER-MARKET', 'KB-CN-COSMETIC-REG',
          'KB-CN-COSMETIC-LABEL', 'KB-CN-COSMETIC-CLAIMS', 'KB-CN-PLATFORM-PRICE', 'KB-CN-PROMOTION',
          'KB-CN-PIPL-SENSITIVE', 'KB-CN-TAX-INVOICE', 'KB-CN-REVIEW-REWARD', 'KB-CN-CIVIL-DEPOSIT',
          'KB-CN-GUIDE-ADR', 'KB-CN-GUIDE-PREGNANCY', 'KB-CN-GUIDE-LOOKUP', 'KB-CN-GUIDE-PRICE-PROTECTION'}


class PartBSourceTests(unittest.TestCase):
    """Step 17b Part B: 18 laws and regulations plus 4 official guidance pages, all general Chinese sources."""
    def rows(self):
        data, _ = knowledge.catalogue(ROOT)
        return {r['id']: r for r in data['sources'] if r['id'] in PART_B}

    def test_sources_are_official_general_and_chinese(self):
        rows = self.rows()
        self.assertEqual(set(rows), PART_B)
        for row in rows.values():
            self.assertTrue(knowledge.approved_url(row['url']), row['id'])
            self.assertEqual((row['market'], row['brand'], row['product_id'], row['status']), ('CN', None, None, 'curated_public'), row['id'])
            self.assertIn(row['kind'], knowledge.RULE_KINDS | {'guidance'}, row['id'])
            self.assertTrue(row['summary'] and row['limitations'] and row['keywords'], row['id'])

    def test_guidance_limited_to_staff_steps(self):
        rows = self.rows()
        self.assertEqual({i for i, r in rows.items() if r['kind'] == 'guidance'},
                         {'KB-CN-GUIDE-ADR', 'KB-CN-GUIDE-PREGNANCY', 'KB-CN-GUIDE-LOOKUP', 'KB-CN-GUIDE-PRICE-PROTECTION'})
        self.assertIn('不得诊断，不得给出用药或护理等治疗建议', rows['KB-CN-GUIDE-ADR']['limitations'])
        self.assertIn('不得说某商品“孕妇可用”或“安全”', rows['KB-CN-GUIDE-PREGNANCY']['limitations'])
        self.assertIn('不得据此拒绝客户', rows['KB-CN-GUIDE-PRICE-PROTECTION']['limitations'])
        self.assertIn('不得据此指责客户', rows['KB-CN-GUIDE-LOOKUP']['limitations'])
        self.assertIn('不得说某商品孕期可用、安全或适合该客户', knowledge.RAG_PROMPT)


    def test_shopping_words_and_product_names_do_not_pull_in_rules(self):
        """PR #17 review: one shopping word or a fictional product name must not retrieve an unrelated law."""
        for query in ('送朋友的，想买个套装，哪套好', '赠品别再漏发了', '再买一支能凑到满减吗'):
            with self.subTest(query=query):
                self.assertNotIn('KB-CN-7DAY-REFUND', ids(query))
        self.assertIn('KB-CN-CPLIR-PROMISE', ids('赠品别再漏发了'))
        for query in ('测试舒缓保湿喷雾什么时候发货', '测试温和洁面乳和测试修护面膜到哪了'):
            with self.subTest(query=query):
                self.assertNotIn('KB-CN-COSMETIC-CLAIMS', ids(query))

    def test_platform_price_rules_only_from_their_effective_date(self):
        self.assertIn('KB-CN-PLATFORM-PRICE', ids('秒杀活动价 满减 优惠券 原价', as_of='2026-05-05'))
        self.assertNotIn('KB-CN-PLATFORM-PRICE', ids('秒杀活动价 满减 优惠券 原价', as_of='2026-04-09'))


def fixture_row(row_id, kind, **fields):
    row = {'id': row_id, 'title': row_id, 'url': 'https://www.nmpa.gov.cn/x', 'brand': None, 'market': 'CN',
           'kind': kind, 'product_id': None, 'verified_on': '2026-10-02', 'review_by': '2026-11-02',
           'status': 'curated_public', 'keywords': ['过敏'], 'summary': 's', 'limitations': 'l'}
    row.update(fields)
    return row


class DateRuleTests(unittest.TestCase):
    """Agreed 2 Oct 2026: laws must be in force on the case date; other sources are a current reference library."""
    def retrieve(self, *rows):
        with tempfile.TemporaryDirectory() as temp:
            (Path(temp) / 'knowledge').mkdir()
            (Path(temp) / 'knowledge/sources.json').write_text(json.dumps({'version': 'test', 'sources': list(rows)}), encoding='utf-8')
            chunks, audit = knowledge.retrieve(temp, '脸过敏', CN, '2026-05-05', TODAY)
        return [c['evidence_id'] for c in chunks], {e['id']: e['reason'] for e in audit['exclusions']}, audit

    def test_guidance_checked_after_the_case_date_is_used(self):
        found, _, audit = self.retrieve(fixture_row('GUIDE', 'guidance'))
        self.assertEqual(found, ['GUIDE'])
        self.assertEqual(audit['date_rule'], knowledge.DATE_RULE)

    def test_law_starting_after_the_case_date_is_not_used(self):
        found, excluded, _ = self.retrieve(fixture_row('LAW', 'law', effective_from='2026-07-04'))
        self.assertEqual((found, excluded), ([], {'LAW': 'not in effect by cutoff'}))

    def test_review_date_and_approved_hosts_still_apply(self):
        found, excluded, _ = self.retrieve(fixture_row('OLD', 'guidance', review_by='2026-10-01'),
                                           fixture_row('BLOG', 'guidance', url='https://example.com/x'))
        self.assertEqual((found, excluded), ([], {'OLD': 'source review expired', 'BLOG': 'unapproved source URL'}))

    def test_brand_or_product_pages_still_need_exact_scope(self):
        found, excluded, _ = self.retrieve(fixture_row('BRAND', 'contact', brand='loreal_paris'),
                                           fixture_row('ITEM', 'product', product_id='cn-some-product'))
        self.assertEqual(found, [])
        self.assertEqual(set(excluded), {'BRAND', 'ITEM'})


if __name__ == '__main__':
    unittest.main()
