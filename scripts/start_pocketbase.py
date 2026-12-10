#!/usr/bin/env python3
"""Run the recovered local PocketBase database without replacing existing data."""

import hashlib
import io
import os
from pathlib import Path
import socket
import sqlite3
import subprocess
import tarfile
import tempfile


ROOT = Path(__file__).resolve().parents[1]
PB_ROOT = ROOT / "pocketbase"
DATA = PB_ROOT / "pb_data"
SOURCE_COMMIT = "29e54061342fea523488954b9f8fab76fe7536ef"


def historical_file(name):
    return subprocess.check_output(
        ["git", "show", f"{SOURCE_COMMIT}:pocketbase/{name}"], cwd=ROOT
    )


def restore_missing_files():
    PB_ROOT.mkdir(exist_ok=True)
    executable = PB_ROOT / "pocketbase"
    if not executable.exists():
        # This is the original macOS binary, matching the recovered v0.22 database.
        if os.uname().sysname != "Darwin":
            raise RuntimeError("Install PocketBase v0.22.0 for your OS at pocketbase/pocketbase first.")
        payload = historical_file("pocketbase")
        blob_hash = hashlib.sha1(f"blob {len(payload)}\0".encode() + payload).hexdigest()
        if blob_hash != "32576e55dc61c5cd8bcc49a98494b77170e115a3":
            raise RuntimeError("Historical PocketBase binary failed integrity verification.")
        executable.write_bytes(payload)
        executable.chmod(0o755)

    if not (DATA / "data.db").exists():
        if DATA.exists() and any(DATA.iterdir()):
            raise RuntimeError("pb_data is not empty; inspect it before restoring a database.")
        DATA.mkdir(exist_ok=True)
        # Extract only known SQLite files. Applying the WAL before copying preserves
        # committed transactions that were not checkpointed when the backup was taken.
        with tempfile.TemporaryDirectory() as directory:
            staged = Path(directory)
            with tarfile.open(fileobj=io.BytesIO(historical_file("pb_data_backup.tar.gz"))) as archive:
                for filename in ("data.db", "data.db-wal"):
                    (staged / filename).write_bytes(archive.extractfile(f"pb_data/{filename}").read())
            source = sqlite3.connect(staged / "data.db")
            try:
                if source.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    raise RuntimeError("The historical database failed its integrity check.")
                destination = sqlite3.connect(DATA / "data.db")
                try:
                    source.backup(destination)
                finally:
                    destination.close()
            finally:
                source.close()
        print("Recovered the December 2025 database snapshot from Git history.", flush=True)
    return executable


def main():
    with socket.socket() as probe:
        if probe.connect_ex(("127.0.0.1", 8090)) == 0:
            raise SystemExit("Port 8090 is already in use. The local database may already be running.")
    executable = restore_missing_files()
    # Keep a consistent local backup before applying any new schema migrations.
    backups = PB_ROOT / "pb_backups"
    backups.mkdir(exist_ok=True)
    snapshot = backups / "before-recovery-migrations.db"
    if not snapshot.exists():
        source = sqlite3.connect(DATA / "data.db")
        destination = sqlite3.connect(snapshot)
        try:
            source.backup(destination)
        finally:
            destination.close()
            source.close()
    print("PocketBase: http://127.0.0.1:8090 | Database: " + str(DATA), flush=True)
    subprocess.run([
        str(executable), "migrate", "up", f"--dir={DATA}",
        f"--migrationsDir={PB_ROOT / 'pb_migrations'}", f"--hooksDir={PB_ROOT / 'pb_hooks'}",
    ], check=True)
    os.execv(str(executable), [
        str(executable), "serve", "--http=127.0.0.1:8090",
        f"--dir={DATA}", f"--migrationsDir={PB_ROOT / 'pb_migrations'}",
        f"--hooksDir={PB_ROOT / 'pb_hooks'}",
        "--automigrate=false",
    ])


if __name__ == "__main__":
    main()
