# L'Oreal Paris Australia public knowledge — optional RAG v1

Checked 29 September 2026. User selected L'Oreal Paris Australia public information. This is a small curated starter collection, not a complete product catalogue, verified retailer policy library, or proof of improved accuracy. No prices, stock, promotions or fabricated store policies are included.

## Sources used (every retained source)

1. [Revitalift Filler Smoothing Cleanser](https://www.lorealparis.com.au/revitalift/filler/hyaluronic-acid-cleanser) — selected ingredient facts and the packaging-list freshness caveat. Product ID: au-revitalift-filler-cleanser. Summaries do not list all ingredients; omission cannot establish an alcohol-free formula.
2. [Men Expert Power Age Hydrating Gel Cleanser](https://www.lorealparis.com.au/men-expert/power-age/hydrating-gel-cleanser) — product identity and selected ingredient facts. Product ID: au-men-expert-power-age-cleanser. No individual suitability guarantee.
3. [Contact us](https://www.lorealparis.com.au/contact-us) — public Australian product-enquiry channel. Not the fictional store's customer-service number or evidence that anyone was contacted.
4. [Site terms of use](https://www.lorealparis.com.au/terms-of-use) — establishes that separate shopping/promotion terms apply where relevant. It does not supply transaction-specific refund or compensation rules.

Only concise summaries of the official page sections are retained, not full page copies or customer reviews. Fields include source URL, exact product scope where relevant, brand, market, check date, review date and limitations. Catalogue hash plus retrieved summary hashes are logged. The hash identifies our local curated text, not an archived copy of the complete website. The source pages may change; check again before a later evaluation freeze.

The 30-day review date is a project freshness safeguard, not a product expiry or brand policy. Sources are withheld if they are overdue for review. Since 2 October 2026 the case date no longer hides non-law sources (see the date rule below); the market, brand and exact-product scope still decides what reaches a case.

## How retrieval works

`scripts/knowledge.py` uses deterministic bilingual keyword matching over this small JSON collection after filtering brand, market, exact product and date. At most three short entries enter context. No embedding service, vector database, network fetch or extra model call is required for retrieval. Enabling retrieval increases Qwen input context; the normal generation/review calls are still billable.

Retrieval is OFF by default. Off mode leaves model input and instructions unchanged. When explicitly enabled, both workflows receive identical source facts, IDs and constraints; returned results show linked knowledge sources, and traces include catalogue version/hash, query, scope, dates, matched IDs and exclusions. Only retrieved IDs become valid knowledge citations. A valid ID does not itself prove a claim; human grounding review remains required.

Scope comes from structured, trusted dataset metadata for an explicit supplemental case. It is not guessed from Chinese wording, similar product names or a fictional SKU. Original competition cases have no approved AU product mapping and get no public product matches. No case references, expected answers, source scenario labels or evaluation folders are indexed.

## Try in the website

Restart the updated backend and open `/knowledge.html`. Previewing sources is free and makes no Qwen call. Select an exact product and search for fragrance or 香精; leaving product unidentified should not retrieve a product formula. Set a cutoff before a law took effect (for example 2018-12-31 for the E-Commerce Law) to see that law excluded.

On `/practice.html`, select the separate AU product enquiry. Retrieval starts unchecked. Enabling it supplies the same public sources to both workflows, after the usual paid-call confirmation. This fixture is dated 29 September 2026 and names an exact real AU product. It is not S00022 and must never be scored as a replacement for S00022. No live RAG quality result was produced during implementation.

Practice compares comparator versus full system at a shared retrieval setting. To estimate RAG benefit, run the SAME frozen supplemental fixture/version once with retrieval off and once on, with the same model/settings and prewritten expected outcomes. Keep all attempts and record conditions. A single practice comparison is not a RAG-effect estimate.

## Evaluation sequence retained

1. Complete team approvals and freeze/test the original baseline with retrieval off.
2. For the improvement round, freeze applicable sources, scope metadata and reference expectations before outputs. Real public facts do not fill gaps for fictional products automatically.
3. If original cases cannot be legitimately mapped, preserve their unknowns. Use separately labelled supplemental AU cases for public-source RAG, or separately approved mock catalogue/policies for a mock-store condition; never mix the claims.
4. Compare retrieval-off/on under matched evidence conditions. Record source relevance, supported assertions, false matches, unanswered gaps, token/latency changes and critical errors.
5. Rerun approved development cases only after prerequisites; do not use held-out outputs for tuning.

## Still missing

- A verified catalogue mapping for the fictional products (currently none).
- Transaction-applicable return/refund rules, price protection and compensation authority (currently none).
- Gift-set catalogue coverage, prices, stock and source freshness process beyond this starter set.
- Team-approved supplemental-case references and live RAG evaluation.

These gaps are explicit, not filled using historical employee statements or another market's rules. No official baseline freeze, held-out run, refund policy invention or accuracy guarantee is implied.

# Chinese consumer-rights and cosmetics-safety rules — Step 17b (added 2 October 2026)

Five official rule summaries were added for the RAG experiment (Step 17b). They match the supplied competition data, which is a Chinese online store (amounts in 元, Chinese carriers, Chinese chat). They cover rules and procedures only, never product facts.

1. KB-CN-CPL-25 — Consumer Rights Protection Law, Article 25: seven-day no-reason returns for online purchases, exceptions, goods must be intact, refund within 7 days of receiving the return, return shipping normally paid by the consumer. In force from 15 March 2014 (2013 amendment). Text checked on the Shanghai Administration for Market Regulation legal database: https://fw.scjgj.sh.gov.cn/alc/law/11/1/20240117133417.html
2. KB-CN-CPL-24 — same law, Article 24: goods that fail quality requirements can be returned, replaced or repaired; the seller pays the necessary shipping. In force from 15 March 2014. Same source.
3. KB-CN-7DAY-MEASURES — Interim Measures for Seven-Day No-Reason Returns of Online Purchases: what counts as intact goods, cosmetics with broken one-time seals, counting from the day after receipt, refund timing. In force from 15 March 2017; the copied text is the version revised on 23 October 2020, so effective_from is 2020-10-23. https://www.gov.cn/zhengce/zhengceku/2020-11/03/content_5557118.htm
4. KB-CN-ECL-20 — E-Commerce Law, Articles 20 and 51: the seller bears transport risk unless the consumer chose another carrier; delivery time is the signing time. In force from 1 January 2019. https://www.beijing.gov.cn/zhengce/zhengcefagui/201905/t20190522_61389.html
5. KB-CN-COSMETIC-ADR — Measures for Cosmetic Adverse Reaction Monitoring: the seller's duty to report. Since catalogue v5 (17b fix) the definitions of a serious reaction and the 30 / 15 / 3-day time limits are left out, because Qwen used them to label a case "serious"; the product-safety team decides whether and when to report. In force from 1 October 2022. https://www.gov.cn/gongbao/content/2022/content_5697989.htm

Platform rules (for example Taobao/Tmall) were not added: the store's platform is not stated in the data, and platform rules change often without a stable public version.

## Rules for using them

- Scope: competition cases without their own knowledge_scope use the market scope CN. Rule entries (kind law or regulation) match on market only. Every other entry must also match the case's brand and product exactly, so Chinese cases never receive Australian product facts. General guidance entries have no brand or product, so they reach cases whose scope has no brand (all competition cases); a case with a verified brand would not receive them.
- Dates (agreed by Chunfei and Youxuan, 2 October 2026): law and regulation entries must be in force on the case date (effective_from of the copied version). Other sources (guidance, brand and product pages) are a current reference library: no case-date filter, but they must be within their 30-day review date and their market, brand and exact-product scope. The competition cases are fictional, so knowledge is treated as a current reference library, not historical replay; chat and order records keep the strict cutoff. This replaced the earlier same-day rule (non-law sources counted from verified_on) before any Step 17b run. Each law entry records an in_force_check confirming the copied version was the one in force on 5 May 2026 (see STEP17B_DATE_RULE.md). The 30-day review date still applies to every source: after 2 November 2026 these sources are withheld until re-checked.
- Approved hosts: www.lorealparis.com.au and official government sites ending in .gov.cn.
- The RAG prompt says rules do not decide whether a specific customer qualifies, do not authorise refunds or compensation, do not replace store policy, must not be used to blame or refuse the customer, and the draft says what will be checked rather than promising an outcome.
- Where sources may appear (17b fix, 3 October 2026): only in internal next steps, checks, missing information and evidence (restating the general rule). Never in the customer reply (no laws, "national rules", reporting systems or legal rights), never as the reason for a risk or priority level, and never to label the case (serious adverse reaction, missing item, not delivered, breach). Symptoms stay in the customer's own words. A number of days in a law (七日, 十五日) is not the store's after-sales or return period, so it is never used to say a case is within or past a deadline (added after 17b round 2). The review call gets a matching rule 12 only when Knowledge lookup is on, and the guardrails remove what slips through (see evaluation/STEP16_HANDOFF.md).
- Qwen receives only each source's ID, title, kind, summary and limitations (brand pages also keep brand, market and product). URLs, dates and hashes stay in the retrieval audit and are still shown to staff. This cut the source text sent per Qwen call by about 40% for the 12 development cases.
- Keyword lists are general Chinese terms. With the first 5 rules, 8 of the 12 development cases received at least one rule; S00002, S00003, S00022 and S00034 received none. After Part B (below) and the PR #17 review fix, 11 of the 12 development cases receive at least one source, and 127 of the 130 non-held-out conversations do. The three without are S00002 (which gift set to buy) and two shade-choice questions; we have no product sources for the fictional products, so no source is the correct result. Held-out cases were removed before any of these checks.
- Keyword checks (PR #17 review, 2 October 2026): no keyword may be a plain shopping word or appear in the fictional product names, because one keyword is enough to retrieve a source. Removed 套装, 赠品 and 满减 from KB-CN-7DAY-REFUND, which had sent the return law to gift-set, missing-gift and discount-threshold chats. Removed 舒缓, 温和 and 修护 from KB-CN-COSMETIC-CLAIMS, which matched product names such as 示例舒缓保湿喷雾. Kept 少了 in KB-CN-CPLIR-REFUND: S00029 needs it for its short refund, and the extra match in missing-item chats only says that a refund is paid in full. Catalogue version cn-rules-v4-2026-10-02.
- The workstation has a "知识检索 / Knowledge lookup" switch, off by default, for the Step 17b runs.

# More L'Oréal Paris Australia product pages (added 2 October 2026)

Three more official product pages were added for the Australian practice and knowledge-preview demo. Checked 2 October 2026; review by 2 November 2026.

6. KB-AU-FILLER-HA-SERUM — Revitalift Filler 1.5% Pure Hyaluronic Acid Serum 30ml: https://www.lorealparis.com.au/revitalift/filler/revitalift-filler-ha-serum — lists PARFUM / FRAGRANCE and benzyl alcohol (not ALCOHOL DENAT.); directions; formula-update notice.
7. KB-AU-FILLER-WATER-CREAM — Revitalift Filler Plumping Water Cream 50ml: https://www.lorealparis.com.au/revitalift/filler/revitalift-filler-plumping-water-cream — lists ALCOHOL DENAT. and PARFUM / FRAGRANCE; directions.
8. KB-AU-FILLER-EYE-SERUM — Revitalift Filler 2.5% Hyaluronic Acid Eye Serum 20ml: https://www.lorealparis.com.au/revitalift/filler/hyaluronic-acid-eye-serum — labelled fragrance free, no PARFUM listed; dermatologically and ophthalmologically tested; contact-lens statement; directions.

Like the first two product pages, these apply only to the exact named product in the AU market. They never reach the competition cases (fictional products) and are not available before the date they were checked. The knowledge preview page (/knowledge.html) now lists all products plus a "Chinese rules (CN)" option.

# More Chinese rules and official guidance — Step 17b Part B (added 2 October 2026)

22 more entries, chosen from the service topics in the 130 non-held-out conversations (held-out cases removed before reading). Each summary is condensed from the official text fetched from the URL on 2 October 2026. All are general Chinese sources: market CN, no brand, no product. Under the agreed date rule (STEP17B_DATE_RULE.md), the 18 laws and regulations must be in force on the case date; the 4 guidance pages are part of the current reference library.

Laws and regulations (each with an in_force_check for 5 May 2026):
1. KB-CN-CPLIR-PROMISE — 消费者权益保护法实施条例 Arts 7, 12: promises in ads, notices and livestreams must be honoured; free gifts must be safe. In force 2024-07-01. https://www.gov.cn/zhengce/content/202403/content_6940158.htm
2. KB-CN-CPLIR-LIVESTREAM — same regulations, Art 14: livestream sellers' duties; the platform provides records on request. In force 2024-07-01. Same URL.
3. KB-CN-CPLIR-REFUND — same regulations, Arts 18, 19: refund in full in one go; exclusions from no-reason returns must be marked; opening to inspect does not block a return. In force 2024-07-01. Same URL.
4. KB-CN-ONLINE-TRADE — 网络交易监督管理办法 Arts 20, 31: livestream video and transaction records kept at least 3 years. In force 2021-05-01; the 2025 amendment did not change these articles. https://www.samr.gov.cn/zw/zfxxgk/fdzdgknr/fgs/art/2025/art_4b47c79b8d994a42bba4835997688faa.html
5. KB-CN-7DAY-REFUND — 七日无理由退货暂行办法 Arts 12, 14, 17, 18: gifts returned with goods, refund the way it was paid, sets and discounts, return shipping. 2020 revision. https://www.gov.cn/zhengce/zhengceku/2020-11/03/content_5557118.htm
6. KB-CN-CPL-20-22 — 消费者权益保护法 Arts 20, 22: true, clear answers about quality and use; invoices must be issued on request. In force 2014-03-15. https://fw.scjgj.sh.gov.cn/alc/law/11/1/20240117133417.html
7. KB-CN-CPL-52 — same law, Art 52: repair, replace, return, make up the missing quantity, refund. Same URL.
8. KB-CN-CPL-INJURY — same law, Art 40: claim from the seller or the maker. Since catalogue v5 the Art 49 list of injury costs is left out, so it cannot prompt a compensation promise. Same URL.
9. KB-CN-COURIER-MARKET — 快递市场管理办法 Arts 25, 27, 28: tracking information; inspection on delivery; no signing or locker delivery without consent. In force 2024-03-01. https://www.gov.cn/zhengce/202401/content_6924448.htm
10. KB-CN-COSMETIC-REG — 化妆品监督管理条例 Arts 22, 36, 37: claims need evidence; labels list all ingredients and the use-by period; no medical or misleading claims. In force 2021-01-01. https://www.gov.cn/zhengce/content/2020-06/29/content_5522593.htm
11. KB-CN-COSMETIC-LABEL — 化妆品标签管理办法 Arts 12, 16, 19: full ingredient list order, warnings, banned wording. In force 2022-05-01. https://www.gov.cn/gongbao/content/2021/content_5631831.htm
12. KB-CN-COSMETIC-CLAIMS — 化妆品功效宣称评价规范: soothing, gentle and sensitive-skin claims need tests. In force 2021-05-01. https://www.nmpa.gov.cn/xxgk/fgwj/xzhgfxwj/20210409160321110.html
13. KB-CN-PLATFORM-PRICE — 互联网平台价格行为规则 Arts 10, 15, 18: promotion rules shown, same price for the same conditions, price promises kept. In force 2026-04-10. https://www.cac.gov.cn/2025-12/20/c_1767870953332182.htm
14. KB-CN-PROMOTION — 规范促销行为暂行规定 Arts 10, 14, 21: gift quality, points and voucher rules published, discount baseline. In force 2020-12-01. https://www.gov.cn/zhengce/zhengceku/2020-11/06/content_5557730.htm
15. KB-CN-PIPL-SENSITIVE — 个人信息保护法 Arts 6, 28, 29: minimum collection; medical and financial-account data are sensitive and need separate consent. In force 2021-11-01. https://www.cac.gov.cn/2021-08/20/c_1631050028355286.htm
16. KB-CN-TAX-INVOICE — 国家税务总局公告2017年第16号: company buyers give a tax ID for a VAT ordinary invoice. In force 2017-07-01. https://fgk.chinatax.gov.cn/zcfgk/c100012/c5194732/content.html
17. KB-CN-REVIEW-REWARD — 网络反不正当竞争暂行规定 Art 9: no rewards for specified good reviews; no fake or hidden reviews. In force 2024-09-01. https://www.gov.cn/gongbao/2024/issue_11466/202407/content_6963168.html
18. KB-CN-CIVIL-DEPOSIT — 民法典 Arts 586, 587: 定金 rules (20% cap, forfeiture or double return). In force 2021-01-01. https://www.cac.gov.cn/2020-06/01/c_15925617772683192.htm

Official guidance (kind guidance; limitations restrict use to staff steps, as agreed with Youxuan):
19. KB-CN-GUIDE-ADR — NMPA, 理性认识化妆品不良反应 (2020-03-26): stop use, see a dermatologist if needed, bring the product and packaging, report. Since catalogue v5 only these steps are kept; the list of symptoms (红斑、丘疹) and causes (过敏) is left out, because Qwen copied them into a case. https://www.nmpa.gov.cn/directory/web/nmpa/xxgk/kpzhsh/kpzhshhzhp/20200326151901299.html
20. KB-CN-GUIDE-PREGNANCY — Fujian Medical Products Administration, 特殊人群化妆品选择 (2020-12-31): no cosmetics made for pregnant women in China; product types to avoid. Never used to say a product is safe in pregnancy. https://yjj.scjgj.fujian.gov.cn/ztzl/kpzl/hzpkpzs/202012/t20201231_5504636.htm
21. KB-CN-GUIDE-LOOKUP — Songling District Market Regulation, 化妆品监管 App guide (2025-06-23): how to check a cosmetic's registration or filing and read the label. https://songling.gov.cn/songling/c100318/202506/c13_314586.shtml
22. KB-CN-GUIDE-PRICE-PROTECTION — Beijing Market Regulation, 网购降价就该退差价 (2026-06-17): price protection is a store promise, binding once published. Its limitation forbids using it to refuse a customer. https://scjgj.beijing.gov.cn/zwxx/scjgdt/202606/t20260617_4703643.html

Left out: the courier service standard GB/T 27917 and 快递暂行条例 (the 2023 standard text was not verified), the consumer association's points-scam warning, 2024 regulations Art 24 (marketing messages), the complaints measures, and L'Oréal China pages (their brand scope never matches the fictional store and their hosts are not approved).

# Sample shop policy — for staff only (added 4 October 2026)

- `sample_policy.json`: 28 lines of sample shop policy (IDs `KB-POL-01` to `KB-POL-28`), labelled 行业通用参考，非欧莱雅官方政策 (general industry reference, not L'Oréal's official policy). Readable copy with English and sources: `SAMPLE_POLICY.md`.
- Written by the team in its own words from the laws above, public help pages of Sephora China and JD, and official notices. The organiser confirmed on 4 October 2026 that shop rules may be added from common beauty e-commerce practice with that label.
- **Never sent to Qwen.** Sending the lines to Qwen was tested on 4 October 2026 and failed Gate 1: Qwen promised an exchange from a line. Record: `evaluation/scoring/20261004-gate1-version2/GATE1_SCORES.md`. The analysis is the frozen system and has no policy switch.
- `GET /api/policy-lines?case_id=…` (in `scripts/backend.py`, lookup in `scripts/sample_policy.py`) reads only the customer's messages up to the stopping point, picks at most 3 lines by keyword and returns them with `seen_by_ai: false`. No Qwen call.
- Each of the 25 lines a customer may be told (`tell_customer`) has a `reply_sentence`, written in advance and approved by Chunfei. It is a wording reference in the file and the address only: the website panel is read-only and adds nothing to the draft (the one-click button was removed on 4 October 2026, because the added sentence contradicted a draft that says "I will check"). The 3 staff-only lines have none.
- A line is a general rule and never decides by itself whether a customer or an order qualifies.
- Same 30-day review rule: checked on 4 October 2026; after 3 November 2026 the lookup returns nothing until the sources are re-checked.
- Tests: `tests/test_sample_policy.py`.
