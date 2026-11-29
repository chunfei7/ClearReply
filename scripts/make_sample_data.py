"""Write demo/sample_workbook.xlsx: 20 fictional customer chats for the public ClearReply demo.

The competition's own workbook is confidential, so this repository ships a small made-up shop instead. Every name,
product, order number and sentence below was written for this demo. The workbook has the same sheets and columns
as the competition's, so the normal import builds the website data from it:

    python scripts/make_sample_data.py          # writes demo/sample_workbook.xlsx
    python scripts/import_data.py demo/sample_workbook.xlsx
    python scripts/generate_demo_records.py     # refund, courier, packing, member and catalogue records
    python scripts/generate_batch_register.py   # sample buyers per product batch

The chats are built so that every part of the demo has something to show: a reply that gets an amount wrong,
a chat with two problems, two customers reporting the same wrong shade, two reporting a reaction to the same
face-mask batch, two missing the same gift, and a customer who is still unhappy when the ticket is closed.
"""
import json
from datetime import datetime, timedelta
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'demo/sample_workbook.xlsx'
SHOP = '清答示例美妆店'
AGENTS = {'A': f'{SHOP}:小清', 'B': f'{SHOP}:小答', 'S': f'{SHOP}:服务助手'}
FMT = '%Y-%m-%d %H:%M:%S'

# Fictional products: (code, name, price)
LIP_01 = ('CR10101', '示例丝绒唇釉 #01晚霞红', 159)
LIP_05 = ('CR10105', '示例丝绒唇釉 #05珊瑚橘', 159)
FOUNDATION = ('CR20201', '示例柔光粉底液30ml #N02象牙白', 259)
CREAM = ('CR30301', '示例神经酰胺修护面霜50ml', 268)
MASK = ('CR40401', '示例舒缓补水面膜(10片)', 129)
EYE = ('CR50501', '示例保湿眼霜15ml', 199)
GIFTBOX = ('CR60601', '示例焕颜礼盒(面霜50ml+精华30ml)', 599)
SUNSCREEN = ('CR70701', '示例清爽防晒乳SPF50+ 50ml', 169)
SERUM = ('CR80801', '示例玻尿酸保湿精华30ml', 329)

CITIES = {'上海市': '上海市', '杭州市': '浙江省', '成都市': '四川省', '广州市': '广东省', '南京市': '江苏省', '武汉市': '湖北省',
          '西安市': '陕西省', '长沙市': '湖南省', '厦门市': '福建省', '青岛市': '山东省'}


def order(case, n, product, placed, status='交易成功', shipped_after=None, carrier='顺丰速运', city='上海市', qty=1,
          gift=None, note=None, paid=None):
    code, name, price = product
    placed = datetime.strptime(placed, FMT)
    shipped = placed + timedelta(hours=shipped_after) if shipped_after is not None else None
    prefix = {'顺丰速运': 'SF', '圆通快递': 'YT', '中通快递': 'ZT', '韵达快递': 'YD'}[carrier]
    return {'订单号': f'73001{int(case[1:]):05d}{n:09d}', '会话ID': case, '店铺': SHOP, '商品货号': code, '商品名称': name, '数量': qty,
            '单价(元)': price, '实付金额(元)': paid if paid is not None else price * qty, '订单状态': status,
            '下单时间': placed.strftime(FMT), '付款时间': (placed + timedelta(minutes=12)).strftime(FMT),
            '发货时间': shipped.strftime(FMT) if shipped else None, '快递公司': carrier if shipped else None,
            '物流单号': f'{prefix}14{int(case[1:]):05d}{n:06d}' if shipped else None, '收货省': CITIES[city], '收货市': city,
            '赠品': gift, '买家留言': note}


# Each chat: id, buyer, scene, sub-scene, orders, tickets (sheet, fields), messages (time, who, text).
# who: 'C' = customer, 'A'/'B' = agents, 'S' = shop system message.
CHATS = []


def chat(cid, buyer, scene, sub, orders, messages, tickets=()):
    CHATS.append({'id': cid, 'buyer': buyer, 'scene': scene, 'sub': sub, 'orders': orders, 'tickets': list(tickets), 'messages': messages})


