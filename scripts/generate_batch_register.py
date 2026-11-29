"""Write demo/batch_register.json: sample buyers for each product batch in the demo business system.

The hackathon data holds only customers who contacted the shop, so it cannot show who else received a batch.
This register stands in for a shop's shipment list. Every row is made up and the file says so.
Same output every run (seeded by batch code). Run: python scripts/generate_batch_register.py
"""
import json
import random
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SURNAMES = '王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾萧田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈'
CITIES = ['上海市', '北京市', '广州市', '深圳市', '杭州市', '成都市', '重庆市', '武汉市', '南京市', '西安市', '苏州市', '天津市', '长沙市', '郑州市',
          '青岛市', '昆明市', '厦门市', '合肥市', '福州市', '沈阳市', '济南市', '宁波市', '东莞市', '佛山市', '南昌市', '贵阳市', '南宁市', '哈尔滨市']


def main():
    demo = json.loads((ROOT / 'demo/business_records.json').read_text(encoding='utf-8'))
    packed = {}
    for record in demo['fulfilment']:
        for line in record['lines']:
            if line.get('batch_code'):
                packed.setdefault(line['batch_code'], {'name': line['name'], 'days': []})['days'].append(record['packed_at'][:10])
    batches = {}
    for code in sorted(packed):
        rng = random.Random('clearreply-batch-register:' + code)
        first = datetime.strptime(min(packed[code]['days']), '%Y-%m-%d')
        span = (datetime.strptime(max(packed[code]['days']), '%Y-%m-%d') - first).days + 6
        batches[code] = [{'ref': f'DEMO-BUYER-{code}-{i:02d}', 'buyer': rng.choice(SURNAMES) + rng.choice('abcdefghjklmnpqrstuvwxyz') + '**',
                          'city': rng.choice(CITIES), 'shipped_on': (first + timedelta(days=rng.randint(-3, span))).strftime('%Y-%m-%d'),
                          'synthetic': True} for i in range(1, rng.randint(34, 46) + 1)]
    rows = ',\n'.join(f'  {json.dumps(code)}: {json.dumps(buyers, ensure_ascii=False)}' for code, buyers in batches.items())
    notice = ('Synthetic sample buyers for the ClearReply demo. Not hackathon data and not real people: a stand-in for a shop shipment '
              'list, so the Team board can show who else received a batch. Always shown as samples.')
    (ROOT / 'demo/batch_register.json').write_text('{\n "synthetic": true,\n "notice": ' + json.dumps(notice) + ',\n "batches": {\n' + rows + '\n }\n}\n', encoding='utf-8')
    print(len(batches), 'batches,', sum(len(v) for v in batches.values()), 'sample buyers')


if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')   # Chinese output on any Windows console
    main()
