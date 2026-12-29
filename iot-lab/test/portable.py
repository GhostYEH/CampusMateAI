"""Check the local Windows archive produced by package_demo.py in a clean temporary path."""
import hashlib
import os
from pathlib import Path, PurePosixPath
import subprocess
import tempfile
from zipfile import ZipFile
import sys

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent))
from package_demo import ROOT, PACKAGE, NODE_SHA, FOLDER

archive = Path(os.environ.get('HEWAN_RELEASE_DIR', ROOT / 'integration' / 'iot-release')) / PACKAGE
assert archive.with_suffix('.zip.sha256').read_text(encoding='utf-8').split()[0] == hashlib.sha256(archive.read_bytes()).hexdigest()
base = Path(tempfile.gettempdir()).resolve()
with tempfile.TemporaryDirectory(prefix='河湾 Offline QA ', dir=base) as parent:
    assert Path(parent).resolve().parent == base
    with ZipFile(archive) as z:
        for entry in z.namelist():
            p = PurePosixPath(entry)
            assert p.parts[0] == FOLDER and '..' not in p.parts and ':' not in entry and '\\' not in entry
            assert not any(x in entry for x in ['.env', '/ai-course/', 'data/worlds.json', '.git/', '.pem', '.pfx'])
            assert (Path(parent) / entry).resolve().is_relative_to(Path(parent))
        z.extractall(parent)
    root = Path(parent) / FOLDER
    node = root / 'runtime' / 'node.exe'
    assert hashlib.sha256(node.read_bytes()).hexdigest() == NODE_SHA
    env = {**os.environ, 'HEWAN_DEMO_ROOT': str(root)}
    for key in ['NODE_OPTIONS', 'NODE_PATH', 'GODOT_BIN', 'HEWAN_QA_DIR', 'PYTHON_BIN', 'PYTHONHOME', 'PYTHONPATH']:
        env.pop(key, None)
    system = Path(os.environ['SystemRoot'])
    env['PATH'] = os.pathsep.join(str(p) for p in (system / 'System32', system))
    def run(*args, **options):
        return subprocess.run([node, *args], cwd=root, env=env, timeout=240, **options)
    # Change just one byte in the temporary copy, keeping size and signature unchanged.
    sample = root / 'world-design-app/public/game/hewang-font/HeWangExt04.ttf'
    original = sample.read_bytes()
    sample.write_bytes(original[:-1] + bytes([original[-1] ^ 1]))
    failed = run(root / 'iot-lab/check.mjs', capture_output=True)
    assert failed.returncode != 0 and b'HeWangExt04.ttf' in failed.stderr, failed.stderr[:500]
    sample.write_bytes(original)
    print('PASS integrity check caught a 1-byte change in the temporary font', flush=True)
    run(here / 'launcher.mjs', root, check=True)
    # Exercise the actual offline response without the source tree or a model.
    run('--input-type=module', '-e', """
        import assert from 'node:assert/strict'
        import { serve } from './iot-lab/start.mjs'
        const lab = await serve(0)
        try {
            const html = await (await fetch(lab.url)).text()
            assert(html.includes('id="newStudy" hidden'))
            const res = await fetch(lab.url + '/api/study-plan', {
                method: 'POST', headers: {'X-Lab-Action': 'generate'}
            })
            assert.equal(res.status, 503)
        } finally { await lab.close() }
    """, check=True)
    print('PASS offline lab hides generation and rejects model requests', flush=True)
    run(here / 'play.mjs', check=True)
    run(here / 'models-flow.mjs', check=True)
    run(here / 'wireless.mjs', check=True)
    run(here / 'timing-flow.mjs', check=True)
    run(here / 'compare-flow.mjs', check=True)
    run(here / 'diagnostic-flow.mjs', check=True)
    assert Path(parent).resolve().parent == base and Path(parent).name.startswith('河湾 Offline QA ')
