"""Check that this computer is ready to run ClearReply. Never prints secrets; makes no Qwen calls.

Run from the project folder:
    python scripts/check_setup.py
"""
import importlib
import json
import socket
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
results = []


def check(ok, label, fix=''):
    results.append(ok)
    print(('[OK]   ' if ok else '[FIX]  ') + label + ('' if ok or not fix else '\n       → ' + fix))


def optional(ok, label, fix=''):
    """An AI-key setting: without it the site still runs (browsing, rule checks, the shipped saved analyses)."""
    print(('[OK]   ' if ok else '[--]   ') + label + ('' if ok or not fix else '\n       → Optional, for live AI analysis: ' + fix))


def main():
    print('ClearReply setup check\n')
    check(sys.version_info >= (3, 10), f'Python {sys.version.split()[0]} (3.10 or newer needed)',
          'Install Python 3.10+ from python.org and tick "Add python.exe to PATH".')
    for module, package in (('openai', 'openai'), ('dotenv', 'python-dotenv')):
        try:
            importlib.import_module(module)
            check(True, f'Package {package} installed')
        except ImportError:
            check(False, f'Package {package} missing', 'Run: python -m pip install -r requirements.txt')
    try:
        importlib.import_module('openpyxl')
        print('[OK]   Package openpyxl installed (only needed to re-import the workbook)')
    except ImportError:
        print('[INFO] Package openpyxl not installed. Only needed to re-import the Excel workbook.')

    env = ROOT / '.env'
    values = {}
    if env.is_file():
        for line in env.read_text(encoding='utf-8-sig').splitlines():
            if '=' in line and not line.lstrip().startswith('#'):
                key, value = line.split('=', 1)
                values[key.strip()] = value.strip()
    optional(env.is_file(), '.env file', 'copy .env.example to .env and fill in your values.')
    key = values.get('DASHSCOPE_API_KEY', '')
    optional(bool(key) and key != 'your-api-key-here', 'API key (DASHSCOPE_API_KEY, value not shown)',
             'put your Model Studio API key in .env.')
    url = values.get('DASHSCOPE_BASE_URL', '')
    workspace = values.get('DASHSCOPE_WORKSPACE_ID', '')
    optional(bool(url or workspace) and 'YOUR_WORKSPACE' not in (url + workspace).upper(),
             'Endpoint (DASHSCOPE_BASE_URL or DASHSCOPE_WORKSPACE_ID)',
             'set DASHSCOPE_BASE_URL in .env (replace YOUR_WORKSPACE_ID).')
    print(f"       Model: {values.get('DASHSCOPE_MODEL') or 'qwen3-vl-32b-instruct (default)'}")

    data = ROOT / 'dist/data.json'
    try:
        cases = len(json.loads(data.read_text(encoding='utf-8'))['cases'])
        check(True, f'Workstation data found ({cases} conversations)')
    except (OSError, ValueError, KeyError):
        check(False, 'dist/data.json missing or unreadable', 'Use the complete project folder or ZIP.')

    with socket.socket() as sock:
        free = sock.connect_ex(('127.0.0.1', 8768)) != 0
    check(free, 'Port 8768 is free' if free else 'Port 8768 is already in use',
          'Another server is running. Use it, stop it with Ctrl+C, or start with --port 8769.')

    print('\nReady. Start with: python scripts/backend.py --port 8768 (lines marked [--] are only needed for live AI analysis)' if all(results)
          else '\nFix the items marked [FIX], then run this check again.')
    return 0 if all(results) else 1


if __name__ == '__main__':
    sys.exit(main())