# 1. Moment 2: an agent already told the customer the wrong refund amount (26.8 instead of 268).
chat('S10001', '苏m**', '订单服务', '退款迟迟不到账',
     [order('S10001', 1, CREAM, '2026-06-02 20:14:00', status='交易关闭', city='杭州市')],
     [('2026-06-11 09:02:10', 'C', '你好，我这个面霜退款申请一个多星期了，钱到现在还没到'),
      ('2026-06-11 09:03:02', 'A', '您好，这边帮您查一下退款记录，请稍等'),
      ('2026-06-11 09:06:40', 'A', '查到已经为您退款26.8元，请您耐心等待到账哦'),
      ('2026-06-11 09:08:15', 'C', '26.8？我付的是268啊，而且到现在一分钱都没收到，急死了'),
      ('2026-06-11 09:09:30', 'C', '你们到底退了多少，什么时候能到？')])

# 2 and 3. Moment 1 (two problems in one chat) and moment 4 (two reactions to the same face-mask batch).
chat('S10002', '叶q**', '不良反应', '泛红刺痒',
     [order('S10002', 1, MASK, '2026-06-03 21:40:00', shipped_after=14, carrier='中通快递', city='成都市')],
     [('2026-06-09 19:20:05', 'C', '你好，这个面膜我用了两次，脸颊发红还刺痒，已经停用了'),
      ('2026-06-09 19:20:40', 'C', '剩下的8片我不想用了，能退吗？'),
      ('2026-06-09 19:22:10', 'B', '您好，非常抱歉给您带来不适，请问现在皮肤情况怎么样了？'),
      ('2026-06-09 19:24:30', 'C', '停了一天好一点了，还有点红。我是敏感肌，之前用别的面膜没这样过')],
     [('不良反应工单', {'工单号': 'BL740010000021', '关联订单号': None, '创建时间': '2026-06-09 19:30:00', '使用商品': MASK[1],
                     '症状描述': '脸颊发红、刺痒', '不适部位': '脸颊', '用后多久出现': '使用后约半小时', '是否停用': '是', '是否就医': '否',
                     '肤质': '敏感肌', '年龄': 27, '类型': '轻微不适', '任务状态': '处理中', '处理人': '小答', '产品批次号': None, '完成时间': None})])

chat('S10003', '何t**', '不良反应', '泛红刺痒',
     [order('S10003', 2, MASK, '2026-06-04 12:05:00', shipped_after=20, carrier='中通快递', city='武汉市')],
     [('2026-06-10 22:11:00', 'C', '敷完这个面膜半小时脸就红了，还有点痒'),
      ('2026-06-10 22:11:30', 'C', '是不是这批有问题？我闺蜜用同款没事'),
      ('2026-06-10 22:13:05', 'A', '您好，很抱歉给您带来困扰，请先停用并用清水洗净，我们马上帮您登记'),
      ('2026-06-10 22:15:40', 'C', '已经洗掉了，现在好些了，就是想知道到底怎么回事')])

# 4 to 8. Moment 4: two customers got the wrong lipstick shade; three others bought the same lipstick.
chat('S10004', '朱y**', '补发换货', '错发色号',
     [order('S10004', 1, LIP_01, '2026-06-01 10:20:00', status='已发货', shipped_after=6, carrier='圆通快递', city='南京市')],
     [('2026-06-05 14:02:00', 'C', '你好，我买的是#01晚霞红，收到的是#05珊瑚橘'),
      ('2026-06-05 14:02:30', 'C', '盒子都没拆，能换吗？'),
      ('2026-06-05 14:04:10', 'A', '您好，非常抱歉发错了色号，麻烦您拍一下外盒色号标签给我们'),
      ('2026-06-05 14:06:45', 'C', '照片发你了，盒子底部写的就是#05'),
      ('2026-06-05 14:08:20', 'A', '收到，这边为您登记换货，请您稍等'),
      ('2026-06-05 14:10:02', 'C', '好的，新的寄出来告诉我一声，我等着用')],
     [('补发换货工单', {'工单号': 'BH740010000041', '关联订单号': None, '工单类型': '换货', '售后原因': '换货-错发色号',
                     '发出商品货号': LIP_01[0], '发出商品名称': LIP_01[1], '数量': 1, '原订单物流单号': None, '补发物流单号': None,
                     '快递公司': '圆通快递', '发货仓库': '华东一仓', '工单状态': '处理中', '客诉加急': '否', '处理人': '小清',
                     '创建时间': '2026-06-05 14:09:00', '完成时间': None})])

