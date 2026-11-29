"""Closed is not the same as recovered: rule-based reading of how each chat ended. No model call, no paid call."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import followups  # noqa: E402
import recovery_check as rc  # noqa: E402


def chat(*lines, tickets=()):
    """A small conversation: ('买家' | '客服', text) pairs."""
    return {'id': 'T1', 'buyer': '测t**', 'subscene': '测试', 'tickets': [{'工单状态': t} for t in tickets],
            'messages': [{'角色': role, 'message_text': text, '发送时间': f'2026-05-01 10:0{i}:00', 'message_id': f'M{i}'} for i, (role, text) in enumerate(lines)]}


class Endings(unittest.TestCase):



    def test_only_the_customers_words_are_read(self):
        row = rc.read(chat(('买家', '你好'), ('客服', '我们会投诉快递公司，哼'), ('买家', '好的谢谢')))
        self.assertEqual((row['started'], row['ended']), ('calm', 'recovered'))
        self.assertIsNone(rc.read(chat(('客服', '您好'))))

    def test_a_closed_ticket_is_reported_beside_the_ending(self):
        row = rc.read(chat(('买家', '少发了！！'), ('买家', '下不为例啊'), tickets=('进行中', '已完结')))
        self.assertEqual((row['ended'], row['ticket_status'], row['closed_on_paper']), ('not_recovered', '已完结', True))
        self.assertFalse(rc.read(chat(('买家', '少发了！！'), ('买家', '下不为例啊')))['closed_on_paper'])


class RealChats(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.board = rc.overview()



    def test_held_out_test_cases_never_appear(self):
        seen = {r['case_id'] for r in self.board['not_recovered_rows'] + self.board['waiting_rows']}
        self.assertFalse(seen & rc.HELD_OUT)
        self.assertIsNone(rc.for_case('S00018'))



if __name__ == '__main__':
    unittest.main()
