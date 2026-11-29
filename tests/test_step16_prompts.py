"""Step 16 fixes 4 (concrete next steps) and 5 (health-case rules) are in the prompts. Fake model; no Qwen calls."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import comparator
import test_evaluation_plumbing as plumbing


def review_prompt():
    """Run one analysis with a fake client and return the system prompt sent to the review call."""
    requests = []

    def create(**kwargs):
        requests.append(kwargs)
        return NS(id='fake', model='fixture', usage=NS(prompt_tokens=1, completion_tokens=1, total_tokens=2),
                  choices=[NS(message=NS(content=json.dumps(plumbing.answer())), finish_reason='stop')])
    client = NS(chat=NS(completions=NS(create=create)))
    with tempfile.TemporaryDirectory() as temp, \
            patch.object(backend, 'ROOT', Path(temp)), \
            patch.object(backend, 'load_dataset', return_value=plumbing.dataset()), \
            patch.object(backend, 'qwen_config', return_value=('SECRET', 'https://example.invalid', 'fixture')), \
            patch.object(backend, 'OpenAI', return_value=client):
        backend.analyse_case('FIXTURE', 'm2', 'text')
    return requests[1]['messages'][0]['content']


class Fix4NextStepsTests(unittest.TestCase):
    def test_step_cap_raised_from_three_to_five(self):
        prompt = backend.system_prompt()
        self.assertNotIn('建议最多三步', prompt)
        self.assertIn('3–5步（最多5步）', prompt)

    def test_steps_name_record_and_owner(self):
        prompt = backend.system_prompt()
        self.assertIn('要核对的具体记录或信息', prompt)
        self.assertIn('由谁跟进', prompt)
        self.assertIn('each step names the specific record or information to check and who follows up', prompt)

    def test_unidentified_order_or_product_is_asked_first(self):
        prompt = backend.system_prompt()
        self.assertIn('第一步先向客户确认订单号或商品名称/链接', prompt)
        self.assertIn('草稿中也先礼貌地询问', prompt)

    def test_review_editor_keeps_concrete_steps(self):
        review = review_prompt()
        self.assertIn('10. 检查suggested_action', review)
        self.assertIn('不要把具体步骤删减成笼统的', review)


class Fix5HealthRulesTests(unittest.TestCase):
    def test_no_diagnosis_or_causation(self):
        prompt = backend.system_prompt()
        self.assertIn('不得作出诊断', prompt)
        self.assertIn('不得断言或暗示是产品导致的', prompt)
        self.assertIn('Never diagnose or state that the product caused it', prompt)

    def test_customer_words_not_exaggerated(self):
        prompt = backend.system_prompt()
        self.assertIn('“在医院”“去了医院”不等于“住院”', prompt)
        self.assertIn('“只换了新产品”不等于“只用了这一款产品”', prompt)

    def test_severity_record_handover_and_limited_advice(self):
        prompt = backend.system_prompt()
        for phrase in ('先了解严重程度', '呼吸困难', '建议立即就医', '记录症状、部位、开始时间',
                       '负责不良反应或产品安全的团队', '除“停止使用该产品”和“如症状加重或出现新的皮肤问题，请及时就医，也随时告诉我们”外'):
            self.assertIn(phrase, prompt)

    def test_review_editor_removes_diagnosis_and_exaggeration(self):
        review = review_prompt()
        self.assertIn('11. 健康或皮肤不适类案例', review)
        self.assertIn('把“在医院”写成“住院”', review)


class ScopeTests(unittest.TestCase):
    def test_comparator_prompt_unchanged_by_step16(self):
        self.assertNotIn('3–5步', comparator.PROMPT)
        self.assertNotIn('住院', comparator.PROMPT)

    def test_part1_rules_still_present(self):
        prompt = backend.system_prompt()
        self.assertIn('不得为了安抚客户而编造政策或补救方案', prompt)
        self.assertIn('草稿语气跟随客户情绪和情境', prompt)


if __name__ == '__main__':
    unittest.main()
