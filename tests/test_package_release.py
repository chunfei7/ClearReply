"""The source ZIP leaves out secrets and local logs. Uses a temporary fake project; no Qwen calls."""
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import package_release

KEY = 'sk-test-0123456789abcdef'


def make_project(root):
    files = {
        'README.md': 'readme', 'SETUP.md': 'setup', 'requirements.txt': 'openai', '.env.example': 'DASHSCOPE_API_KEY=your-api-key-here',
        'scripts/backend.py': 'print(1)', 'scripts/backend.py.before-x': 'old', 'dist/index.html': '<html>', 'dist/data.json': '{}',
        'evaluation/case_manifest.json': '{}', 'evaluation/runs/r1/trace.json': '{}', 'staff-practice-runs/r/trace.json': '{}',
        'workstation-runs/r/trace.json': '{}', 'analysis-reuse/x.json': '{}', '.git/config': 'x', '.venv/pyvenv.cfg': 'x',
        '.backups/old.py': 'x', 'scripts/__pycache__/a.pyc': 'x', '.env': 'DASHSCOPE_API_KEY=' + KEY, 'exit': 'stray',
    }
    for rel, text in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')


class PackageReleaseTests(unittest.TestCase):
    def test_zip_contains_project_but_not_secrets_or_logs(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'project'
            make_project(root)
            out, _ = package_release.build(Path(temp) / 'out.zip', root)
            names = set(n.removeprefix('ClearReply/') for n in zipfile.ZipFile(out).namelist())
        for required in ('README.md', 'SETUP.md', '.env.example', 'scripts/backend.py', 'dist/data.json', 'evaluation/case_manifest.json'):
            self.assertIn(required, names)
        for name in names:
            for banned in ('runs/', 'analysis-reuse', '.git/', '.venv', '.backups', '__pycache__', 'before-'):
                self.assertNotIn(banned, name)
        self.assertNotIn('.env', names)
        self.assertNotIn('exit', names)

    def test_build_stops_if_api_key_is_in_an_included_file(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'project'
            make_project(root)
            (root / 'README.md').write_text('oops ' + KEY, encoding='utf-8')
            with self.assertRaises(SystemExit) as stop:
                package_release.build(Path(temp) / 'out.zip', root)
            self.assertIn('README.md', str(stop.exception))
            self.assertNotIn(KEY, str(stop.exception))
            self.assertFalse((Path(temp) / 'out.zip').exists())

    def test_build_stops_if_required_file_missing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'project'
            make_project(root)
            (root / 'SETUP.md').unlink()
            with self.assertRaises(SystemExit):
                package_release.build(Path(temp) / 'out.zip', root)


if __name__ == '__main__':
    unittest.main()
