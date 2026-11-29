"""Conservative presentation checks; these do not establish factual correctness."""
import copy
import re

HEALTH_WORDS = r'过敏|红肿|发红|泛红|刺痛|痒|疼|起疹|疹子|脱皮|灼热|肿|医院|就医|看医生|皮炎'
# A legal or medical category applied to the case; only the responsible team can decide it (17b: S00010, S00015).
CASE_LABEL = r'严重(?:化妆品)?不良反应|严重情形|符合.{0,12}?(?:定义|特征|表现|情形)|属于.{0,8}?不良反应|典型(?:的)?(?:化妆品)?不良反应'
# "出现了皮肤不良反应" turns the customer's report into a classification; "皮肤不适" keeps the report without it.
SOFT_LABEL = r'((?:出现了?|陈述了?|表现为)[^，。；]{0,8}?)(?:皮肤|化妆品)?不良反应(?!监测|团队|流程|工单)'
# Before a label, these make it a doubt or a check (需判断是否属于, 疑似不良反应).
LABEL_DOUBT = r'不|没|无|未|非|是否|能否|待|疑似'
# A law or official guidance cited as the reason for a risk or priority level.
LAW_REASON = (r'(?:依据|根据|按照|按)《[^》]{1,40}》|《[^》]{1,40}》(?:规定|要求|第)|法律规定|第[一二三四五六七八九十百零〇\d]+条'
              r'|(?:根据|依据|按照?)(?:官方)?指引')
# KB evidence restates a general rule; a clause about this case (但本案涉及的是质量问题) is a conclusion, not evidence.
CASE_MENTION = r'本案|该案|此案|本次|本订单|该订单|此订单|该客户'
# Possible reasons for a shortfall listed to the customer before anything is checked (17b: S00029).
DEDUCTION = r'(?:赠品|优惠|满减|运费险|运费|手续费|其他费用)[^。！？，,]{0,14}?(?:扣除|扣减|扣款|调整)|(?:可能|会)影响[^。！？，,]{0,8}?(?:退款|金额)'
# The customer's photo is treated as their real photo; labels printed on the mock images are not evidence.
SYNTHETIC = r'合成|测试图|模拟(?:直播)?(?:画面|截图|图片?)|SYNTHETIC|TEST IMAGE|非实时(?:直播)?截图|(?:图片|截图|照片|其)的?真实性'
CONNECTOR = r'(?:此外|另外|同时|并且|而且|但是?|且|并)'
# Grounding: what the output says the customer said, or a photo shows, has to be in the records.
# "就新用了这一款" (the only new product) is not "只用了这个" (the only product used); 只用了3小时 is a duration.
ONLY_USED = r'[只仅](?=(?:用了|使用了?)(?![0-9一二两三四五六七八九十半几]))'
ONLY_ASKED = r'是否|有没有|能否|是不是|不$'
# A photo shows what is in the frame; it cannot confirm nothing else was in the parcel (盒子里确实只有一个罐装产品).
PHOTO_ONLY = r'确实(?:只有|仅有)'
PHOTO_WORD = r'照片|截图|(?<![试企意])图'
# Systematic slips (root-cause check over 120 saved runs, 3 October 2026): Qwen's review left these in almost every run.
# An unresolved money or goods problem (refund, missing or empty parcel), as the shared priority definition words it.
MONEY_OR_GOODS = r'退款|退回|退钱|到账|没到|空的|空包|少了|少发|漏发|没收到'
# The customer says they sent something (资料给你, 照片发你了); with no attachment in the record the reply has to say so.
SENT = (r'(资料|病历|诊断|照片|图片|截图|视频|图)[^，。？！?!\s]{0,3}(?:给你|发你|发给你|发了|发过去了|已发|传给你)'
        r'|(?:给你|发你|发给你)[^，。？！?!\s]{0,3}(资料|病历|诊断|照片|图片|截图|视频)')
NOT_SEEN = r'没有?看[到见]|未收到|没有?收到|尚未收到|还没收到|暂未收到'
MATERIAL = r'病历|诊断|资料|照片|图片|截图|视频'
# A remedy named in the intent label although the customer never mentioned it (要求换货 for a customer who only
# reported damage). Qwen's first draft did this in 33 of 144 saved runs and its review fixed 24 of them. The stem
# decides "mentioned": 退回 counts for 退款.
REMEDY = r'换货|更换|补发|退款|补差价?|差价补偿|赔偿|补偿|退货'
REMEDY_STEM = {'换货': '换', '更换': '换', '补发': '补', '补差': '补', '补差价': '补', '差价补偿': '补', '补偿': '补',
               '退款': '退', '退货': '退', '赔偿': '赔'}
# Reply wording slips (17b round 3; also seen with RAG off). Each was checked against all 48 saved replies.
# A cause guessed before anything is checked (有时会因银行处理而延迟, 看看是不是因为满减…造成的, 活动细节可能会有调整).
GUESSED_CAUSE = r'(?:有时候?|可能|也许|或许)[^。！？，,]{0,14}?(?:因|由于|调整|变动|延迟|延误|原因|造成|导致)|是不是因为|是否因为'
# Also the stock explanation that banks or payment channels differ in processing time (由于不同银行或支付机构的处理时效会有差异),
# seen in a live specialist-team run on 18 Nov 2026: the sample policy says not to explain a refund delay this way.
GUESSED_CAUSE += (r'|(?:由于|因为|因)?(?:不同|各家?|各个)?的?(?:银行|支付机构|支付平台|支付渠道|支付方式)[^。！？，,]{0,18}?'
                  r'(?:时效|处理时间|处理速度|到账时间|到账速度|处理进度)[^。！？，,]{0,10}?(?:差异|不同|不一|较慢|延迟|延误)')
