"""Build a relocatable ARM64 Linux classroom with no accounts, credentials or learned data."""
import argparse
import gzip
import io
import os
import sys
import tarfile
from pathlib import Path, PurePosixPath
from tempfile import NamedTemporaryFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from package_demo import ASSETS, ROOT, classroom_files, sha, verify_pack

FOLDER = 'campusmate-device'
PACKAGE = 'hewan-terminal-linux-arm64.tar.gz'
# /usr/local/{bin/node,LICENSE} from the official Linux arm64 node:22.24.0-bookworm-slim
RUNTIME = {
    'runtime/node': '1c6d564647e74cc38562d7d7b163a7bd81261a67a2adbe2b535129f0b560a7a4',
    'licenses/node-LICENSE.txt': 'c738ae413cf561f174e34f6961f8ca458aae2369a73640dda6234c629b98bcc4',
    'licenses/Godot-LICENSE.txt': '063b11135829b06afb09f9e846072f21510c73a81ab1dc6c5402f837e2c22d8e',
}


def contents(runtime):
    for name, digest in RUNTIME.items():
        data = (runtime / Path(name).name).read_bytes()
        if sha(data) != digest:
            raise ValueError('Unexpected runtime or license: ' + name)
        yield name, data

    # Keep the live planner and model compiler. The Windows demo freezes example
    # activities and disables study generation, so demo.json must not be copied.
    files = [f for f in classroom_files() if not f.startswith(('iot-lab/preview/', 'iot-lab/验收记录'))]
    for prefix, names in [
        ('iot-lab/', 'courses.mjs inquiry.mjs study-generator.mjs study-gateway.mjs'),
        ('iot-lab/device/', 'launch-terminal.sh install.sh terminal.mjs link.mjs device.env.example '
                            'river-terminal.service.example README.md'),
        ('webreact/src/features/classroom/', 'design.mjs examples.mjs review.mjs'),
        ('architecture/ai-learning-loop/course/', 'expedition.mjs exploration.mjs field-plan.mjs '
                                                 'lesson-illustration.mjs lesson-planning.mjs parse-deterministic.mjs simulations.mjs'),
        ('architecture/ai-learning-loop/flow/', 'shell-binder.mjs'),
        ('world-design-app/content/', 'asset-catalog.json'),
        ('world-design-app/lib/', 'asset-catalog.js config.js cpu-spec.js gameplay-rules.js '
                                  'lesson-design.js llm.js planning.js prompts.js schemas.js'),
        ('world-design-app/public/', 'learning-fields.js lesson-paths.js'),
    ]:
        files.extend(prefix + name for name in names.split())
    yield 'world-design-app/package.json', b'{"type":"module"}\n'
    for name in sorted(files):
        path = ROOT / name
        if not path.resolve().is_relative_to(ROOT) or path.is_symlink():
            raise ValueError('Outside package root: ' + name)
        data = path.read_bytes()
        if name == ASSETS + 'index.pck':
            verify_pack(data)
        if name.endswith(('.sh', '.example')):
            data = data.replace(b'\r\n', b'\n')
        yield name, data


def package(runtime, output):
    output.mkdir(parents=True, exist_ok=True)
    target = output / PACKAGE
    with NamedTemporaryFile(dir=output, delete=False) as tmp:
        archive = Path(tmp.name)
    manifest = {}
    try:
        with archive.open('wb') as stream, gzip.GzipFile(filename='', mode='wb', fileobj=stream,
                                                        mtime=0, compresslevel=5) as gz, \
                tarfile.open(mode='w|', fileobj=gz) as tar:
            def add(name, data):
                info = tarfile.TarInfo(FOLDER + '/' + name)
                info.size = len(data)
                info.mode = 0o755 if name == 'runtime/node' or name.endswith('.sh') else 0o644
                tar.addfile(info, io.BytesIO(data))

            for name, data in contents(runtime):
                p = PurePosixPath(name)
                if (p.is_absolute() or '..' in p.parts or '\\' in name or '\n' in name or name in manifest
                        or p.name in {'wifi_settings.py', 'device.env', 'pair.key', 'demo.json', 'worlds.json'}
                        or p.name.startswith('.env') or p.suffix in {'.node', '.exe', '.dll', '.pem', '.key'}
                        or any(s.encode() in data for s in [str(ROOT), ROOT.as_posix(), str(Path.home()),
                                                            Path.home().as_posix(), 'bundle.world.topic-'])):
                    raise ValueError('Unexpected private or platform-specific file: ' + name)
                add(name, data)
                manifest[name] = sha(data)
            add('SHA256SUMS', ''.join(f'{digest}  {name}\n' for name, digest in manifest.items()).encode())
        with tarfile.open(archive, mode='r|gz') as tar:
            for entry in tar:
                name = entry.name.removeprefix(FOLDER + '/')
                if name != 'SHA256SUMS' and sha(tar.extractfile(entry).read()) != manifest.pop(name):
                    raise ValueError('Verification failed: ' + name)
            if manifest:
                raise ValueError('Incomplete package')
        digest = sha(archive.read_bytes())
        os.replace(archive, target)
        target.with_suffix('.gz.sha256').write_text(digest + '  ' + PACKAGE + '\n', encoding='utf-8', newline='\n')
        print(target, f'{target.stat().st_size / 1e6:.1f} MB', digest)
    finally:
        archive.unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--runtime', type=Path, required=True)
    parser.add_argument('--out', type=Path, default=ROOT / 'integration/iot-release')
    args = parser.parse_args()
    package(args.runtime, args.out)
