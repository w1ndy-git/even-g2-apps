#!/usr/bin/env python3
"""Build dist/even-g2-apps.skill, the file Claude's apps accept. Same input, same bytes."""
import os, zipfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
SOURCE, OUT = os.path.join(ROOT, 'skills'), os.path.join(ROOT, 'dist/even-g2-apps.skill')
SKIP = {'__pycache__', 'node_modules', '.DS_Store'}

files = []
for folder, dirs, names in os.walk(os.path.join(SOURCE, 'even-g2-apps')):
    dirs[:] = [d for d in dirs if d not in SKIP]
    files += [os.path.join(folder, n) for n in names if n not in SKIP and not n.endswith('.pyc')]
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    for path in sorted(files):
        info = zipfile.ZipInfo(os.path.relpath(path, SOURCE).replace(os.sep, '/'), (2026, 1, 1, 0, 0, 0))
        info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
        with open(path, 'rb') as f:
            z.writestr(info, f.read())
print(f'{OUT}: {len(files)} files, {os.path.getsize(OUT)} bytes')
