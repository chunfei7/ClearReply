# ClearReply: setup guide

For anyone running ClearReply for the first time, on Windows, macOS or Linux. About 10 minutes. The short version is in [README.md](README.md) ([中文](README_zh.md)).

---

## What you need

- **Python 3.10 or newer** from python.org. On Windows, tick **"Add python.exe to PATH"** when you install it.
- **Optional:** an **Alibaba Cloud Model Studio** (阿里云百炼) API key, for the AI features. Without one you can still browse every chat, use the reply check, the follow-up board and the customer alerts, and open the 5 chats that come with a saved AI analysis.

You do **not** need Node.js: the website is already built.

---

## 1. Get the project

```bash
git clone <this repository's URL>
cd <the folder it made>
```

Or download the ZIP from the repository page and unzip it. Open a terminal (PowerShell on Windows) in the project folder.

## 2. Install the packages (once)

**Windows (PowerShell):**

```powershell
python -m venv .venv
```

```powershell
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

**macOS or Linux:**

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

In mainland China, if the install is slow, add the Alibaba mirror: `-i https://mirrors.aliyun.com/pypi/simple/`

## 3. Optional: add your API key

Skip this step if you only want to look around.

1. Copy the settings file: `Copy-Item .env.example .env` (Windows) or `cp .env.example .env` (macOS, Linux).
2. Open `.env` in a text editor.
3. Fill in `DASHSCOPE_API_KEY`.
4. In `DASHSCOPE_BASE_URL`, replace `YOUR_WORKSPACE_ID` with the workspace ID from your Model Studio console.
   - For a **China-region** key, use `DASHSCOPE_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1` instead.
   - Check that the model in `DASHSCOPE_MODEL` (default `qwen3.7-plus`) is available in your region.

`.env` is listed in `.gitignore`, so Git never uploads it. Never share or screen-record it.

## 4. Check the setup

```powershell
.venv\Scripts\python.exe scripts\check_setup.py
```

(macOS, Linux: `.venv/bin/python scripts/check_setup.py`)

Lines marked `[OK]` are fine. Lines marked `[--]` are only needed for live AI analysis. Fix any line marked `[FIX]`, then run the check again. The check never shows your API key and costs nothing.

## 5. Start ClearReply

```powershell
.venv\Scripts\python.exe scripts\backend.py --port 8768
```

(macOS, Linux: `.venv/bin/python scripts/backend.py --port 8768`)

Open **http://127.0.0.1:8768** in your browser.

- Keep the terminal open while you use the site. Press **Ctrl + C** to stop.
- Next time, you only need this step.
- Run **one copy only**. Two copies at once make the demo timers jump.
- The first start sets up the demo from `demo-start/`: the follow-up board and the team-growth sample.

---

## The pages

| Tab | What it is |
|---|---|
| **工作台** (Workstation) | The staff screen: chat list, the chat, and the AI assistant on the right. |
| **跟进看板** (Follow-up board) | Every open case, its timer, automatic updates and customers who are not happy yet. |
| **团队看板** (Team board) | For managers: customer alerts, the AI specialist team, new specialists to approve, reply review. |
| **中文 / EN** | Switches the website language. |
| **Original / English** (EN only) | Shows the Chinese chats, drafts, records and alerts in English (machine translation). Text boxes keep the original, with the English underneath. |

### Buttons for the demo

- **⏱ 重新开始计时** (restart timers, on 跟进看板): two sample cases get an automatic update **6 seconds** later, and 周k** is ready for a new check-in. The reply comes **1.5 seconds** after you send the check-in.
- **↺ 重置演示** (reset demo, in the top bar): puts the whole site back to the saved start. Saved AI analyses are kept. To save a new start: `python scripts/demo_reset.py save`.

### Running without internet

To stop the site from making AI calls by itself, start it like this. The reply check, timers, automatic updates and the check-in still work; a keyword rule reads the customer's reply instead of the AI, and English content uses saved translations only:

```powershell
$env:CLEARREPLY_LIVE_DRAFTS = "0"; .venv\Scripts\python.exe scripts\backend.py --port 8768
```

(macOS, Linux: `CLEARREPLY_LIVE_DRAFTS=0 .venv/bin/python scripts/backend.py --port 8768`)

---

## On a Linux server

For safety, ClearReply only listens on the machine it runs on. To use it on a cloud server (tested on Ubuntu 22.04):

1. On the server: install with step 2 (`sudo apt install -y python3-venv python3-pip` first if needed), add `.env` (step 3), then start it in the background:

   ```bash
   nohup .venv/bin/python scripts/backend.py --port 8768 > backend.log 2>&1 &
   ```

   Stop it with `pkill -f "scripts/backend.py"`.
2. On your laptop, connect through SSH and keep this window open:

   ```bash
   ssh -N -L 8768:127.0.0.1:8768 user@SERVER_IP
   ```

3. Open **http://127.0.0.1:8768** in your laptop's browser. You don't need to open any firewall port.

---

## What costs money

| Free (no AI call) | Paid (one Qwen call) |
|---|---|
| Reading chats, orders and tickets | **分析案例** (analyse a chat). A saved analysis opens again for free. |
| The reply check | **重新分析** (analyse again) |
| The follow-up board, timers and automatic updates | Drafting a new AI specialist |
| Customer alerts | AI-written progress updates and AI reading of a customer's reply |
| English content for the sample shop (saved translations) | English content for new text (one call per batch of up to 25 texts) |

Nothing is ever sent to a real customer, and no refund or order change is ever made.

To ship translations the site saved while you used it (`data/translations.en.json`) with the repo, run `python scripts/translation.py save`: it copies them into `demo/translations.en.json`.

## Tests

```bash
python -m unittest discover -s tests
```

468 tests. They use fake AI answers, so they cost nothing.

The page's own reply checks have 3 tests too (needs Node.js 18 or newer): `cd react` then `npm test`.

## Common problems

| Problem | Fix |
|---|---|
| "python is not recognised" | Reinstall Python with "Add python.exe to PATH" ticked, then open a new terminal. |
| "Port 8768 is already in use" | A copy is already running. Use it, stop it with Ctrl + C, or start with `--port 8769` and open that port. |
| The page says **连不上服务** (the service could not be reached) | The terminal running the backend was closed. Run step 5 again. |
| "rejected the API key" or "Missing .env setting" | Check `.env` (step 3), then run step 4. |
| Changes do not show in the browser | Press **Ctrl + Shift + R** to reload. |
| A chat says "尚未进行 AI 分析" (no analysis yet) | That chat has no saved analysis. 分析案例 makes one (needs a key, about 45 seconds). |
