# Step 17b — date rule and law version check (record and limitation)

Agreed by Chunfei and Youxuan on 2 October 2026, before any Step 17b run. Copy this section into the Step 17b scoring record.

## Rule

Second decision, agreed by Chunfei and Youxuan later on 2 October 2026 and still before any Step 17b run. It replaces the first version, in which product, guidance and brand pages counted from the date we checked them (verified_on).

☑ Chat and order records keep the strict cutoff: the AI never sees records after the message it is helping with. This is the real leakage risk and is unchanged.
☑ Law and regulation sources (kind law or regulation) must be in force on the case date (effective_from of the copied version).
☑ Other sources (guidance, brand and product pages) are a current reference library: no case-date filter.
☑ Unchanged filters for every source: approved official hosts only, the 30-day review date (after 2 November 2026 the current sources are withheld until re-checked), and market, brand and exact-product scope. Australian pages never reach the Chinese competition cases.
☑ Code: scripts/knowledge.py DATE_RULE and available_from(); RULE_KINDS = law, regulation. Each RAG run's retrieval audit records DATE_RULE. Checked by tests/test_knowledge_cn_rules.py (DateRuleTests), tests/test_knowledge_scope.py and tests/test_knowledge_au_products.py.
☑ Fixed before Step 17b and reused unchanged for the Step 19 held-out run. Record the commit ID of each run in its scoring record: Step 17b round 1 5ca3ee7, round 2 c98e350, round 3 f61cf9b, later RAG-on runs 6e9b1ff, 04314fb, ce85e0f and ea7c18a (see `evaluation/scoring/20261003-step17b/STEP17B_SCORES.md`), Step 19 6750588. Step 19 ran with Knowledge lookup off (the Step 18 decision), so the catalogue and this date rule were not used in the held-out run.

Why: the competition cases are fictional and dated May 2026, and the sources were collected in late September / October 2026. A reference library of laws and general guidance reveals nothing about a specific case, so treating it as what an agent would have on their desk today is reasonable. Laws still have to have applied on the case date, because a law that started later did not apply to that purchase.

Conditions for adding sources under this rule:
☑ Guidance must stay within the health-case rules: summaries cover only what staff should do (stop use, see a doctor, record symptoms and timing, hand over). No treatment advice, no "safe during pregnancy" or suitability claims, and a limitation saying so on each entry.
☑ General sources only: nothing written for a specific case, and nothing taken from the reference answers or the held-out cases.

## Version check: copied text in force on 5 May 2026

KB-CN-CPL-25 and KB-CN-CPL-24 — Consumer Rights Protection Law, 2013 amendment, in force 15 March 2014. No later amendment of the Law found. The 2024 Implementing Regulations (in force 1 July 2024) are a separate regulation and do not change Articles 24 or 25. Result: in force on 5 May 2026.

KB-CN-7DAY-MEASURES — Interim Measures for Seven-Day No-Reason Returns. The copied gov.cn page is the consolidated text revised by SAMR Order No. 31 of 23 October 2020. effective_from corrected from 2017-03-15 to 2020-10-23 to match the copied version. No later revision found. Result: in force on 5 May 2026.

KB-CN-ECL-20 — E-Commerce Law, Articles 20 and 51, in force 1 January 2019, not amended. A draft revision was published for public comment on 4 July 2026 (after the case date, not in force), so it does not affect 17b. Result: in force on 5 May 2026.

KB-CN-COSMETIC-ADR — Measures for Cosmetic Adverse Reaction Monitoring, in force 1 October 2022. No revision found. Result: in force on 5 May 2026.

Each entry in knowledge/sources.json now carries an in_force_check field with these results. Catalogue version: cn-rules-v2-2026-10-02.

### Part B laws and regulations (checked 2 October 2026)