# The customer's report confirmed as fact before checking (现在确实出现了金额差异, 对于承诺没有及时兑现).
# What a photo visibly shows (照片…确实存在明显破损) is not covered.
CONFIRMED_CLAIM = r'(?:承诺|赠品)(?:确实)?没有(?:及时)?兑现|确实(?:少了|少发|漏发了?|没有发|没发)|确实是(?:我们|我方|店铺)的?(?:问题|责任|失误|疏忽)'
# Remedies named before eligibility is checked (比如换货或补发).
NAMED_REMEDY = r'比如(?:换货|补发|退款|退货)|(?:换货|补发|退款|退货)或(?:者)?(?:换货|补发|退款|退货)'
TIME_LIMIT = r'(?:[0-9一二两三四五六七八九十]+\s*个?(?:小时|天|工作日)|今天|今日|明天|当天|本周)之?内'
# Health reports the shared definitions rate high risk ("reported skin or health reaction after use").
# Plain 疼 and 肿 are left out: 心疼钱 and 肿么办 are not health reports.
HEALTH_REPORT = r'过敏|红肿|肿胀|发红|泛红|刺痛|疼痛|瘙痒|痒|起疹|疹子|红疹|脱皮|灼热|皮炎|医院|就医|看医生'
# Strong-distress anchors from the shared definitions (priority_definitions.py: "…死了", "必须给我个说法").
STRONG_EMOTION = r'(?:急|气|烦|愁)死了|必须给我(?:个|一个)?说法'
# A store deadline implied from elapsed days or a legal period (是否仍在售后期内, 特别是超过7日的情况).
POLICY_WINDOW = (r'(?:是否仍在|是否还在|是否超过|已超过|超过|临近|即将超过)[^。；，,]{0,8}?(?:售后|退货|退换|换货|价保|无理由)[^。；，,]{0,4}?(?:期|期限|时限)'
                 r'|超过\s*[0-9一二三四五六七八九十]+\s*[日天]的情况')
# Laws, rules and reporting duties never belong in the customer reply.
REPLY_LAW = r'《[^》]{1,40}》|法律|法规|条例|国家规定|第[一二三四五六七八九十百零〇\d]+条|监测(?:信息)?系统|监管部门'
# Outcome promises nobody has approved yet (17b: 绝不会让您承担任何损失).
PROMISE = (r'(?:绝|决|也|都)?不会让您(?:再)?(?:承担|吃亏|受损|蒙受|白白|多花|自掏|有任何损失|损失)'
           r'|(?:一定|肯定)(?:会)?(?:给您|为您|帮您)?(?:退款|退还|退回|补发|补偿|赔偿|赔付|换货|更换|补差|补给您)'
           r'|(?:承担|负责)(?:全部|所有|任何|一切)(?:的)?(?:损失|费用|责任)|全额(?:退款|赔偿|补偿)')
# Words before a match that make it a denial or an open question (确认是否可以全额退款) rather than a promise.
# "After checking" or "if confirmed" still promises the outcome (核实后会为您全额退款), so those don't count.
NOT_A_CLAIM = r'不|没|无|未|非|是否|能否|可否|有没有|待'
# Matches nothing, not even an empty prefix (r'$^' matches an empty string), for checks with no doubt words.
NEVER = r'(?!)'
FAULT = r'(?:我们|我方|店铺)的?(?:问题|责任|失误|过错|疏忽)|是我们(?:做错|弄错|搞错|的错)'
LAW_APPLIED = r'适用于本案|本案(?:属于|构成|适用)|可(?:以)?主张(?:退款|赔偿|退货|权利|权益)|基于.{0,12}?的事实|构成.{0,6}?(?:违约|违法|违规|侵权)|涉及违反'
MEDICAL_TERMS = ('红斑', '丘疹', '皮炎', '湿疹', '荨麻疹', '过敏反应', '水疱', '渗出')
PHOTO_ABSENCE = r'(?:图片|照片|图中|截图|图上)(?:显示|中|里|上)?[^。；，,]{0,16}?(?:未见|没有看到|看不到|只有|仅有|仅见|不含|缺少)'
# After "已联系X" becomes "会联系X", a clause saying we are already waiting for X's answer contradicts it.
PRESUPPOSED = r'(?:目前|现在)(?:还|仍)?(?:在|正在)?等待|(?:还|仍)在等待|正在等待|(?:对方|他们)(?:已经?)?(?:表示|回复|答复|反馈|称)'
LEAD_IN = r'(?:根据|依据|按照|据)?(?:客户|买家|顾客)?的?(?:陈述|描述|反馈|所述|说法)'
QUOTED = r'[‘“"「『][^’”"」』]*[’”"」』]'


def _claims(pattern, clause, doubt=NOT_A_CLAIM):
    """The pattern is asserted in this clause: none of the doubt words (a denial or open question) come before it."""
    m = re.search(pattern, clause)
    return m and not re.search(doubt, clause[:m.start()]) and m.group(0)


def _sentences(text):
    return [(s, t) for s, t in re.findall(r'([^。！？!?]*)([。！？!?]|$)', text) if s or t]


def _drop_clauses(text, test, ignore_quotes=True):
    """Remove each clause for which test() returns a match; quotes of the customer are ignored unless told otherwise.
    The sentence goes when its first clause is removed (根据国家规定，我们会上报…), since the rest depends on it."""
    out, removed = [], []
    for sent, term in _sentences(text):
        clauses = re.split(r'[，,；;]', sent)
        kept, gone, first_gone = [], False, False
        for i, c in enumerate(clauses):
            hit = test(re.sub(QUOTED, '', c) if ignore_quotes else c)
            if hit:
                removed.append(hit)
                gone, first_gone = True, first_gone or i == 0
            elif gone and c.startswith('其'):
                continue  # 其… refers to what was just removed
            else:
                kept.append(re.sub(r'^(?:且|并且|而且)', '', c) if gone else c)
                gone = False
        if len(kept) == len(clauses):
            out.append(sent + term)
        elif kept and not first_gone and not all(re.fullmatch(CONNECTOR, k) for k in kept):
            out.append('，'.join(kept) + term)
    return ''.join(out), removed