chat('S10005', '吴k**', '补发换货', '错发色号',
     [order('S10005', 2, LIP_01, '2026-06-02 08:45:00', status='已发货', shipped_after=9, carrier='圆通快递', city='青岛市')],
     [('2026-06-06 20:31:00', 'C', '拆开一看颜色不对，我拍的是#01，收到的是#05'),
      ('2026-06-06 20:31:20', 'C', '这是第二次在你们家买了，第一次没出过错'),
      ('2026-06-06 20:33:15', 'B', '您好，实在抱歉，请问外盒和膏体都是#05吗？'),
      ('2026-06-06 20:35:00', 'C', '对，都是#05珊瑚橘，我要的是晚霞红')])

chat('S10006', '郑p**', '产品咨询', '色号选择',
     [order('S10006', 3, LIP_01, '2026-06-01 16:00:00', status='已发货', shipped_after=5, carrier='圆通快递', city='广州市')],
     [('2026-06-03 11:20:00', 'C', '我刚买了#01晚霞红，还没到，想问下黄皮适合吗？'),
      ('2026-06-03 11:22:30', 'A', '您好，#01是偏暖的砖红色，黄皮上很显气色哦'),
      ('2026-06-03 11:23:10', 'C', '好的谢谢，那我等收到试试')])

chat('S10007', '冯r**', '物流服务', '物流查询',
     [order('S10007', 4, LIP_01, '2026-06-02 19:30:00', status='已发货', shipped_after=12, carrier='圆通快递', city='西安市')],
     [('2026-06-04 09:10:00', 'C', '你好，我的唇釉到哪了？'),
      ('2026-06-04 09:11:20', 'B', '您好，包裹已从华东一仓发出，目前在运输途中，预计后天送达'),
      ('2026-06-04 09:12:00', 'C', '好的，谢谢')])

chat('S10008', '钱s**', '其他服务', '好评回访',
     [order('S10008', 5, LIP_01, '2026-05-28 13:00:00', status='交易成功', shipped_after=4, carrier='圆通快递', city='长沙市')],
     [('2026-06-04 15:00:00', 'S', '【清答会员日】送您一张满200减20优惠券，3天内可在店铺首页领取~'),
      ('2026-06-04 15:30:00', 'A', '您好，您购买的唇釉已签收一周啦，使用感受怎么样呀？'),
      ('2026-06-04 15:41:00', 'C', '颜色挺好看的，就是有点干，整体还可以')])

# 9. Moment 3: the courier ticket was closed, but the customer is still unhappy.
chat('S10009', '周n**', '物流异常', '显示签收未收到',
     [order('S10009', 1, SUNSCREEN, '2026-06-01 22:10:00', status='交易成功', shipped_after=10, carrier='韵达快递', city='厦门市')],
     [('2026-06-06 10:05:00', 'C', '物流显示前天就签收了，可我根本没收到'),
      ('2026-06-06 10:06:30', 'B', '您好，显示是放在快递柜了，麻烦您看一下小区的快递柜'),
      ('2026-06-06 10:20:00', 'C', '快递柜我找过了，没有，也没收到取件码'),
      ('2026-06-06 10:22:10', 'B', '好的，这边已经联系快递员核实了，工单先为您完结，有消息会通知您'),
      ('2026-06-06 10:25:40', 'C', '完结了？东西都没收到你们就完结了？算了，你们看着办吧')],
     [('物流工单', {'工单号': 'WL740010000091', '关联订单号': None, '问题类型': '显示签收未收到', '问题包裹物流单号': None,
                  '快递公司': '韵达快递', '发货仓': '华南一仓', '处理方案': '已联系快递员核实，建议顾客查看快递柜', '工单状态': '已完结',
                  '处理人': '小答', '收货省': '福建省', '收货市': '厦门市', '订单实付(元)': 169,
                  '创建时间': '2026-06-06 10:21:00', '完成时间': '2026-06-06 10:23:00'})])

# 10. Moment 1: a question for the product advisor.
chat('S10010', '孙l**', '产品咨询', '套装搭配推荐',
     [order('S10010', 1, SERUM, '2026-05-20 20:00:00', status='交易成功', shipped_after=8, carrier='顺丰速运', city='上海市')],
     [('2026-06-07 21:00:00', 'C', '你好，我是干皮，最近换季脸有点紧绷'),
      ('2026-06-07 21:00:40', 'C', '之前买的玻尿酸精华在用，想再配一套早晚护肤，预算500左右，有推荐吗？'),
      ('2026-06-07 21:02:30', 'A', '您好，收到，这边根据您在用的精华帮您搭配一下')])

