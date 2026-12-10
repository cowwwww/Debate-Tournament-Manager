"""Prepare a private Railway upload; optionally seed a new persistent volume."""
import argparse
from pathlib import Path
import shutil
import sqlite3

parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
parser.add_argument('--seed', action='store_true')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
args.output.mkdir(mode=0o700, parents=True, exist_ok=False)
for name in ('Dockerfile', 'start.sh', 'railway.json', '.dockerignore'):
    shutil.copy2(root / 'pocketbase' / name, args.output / name)
for name in ('pb_hooks', 'pb_migrations'):
    shutil.copytree(root / 'pocketbase' / name, args.output / name)
(args.output / 'scripts').mkdir()
for name in ('synthesize_speech.py', 'speech-requirements.txt'):
    shutil.copy2(root / 'scripts' / name, args.output / 'scripts' / name)
seed = args.output / 'seed'
seed.mkdir(mode=0o700)
if args.seed:
    data = root / 'pocketbase' / 'pb_data'
    source = sqlite3.connect(f'file:{data / "data.db"}?mode=ro', uri=True)
    destination = sqlite3.connect(seed / 'data.db')
    try:
        source.backup(destination)
        if destination.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise RuntimeError('Database integrity check failed')
    finally:
        source.close()
        destination.close()
    (seed / 'data.db').chmod(0o600)
    if (data / 'storage').exists():
        shutil.copytree(data / 'storage', seed / 'storage')
print(f'Prepared private deployment in {args.output}; seed={args.seed}')
