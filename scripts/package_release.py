"""Build a clean source ZIP for submission or for a teammate. Makes no Qwen calls.

Run from the project folder:
    python scripts/package_release.py                 # writes ../ClearReply-source-YYYYMMDD.zip
    python scripts/package_release.py --out D:/x.zip  # choose the location
    python scripts/package_release.py --list          # only list what would be included

Excluded: .env and other secrets, Git data, virtual environments, backups, caches, local run
logs (evaluation/runs, staff-practice-runs, workstation-runs), saved reuse results and old
*.before-* copies. The build stops if any included file contains the API key from .env.
"""
import argparse
import fnmatch
import sys
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXCLUDED_DIRS = {'.git', '.backups', '.venv', 'venv', 'loreal', '__pycache__', '.vscode', 'node_modules',
                 'staff-practice-runs', 'workstation-runs', 'analysis-reuse', 'followups'}
EXCLUDED_PATHS = {'evaluation/runs'}
EXCLUDED_FILES = ['.env', '.env.*', '*.pyc', '*.pyo', '*.log', '*.zip', '*.tmp', '*.before-*', '.DS_Store',
                  'Thumbs.db', 'exit', '*.code-workspace']
ALLOWED_ENV = {'.env.example'}
REQUIRED = ['README.md', 'SETUP.md', 'requirements.txt', '.env.example', 'scripts/backend.py',
            'dist/index.html', 'dist/data.json']


def included_files(root=ROOT):
    files = []
    for path in sorted(root.rglob('*')):
        rel = path.relative_to(root).as_posix()
        parts = rel.split('/')
        if any(p in EXCLUDED_DIRS for p in parts[:-1]) or any(rel == x or rel.startswith(x + '/') for x in EXCLUDED_PATHS):
            continue
        if path.is_dir():
            continue
        if path.name not in ALLOWED_ENV and any(fnmatch.fnmatch(path.name, pattern) for pattern in EXCLUDED_FILES):
            continue
        files.append((path, rel))
    return files


def api_key(root=ROOT):
    env = root / '.env'
    if not env.is_file():
        return ''
    for line in env.read_text(encoding='utf-8-sig').splitlines():
        if line.strip().startswith('DASHSCOPE_API_KEY='):
            return line.split('=', 1)[1].strip()
    return ''


def build(out, root=ROOT):
    files = included_files(root)
    names = {rel for _, rel in files}
    missing = [r for r in REQUIRED if r not in names]
    if missing:
        raise SystemExit('Missing required files: ' + ', '.join(missing))
    secret = api_key(root)
    if secret and len(secret) >= 8 and secret != 'your-api-key-here':
        leaked = [rel for path, rel in files if secret.encode() in path.read_bytes()]
        if leaked:
            raise SystemExit('Stopped: the API key appears in ' + ', '.join(leaked) + '. Remove it and try again.')
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as archive:
        for path, rel in files:
            archive.write(path, 'ClearReply/' + rel)
    return out, len(files)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', default=str(ROOT.parent / f'ClearReply-source-{date.today():%Y%m%d}.zip'))
    parser.add_argument('--list', action='store_true')
    args = parser.parse_args()
    if args.list:
        for _, rel in included_files():
            print(rel)
        return 0
    out, count = build(args.out)
    print(f'Created {out} with {count} files. .env, logs, Git data and virtual environments were left out.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