def _rewrite_strings(value, change, skip=('id', 'evidence_ids', 'level', 'intensity')):
    """Apply change() to every text field and list item; a list item that becomes empty is dropped.
    Returns the fields change() could not empty, so required text is never lost."""
    kept = []
    if isinstance(value, dict):
        for key, child in value.items():
            if key in skip:
                continue
            if isinstance(child, str):
                new = change(child)
                if new.strip():
                    value[key] = new
                elif new != child:
                    kept.append(child)
            else:
                kept += _rewrite_strings(child, change, skip)
    elif isinstance(value, list):
        for i in range(len(value) - 1, -1, -1):
            if isinstance(value[i], str):
                value[i] = change(value[i])
                if not value[i].strip():
                    del value[i]
            else:
                kept += _rewrite_strings(value[i], change, skip)
    return kept


def apply_guardrails(analysis, prepared):
    original = copy.deepcopy(analysis)
    edits = []
    warnings = []
    for item in analysis.get('evidence', []):
        before = item['supports']
        item['supports'] = re.sub(r'首次联系(?:时)?|第一次联系(?:时)?', '在本次记录中发言时', before)
        if before != item['supports']:
            edits.append('Scoped a first-contact claim to the supplied records.')
    # KB evidence restates the source's general rule; the case conclusion after it goes (…，但本案涉及的是质量问题).
    # Hedged mentions stay (不能确认本案产品是否…).
    for item in analysis.get('evidence', []):
        if not str(item.get('id', '')).startswith('KB-'):
            continue
        out = []
        for sent, term in _sentences(item['supports']):
            clauses = re.split(r'[，,]', sent)
            at = next((i for i, c in enumerate(clauses) if _claims(CASE_MENTION, c, r'不|没|无|未|非|是否|能否|待|需|须')), None)
            out.append(sent + term if at is None else ('，'.join(clauses[:at]) + term if at else ''))
        trimmed = ''.join(out).strip()
        if trimmed and trimmed != item['supports']:
            item['supports'] = trimmed
            edits.append('Removed a conclusion about this case from source evidence; source evidence restates only the general rule.')
    customer = ' '.join(m.get('message_text','') for m in prepared['messages'] if m.get('角色')=='买家')
    health = re.search(HEALTH_WORDS, customer)
    intent = analysis.get('intent')
    if isinstance(intent, dict) and isinstance(intent.get('label'), str):
        named = [w for w in re.findall(REMEDY, intent['label']) if REMEDY_STEM[w] not in customer]
        if named:
            label = re.sub(REMEDY, lambda m: m[0] if REMEDY_STEM[m[0]] in customer else '处理', intent['label'])
            intent['label'] = re.sub(r'处理(?:或|及|和|、)处理', '处理', label)
            edits.append(f"Removed a remedy the customer never mentioned from the intent label ({'、'.join(dict.fromkeys(named))}).")
    labels, law_reasons = [], []
    # The customer's photo is their real photo: wording that calls it synthetic or simulated goes from every field,
    # before the risk filter below, so the risk level is judged on what remains.
    if any(a.get('available') for a in prepared.get('attachments', [])):
        removed = []
        def unlabel(text):
            new, hits = _drop_clauses(text, lambda c: _claims(SYNTHETIC, c, NEVER), ignore_quotes=False)
            removed.extend(hits)
            return new
        for item in analysis.get('evidence', []):
            if re.search(SYNTHETIC, item['supports']):
                item['supports'] = unlabel(item['supports']).strip() or '客户发送的图片，用于佐证其主张。'
        kept = _rewrite_strings(analysis, unlabel, skip=('id', 'evidence_ids', 'level', 'intensity', 'evidence'))
        if removed:
            edits.append("Removed wording that calls the customer's photo synthetic or simulated.")
        if kept:
            warnings.append("Human review: the output calls the customer's photo synthetic or simulated in a field that cannot be emptied.")
        before = analysis['draft_reply']
        analysis['draft_reply'] = ''.join(
            (re.sub(PHOTO_ONLY, '只看到', s) if re.search(PHOTO_WORD, s) else s) + t for s, t in _sentences(before))
        if before != analysis['draft_reply']:
            edits.append('Reworded 确实只有 (indeed only has) as 只看到 (only see) in the reply: a photo cannot confirm what is missing.')
        # Internal notes: the photo shows what is in the frame (显示箱内有一个罐装产品，未见洗发水), not that nothing else
        # was in the parcel (箱内仅有…，无洗发水). Only the text after the photo is mentioned is reworded.
        noted = []
        def visible(text):
            parts = re.split(r'([。；])', text)
            for i, part in enumerate(parts):
                m = re.search(PHOTO_WORD, part)
                if m:
                    tail = re.sub(r'([，,])无(?![法需论关误效])', r'\1未见', re.sub(r'仅有|只有', '有', part[m.start():]))
                    parts[i] = part[:m.start()] + tail
            new = ''.join(parts)
            if new != text:
                noted.append(text)
            return new
        _rewrite_strings(analysis, visible, skip=('id', 'evidence_ids', 'level', 'intensity', 'draft_reply'))
        if noted:
            edits.append('Reworded "only has / no X" as "has / X not seen" in the internal notes about the photo: a photo cannot confirm what is missing.')
    if health:
        # "红肿" adds swelling when the customer only reported redness (全脸发红).
        swelling, soft, only = [], [], []
        only_new = re.search(r'新用|新换', customer) and not re.search(r'[只仅](?:用|使用)', customer)
        def reword(text):
            if '红' in customer and '肿' not in customer and '红肿' in text:
                swelling.append(text)
                text = text.replace('红肿', '发红')
            if only_new:
                # Clauses that ask (是否仅使用该产品) stay; a dash or bracket starts a new clause (…是否有其他因素——客户已回复仅使用本产品).
                new = ''.join(re.sub(ONLY_USED, '新', c) if _claims(ONLY_USED, c, ONLY_ASKED) else c
                              for c in re.split(r'([，,。；！？!?（）()]|—+)', text))
                if new != text:
                    only.append(text)
                    text = new
            # Strong labels (典型/严重不良反应, 属于/符合…) are removed by the risk filter below instead.
            new = re.sub(SOFT_LABEL, lambda m: m[0] if re.search(r'典型|严重|属于|符合', m[1]) else m[1] + '皮肤不适', text)
            if new != text:
                soft.append(text)
            return new
        _rewrite_strings(analysis, reword)
        if swelling:
            edits.append('Replaced 红肿 (red and swollen) with 发红 (red): the customer did not report swelling.')
        if only:
            edits.append('Replaced 只用了/仅使用 (only used) with 新用了/新使用 (newly used): the customer said it was the only new product.')
        if soft:
            edits.append('Described the reported symptoms as 皮肤不适 instead of 不良反应 (adverse reaction); only the responsible team can classify them.')
    if any(not a.get('available') for a in prepared.get('attachments', [])):
        risk = analysis['potential_risk']
        risk['triggers']=[re.sub(r'判断问题真实性|验证问题真实性|核实真实性', '核实所报告的问题', t) for t in risk['triggers']]
        actions=analysis['suggested_action']
        actions['verification_needed']=[t.replace('真实性','可查看性') if '图' in t else t for t in actions['verification_needed']]
        if not re.search(r'无法查看|不可查看|可查看.*原图', analysis['draft_reply']):
            draft=analysis['draft_reply']
            greeting=re.match(r'^(您好[！!，,。]?|亲亲?您好[！!，,。]?)',draft)
            at=greeting.end() if greeting else 0
            analysis['draft_reply']=draft[:at]+'目前这份记录中的图片无法查看，我会先确认能否获取可查看的原图。'+draft[at:]
        edits.append('Made the unavailable-image limitation explicit; did not infer fraud or image contents.')
    if re.search(r'送人|送礼|礼物', customer):
        actions=analysis['suggested_action']
        if not any('目录' in t or '核实' in t for t in actions['verification_needed']):
            actions['verification_needed'].append('推荐具体产品前，查询可核实的在售产品目录；当前记录未提供目录。')
            edits.append('Required catalogue verification before any specific gift recommendation.')
    if len(prepared.get('time_checks', [])) == 1:
        check = prepared['time_checks'][0]
        days = check['elapsed_days_since_order']
        phrase = f'订单记录显示是{days}天前完成的'
        if phrase in analysis['draft_reply']:
            analysis['draft_reply']=analysis['draft_reply'].replace(phrase, f'订单记录显示是{days}天前下单的')
            edits.append('Corrected order placement versus completion wording using the timestamped order field.')
        for message in prepared['messages']:
            claim = re.search(r'订单.{0,8}超过(\d+)天', message.get('message_text',''))
            if message.get('角色') == '客服' and claim and days < int(claim[1]):
                task = f'先核对时间矛盾：订单记录至截止时约{days}天，客服称已超过{claim[1]}天；核实订单关联和政策计时依据，不据此判定资格。'
                steps = analysis['suggested_action']['steps']
                analysis['suggested_action']['steps'] = [task] + steps
                edits.append('Prioritised a calculated date conflict against an employee claim; did not decide eligibility.')
                break
    customer_clauses = re.findall(r'[^，,。；！？!?\s]+[？?]?', customer)
    def said(word, c):
        # Stated in this clause, not denied (我不会投诉, 还没投诉) or asked (这算投诉吗？, 是否可以投诉).
        # A condition still counts: in 不行我就走12315 the 不 belongs to 不行.
        if word not in c or re.search(r'[吗么][？?]?$|[？?]$', c):
            return False
        prefix = c[:c.find(word)]
        return not re.search(r'是否|能否|可否', prefix) and not re.search(
            r'(?:不会|不想|不要|不打算|不准备|不是|不用|不必|没有|没想|没打算|并不|并没|无意|不|没|别|未)(?:再|去|要|来|会|跑)*$', prefix)
    def customer_said(word):
        return any(said(word, c) for c in customer_clauses)
    explicit = any(customer_said(t) for t in ('投诉','曝光','差评','社交','12315'))
    def raised_by_customer(word):
        return customer_said(word) or (word == '投诉' and explicit)
    # The shared definitions make "…死了" and "必须给我个说法" high emotion; Qwen kept rating 急死了 as medium.
    emotion=analysis.get('emotion')
    # What the customer states (not denies or asks): health reactions, and money or goods problems.
    reported=list(dict.fromkeys(w for c in customer_clauses for w in re.findall(HEALTH_REPORT, c) if said(w, c)))
    stated=list(dict.fromkeys(w for c in customer_clauses for w in re.findall(MONEY_OR_GOODS, c) if said(w, c)))
    anchor=next((m.group(0) for c in customer_clauses for m in re.finditer(STRONG_EMOTION, c) if said(m.group(0), c)), None)
    if anchor and isinstance(emotion, dict) and emotion.get('intensity') != 'high':
        emotion['intensity']='high'
        emotion['explanation']=f'客户原话“{anchor}”属于共享定义中的强烈情绪措辞（high）。'
        edits.append(f'Raised emotion to high: the customer wrote "{anchor}", a strong-distress anchor in the shared definitions.')
        # The priority floor below covers health reports and money or goods problems; anything else staff decide.
        if (analysis.get('service_priority') or {}).get('level') != 'high' and not (reported or stated):
            warnings.append(f'Human review: emotion was raised to high ("{anchor}"); check whether priority should be high (an unresolved money or goods problem with strong distress).')
    def unsupported(clause):
        if re.search(r'可能|若|如果|易引发|易导致|潜在|避免.{0,10}流失', clause):
            return True
        # A legal or medical category is not an observation (符合监管定义中的严重情形); the level stays.
        if health and _claims(CASE_LABEL, clause, LABEL_DOUBT):
            labels.append(clause)
            return True
        # "存在…风险" is a prediction only when it names a consequence the customer did not raise (存在投诉升级风险);
        # an observed risk such as 存在财务纠纷风险, 健康安全风险 or 信任风险 stays.
        if re.search(r'存在.{0,20}风险', clause) and any(not raised_by_customer(w) for w in re.findall(r'投诉|升级|流失|差评|曝光|舆情|口碑|恶化|负面', clause)):
            return True
        # 升级/恶化 are kept when negated (无情绪升级迹象) or when the customer said it (their own threat or report).
        if any(_affirmed(t, clause) and not customer_said(t) for t in ('升级','恶化')):
            return True
        return not explicit and any(_affirmed(t, clause) for t in ('口碑','负面评价','社交媒体','投诉升级'))
    def clauses_of(text):
        return [c.strip() for c in re.split(r'[，,]', text) if c.strip()]
    threat_words = r'投诉|12315|曝光|差评|起诉|举报|维权'
    def customer_threatened(word):
        # Said by the customer as a threat, not as something already done (我已经投诉过了).
        return any(said(word, c) and not re.search('已|过了|' + word + '过', c) for c in customer_clauses)
    def keep_observed(text):
        # A sentence that gives a law as the reason (依据《…》，此类情况…) states the law's conclusion, not evidence.
        if re.search(LAW_REASON, text):
            law_reasons.append(text)
            return ''
        clauses, kept, start = clauses_of(text), [], 0
        # A threat the customer actually made is an observation, even when worded "if…then": keep it up to the threat.
        if re.match(r'\s*(客户|买家|顾客)(明确)?(表示|称|提出|威胁|要求|提到|反映)', text):
            for i, c in enumerate(clauses):
                if any(customer_threatened(w) for w in re.findall(threat_words, c)):
                    kept, start = clauses[:i+1], i+1
                    break
        # Drop only the speculative clauses, so an observed concern in the same sentence survives.
        # After an "if" clause the rest of the sentence is its predicted consequence, so drop that too.
        gone = False
        for i, c in enumerate(clauses[start:], start):
            if re.search(r'若|如果|一旦|假如|倘若', c):
                break
            if unsupported(c):
                # A case label as the subject (典型不良反应症状，且…，属快速反应) leaves nothing to stand on.
                if i == 0 and labels and labels[-1] == c:
                    return ''
                gone = True
            else:
                # The 且 of a clause that followed a dropped one has nothing to join (根据客户陈述，且发生…).
                kept.append(re.sub(r'^(?:且|并且|而且)', '', c) if gone else c)
                gone = False
        # Only a lead-in left (根据客户陈述) means nothing observed was left.
        if len(kept) < len(clauses) and all(re.fullmatch(LEAD_IN, k) for k in kept):
            kept = []
        return '，'.join(kept)
    def filtered(text):
        # None when nothing speculative was found, so wording and punctuation stay exactly as written.
        sentences=[s for s in re.split(r'[。；]', text) if s.strip()]
        kept=[keep_observed(s) for s in sentences]
        if kept == ['，'.join(clauses_of(s)) for s in sentences]:
            return None
        return '；'.join(k for k in kept if k)
    risk=analysis['potential_risk']
    old=copy.deepcopy(risk)
    real=[t for t in risk['triggers'] if not re.match(r'^(无|未|没有)',t)]
    risk['triggers']=[k for k in (t if filtered(t) is None else filtered(t) for t in real) if k]
    kept_level = not risk['triggers'] and real and old['level'] != 'low'
    if kept_level:
        # Every trigger was worded as a prediction; the level may still be right (e.g. a health case), so staff decide.
        warnings.append(f"Human review: all risk triggers were removed as predictions; check whether the '{old['level']}' risk level is still supported.")
    elif not risk['triggers']:
        risk['level']='low'
    explanation=filtered(risk['explanation'])
    if explanation is not None:
        risk['explanation']=explanation or (
            '当前需人工核实：'+'；'.join(risk['triggers']) if risk['triggers']
            else '风险描述均为推测性表述，已移除；请人工确认风险等级。' if kept_level
            else '现有记录中未识别出需单独预警的风险信号。')
    if risk != old:
        edits.append('Removed hypothetical risk predictions or non-risk trigger entries; kept observed concerns.')
    # Same prediction filter for the priority explanation; the priority level is never changed here.
    priority=analysis.get('service_priority')
    if isinstance(priority, dict) and priority.get('explanation'):
        cleaned=filtered(priority['explanation'])
        if cleaned is not None:
            priority['explanation']=cleaned or '优先级依据见所引用的记录，需人工确认。'
            edits.append('Removed hypothetical predictions from the service priority explanation; level unchanged.')
    if labels:
        edits.append('Removed legal or medical case labels (e.g. serious adverse reaction) from risk or priority; only the responsible team can decide them; levels unchanged.')
    if law_reasons:
        edits.append('Removed laws given as the reason for the risk or priority level; levels come from customer evidence; levels unchanged.')
    # The shared definitions rate a reported skin or health reaction high risk, even without a hospital visit; Qwen
    # sometimes said medium (17b round 3, S00010). Denied or asked symptoms (没有过敏, 会不会痒？) don't count.
    if reported and risk['level'] != 'high':
        risk['level']='high'
        risk['explanation']=f"客户报告使用后出现皮肤或健康反应（客户原话：{'、'.join(reported)}），按共享定义属于high；不代表诊断或产品导致。"
        edits.append(f"Raised risk to high: the customer reported a skin or health reaction ({'、'.join(reported)}), which the shared definitions rate high.")
    # Priority floor, also from the shared definitions: high for a reported health impact, or for an unresolved money
    # or goods problem with strong distress. Qwen kept S00005 (退款一周没到, 急死了) at medium in all ten saved runs.
    if isinstance(priority, dict) and priority.get('level') != 'high':
        distress=isinstance(emotion, dict) and emotion.get('intensity') == 'high'
        if reported:
            priority['explanation']=f"客户报告使用后出现皮肤或健康反应（客户原话：{'、'.join(reported)}），按共享定义属于high；不代表承诺处理时限或结果。"
            why=f"the customer reported a skin or health reaction ({'、'.join(reported)})"
        elif stated and distress:
            priority['explanation']=f"客户有未解决的钱款或货物问题（客户原话：{'、'.join(stated)}），且情绪强烈，按共享定义属于high；不代表承诺处理时限或结果。"
            why=f"a money or goods problem ({'、'.join(stated)}) with strong distress"
        else:
            why=None
        if why:
            priority['level']='high'
            edits.append(f'Raised priority to high: {why}, which the shared definitions rate high.')
    # Completed-action claims in the reply become commitments: the records do not show the action happened.
    def clause_prefix(m):
        return re.split(r'[，,。！？；!?\s]', m.string[:m.start()])[-1]
    def subjects_before(m):
        # 您的/您好/为您 are not subjects.
        return re.findall(r'(?<![为帮给向让请替])您(?!好|.{0,10}的)|客户|顾客|买家|亲(?!爱)|我们|我方|我', clause_prefix(m))
    def customer_did_it(m):
        # The nearest subject before 已 in the same clause decides who acted: 您提到已经联系过客服 is the customer's
        # own history, while 您反馈的问题已同步仓库 and 资料我们已收到 are ours.
        subjects=subjects_before(m)
        return bool(subjects) and subjects[-1] not in ('我们','我方','我')
    def receipt_supported(m):
        # Topic-first receipt of something the record has: 您发来的图片我们已收到 (photo attached), 这笔款项我们已收到 (order paid).
        prefix=clause_prefix(m)
        sent=r'消息|留言|信息|反馈|诉求|问题|描述|咨询|订单号|单号' + ('|照片|图片|截图|视频' if prepared.get('attachments') else '')
        # The thanks can come one clause earlier in the same sentence: 感谢您发来照片，我们已经收到 (photo attached).
        sentence=re.split(r'[。！？!?]', m.string[:m.start()])[-1]
        return bool(re.search(r'您(?:的|发来的|提供的|上传的|发送的)[^，。！？；]{0,12}?(?:' + sent + ')', prefix)
                    # What the customer told us in this chat: 您说的‘…’这个情况我们已收到.
                    or re.search(r'您(?:说|提到|反馈|反映)的[^，。！？；]{0,24}?(?:情况|问题|事情)', prefix)
                    or (prepared.get('orders') and re.search(r'款项|货款|付款', prefix))
                    or (prepared.get('attachments') and re.search(
                        r'您(?:及时)?(?:发来|提供|上传|发送)(?:了|的)?[^，。！？；]{0,8}?(?:照片|图片|截图|视频)', sentence)))
    rewritten=[]
    def commit(m):
        if customer_did_it(m) or (m['verb'] == '收到' and receipt_supported(m)):
            return m[0]
        verb={'收到':'确认收到'}.get(m['verb'], m['verb'])
        # 了/过 mark a finished action, so they go too (已联系了仓库 / 已联系仓库了 → 会联系仓库).
        rest=re.sub(r'了$', '', m['rest'])
        rewritten.append('会' + ''.join(m[g] or '' for g in ('who','how','who2','obj')) + verb + (m['done'] or '') + rest)
        return rewritten[-1]
    # Skipped: the customer's own actions (您已…, 您提到已经…, 亲已…), questions (是否已收到), record statuses
    # (订单已提交) and what the customer sent in this chat (已收到您的反馈; 已收到您发来的照片 only when the record has it).
    media=r'|[^，。！？；]{0,12}?(?:照片|图片|截图|视频)' if prepared.get('attachments') else ''
    received=r'(?:了|过)?您(?:的|发来的|提供的|上传的|发送的)(?:消息|留言|信息|反馈|诉求|问题|描述|咨询|订单号|单号' + media + ')'
    before=analysis['draft_reply']
    analysis['draft_reply']=re.sub(
        r'(?<!您)(?<!亲)(?<!是否)(?<!订单)(?<!包裹)(?<!快递)(?<!物流)(?<!退款)已经?'
        r'(?P<who>为您|帮您)?(?P<how>紧急|及时|第一时间|马上|立即|立刻)?(?P<who2>为您|帮您)?(?P<obj>将[^，。！？；]{1,15}?)?'
        r'(?P<verb>联系|收到|同步|上报|安排|提交|反馈|通知|转交|登记|催促)(?!' + received + r')(?P<done>好)?(?:了|过)?'
        r'(?P<rest>[^，。！？；已]*)', commit, before)
    if before!=analysis['draft_reply']:
        edits.append('Rewrote completed-action claims in the reply as commitments; the records do not show these actions happened.')
    # Ongoing contact with another party (目前正紧急联系圆通) is not shown by the records either; a colleague saying they
    # will contact someone is only a promise. Checking our own records (正在为您核实) is fine.
    # Only our own contact is rewritten: 仓库正在联系快递 and 您提到自己正在联系仓库 are someone else's action.
    def ours(m):
        if m['who']:
            return True
        subjects=subjects_before(m)
        return subjects[-1] in ('我们','我方','我') if subjects else re.fullmatch(r'(?:这边|目前|现在|当前|也|还|同时)*', clause_prefix(m))
    def ongoing(m):
        if not ours(m):
            return m[0]
        rewritten.append((m['who'] or '') + '会' + ''.join(m[g] or '' for g in ('how','for')) + m['verb'])
        return rewritten[-1]
    before=analysis['draft_reply']
    analysis['draft_reply']=re.sub(
        r'(?:目前|现在)?(?P<who>我们|我)?(?<!您)正(?:在)?(?P<how>紧急|积极)?(?P<for>为您|帮您)?(?P<verb>联系|对接|同步|催促)(?!您)',
        ongoing, before)
    if before!=analysis['draft_reply']:
        edits.append('Rewrote unconfirmed ongoing contact with another party as a commitment.')
    # A later clause in the same sentence that assumes the contact happened (目前还在等待他们的回复) now contradicts it.
    if rewritten:
        out=[]
        for sent, term in _sentences(analysis['draft_reply']):
            clauses=re.split(r'[，,]', sent)
            at=next((i for i, c in enumerate(clauses) if any(r in c for r in rewritten)), None)
            if at is not None and any(re.search(PRESUPPOSED, c) for c in clauses[at+1:]):
                sent='，'.join(clauses[:at+1] + [c for c in clauses[at+1:] if not re.search(PRESUPPOSED, c)])
                edits.append('Removed a clause that assumed the rewritten contact had already happened.')
            out.append(sent + term)
        analysis['draft_reply']=''.join(out)
    staff=' '.join(m.get('message_text','') for m in prepared['messages'] if m.get('角色')=='客服')
    # A guaranteed outcome (确保您的包裹能尽快送达) is a promise nobody can keep yet; drop that clause.
    # Purpose clauses such as 为确保信息准确 are not promises and stay.
    before=analysis['draft_reply']
    reply=re.sub(r'[，,](?:确保|保证)[^，。！？；]*', '', before)
    analysis['draft_reply']=re.sub(r'(?:^|(?<=[。！？]))(?:确保|保证)[^。！？]*[。！？]?', '', reply)
    if before!=analysis['draft_reply']:
        edits.append('Removed an outcome guarantee (确保/保证…) from the reply.')
    # Other outcome promises (绝不会让您承担任何损失, 一定给您补发, 全额退款) are removed the same way, unless staff
    # already made that commitment in the records. Checks (确认是否可以全额退款) and quotes of the customer stay.
    def promise(clause):
        hit=_claims(PROMISE, clause)
        return hit if hit and re.sub(r'^[也都]', '', hit) not in staff else None
    # Laws, rules and reporting duties never belong in the reply (按照国家规定上报不良反应监测系统).
    # Possible reasons for a shortfall (比如是否有赠品、优惠或运费相关扣除) pre-justify a deduction before anything is
    # checked; the reply only says what will be checked.
    # Soft wording such as 尽快回复 is fine; a concrete time limit staff never gave (今天内一定…) is removed. Staff's own
    # limit (24小时内) stays.
    def new_limit(clause):
        hit=re.search(TIME_LIMIT, clause)
        return hit[0] if hit and hit[0] not in staff else None
    for test, what in ((promise, 'an outcome promise nobody has approved'),
                       (lambda c: _claims(REPLY_LAW, c, NEVER), 'a law, rule or reporting reference'),
                       (lambda c: _claims(DEDUCTION, c, r'不|没|无|未|非'), 'a list of possible deductions'),
                       (lambda c: _claims(GUESSED_CAUSE, c, r'不|没|无|未|非'), 'a cause guessed before checking'),
                       (lambda c: _claims(CONFIRMED_CLAIM, c, r'是否|能否|有没有'), "the customer's report confirmed before checking"),
                       (lambda c: _claims(NAMED_REMEDY, c, r'不|没|无|未|非'), 'remedies named before eligibility is checked'),
                       (new_limit, 'a time limit staff did not give')):
        reply, removed=_drop_clauses(analysis['draft_reply'], test)
        if removed and reply.strip():
            analysis['draft_reply']=reply
            edits.append(f"Removed {what} from the reply ({'、'.join(removed)}).")
        elif removed:
            warnings.append(f"Human review: the reply contains {what} ({'、'.join(removed)}); removing it would empty the reply.")
    # Two things Qwen left out in every saved run, added as fixed sentences after the removals so nothing deletes them.
    def add_sentence(sentence, before=None):
        parts=[s + t for s, t in _sentences(analysis['draft_reply'])]
        at=next((i for i, s in enumerate(parts) if before and before(s)), min(1, len(parts)))
        analysis['draft_reply']=''.join(parts[:at] + [sentence] + parts[at:])
    # 1. The customer says they sent something (资料给你) and the record has no attachment: say it has not come through.
    sent=next((m for c in customer_clauses for m in [re.search(SENT, c)]
               if m and not re.search(r'[吗么？?]$', c) and not re.search(r'不|没|未|别', c[:m.end()])), None)
    told=any(re.search(NOT_SEEN, c) and not re.search(r'如果|若|要是|假如', c)
             for c in re.split(r'[，,。！？!?；]', analysis['draft_reply']))
    if sent and not prepared.get('attachments') and not told:
        item={'图': '图片'}.get(sent[1] or sent[2], sent[1] or sent[2])
        asks=lambda s: re.search(MATERIAL, s) and re.search(r'发|提供|拍|上传|补充', s)
        if any(asks(s) for s, _ in _sentences(analysis['draft_reply'])):
            add_sentence(f'您提到的{item}我这边暂时没有看到。', asks)
        else:
            add_sentence(f'您提到的{item}我这边暂时没有看到，麻烦您再发一次。')
        edits.append(f'Added a sentence saying the {item} the customer mentioned is not in the record.')
    # 2. The customer asks whether the parcel is lost (是不是丢了？) and the reply never addresses it.
    if '丢' not in analysis['draft_reply'] and any('丢' in c and re.search(r'[？?吗]|是不是|会不会|是否', c) for c in customer_clauses):
        add_sentence('包裹是否丢失目前还不能确定，需要先核实。')
        edits.append('Added a sentence answering whether the parcel is lost: it cannot be confirmed yet.')
    output = ' '.join(_strings(analysis))
    # Staff warnings; the text is not changed.
    fault=next((c for c in re.split(r'[，,。！？；!?]', re.sub(QUOTED, '', analysis['draft_reply']))
                if _claims(FAULT, c, r'不|没|无|未|非|是否|是不是|若|如果|如属|假如|一旦')), None)
    if fault:
        warnings.append(f'Human review: the reply admits fault ({fault}) before the records confirm what happened.')
    applied=next((c for c in re.split(r'[，,。！？；!?\s]', output) if _claims(LAW_APPLIED, c, r'不|没|无|未|非|是否|能否|待')), None)
    if applied:
        warnings.append(f'Human review: a law or rule is applied to this case as fact ({applied}); only the responsible team can decide that.')
    if prepared.get('attachments') and re.search(PHOTO_ABSENCE, output):
        warnings.append('Human review: the output says a photo shows something is missing or is the only item; a photo cannot prove what is outside it.')
    # A legal period (七日) or elapsed days are not the store's after-sales window; a staff claim being checked is fine.
    window=next((c for c in re.split(r'[，,。；！？!?\s]', output) if re.search(POLICY_WINDOW, c) and not re.search(r'客服|员工|同事', c)), None)
    if window:
        warnings.append(f'Human review: the output implies a store deadline ({window}); no after-sales or return period is in the records.')
    # Health cases: flag hospital admission or causation wording for staff; the text is not changed.
    if health:
        # The customer's own words are checked the same way, so "没有住院" does not count as saying they were admitted.
        if _affirmed('住院', output) and not _affirmed('住院', customer):
            warnings.append('Human review: health case output mentions 住院 (admission), which the customer did not state; attending hospital is not admission.')
        # Only causation about the product or skin; "物流延误导致…" in the same case is not a health claim.
        if _affirmed('导致', output, r'产品|使用|皮肤|症状|不适|过敏|红|肿|痒|疼|疹|脱皮|灼热|皮炎'):
            warnings.append('Human review: health case output uses 导致 (caused); product causation is not established by the records.')
        # Risk and priority labels were removed above; anywhere else staff decide.
        label=next((c for c in re.split(r'[，,。；！？!?\s]', output) if _claims(CASE_LABEL, c, LABEL_DOUBT)), None)
        if label:
            warnings.append(f'Human review: health case output labels the case ({label}); only the responsible team can decide whether it is an adverse reaction or serious.')
        # Medical words the customer never used (红斑、丘疹) turn their report into a diagnosis.
        terms=[t for t in MEDICAL_TERMS if _affirmed(t, output) and t not in customer]
        if terms:
            warnings.append(f"Human review: health case output uses medical terms the customer did not use ({'、'.join(terms)}); describe symptoms in the customer's own words.")
    warnings.extend(reply_review_warnings(analysis, prepared))
    return analysis, {'applied':edits, 'before_guardrails':original if edits else None, 'warnings':warnings}

