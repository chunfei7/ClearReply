"""Put the whole demo site back to a saved starting point, between or during presentations.

  python scripts/demo_reset.py save     save what the site holds now as the demo start (run once, when it looks right)
  python scripts/demo_reset.py status   show when the demo start was saved

The site's 重置演示 button (POST /api/demo/reset) copies the saved start back over everything a demo click can change:
the follow-up board, the grown team, approved replies (the learning numbers), mock tickets and pattern-alert decisions.
Saved AI analyses are not touched, so chats that already have one still open for free. Then the demo clock starts
again: two sample follow-ups update automatically 20 seconds later, and the check-in sample customer is open again.
Free: no model call. Nothing is sent to a customer.
"""
import json
import shutil
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START = ROOT / 'demo-start'
FILES = ('followups/followups.json', 'team-growth/growth.sqlite', 'reply-memory/approved_replies.sqlite',
         'demo-runtime/prepared_actions.sqlite', 'pattern-watch/decisions.json')


def _copy(source, target):
    """SQLite through its backup API (safe while the site has the database open); anything else as a file copy."""
    target.parent.mkdir(parents=True, exist_ok=True)
    if source.suffix == '.sqlite':
        src, dst = sqlite3.connect(source), sqlite3.connect(target, timeout=10)
        try:
            src.backup(dst)
        finally:
            src.close()
            dst.close()
        return
    temp = target.with_suffix(target.suffix + '.tmp')
    shutil.copyfile(source, temp)
    temp.replace(target)


def status():
    try:
        return json.loads((START / 'manifest.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None


def save():
    START.mkdir(exist_ok=True)
    present = []
    for name in FILES:
        live, copy = ROOT / name, START / name
        if live.exists():
            _copy(live, copy)
            present.append(name)
        elif copy.exists():
            copy.unlink()
    manifest = {'saved_utc': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'files': present}
    (START / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding='utf-8')
    return manifest


def _empty(path):
    """A store that did not exist at the demo start: emptied in place (its tables kept), or removed if it is a file."""
    if path.suffix == '.sqlite':
        conn = sqlite3.connect(path, timeout=10)
        try:
            with conn:
                for (table,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall():
                    conn.execute(f'DELETE FROM "{table}"')
        finally:
            conn.close()
    else:
        path.unlink()


def reset():
    """Restore the demo start, then start the demo clock again. Called by the backend."""
    import case_clock
    import followups
    manifest = status()
    if not manifest:
        raise ValueError('No demo start saved yet. Run: python scripts/demo_reset.py save')
    with followups._lock:
        for name in FILES:
            live = ROOT / name
            if name in manifest['files']:
                _copy(START / name, live)
            elif live.exists():
                _empty(live)
    case_clock.reset_session()
    demo = followups.demo_auto(2)
    checkin = followups.demo_checkin()
    return {'restored_from': manifest['saved_utc'], 'files': manifest['files'], 'demo_auto': demo, 'demo_checkin': checkin,
            'note': 'Demo start restored; the demo clock started again. Saved AI analyses were kept.'}


if __name__ == '__main__':
    command = sys.argv[1] if len(sys.argv) > 1 else 'status'
    if command == 'save':
        print(json.dumps(save(), ensure_ascii=False, indent=1))
    elif command == 'status':
        print(json.dumps(status(), ensure_ascii=False, indent=1) if status() else 'No demo start saved yet.')
    else:
        sys.exit(__doc__)
