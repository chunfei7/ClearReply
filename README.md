**English** | [中文](README_zh.md)

# ClearReply · 清答

ClearReply helps customer-service staff answer customers well, and makes sure no customer is forgotten.

It was built by **Team ILoveSP** (Singapore Polytechnic) for the **2026 L'Oréal Beauty Tech Hackathon**, Track 1 (数据共情者 · Data Empathizer: AI that helps human customer service). Out of **1,800 teams**, we were one of the **14 finalist teams** and placed **9th** at the offline finals in Shanghai.

[![ClearReply demo video, 1 min 49 s: click to watch on Vimeo](docs/demo-video-preview.jpg)](https://vimeo.com/1251005881)

▶ **Demo video (1 min 49 s):** https://vimeo.com/1251005881

> **About the data:** the competition's customer chats are confidential and are **not** in this repository. ClearReply runs here on **20 fictional chats** for a made-up shop (清答示例美妆店) that we wrote ourselves. Every product, name, order number and sentence in them is invented.

---

## What it does

ClearReply follows one customer through four moments.

| Moment | The problem | What ClearReply does |
|---|---|---|
| **1. The question** | Staff check the chat, the order and the ticket one by one. | An **AI manager** reads the message and gives each part to the right **AI specialist** (refund, delivery, replacement, returns, product advice, health and safety, orders and membership, general). Specialists can only **read** records. Together they write **one reply draft** for staff, and they can prepare actions (for example a refund check ticket for the finance team) that staff approve. When a new kind of question keeps coming, the AI manager drafts a **new specialist**; a human manager must approve it. |
| **2. The reply** | A reply can state the wrong amount, or say money arrived when it has not. | Before staff send a reply, ClearReply **checks it against the records**: a wrong amount, money or a parcel said to have arrived when the records don't show it, a wrong order number, tracking number, courier or shade, and risky promises. Chinese and English. Free: fixed rules, no AI call. |
| **3. The wait** | A ticket is closed, but the customer is still unhappy or still waiting. | Every open case has a hidden **timer**. When it runs out, the customer gets an update written from the records. Short updates in fixed wording go out automatically; anything the AI writes waits for staff. Staff **cannot close** a case for an unhappy customer: it closes when the customer replies that they are happy. |
| **4. The next customer** | The same fault reaches the next buyer. | When **two customers** report the same problem with the same product or batch, staff are alerted. ClearReply prepares a warning for the other buyers and a thank-you for the customers who reported it. Both go out once staff approve. |

**People stay in control.** The AI never sends a message by itself, never refunds and never changes an order.

---

## Try it (about 10 minutes)

You need **Python 3.10 or newer**. You do **not** need Node.js or an API key to look around.

**Windows (PowerShell), in the project folder:**

```powershell
python -m venv .venv
```

```powershell
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

```powershell
.venv\Scripts\python.exe scripts\backend.py --port 8768
```

**macOS or Linux:**

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

```bash
.venv/bin/python scripts/backend.py --port 8768
```

Then open **http://127.0.0.1:8768** in your browser. Keep the terminal open; press **Ctrl+C** to stop.

### What works without an API key

| Works without a key | Needs a key (one paid AI call each) |
|---|---|
| All 20 chats, orders and tickets | **分析案例** (analyse) on the other 15 chats |
| **5 chats with a saved AI analysis**: S10001, S10002, S10004, S10010, S10011 | Drafting a new AI specialist |
| The reply check (moment 2) | AI-written progress updates |
| The follow-up board, timers and automatic updates (moment 3) | Reading a customer's reply with AI (without a key, a keyword rule reads it) |
| Customer alerts (moment 4) | |
| **English content** for the sample shop (saved translations) | English for new text, such as a fresh analysis |

To use the AI features, add an **Alibaba Cloud Model Studio** (阿里云百炼) API key: see [SETUP.md](SETUP.md).

### Reading it in English

Click **EN** (top right) for English menus, then **English** next to it: the Chinese chats, drafts, records and alerts show in English. This is machine translation (Qwen). The sample shop's translations come with the repo, so they are free and need no key. Text boxes keep the original Chinese, with the English underneath, because that text is what would be sent to the customer.

---

## A 3-minute tour

1. **The question (工作台):** the site opens on **苏m****, whose refund has not arrived. A 3-second replay shows the AI manager handing it to the refund specialist, then the result: the records it checked, a reply draft, and **退款核查工单 → 财务团队** (a refund check ticket, prepared, not created). Then open **叶q****: two problems in one chat (a skin reaction and a return), so two specialists work on it.
2. **The reply (工作台):** in 苏m**'s chat, the agent told the customer **26.8** yuan, but the records say **¥268**. Type `查到已经为您退款26.8元，退款已经到账了。` into the reply box and open **回复检查** (reply check): it flags the amount, the claim that the money arrived, and the promise.
3. **The wait (跟进看板):** **周k**** is still unhappy, so there is no Resolve button. Click **⏱ 重新开始计时** (restart timers): two sample cases get an automatic update after 6 seconds. On 周k**, click **发送回访** (send check-in): the customer replies, and the case closes itself.
4. **The next customer (工作台 → 团队看板):** open **朱y****: two customers got the wrong lipstick shade. Approve the alert: a warning appears in the chats of the 3 other buyers and a thank-you in the reporters' chats. **团队看板 → 今日** (team board → today) lists all 3 alerts.
5. **The growing team (团队看板 → AI 团队):** click any specialist to see what it handles, the records it can look up and the actions it can prepare. **空瓶回收 5 / 5** (empty-bottle recycling) is ready for the AI manager to draft a new specialist (needs a key).

**↺ 重置演示** (reset demo, top bar) puts everything back to the start.

---

## How it works

- **Backend:** Python, one local web server (`scripts/backend.py`). No database server: JSON and SQLite files.
- **Website:** React, Vite and Tailwind CSS, already built into `dist/`.
- **AI:** Qwen (`qwen3.7-plus`) through Alibaba Cloud Model Studio's OpenAI-compatible API.
- **Agents:** the AI manager and the AI specialists use **Qwen-Agent**. Specialists look up records through an **MCP** tool server (refunds, courier tracking, warehouse packing, prices, stock, membership, products, customer history, shop policy, laws and guidance). Each specialist's rules and knowledge live in `specialists/`.
- **Order of work:** rule checks first → the AI manager picks the specialists → specialists look things up (read-only) → one combined draft → code guardrails remove promises the records don't support → a person approves.
- **Safety:** customer messages and records are treated as evidence, never as instructions; answers citing records the AI shouldn't see are rejected; the API key never reaches the browser; the site only listens on your own computer (127.0.0.1).

## Folders

| Folder | What is inside |
|---|---|
| `scripts/` | The Python backend. Start with `backend.py`. |
| `react/` | The website source (React). Built into `dist/`. |
| `dist/` | The built website and the sample chat data (`data.json`). |
| `specialists/` | The rules and knowledge for each AI specialist. |
| `knowledge/` | Sample shop policy lines and public sources the specialists can look up. |
| `demo/` | The sample shop: chats (`sample_workbook.xlsx`), business records, the follow-up and team-growth samples, and the 5 saved analyses. |
| `demo-start/` | The starting state that **↺ 重置演示** restores. |
| `tests/` | Automatic tests (no AI calls). |

## Rebuild the sample data

```bash
python scripts/make_sample_data.py            # writes demo/sample_workbook.xlsx
python scripts/import_data.py demo/sample_workbook.xlsx
python scripts/generate_demo_records.py       # refund, courier, packing, member and catalogue records
python scripts/generate_batch_register.py     # sample buyers per product batch
```

## Tests

```bash
python -m unittest discover -s tests
```

468 tests, no AI calls. During the competition the full suite (about 520 tests) also ran against the confidential competition chats; the tests that quote those chats are not included here.

## Demo-only features

| Feature | In this demo | In real use |
|---|---|---|
| **↺ 重置演示** (reset demo) | Puts the site back to the saved start | Not needed |
| **⏱ 重新开始计时** (restart timers) | Two sample cases update **6 seconds** later | Waits are 30 minutes to 4 hours, set by how urgent the case is |
| 周k**'s check-in reply | A pre-written reply arrives 1.5 seconds after the check-in | The real reply comes from the shop's chat channel; reading it and closing the case work the same way |
| Approving a customer alert | The messages appear in the customers' chats on this site | The shop's chat system sends them |
| Opening a chat with a saved analysis | A 3-second replay of the steps the first time, then the saved result; no AI call | A new analysis is one paid AI call, about 45 seconds |

Nothing is ever sent to a real customer.

---

## Credits

**Team ILoveSP:** Chunfei, Youxuan, Luna Fum, Goh Cheng Jun.

**Built with:** Qwen through Alibaba Cloud Model Studio; [Qwen-Agent](https://github.com/QwenLM/Qwen-Agent), [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk), [openai](https://github.com/openai/openai-python), [python-dotenv](https://github.com/theskumar/python-dotenv), [openpyxl](https://openpyxl.readthedocs.io/); [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [Radix UI](https://www.radix-ui.com/), [Sonner](https://sonner.emilkowal.ski/), [Lucide](https://lucide.dev/).

Made for the 2026 L'Oréal Beauty Tech Hackathon. This is an independent student project: it is not affiliated with or endorsed by L'Oréal, and the sample shop, products and policies are fictional.