| Entry | Copied version | Result for 5 May 2026 |
|---|---|---|
| KB-CN-CPLIR-PROMISE, -LIVESTREAM, -REFUND | 消费者权益保护法实施条例, in force 2024-07-01 | In force; no amendment found |
| KB-CN-ONLINE-TRADE | 网络交易监督管理办法, in force 2021-05-01; amended 18 Mar 2025 (Arts 18, 41 only) | In force; Arts 20 and 31 identical in the 2025 consolidated text |
| KB-CN-7DAY-REFUND | 七日无理由退货暂行办法, 2020 revision | In force; same version as KB-CN-7DAY-MEASURES |
| KB-CN-CPL-20-22, -52, -INJURY | 消费者权益保护法, 2013 amendment | In force; same check as KB-CN-CPL-24/25 |
| KB-CN-COURIER-MARKET | 快递市场管理办法, in force 2024-03-01 | In force; no amendment found |
| KB-CN-COSMETIC-REG | 化妆品监督管理条例, in force 2021-01-01 | In force; no amendment found |
| KB-CN-COSMETIC-LABEL | 化妆品标签管理办法, in force 2022-05-01 | In force; no revision found |
| KB-CN-COSMETIC-CLAIMS | 化妆品功效宣称评价规范, in force 2021-05-01 | In force; no revision found |
| KB-CN-PLATFORM-PRICE | 互联网平台价格行为规则, in force 2026-04-10 | In force (began less than a month before the cases) |
| KB-CN-PROMOTION | 规范促销行为暂行规定, in force 2020-12-01 | In force; not repealed as far as found |
| KB-CN-PIPL-SENSITIVE | 个人信息保护法, in force 2021-11-01 | In force; no amendment found |
| KB-CN-TAX-INVOICE | 国家税务总局公告2017年第16号, effective 2017-07-01 | Marked fully in force on the tax policy database |
| KB-CN-REVIEW-REWARD | 网络反不正当竞争暂行规定, in force 2024-09-01 | In force; not repealed as far as found. The revised Anti-Unfair Competition Law (in force 15 Oct 2025) also covers false reviews |
| KB-CN-CIVIL-DEPOSIT | 民法典, in force 2021-01-01 | In force; no amendment of these articles found |

Catalogue version after Part B: cn-rules-v3-2026-10-02. The same limitations apply: these checks used official pages and searches, not a paid legal database.

Catalogue version after the PR #17 review fix, still before any Step 17b run: cn-rules-v4-2026-10-02. Only keywords changed (6 removed; see knowledge/README.md). Summaries, limitations, dates and the date rule are unchanged. Step 17b round 1 ran on this version (commit 5ca3ee7).

Catalogue version after the 17b round 1 fixes (3 October 2026): cn-rules-v5-2026-10-03. Three summaries were trimmed to the parts staff may act on (KB-CN-COSMETIC-ADR, KB-CN-GUIDE-ADR, KB-CN-CPL-INJURY) and one limitation was added (KB-CN-7DAY-REFUND). Keywords, URLs, dates, in-force checks and the date rule are unchanged. This is the version frozen for Step 17b round 2 and Step 19.

## Limitations (state in the 17b results)

☐ The check used official government pages and news reports, not a paid legal database. "No amendment found" is strong evidence but not proof.
☐ The text was copied in October 2026. If a version had changed between May and October, the AI could have seen wording that did not exist at the case date; the check above found no such change.
☐ Knowledge is treated as a current reference library, not historical replay. Chat and order records keep the strict cutoff.
☐ Two date rules are used (effective date for laws, no case-date filter for other sources). This is deliberate and stated, not hidden. It is acceptable here because the cases are fictional; with real historical chats, other sources would need proof that they existed at the case date.
☐ The summaries are short extracts of a few articles, not the full laws, and they do not decide whether any customer qualifies.
☐ 17b uses the same 12 development cases and scoring rules as Step 17, with only Knowledge lookup changed. Held-out cases are not used.

## Sources checked

- Consumer Rights Protection Law with 2013 amendments: https://chinalawtranslate.com/consumer-protection-law-including-2013-amendments/
- Implementing Regulations, 2024: https://www.news.cn/20240629/5c2c29b9b1494569a0b4880e67a97f4e/c.html
- Seven-day measures, 2020 revision (copied page): https://www.gov.cn/zhengce/zhengceku/2020-11/03/content_5557118.htm
- Seven-day measures, 2017 original: https://www.gov.cn/zhengce/2020-11/03/content_5723721.htm
- E-Commerce Law draft revision for comment, 4 July 2026: https://www.news.cn/20260704/58301017114742329e01fd2fbb90783f/c.html
- Cosmetic adverse reaction measures, 2022: https://www.gov.cn/gongbao/content/2022/content_5697989.htm
