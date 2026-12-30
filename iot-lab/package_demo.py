"""Build a Windows x64 offline demo from an isolated export and pinned runtime."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import struct
import subprocess
from tempfile import NamedTemporaryFile
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent.parent
FOLDER = "河湾物联网演示"
PACKAGE = "河湾学苑-物联网离线演示包-Windows-x64.zip"
# nodejs.org/dist/v24.21.0/SHASUMS256.txt, win-x64/node.exe
NODE_SHA = "ba4e6d110e8c1592a1ecd390f6b05f3da124b13871a5be62b341a07a853c6c32"
# https://www.python.org/downloads/release/python-31411/ Windows embeddable package (64-bit)
PYTHON_ZIP = "python-3.14.11-embed-amd64.zip"
PYTHON_SHA = "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964"
ASSETS = "godot-client/runtime/iot/"
FONTS = "world-design-app/public/game/hewang-font/"
BASE = "iot-lab/"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def verify_pack(data):
    if data[:4] != b'GDPC' or struct.unpack_from('<I', data, 4)[0] != 4:
        raise ValueError('Expected an unencrypted Godot PCK v4')
    offset = struct.unpack_from('<Q', data, 32)[0]
    count = struct.unpack_from('<I', data, offset)[0]
    offset += 4
    names = set()
    for _ in range(count):
        size = struct.unpack_from('<I', data, offset)[0]
        offset += 4
        name = data[offset:offset + size].rstrip(b'\0').decode()
        offset += size + 36
        names.add(name)
    if {n for n in names if n.startswith('data/')} != {
            'data/asset-manifest.json', 'data/bundle.world.shell.hewang.json'}:
        raise ValueError('Unexpected data in Godot PCK')
    if not {'scenes/IotLab.tscn.remap', 'scripts/teaching/IotLab.gdc'}.issubset(names):
        raise ValueError('Missing device scene')
    print(f'PCK checked. {count} entries, two world data files.')


def course_data(node):
    js = """import {courses} from './iot-lab/courses.mjs'
