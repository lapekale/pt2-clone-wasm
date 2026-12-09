#!/usr/bin/env python3
"""Embed a reproducible build ID and prepare the deployment version file."""
import hashlib
import json
import sys
from pathlib import Path

template, output, submodule = map(Path, sys.argv[1:])
digest = hashlib.sha256()
paths = [Path('Makefile')]
paths += [p for p in Path('src').rglob('*') if p.is_file()]
paths += [p for p in (submodule / 'src').rglob('*') if p.is_file() and p.suffix in ('.c', '.h')]
for path in sorted(paths):
    digest.update(str(path).encode() + b'\0' + path.read_bytes() + b'\0')
version = digest.hexdigest()[:20]
source = template.read_text()
if source.count('__APP_BUILD_VERSION__') != 1:
    raise SystemExit('Missing or duplicated build version marker')
output.write_text(source.replace('__APP_BUILD_VERSION__', version))
Path('www/.build-version.json').write_text(json.dumps({'version': version}) + '\n')