# 11. A parcel stuck in transit.
chat('S10011', '陈h**', '物流异常', '物流停滞疑似丢件',
     [order('S10011', 1, FOUNDATION, '2026-06-03 09:00:00', status='已发货', shipped_after=7, carrier='顺丰速运', city='成都市')],
     [('2026-06-09 18:00:00', 'C', '物流四天没更新了，一直停在转运中心'),
      ('2026-06-09 18:00:30', 'C', '是不是丢了？我周末要用的'),
      ('2026-06-09 18:02:10', 'B', '您好，这边帮您查一下物流记录，请稍等')])

# 12. Price protection.
chat('S10012', '黄w**', '退款打款', '大促价保补差',
     [order('S10012', 1, SERUM, '2026-06-05 10:00:00', status='交易成功', shipped_after=6, carrier='顺丰速运', city='南京市')],
     [('2026-06-08 12:00:00', 'C', '我5号买的精华329，今天活动价变299了'),
      ('2026-06-08 12:00:40', 'C', '你们不是说保价吗？能补我30块差价吗'),
      ('2026-06-08 12:02:20', 'A', '您好，这边帮您提交价保申请，请稍等')])

# 13 and 14. Moment 4: two customers are missing the same eye-cream gift.
chat('S10013', '王j**', '补发换货', '漏发赠品',
     [order('S10013', 1, EYE, '2026-06-02 11:00:00', status='已发货', shipped_after=6, carrier='中通快递', city='杭州市', gift='示例眼霜小样5ml')],
     [('2026-06-06 16:00:00', 'C', '收到眼霜了，但是页面写的送一支5ml小样，盒子里没有'),
      ('2026-06-06 16:01:40', 'A', '您好，非常抱歉，麻烦您确认一下包裹里的小盒子和填充物'),
      ('2026-06-06 16:05:00', 'C', '都翻过了，真的没有')])

chat('S10014', '刘c**', '补发换货', '漏发赠品',
     [order('S10014', 2, EYE, '2026-06-03 15:00:00', status='已发货', shipped_after=5, carrier='中通快递', city='武汉市', gift='示例眼霜小样5ml')],
     [('2026-06-07 10:30:00', 'C', '我的眼霜赠品没收到，小样呢？'),
      ('2026-06-07 10:32:00', 'B', '您好，这边帮您核实一下发货记录'),
      ('2026-06-07 10:35:20', 'C', '好的，麻烦快点，买的时候就是冲着赠品去的')])

# 15. Pregnancy question: health and safety plus product advice.
chat('S10015', '许a**', '产品咨询', '孕妇可用咨询',
     [order('S10015', 1, SERUM, '2026-06-06 20:00:00', status='已发货', shipped_after=10, carrier='顺丰速运', city='广州市')],
     [('2026-06-08 09:00:00', 'C', '你好，我怀孕四个月了，这个玻尿酸精华能用吗？'),
      ('2026-06-08 09:01:30', 'A', '您好，恭喜您，这边帮您看一下产品信息')])

# 16. Invoice.
chat('S10016', '马d**', '订单服务', '发票申请',
     [order('S10016', 1, GIFTBOX, '2026-05-25 10:00:00', status='预售-交易成功', shipped_after=200, carrier='顺丰速运', city='上海市')],
     [('2026-06-08 14:00:00', 'C', '你好，礼盒收到了，我需要开公司抬头的增值税普通发票'),
      ('2026-06-08 14:02:00', 'B', '您好，可以的，麻烦提供一下公司名称和税号')])

# 17. Points; this customer also bought the eye cream, so they get the missing-gift reminder.
chat('S10017', '林b**', '会员服务', '积分兑换咨询',
     [order('S10017', 1, EYE, '2026-06-01 09:30:00', status='交易成功', shipped_after=7, carrier='中通快递', city='青岛市', gift='示例眼霜小样5ml')],
     [('2026-06-07 20:00:00', 'C', '我的积分怎么少了500？'),
      ('2026-06-07 20:01:30', 'A', '您好，这边帮您查一下积分记录'),
      ('2026-06-07 20:03:00', 'C', '我没印象换过东西啊')])

