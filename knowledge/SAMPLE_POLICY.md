# 示例店铺政策 — Sample shop policy (version 2, 4 October 2026)

**行业通用参考，非欧莱雅官方政策**
(General industry reference, not L'Oréal's official policy.)

This is the readable copy of `knowledge/sample_policy.json`, which the system reads. A test checks that every line here matches that file.

## Why it exists and what allows it

- The competition data has no shop rules for returns, refunds or shipping, so the frozen system can only answer "we will check".
- The brief lets teams add scenario data from public industry material. The organiser confirmed in the DingTalk group on 4 October 2026 that shop rules may be added from common beauty e-commerce practice, labelled "行业通用参考". Chunfei states that this covers pre-sale and points as well; the question he asked named returns, refunds and shipping.
- The five extra topics (gifts, price protection, genuine check, invoices, livestream promises) were chosen from the topic labels of all 138 cases. No unused conversation was read.

## Rules it was written by (agreed by Chunfei, 4 October 2026)

1. Our own words, never copied text. Each line names its sources.
2. Where sources differ, the safer one is taken (for example 7 days, not one retailer's 14).
3. Written from the sources only, not shaped to fit a test case.
4. Each line is marked "may be told" (staff may add its sentence to the reply) or "staff-only" (shown to staff, with no sentence to add).
5. Parts that clash with the existing reply checks are staff-only notes: possible deductions, causes of a delay, and reasons a gift or a price difference may not apply.

## How the system uses it

- **The lines are for staff only and are never sent to Qwen.** In the Gate 1 test of 4 October 2026, Qwen received a line and promised an exchange, so that design was not adopted (`evaluation/scoring/20261004-gate1-version2/GATE1_SCORES.md`).
- The address `GET /api/policy-lines?case_id=…` reads only the customer's messages up to the stopping point and returns at most 3 lines, found by keyword. It makes no Qwen call.
- The website shows the lines beside the draft, marked as not seen by the AI.
- A line marked "may be told" has a sentence written in advance ("Sentence staff can add" below). It is a wording reference only: the website shows the line itself, read-only, and adds nothing to the reply. Staff write and send the reply themselves, after checking that the line applies to this customer's order.
- A line is a general rule. It never decides by itself whether a customer or an order qualifies; a person does.
- Review date: the sources were checked on 4 October 2026. After 3 November 2026 the address returns no lines until they are re-checked.

## 退换货 (Returns and exchanges)

**KB-POL-01 七天无理由退货** · may be told
- 自签收次日起七天内，商品保持完好的，可以申请无理由退货。
- English: Within 7 days, counted from the day after sign-off, a customer may apply for a no-reason return if the goods are intact.
- Sentence staff can add: 自签收第二天起的七天内，只要商品保持完好，您都可以申请无理由退货的哦。
- Sentence in English: Within 7 days from the day after sign-off, you can apply for a no-reason return as long as the item is intact.
- Sources: Consumer Rights Protection Law art. 25; seven-day return measures art. 10; JD seven-day return standard.

**KB-POL-02 拆封与完好** · may be told
- 为检查商品而打开外包装，不影响退货；但化妆品必要的一次性密封包装已被破坏的，视为商品不完好，不能办理无理由退货。
- English: Opening the outer packaging to inspect the goods does not affect a return. If a cosmetic's necessary one-time seal is broken, the goods count as not intact and a no-reason return is not available.
- Sentence staff can add: 您拆开外包装检查商品是没关系的，不影响退货；不过化妆品的一次性密封包装要是已经拆坏了，就没办法办理无理由退货了，还请您留意一下。
- Sentence in English: Opening the outer box to check is fine. If the one-time seal is broken, a no-reason return is not possible, so please keep that in mind.
- Sources: seven-day return measures arts 8 and 9; implementing regulations art. 19; Sephora China return rules.

**KB-POL-03 质量问题与错发** · may be told
- 收到的商品有质量问题或与订单不符的，可以联系客服申请退货或换货；客服核实时可能需要顾客提供照片。换货按“先退后换”办理：店铺收到退回的商品并检查无误后，再发出新商品。
- English: If the goods have a quality problem or do not match the order, the customer may apply for a return or an exchange. Customer service may ask for photos. An exchange is "return first": the shop sends the new item after it receives and checks the old one.
- Sentence staff can add: 这种情况您可以申请退货或者换货。如果想换货，麻烦您先把商品寄回来，我们收到并检查没问题后，就给您发出新的商品。
- Sentence in English: In this situation you can apply for a return or an exchange. For an exchange, please send the item back first; once we receive and check it, we send the new one.
- Sources: Consumer Rights Protection Law art. 24; JD beauty after-sales rules; JD wrong-item page; Sephora China return rules and return steps.

**KB-POL-04 使用后过敏** · staff-only
- 使用后出现过敏等不适、需要退货的，需提供医院出具的有效证明。
- English: A customer who has an allergic reaction after use and wants a return needs valid proof issued by a hospital.
- Staff note: 健康类案例先按健康规则处理：建议停用、症状加重及时就医、交由负责产品安全的团队；顾客之后提出退货时再使用本条。
- Sources: Sephora China return rules; JD beauty after-sales rules.

**KB-POL-05 赠品与运费** · may be told
- 退货时，赠品和配件应与商品一并退回。无理由退货的退回运费由顾客承担；因质量问题退换的，运费由店铺承担。
- English: Gifts and accessories go back with the goods. The customer pays return freight for a no-reason return; the shop pays for a quality problem.
- Sentence staff can add: 退货的时候，麻烦您把赠品和配件跟商品一起寄回来哦。无理由退货的话，寄回的运费需要您这边承担；如果是质量问题退换，运费由我们来承担。
- Sentence in English: Please send gifts and accessories back with the item. You pay return shipping for a no-reason return; we pay it for a quality problem.
- Staff note: 赠品无法退回的，退款时可能扣除相应金额；不得在核实前向顾客预先列出可能的扣款。
- Sources: seven-day return measures arts 12 and 18; Consumer Rights Protection Law arts 24 and 25; Sephora China return rules; JD beauty after-sales rules and seven-day return standard.

## 退款 (Refunds)

**KB-POL-06 退款时间** · may be told
- 店铺收到退回的商品并检查无误后办理退款；无理由退货的，最迟在收到退回商品之日起七天内退款。
- English: The shop refunds after it receives and checks the returned goods. For a no-reason return, at the latest within 7 days of receiving them.
- Sentence staff can add: 我们收到您退回的商品、检查没问题后，就会为您办理退款；无理由退货的话，最晚在我们收到商品之日起七天内退款。
- Sentence in English: Once we receive and check your returned item, we process the refund. For a no-reason return, within 7 days of receiving it at the latest.
- Sources: Consumer Rights Protection Law art. 25; seven-day return measures art. 13; Sephora China return steps; JD beauty after-sales rules.

**KB-POL-07 退款方式与金额** · may be told
- 退款按原支付方式退回，金额以顾客实际支付的金额为准。
- English: The refund goes back by the original payment method, for the amount the customer actually paid.
- Sentence staff can add: 退款会按您原来的支付方式退回去，金额以您实际支付的为准哦。
- Sentence in English: The refund goes back the way you paid, and the amount is what you actually paid.
- Staff note: 具体到账时间因支付方式和银行而不同；不得在回复中以此解释退款延迟的原因。
- Sources: seven-day return measures arts 14 and 17; implementing regulations art. 18; Sephora China return steps; JD refund pages.

## 配送与发货 (Shipping and dispatch)

**KB-POL-08 发货时间** · may be told · the 48 hours rest on one retailer
- 有现货的商品一般在下单并付款后48小时内发货；商品页面或订单另有约定的，按约定时间发货。
- English: In-stock goods are generally dispatched within 48 hours of the paid order. If the product page or the order states another time, that time applies.
- Sentence staff can add: 有现货的商品，一般付款后48小时内就会发货；如果商品页面或订单上另外写了发货时间，就按那个时间来哦。
- Sentence in English: In-stock items usually ship within 48 hours of payment. If the page or order states another time, that time applies.
- Staff note: 大型促销和法定节假日期间可能延迟；不得在回复中猜测延迟原因。
- Sources: Sephora China delivery page; E-Commerce Law art. 20.

**KB-POL-09 配送时效** · may be told · one retailer
- 页面显示的送达时间是预计时间，不是承诺。超过预计时间仍未送达的，可以联系客服，由客服向快递公司查询。
- English: The delivery time shown is an estimate, not a promise. If the parcel is late, the customer can contact customer service, who will check with the courier.
- Sentence staff can add: 页面上显示的送达时间是预计时间，实际到的时间可能会有些出入。要是过了预计时间还没收到，您随时告诉我，我们帮您向快递公司查询。
- Sentence in English: The delivery time on the page is an estimate, so the real arrival can differ a little. If it passes and nothing has arrived, tell me any time and we check with the courier.
- Staff note: 偏远地区、天气、交通等因素可能造成延迟；不得在回复中猜测延迟原因。
- Sources: Sephora China delivery page.

**KB-POL-10 修改地址** · may be told · one platform
- 需要修改收货地址的，应在商品发出前联系客服，经店铺同意后修改；商品已发出的，需与客服协商处理。
- English: To change the address, contact customer service before dispatch; it is changed with the shop's agreement. After dispatch, it is handled by agreement with customer service.
- Sentence staff can add: 想修改收货地址的话，需要在商品发出之前联系我们，确认后就可以帮您改；如果商品已经发出了，就需要我们再一起商量怎么处理。
- Sentence in English: To change the address, contact us before the item ships and we change it once confirmed. If it has shipped, we work out what to do together.
- Sources: JD dispatch and sign-off rules.

**KB-POL-11 签收与验货** · may be told
- 签收时请当面检查包裹；发现外包装破损、商品错误或数量短缺的，可以拒收。建议保留外包装，方便日后办理退换。
- English: Check the parcel with the courier at sign-off. If the packaging is damaged, the item is wrong or items are missing, the customer may refuse it. Keeping the outer packaging is advised.
- Sentence staff can add: 签收的时候，建议您当面检查一下包裹，如果发现外包装破了、商品不对或者数量少了，是可以拒收的。外包装也建议您先留着，之后办理退换会方便一些。
- Sentence in English: When you sign, please check the parcel. You can refuse it if the box is damaged, the item is wrong or something is missing. Keeping the box makes a later return easier.
- Sources: Sephora China delivery page; JD dispatch and sign-off rules; courier market measures art. 27.

**KB-POL-12 显示已签收但未收到** · may be told
- 请先确认是否由家人、同事、前台、门卫或代收点代收；仍未找到的，请联系客服，由客服向快递公司核实签收情况。
- English: First check whether family, a colleague, the front desk, the gate guard or a pickup point took the parcel in. If it still cannot be found, contact customer service, who will check the sign-off with the courier.
- Sentence staff can add: 辛苦您先帮忙看一下，包裹有没有可能被家人、同事、前台、门卫或者代收点代收了；如果还是找不到，我们就向快递公司核实签收的情况。
- Sentence in English: Could you first check whether family, a colleague, the front desk, the guard or a pickup point took the parcel? If it is still not found, we check the sign-off with the courier.
- Sources: JD signed-but-not-received page; courier market measures art. 28.

## 预售 (Pre-sale)

**KB-POL-13 预售规则以页面为准** · may be told
- 预售商品的定金金额、尾款支付时间和发货时间，以该商品预售页面和订单页面显示的规则为准。
- English: The deposit amount, the balance payment time and the dispatch time of a pre-sale item are those shown on its pre-sale page and the order page.
- Sentence staff can add: 预售商品的定金金额、尾款支付时间和发货时间，都是以这款商品的预售页面和订单页面上显示的规则为准的哦。
- Sentence in English: The deposit, balance payment time and shipping time of a pre-sale item all follow the rules on its pre-sale page and the order page.
- Sources: Beijing, Tianjin and Hebei market regulators' joint notice (9 June 2026); platform price rules art. 10; E-Commerce Law art. 20.

**KB-POL-14 定金与尾款** · may be told
- 尾款应在预售页面规定的时间内支付。未在规定时间内支付尾款的，已付定金能否退还，以预售页面的规则为准，由客服核实后答复。
- English: The balance should be paid within the time stated on the pre-sale page. If it is not paid in time, whether the deposit can be returned follows the rules on that page, and customer service answers after checking.
- Sentence staff can add: 尾款需要在预售页面规定的时间内支付哦。如果没能在规定时间内支付，已付的定金能不能退，要以预售页面的规则为准，我们核实之后再答复您。
- Sentence in English: The balance needs to be paid within the time on the pre-sale page. If it is not, whether the deposit can be returned follows the page rules, and we reply after checking.
- Staff note: 法律上“定金”在付款方不履行时一般不退、收款方不履行时双倍返还，“订金”可退；不得据此直接告诉顾客“定金不退”。
- Sources: Civil Code arts 586 and 587; Quanzhou market regulator notice (6 November 2025); the joint notice above.

## 积分 (Points)

**KB-POL-15 积分规则以店铺公布的为准** · may be told
- 积分的获取方式、兑换规则、使用范围和有效期，以店铺公布的会员规则为准。
- English: How points are earned, the redemption rules, where they can be used and how long they are valid follow the member rules the shop publishes.
- Sentence staff can add: 积分怎么获得、怎么兑换、能用在哪里、有效期多久，都是以店铺公布的会员规则为准的哦。
- Sentence in English: How points are earned, redeemed and used, and how long they last, all follow the member rules the shop publishes.
- Sources: promotion rules art. 14; platform price rules art. 10; JD points pages.

**KB-POL-16 积分与退货** · may be told · one retailer
- 订单退货后，该订单获得的积分会相应扣回。
- English: After an order is returned, the points earned from that order are deducted.
- Sentence staff can add: 订单退货之后，这笔订单获得的积分也会相应扣回，跟您说明一下。
- Sentence in English: Just to let you know: after an order is returned, the points earned from it are taken back.
- Sources: Sephora China return rules.

## 赠品 (Gifts)

**KB-POL-17 赠品以订单和活动规则为准** · may be told
- 某笔订单是否含赠品，以订单记录和下单时的活动页面规则为准。
- English: Whether an order includes a gift follows the order record and the activity page rules at the time of ordering.
- Sentence staff can add: 订单里有没有赠品，是以订单记录和您下单时活动页面的规则为准的。
- Sentence in English: Whether an order includes a gift follows the order record and the activity page rules when you ordered.
- Staff note: 赠品活动通常数量有限、送完即止；不得在核实前以此解释赠品缺失。
- Sources: JD gift page; platform price rules art. 10.

**KB-POL-18 赠品未收到** · may be told
- 订单或活动规则中包含的赠品没有随包裹收到的，请联系客服；客服核实订单、活动规则和发货记录后答复处理方式。
- English: If a gift included in the order or the activity rules did not arrive, contact customer service. They answer after checking the order, the activity rules and the dispatch record.
- Sentence staff can add: 如果订单或活动规则里包含的赠品没有跟着包裹一起收到，我们会核实订单、活动规则和发货记录，再答复您怎么处理。
- Sentence in English: If a gift in the order or the activity rules did not arrive with the parcel, we check the order, the rules and the shipping record, then tell you what happens next.
- Staff note: 核实前不得承诺补发。
- Sources: implementing regulations art. 12; Sephora China delivery page.

## 价保 (Price protection)

**KB-POL-19 价保以页面承诺为准** · may be told
- 商品页面标明价保服务的，在页面约定的期限和条件内，同一商品降价可以申请退还差价；价保的期限和条件以下单时商品页面显示的规则为准。
- English: Where the product page states a price-protection service, the customer may apply for the difference if the same item's price drops within the stated period and conditions. Those are the ones shown on the page at the time of ordering.
- Sentence staff can add: 如果商品页面上标明了价保服务，在页面约定的期限和条件内，同一款商品降价了是可以申请退还差价的；具体的期限和条件，以您下单时商品页面显示的规则为准哦。
- Sentence in English: If the product page states price protection, you can apply for the difference when the same item drops in price within the period and conditions shown on the page when you ordered.
- Sources: Beijing market regulator note (17 June 2026); JD price protection pages.

**KB-POL-20 价保的常见限制** · staff-only · one platform
- 差价按顾客实际支付的金额计算；商品规格不同、使用特定优惠或参加特殊促销的，可能不适用。是否符合条件由客服核实后答复。
- English: The difference is worked out from the amount actually paid. It may not apply when the specification differs, or when certain coupons or special promotions are involved. Customer service answers after checking.
- Staff note: 不得告诉顾客“没有补差的权利”；先核对下单时页面的价保规则。
- Sources: JD price protection page.

## 正品 (Is it genuine)

**KB-POL-21 正品查询** · may be told · one official note
- 顾客可以通过国家药监局的“化妆品监管”App，查询产品的注册或备案信息。查询结果只说明该产品是否依法注册或备案；对某一件商品的疑问，由客服核实进货渠道和批号后答复。
- English: Customers can look up a product's registration in the national drug regulator's "Cosmetics Supervision" app. The result only shows whether the product is registered by law. A question about one specific item is answered after staff check the supply channel and batch number.
- Sentence staff can add: 您可以在国家药监局的“化妆品监管”App上，查到产品的注册或备案信息。至于您手上这件商品，我们会核实进货渠道和批号之后再答复您。
- Sentence in English: You can look up a product's registration or filing in the national drug regulator's "化妆品监管" app. For the item you have, we check the supply channel and batch number, then reply.
- Staff note: 不得断言商品一定是正品，也不得指责顾客。
- Sources: Songling market regulator lookup guide (23 June 2025).

## 发票 (Invoices)

**KB-POL-22 发票开具** · may be told
- 购买商品后可以申请开具发票。电子发票一般在订单完成后开具，可以在订单页面查看和下载，与纸质发票具有同等效力。
- English: An invoice can be requested for a purchase. An electronic invoice is generally issued after the order is completed, can be downloaded on the order page, and has the same effect as a paper one.
- Sentence staff can add: 购买之后是可以申请开发票的。电子发票一般在订单完成后开具，您在订单页面就能查看和下载，它和纸质发票的效力是一样的。
- Sentence in English: You can ask for an invoice after buying. An e-invoice is usually issued after the order is completed, you can view and download it on the order page, and it is as valid as a paper one.
- Sources: Consumer Rights Protection Law art. 22; E-Commerce Law art. 14 (read on the Beijing government site, 4 October 2026); JD invoice pages.

**KB-POL-23 发票金额与抬头** · may be told
- 发票金额按实际支付的金额开具，用优惠券等抵扣的部分不开具；公司抬头需要提供纳税人识别号或统一社会信用代码。
- English: The invoice amount is the amount actually paid; the part covered by coupons is not invoiced. A company title needs the taxpayer number or unified social credit code.
- Sentence staff can add: 发票是按您实际支付的金额开具的，用优惠券等抵扣的部分不在内；如果需要开公司抬头，麻烦您提供一下纳税人识别号或统一社会信用代码。
- Sentence in English: The invoice is for the amount you actually paid, not the part covered by coupons. For a company invoice, please give us the taxpayer number or the unified social credit code.
- Sources: JD invoice rules; State Taxation Administration notice 2017 No. 16.

## 直播间承诺 (Livestream promises)

**KB-POL-24 直播间承诺** · may be told
- 直播间对赠品、价格或售后作出的承诺应当履行。客服核实直播记录、活动规则和订单后答复；建议顾客保留直播截图或录屏。
- English: A promise made in a livestream about gifts, price or after-sales service should be honoured. Customer service answers after checking the livestream record, the activity rules and the order. Customers are advised to keep screenshots or recordings.
- Sentence staff can add: 直播间里对赠品、价格或售后作出的承诺，是应当兑现的。我们会核实直播记录、活动规则和您的订单，再给您答复；也建议您先把直播截图或录屏留好。
- Sentence in English: Promises made in a livestream about gifts, price or after-sales should be kept. We check the livestream record, the rules and your order, then reply. Please keep your screenshot or recording.
- Sources: implementing regulations arts 12 and 14; the joint notice of 9 June 2026.

## 产品咨询：通用参考 (Product questions: general reference)

The products in the competition data are test products and no product catalogue was supplied, so these lines never state a fact about a specific product.

**KB-POL-25 使用方法** · may be told
- 商品的使用方法印在销售包装或随附的说明书上，请以包装和说明书为准；客服可以帮忙核实后答复。
- English: A product's directions for use are printed on the packaging or its leaflet. Those prevail, and customer service can check them and reply.
- Sentence staff can add: 商品的使用方法印在包装或者随附的说明书上，建议您以包装和说明书为准哦；我也可以帮您核实之后再答复您。
- Sentence in English: How to use the product is printed on the packaging or the leaflet, so please follow those. I can also check and reply.
- Sources: cosmetics labelling measures arts 7 and 15.

**KB-POL-26 成分** · may be told
- 商品的全部成分按规定印在销售包装上（以“成分”开头），需要提醒的安全警示用语也印在包装上。未经核实成分表，客服不能回答“含有”或“不含”某种成分。
- English: All ingredients are printed on the packaging by rule, and so are any required safety warnings. Without a verified ingredient list, staff cannot say a product does or does not contain an ingredient.
- Sentence staff can add: 商品的全部成分都印在销售包装上（以“成分”开头），需要提醒的安全警示也印在包装上。我需要先核实一下成分表，才能准确回答您是否含有某种成分。
- Sentence in English: All ingredients are printed on the sales packaging (starting with "成分"), and so are the safety warnings. I need to check the ingredient list before I can tell you accurately whether it contains something.
- Sources: cosmetics labelling measures arts 7, 12 and 16.

**KB-POL-27 孕期与哺乳期** · may be told
- 孕期和哺乳期选用化妆品需要格外谨慎，建议查看包装上的成分表和警示用语，并咨询医生。客服不能判断某件商品孕期能否使用。
- English: Choosing cosmetics during pregnancy or breastfeeding needs extra care. Read the ingredient list and warnings on the packaging and ask a doctor. Staff cannot judge whether a specific product may be used during pregnancy.
- Sentence staff can add: 孕期和哺乳期选用化妆品确实要格外谨慎，建议您看一下包装上的成分表和警示用语，再咨询一下医生。某件商品孕期能不能用，我们这边没办法替您判断，还请您理解。
- Sentence in English: Choosing cosmetics in pregnancy and breastfeeding does need extra care. Please look at the ingredient list and warnings on the packaging and ask a doctor. We cannot judge for you whether an item is safe in pregnancy, and we hope you understand.
- Sources: Fujian drug regulator note (31 December 2020); cosmetics labelling measures.

**KB-POL-28 敏感肌** · staff-only
- 敏感肌日常护肤以清洁、保湿和防晒为基础，避免过度清洁和同时使用过多产品。客服不能判断某件商品是否适合敏感肌。
- English: Daily care for sensitive skin rests on cleansing, moisturising and sun protection, avoiding over-cleansing and too many products at once. Staff cannot judge whether a specific product suits sensitive skin.
- Staff note: 皮肤不适类案例中，回复里的护理建议会被当成治疗建议；本条只供客服参考。
- Sources: Fujian drug regulator note (8 April 2021); efficacy claim rules.

## No line, and why

- **Shade choice, set recommendation, price comparison:** no general source exists. The reply asks the one question that matters and says what will be checked.
- **A specific order's balance date, or where a shop's points mall is:** no public source can know these. They stay "to be checked".
- **Refund-only abuse and review follow-up:** two small topics (6 cases); the first is sensitive.

## Left out of the sources, and why

- Sephora China's 14-day window for unopened goods: the legal 7 days are used.
- JD: a quality doubt needs a test report from an authority. One source, and hard on customers.
- JD: the customer bears the freight if the address they gave was wrong. One source.
- Shop-specific numbers: Sephora China's 4 pm cut-off and delivery days per province; JD's fixed price-protection periods and its long list of exclusions.
- JD's note that cosmetics cannot get a special VAT invoice: one source, citing a 2006 tax rule that was not checked.
- JD's statement that everything it sells is genuine: a shop's own claim, not a rule.
- Patch-test advice: found only in a note about whitening products.
- The China Consumers Association notice of 27 August 2026: not read in full, so not used.

## Source pages (read 4 October 2026, public, no login)

- Sephora China: [return rules](https://www.sephora.cn/content/exchangeprescribe/), [return and refund steps](https://www.sephora.cn/content/exchangedeliver/), [delivery time](https://www.sephora.cn/content/deliverytime/)
- JD help centre: [beauty after-sales rules](https://help.jd.com/user/issue/325-914.html), [seven-day return standard](https://help.jd.com/user/issue/127-427.html), [wrong item](https://help.jd.com/user/issue/127-456.html), [refund timing](https://help.jd.com/user/issue/130-546.html), [refund destination](https://help.jd.com/user/issue/130-262.html), [dispatch and sign-off rules](https://help.jd.com/user/issue/312-968.html), [signed but not received](https://help.jd.com/user/issue/108-385.html), [points](https://help.jd.com/user/issue/167-330.html), [points validity](https://help.jd.com/user/issue/167-333.html), [gifts](https://help.jd.com/user/issue/38-302.html), [price protection](https://help.jd.com/user/issue/291-4537.html), [price drop](https://help.jd.com/user/issue/293-120.html), [invoices](https://help.jd.com/user/issue/502-247.html), [invoice rules](https://help.jd.com/user/issue/502-974.html)
- Official notices and laws outside the catalogue: [joint "6·18" notice](https://scjgj.beijing.gov.cn/hdjl/xfts/202608/t20260828_4840847.html), [定金 and 订金](https://scjgj.quanzhou.gov.cn/xxgk/ztzl/xfts/xfjs/202511/t20251106_3228239.htm), [cosmetics labelling measures](https://www.gov.cn/gongbao/content/2021/content_5631831.htm), [E-Commerce Law](https://www.beijing.gov.cn/zhengce/zhengcefagui/201905/t20190522_61389.html), [sensitive-skin care note](https://yjj.scjgj.fujian.gov.cn/ztzl/kpzl/hzpkpzs/202104/t20210408_5568209.htm)
- Laws and official notes already in `knowledge/sources.json` are named by their catalogue IDs in the JSON file.