import {normalize} from './iot-lab/public/import.mjs'
process.stdout.write(JSON.stringify(courses.map(normalize)))"""
    result = subprocess.run([node, '--input-type=module', '-e', js], cwd=ROOT,
                            capture_output=True, check=True, encoding='utf-8')
    courses = json.loads(result.stdout)
    if len(courses) != 12:
        raise ValueError('Review the example count before publishing')
    return ('export const courses = ' + result.stdout + '\n').encode()


def command(action):
    call = r'"..\runtime\node.exe" '
    block = ['@echo off', 'setlocal', 'cd /d "%~dp0iot-lab" || exit /b 1']
    if action in ['启动', '仿真']:
        start = call + 'start.mjs ' + ('--simulate ' if action == '仿真' else '')
        block += ['if /I "%~1"=="--no-open" (', '  ' + start + '--no-open',
                  ') else (', '  ' + start + '--open', ')']
    else:
        block += [call + ('check.mjs' if action == '自检' else 'start.mjs --stop')]
    block += ['set "status=%ERRORLEVEL%"']
    if action == '自检':
        block += ['if /I not "%~1"=="--no-pause" pause']
    elif action in ['启动', '仿真']:
        block += ['if not "%status%"=="0" if /I not "%~1"=="--no-open" pause']
    else:
        block += ['if not "%status%"=="0" pause']
    return ('\r\n'.join(block) + '\r\n').encode('ascii')


def dependency_files():
    base = ROOT / BASE / 'node_modules'
    if not (base / 'aedes' / 'package.json').is_file():
        raise FileNotFoundError('Run npm ci --ignore-scripts in iot-lab first')
    ignore = {'tests', 'test', '__tests__', 'benchmarks', 'coverage', 'examples',
              'example', 'benchmark', 'fixtures', 'docs', 'spec', 'scripts-dev'}
    for file in sorted(base.rglob('*')):
        parts = file.relative_to(base).parts
        if not file.is_file():
            continue
        if parts[0] == 'three':
            # The workbench only imports the WebGL build and two pure JS add-ons.
            if file.relative_to(base / 'three').as_posix() not in {
                'LICENSE', 'package.json', 'build/three.module.js', 'build/three.core.js',
                'examples/jsm/controls/OrbitControls.js', 'examples/jsm/geometries/RoundedBoxGeometry.js',
            }:
                continue
        elif any(p in ignore or p.startswith('.') for p in parts):
            continue
        if file.suffix in {'.map', '.ts', '.yml', '.yaml', '.lock'}:
            continue
        if file.suffix in {'.exe', '.cmd', '.ps1', '.bat', '.dll', '.pem', '.key', '.pfx'}:
            raise ValueError(file)
        if not file.resolve().is_relative_to(base.resolve()):
            raise ValueError(file)
        yield file.relative_to(ROOT).as_posix()


def contents(node, notices):
    runtime = node.read_bytes()
    if sha(runtime) != NODE_SHA:
        raise ValueError('Use the official Node v24.21.0 Windows x64 runtime')
    yield 'runtime/node.exe', runtime
    archive = notices / PYTHON_ZIP
    if sha(archive.read_bytes()) != PYTHON_SHA:
        raise ValueError('Expected the official ' + PYTHON_ZIP)
    with ZipFile(archive) as python:
        for item in python.namelist():
            if item != PurePosixPath(item).name:
                raise ValueError('Unexpected file layout in Python runtime')
            yield 'runtime/python/' + item, python.read(item)
    for license_file in ['node-LICENSE.txt', 'Godot-LICENSE.txt']:
        data = (notices / license_file).read_bytes()
        if len(data) < 100000:
            raise ValueError(license_file)
        yield 'licenses/' + license_file, data
    for action in ['启动', '停止', '自检']:
        yield action + '河湾物联网.cmd', command(action)
    yield '启动河湾固件仿真.cmd', command('仿真')
    yield '先读我.txt', (ROOT / BASE / 'offline.txt').read_text(encoding='utf-8-sig').replace(
        '\n', '\r\n').encode('utf-8-sig')
    yield BASE + 'courses.mjs', course_data(node)
    for relative in classroom_files():
        data = (ROOT / relative).read_bytes()
        if relative == ASSETS + 'index.pck':
            verify_pack(data)
        if relative == BASE + 'public/index.html':
            # The Windows offline server has no lesson generator.
            data = data.replace(b'id="newStudy"', b'id="newStudy" hidden', 1)
        yield relative, data


def classroom_files():
    items = [BASE + n for n in ['start.mjs', 'check.mjs', 'paths.mjs', 'preflight.mjs',
                                 'device.mjs', 'simulator.mjs', 'pins.mjs', 'simulator/board.py', 'simulator/compat.py',
                                 'firmware/main.py', 'firmware/radio.py',
                                 'firmware/diagram.json', 'firmware/wifi_settings.example.py', 'firmware/接线与联调.md',
                                 'firmware/umqtt/__init__.py', 'firmware/umqtt/simple.py',
                                 'firmware/umqtt/LICENSE.txt', '验收记录.md',
                                 'preview/按键测时课堂记录.json', 'preview/两组对照课堂记录.json',
                                 'preview/交互台仿真检查记录.json']]
    items += [BASE + 'public/' + f for f in ['index.html', 'lab.css', 'app.mjs', 'binding.mjs',
              'exploration.mjs', 'import.mjs', 'record.mjs', 'serial.mjs', 'radio.mjs',
              'board.mjs', 'diagnostics.mjs', 'session.mjs', 'timing.mjs', 'samples.mjs', 'review.mjs',
              'focus-cue.mjs', 'live-view.mjs', 'study-plan.mjs', 'terminal-library.mjs', 'assets/campus/heyu/Heyu.svg',
              'model-lab.mjs', 'model-lab.css', 'model-spec.mjs', 'model-scene.mjs', 'instruments.mjs',
              'course-picture.mjs', 'course-picture.css', 'measure-scale.mjs', 'measure-scale.css',
              'scene-tags.css', 'investigation.mjs', 'fieldbook.mjs', 'journey.mjs', 'journey.css',
              'visualize/expr.mjs', 'visualize/rail.mjs', 'visualize/spatial.mjs', 'visualize/LICENSE']]
    items += ['world-design-app/public/classroom-models.js', 'world-design-app/public/course-visual.js']
    items += ['godot-client/assets/river-etching.svg', 'godot-client/scenes/HarborWorkshop.tscn',
              'godot-client/scripts/teaching/HarborStation.gd',
              'godot-client/scripts/teaching/StationModels.gd']
    items += [ASSETS + 'index.' + f for f in ['html', 'js', 'wasm', 'pck', 'icon.png',
              'apple-touch-icon.png', 'png', 'audio.position.worklet.js', 'audio.worklet.js']]
    items += ['godot-client/data/bundle.world.shell.hewang.json', FONTS + 'coverage.json',
              FONTS + 'OFL.txt', 'godot-client/assets/fonts/OFL.txt']
    items += [FONTS + f'HeWangExt{i:02d}.ttf' for i in range(23)]
    items += [p.relative_to(ROOT).as_posix() for p in sorted((ROOT / 'godot-client/assets/licenses').rglob('*'))
              if p.is_file() and p.suffix in {'.txt', '.json', '.md'}]
    items += list(dependency_files())
    return items


def package(node, notices, output):
    output.mkdir(exist_ok=True, parents=True)
    target = output / PACKAGE
    with NamedTemporaryFile(prefix='hewan-', suffix='.zip', dir=output, delete=False) as stream:
        tmp = Path(stream.name)
    files = {}
    banned = [str(ROOT), ROOT.as_posix(), str(Path.home()), Path.home().as_posix(),
              'world-design-app/data/ai-course/builds/', 'bundle.world.topic-', 'data/worlds.json']
    try:
        with ZipFile(tmp, 'w', ZIP_DEFLATED, compresslevel=5) as z:
            for name, data in contents(node, notices):
                path = PurePosixPath(name)
                if name in files or path.is_absolute() or '..' in path.parts or '\\' in name:
                    raise ValueError(name)
                if any(s.encode() in data for s in banned):
                    raise ValueError('Unexpected workstation data in ' + name)
                files[name] = dict(size=len(data), sha256=sha(data))
                z.writestr(FOLDER + '/' + name, data)
            manifest = json.dumps({'format': 1, 'files': files}, ensure_ascii=False, indent=2)
            z.writestr(FOLDER + '/iot-lab/demo.json', manifest.encode())
        with ZipFile(tmp) as z:
            if z.testzip() is not None or len(z.infolist()) != len(files) + 1:
                raise ValueError('Archive verification failed')
        digest = sha(tmp.read_bytes())
        os.replace(tmp, target)
        target.with_suffix('.zip.sha256').write_text(digest + '  ' + PACKAGE + '\n', encoding='utf-8')
        print(target)
        print(f'{len(files)+1} files, {target.stat().st_size / 1e6:.2f} MB, SHA-256 {digest}')
    finally:
        tmp.unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--node', type=Path, default=Path(shutil.which('node') or 'node.exe'))
    parser.add_argument('--notices', type=Path, required=True)
    parser.add_argument('--out', type=Path, default=ROOT / 'integration/iot-release')
    args = parser.parse_args()
    package(args.node, args.notices, args.out)