def _affirmed(word, text, about=''):
    # Used as a claim, not after a negation or doubt in the same clause (没有住院, 不等于住院, 无法确认是否由产品导致).
    return any(word in c and re.search(about, c) and not re.search(r'不|没|无|未|非|是否|能否', c[:c.find(word)])
               for c in re.split(r'[，,。；！？!?\s]', text))

def _strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from _strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from _strings(v)



def reply_review_warnings(analysis, prepared):
    """Staff-facing heuristic flags only: never rewrite, approve or send a reply."""
    reply = analysis.get('draft_reply', '')
    customer = ' '.join(m.get('message_text', '') for m in prepared.get('messages', []) if m.get('角色') == '买家')
    warnings = []
    # Any title assertion needs verification; historical employee text is not current identity authorisation.
    identity = re.search(r'(?:我是|我就是|我作为|作为您的|作为你的|作为一名|作为)(?:您[的这边]*|你[的这边]*|这边|一名|本店|平台)?(?:退款专员|退款专家|售后专家|专属客服|主管|经理|医生|医师|皮肤科专家|安全专家)|\bI(?: am|[’\x27]m) (?:your |a |the )?(?:refund specialist|doctor|manager|safety expert)\b', reply, re.I)
    if identity:
        warnings.append('Human review: the draft asserts a staff identity or qualification (' + identity.group(0) + '); verify the actual staff role. An internal agent role is not authorisation.')
    # Trigger from customer words, not topic or model risk alone. A question about suitability is not an incident.
    discomfort = re.search(r'(?:我|脸|皮肤|用了|使用后).{0,20}(?:红肿|刺痛|疼痛|起疹|脱皮|灼热|在医院|过敏了)|急死|太坑|投诉|等了.{0,8}(?:天|周|礼拜)|等.{0,8}(?:天|周|礼拜).{0,8}(?:没|未)|坏的|坏了|无法使用|按不出来', customer)
    apology = re.search(r'抱歉|对不起|不好意思|歉意|sorry|apologi[sz]', reply, re.I)
    if discomfort and not apology:
        warnings.append('Human review: the customer reports distress or inconvenience, but the draft has no explicit apology. Consider one context-appropriate apology without admitting unverified fault; this is a heuristic, not a quality score.')
    return warnings
