"""English view of Chinese content: saved translations, the no-key and offline paths, and the one paid call."""
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import translation  # noqa: E402


class FakeClient:
    """Stands in for the OpenAI client: records each call and answers with fixed English."""
    calls = []
    answer = {}
    rewrite = None      # optional: change what the model sends back (e.g. swap a hidden number)
    kwargs = []

    def __init__(self, **_kwargs):
        self.chat = self
        self.completions = self

    def create(self, **kwargs):
        texts = json.loads(kwargs['messages'][1]['content'])['texts']
        FakeClient.calls.append(texts)
        FakeClient.kwargs.append(kwargs)
        out = [FakeClient.rewrite(t) if FakeClient.rewrite else FakeClient.answer.get(t, t) for t in texts]

        class Reply:
            choices = [type('C', (), {'message': type('M', (), {'content': json.dumps({'translations': out})})})]
            usage = type('U', (), {'total_tokens': 42})
        return Reply()


KEY = lambda: ('test-key', 'https://example.invalid/v1', 'qwen-test')   # noqa: E731
NO_KEY = lambda: ('', '', 'qwen-test')                                   # noqa: E731


class TranslationTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        (self.root / 'demo').mkdir()
        FakeClient.calls, FakeClient.answer, FakeClient.rewrite = [], {}, None

    def shipped(self, items):
        (self.root / 'demo' / 'translations.en.json').write_text(json.dumps(items, ensure_ascii=False), encoding='utf-8')

    def run_it(self, texts, config=KEY, allow_paid=True):
        return translation.translate_texts(texts, config, FakeClient, self.root, allow_paid=allow_paid)

    def test_saved_translation_needs_no_key(self):
        self.shipped({'钱还没到': 'The money has not arrived'})
        out = self.run_it(['钱还没到'], config=NO_KEY)
        self.assertEqual(out['translations'], ['The money has not arrived'])
        self.assertEqual(out['untranslated'], 0)
        self.assertEqual(FakeClient.calls, [])

    def test_new_text_without_key_stays_original_and_says_why(self):
        out = self.run_it(['钱还没到'], config=NO_KEY)
        self.assertEqual(out['translations'], ['钱还没到'])
        self.assertEqual((out['untranslated'], out['reason']), (1, 'no_key'))
        self.assertEqual(FakeClient.calls, [])

    def test_placeholder_workspace_counts_as_no_key(self):
        out = self.run_it(['钱还没到'], config=lambda: ('k', 'https://YOUR_WORKSPACE_ID.example/v1', 'm'))
        self.assertEqual(out['reason'], 'no_key')
        self.assertEqual(FakeClient.calls, [])

    def test_offline_mode_makes_no_call(self):
        out = self.run_it(['钱还没到'], allow_paid=False)
        self.assertEqual((out['translations'], out['reason']), (['钱还没到'], 'offline'))
        self.assertEqual(FakeClient.calls, [])

    def test_one_paid_call_then_saved(self):
        FakeClient.answer = {'钱还没到': 'The money has not arrived'}
        first = self.run_it(['钱还没到', 'Already English'])
        self.assertEqual(first['translations'], ['The money has not arrived', 'Already English'])
        self.assertEqual(len(FakeClient.calls), 1)
        self.assertEqual(FakeClient.calls[0], ['钱还没到'])           # text without Chinese is never sent
        second = self.run_it(['钱还没到'], config=NO_KEY)
        self.assertEqual(second['translations'], ['The money has not arrived'])
        self.assertEqual(len(FakeClient.calls), 1)
        cache = json.loads((self.root / 'data' / 'translations.en.json').read_text(encoding='utf-8'))
        self.assertEqual(cache, {'钱还没到': 'The money has not arrived'})

    def test_runtime_cache_wins_over_shipped_file(self):
        self.shipped({'钱还没到': 'old'})
        (self.root / 'data').mkdir()
        (self.root / 'data' / 'translations.en.json').write_text(json.dumps({'钱还没到': 'new'}), encoding='utf-8')
        self.assertEqual(self.run_it(['钱还没到'], config=NO_KEY)['translations'], ['new'])

    def test_a_changed_number_stays_in_chinese_and_the_rest_is_kept(self):
        def rewrite(t):
            if '退款' in t:
                return re.sub(r'\[KEEP_[^\]]+\]', '286', t)      # the model writes its own number
            return 'The money has not arrived'
        FakeClient.rewrite = rewrite
        out = self.run_it(['退款 268 元', '钱还没到'])
        self.assertEqual(out['translations'], ['退款 268 元', 'The money has not arrived'])
        self.assertEqual((out['untranslated'], out['reason']), (1, 'check_failed'))
        cache = json.loads((self.root / 'data' / 'translations.en.json').read_text(encoding='utf-8'))
        self.assertEqual(cache, {'钱还没到': 'The money has not arrived'})
        self.assertEqual([re.sub(r'KEEP_\w+', 'K', t) for t in FakeClient.calls[1]], ['退款 [K] 元'])   # one stricter retry, that text only
        self.assertIn('never as a digit', FakeClient.kwargs[1]['messages'][0]['content'])

    def test_a_second_try_without_the_invented_digit_is_kept(self):
        FakeClient.rewrite = lambda t: 'Shipped from East China warehouse 1' if len(FakeClient.calls) == 1 else 'Shipped from East China warehouse one'
        out = self.run_it(['包裹已从华东一仓发出'])
        self.assertEqual(out['translations'], ['Shipped from East China warehouse one'])
        self.assertEqual((out['untranslated'], out['reason'], len(FakeClient.calls)), (0, None, 2))

    def test_chinese_left_in_the_english_gets_the_second_try(self):
        FakeClient.rewrite = lambda t: 'Orders of 示例眼霜 arrived' if len(FakeClient.calls) == 1 else 'Orders of the sample eye cream arrived, says 苏m**'
        out = self.run_it(['示例眼霜的订单到了'])
        self.assertEqual(out['translations'], ['Orders of the sample eye cream arrived, says 苏m**'])   # a masked name may stay
        self.assertEqual(len(FakeClient.calls), 2)

    def test_the_call_switches_thinking_off(self):
        FakeClient.answer = {'钱还没到': 'The money has not arrived'}
        self.run_it(['钱还没到'])
        self.assertEqual(FakeClient.kwargs[-1]['extra_body'], {'enable_thinking': False})

    def test_a_lone_yi_is_not_turned_into_a_digit(self):
        self.assertEqual(translation.normalize_quantities('退款申请一个多星期了'), '退款申请一个多星期了')
        self.assertEqual(translation.normalize_quantities('两天后到，退三十元'), '2天后到，退30元')

    def test_save_merges_the_cache_into_the_shipped_file(self):
        self.shipped({'甲': 'A', '乙': 'old'})
        (self.root / 'data').mkdir()
        (self.root / 'data' / 'translations.en.json').write_text(json.dumps({'乙': 'B', '丙': 'C'}), encoding='utf-8')
        self.assertEqual(translation.save_shipped(self.root), 3)
        shipped = json.loads((self.root / 'demo' / 'translations.en.json').read_text(encoding='utf-8'))
        self.assertEqual(shipped, {'丙': 'C', '乙': 'B', '甲': 'A'})


if __name__ == '__main__':
    unittest.main()
