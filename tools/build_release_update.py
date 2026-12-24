#!/usr/bin/env python3
"""Build the next public release from the previous release package and the commits between them.

The public package is not a plain copy of game/. It carries hosted-asset redirects, packed art and
versioned private entries, so each update starts from the last package and applies only what changed.
Files the package had altered are merged three ways. Any conflict stops the build.

  python3 tools/build_release_update.py PREVIOUS_DIST OLD_COMMIT NEW_COMMIT OUTPUT

OUTPUT gets dist/ (public) and private/<world>/ (upload these to the paid asset container first).
PREVIOUS_DIST can also hold a private/ folder beside it with the last release's paid entries; when
present they are compared with OLD_COMMIT, so a release-only edit is never dropped silently.
"""

import argparse
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

ENTRIES = {'alaska-world.js': 'alaska', 'canyon.js': 'canyon', 'world.js': 'swiss',
           'yellowstone-world.js': 'yellowstone', 'atlas-dixville-survey.js': 'dixville'}
UNVERSIONED = {f'atlas-{world}-survey.js' for world in (
    'acadia', 'crater', 'labrador', 'lofoten', 'moosehead', 'surry', 'yosemite')}
REDIRECTS = 'scenery-formats.js', 'yellowstone-hosted-assets.js', 'release-art.js'
LIMIT = 480 * 1024 * 1024
ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.run(['git', '-C', str(ROOT), *args], check=True, stdout=subprocess.PIPE).stdout


def merge(previous, old, new, name):
    if previous == old:
        return new
    if not name.endswith(('.js', '.html', '.txt', '.css')):
        raise SystemExit(f'{name}: the package and the old commit hold different binary files.')
    # Long one-line pages merge badly by line, so split tags for the merge and join them after it.
    mark = '\n\x01\n'
    split = lambda data: re.sub(r'(?=<(?:script|meta|link|title))', mark, data.decode()).encode()
    with tempfile.TemporaryDirectory() as folder:
        paths = [Path(folder) / part for part in ('package', 'old', 'new')]
        for path, data in zip(paths, (previous, old, new)):
            path.write_bytes(split(data) if name.endswith('.html') else data)
        result = subprocess.run(['git', 'merge-file', '-p', *map(str, paths)], stdout=subprocess.PIPE)
    if result.returncode:
        raise SystemExit(f'{name}: release-only edits conflict with the new version. Merge it by hand.')
    print('merged release-only edits:', name)
    return result.stdout.decode().replace(mark, '').encode()


def build(previous, old, new, output):
    if output.exists():
        raise SystemExit(f'{output} already exists. Use a new folder.')
    page = (previous / 'index.html').read_text()
    if 'name="aerie-access" content="required"' not in page:
        raise SystemExit('The previous package does not require flight passes. This is not a public release.')
    dist, private = output / 'dist', output / 'private'
    shutil.copytree(previous, dist)
    version = re.search(r'application-version" content="([\d.]+)"', git('show', f'{new}:game/index.html').decode())[1]
    before = re.search(r'application-version" content="([\d.]+)"', page)[1]
    suffix = '-v' + ''.join(part.zfill(2) if i == 1 else part for i, part in enumerate(version.split('.')))

    renamed, redirected = {}, []
    changes = git('diff', '--no-renames', '--name-status', old, new, '--', 'game').decode().splitlines()
    for state, path in (line.split('\t') for line in changes):
        name = path.removeprefix('game/')
        target = dist / name
        if name in UNVERSIONED:
            raise SystemExit(f'{name} changed, but the player has no versioned entry for that world yet.')
        if state == 'D':
            target.unlink(missing_ok=True)
            continue
        data = git('show', f'{new}:{path}')
        if data.startswith(b'version https://git-lfs'):
            raise SystemExit(f'{name} is a Git LFS pointer, not the file.')
        if name in ENTRIES:
            world, versioned = ENTRIES[name], name.removesuffix('.js') + suffix + '.js'
            kept = list((previous.parent / 'private' / world).glob(name.removesuffix('.js') + '-v*.js'))
            if len(kept) > 1:
                raise SystemExit(f'{world}: keep only the live entry in the previous private folder.')
            if kept:
                data = merge(kept[0].read_bytes(), git('show', f'{old}:{path}'), data, name)
            else:
                print('NOT COMPARED with the live private file:', name)
            target.unlink(missing_ok=True)
            target = private / world / versioned
            renamed[world] = versioned
        elif state == 'M' and target.is_file():
            data = merge(target.read_bytes(), git('show', f'{old}:{path}'), data, name)
        elif state == 'M':
            redirected.append(name)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    page = (dist / 'index.html').read_text()
    for world, versioned in renamed.items():
        page, count = re.subn(rf'(name="aerie-{world}-entry" content=")[^"]+', rf'\g<1>{versioned}', page)
        if count != 1:
            raise SystemExit(f'The page has no single private entry for {world}.')
    page = page.replace(f'?v={before}"', f'?v={version}"')
    (dist / 'index.html').write_text(page)

    # A changed file the package served from a pinned commit now ships locally instead.
    for name in redirected:
        holders = [file for file in REDIRECTS if f'"{name}"' in (dist / file).read_text()]
        if 'scenery-formats.js' not in holders or 'release-art.js' in holders:
            raise SystemExit(f'{name} is missing from the package and redirected by {holders or "nothing"}.')
        for file in holders:
            text = (dist / file).read_text()
            if file == 'scenery-formats.js':
                text, count = re.subn(r'(const localRegional=new Set\(\[)', rf'\1"{name}",', text)
            else:
                text, count = re.subn(rf'"{re.escape(name)}",?', '', text)
            if count != 1:
                raise SystemExit(f'{file} does not list {name} exactly once.')
            (dist / file).write_text(text)
        print('now served locally:', name)

    leaked = [name for name in (*ENTRIES, *UNVERSIONED) if (dist / name).exists()]
    leaked += [path.name for path in dist.glob('*-v0*.js')]
    size = sum(path.stat().st_size for path in dist.rglob('*') if path.is_file())
    if leaked:
        raise SystemExit('Paid entries are in the public package: ' + ', '.join(leaked))
    if size > LIMIT:
        raise SystemExit(f'The public package is {size / 1048576:.0f} MB, over the {LIMIT // 1048576} MB limit.')
    if f'application-version" content="{version}"' not in page or f'?v={before}"' in page:
        raise SystemExit('The page still names the previous version.')
    print(f'{before} -> {version}: {len(changes)} changed files, public package {size / 1048576:.0f} MB')
    for path in sorted(private.rglob('*.js')):
        print('private upload:', path.relative_to(private))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('previous', type=Path)
    parser.add_argument('old')
    parser.add_argument('new')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    build(args.previous.resolve(), args.old, args.new, args.output.resolve())