# 18. Seven-day return.
chat('S10018', '罗v**', '售后退货', '七天无理由退货',
     [order('S10018', 1, FOUNDATION, '2026-06-04 18:00:00', status='交易成功', shipped_after=6, carrier='顺丰速运', city='长沙市')],
     [('2026-06-08 19:00:00', 'C', '粉底液没拆封，色号买深了，想七天无理由退'),
      ('2026-06-08 19:01:30', 'B', '您好，可以的，请问外包装塑封还在吗？'),
      ('2026-06-08 19:02:20', 'C', '在的，完全没动过')],
     [('售后退货工单', {'工单号': 'TH740010000181', '关联订单号': None, '退货原因': '七天无理由', '包裹类型': '未拆封', '是否异常': '否',
                     '签收建议': '正常签收', '退货物流单号': None, '快递公司': '顺丰速运', '退款编号': None, '任务状态': '待寄回',
                     '处理人': '小答', '创建时间': '2026-06-08 19:03:00', '完成时间': None})])

# 19. A livestream promise.
chat('S10019', '宋f**', '订单服务', '直播间承诺纠纷',
     [order('S10019', 1, FOUNDATION, '2026-06-05 20:40:00', status='已发货', shipped_after=12, carrier='顺丰速运', city='西安市')],
     [('2026-06-07 11:00:00', 'C', '昨天直播间主播说下单送一支同款小样，我收到的包裹里没有'),
      ('2026-06-07 11:01:00', 'C', '我就是听了这个才下单的'),
      ('2026-06-07 11:02:30', 'A', '您好，这边帮您核实一下直播活动的规则')])

# 20. Presale balance.
chat('S10020', '谢e**', '订单服务', '预售尾款咨询',
     [order('S10020', 1, GIFTBOX, '2026-06-01 20:00:00', status='预售-待付尾款', city='上海市')],
     [('2026-06-06 13:00:00', 'C', '礼盒的尾款什么时候付？会不会忘了付定金就没了'),
      ('2026-06-06 13:01:40', 'B', '您好，尾款会在活动开始当天开放支付，我们会提前提醒您哦')])


def rows():
    messages, orders, tickets = [], [], {}
    for c in CHATS:
        for o in c['orders']:
            orders.append(dict(o, 买家昵称=c['buyer']))
        first_order = c['orders'][0]['订单号'] if c['orders'] else None
        ticket_ids = []
        for sheet, t in c['tickets']:
            row = dict(t, 会话ID=c['id'], 买家昵称=c['buyer'], 店铺=SHOP)
            row['关联订单号'] = row.get('关联订单号') or first_order
            for field in ('原订单物流单号', '问题包裹物流单号'):
                if field in row and not row[field]:
                    row[field] = c['orders'][0]['物流单号']
            tickets.setdefault(sheet, []).append(row)
            ticket_ids.append(row['工单号'])
        for i, (at, who, text) in enumerate(c['messages'], 1):
            agent = who != 'C'
            messages.append({'会话ID': c['id'], '消息序号': i, 'message_id': f"{c['id']}-M{i}", '发送时间': at,
                             '角色': '系统推送' if who == 'S' else '客服' if agent else '买家', '买家昵称': c['buyer'],
                             '发送方': AGENTS[who] if agent else c['buyer'], '店铺': SHOP, 'scene_major': c['scene'],
                             'scene_minor': c['sub'], 'is_target_buyer_message': 0 if agent else 1, 'message_text': text,
                             '内容类型': '文本', 'chat_content': json.dumps([{'index': 0, 'content': text}], ensure_ascii=False),
                             'category': 'SHOP_DAILY_ACTIVITY' if who == 'S' else 'service', 'image_path': None,
                             '关联订单号': first_order, '关联工单号': ticket_ids[0] if ticket_ids and i > 1 else None})
    return messages, orders, tickets


def main():
    messages, orders, tickets = rows()
    book = openpyxl.Workbook()
    about = book.active
    about.title = '数据说明'
    about.append(['ClearReply public demo data: 20 fictional chats for a made-up shop. Not competition data, not real people.'])
    for title, table in [('聊天记录', messages), ('订单', orders)] + sorted(tickets.items()):
        sheet = book.create_sheet(title)
        columns = list(dict.fromkeys(k for row in table for k in row))
        sheet.append(columns)
        for row in table:
            sheet.append([row.get(k) for k in columns])
    OUT.parent.mkdir(exist_ok=True)
    book.save(OUT)
    print(f'Wrote {OUT.relative_to(ROOT)}: {len(CHATS)} chats, {len(messages)} messages, {len(orders)} orders, '
          f'{sum(len(t) for t in tickets.values())} tickets')


if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')   # Chinese output on any Windows console
    main()
