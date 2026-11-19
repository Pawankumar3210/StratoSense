"""Temporary, self-cleaning storage for uploads and analysis results.

Nothing is stored permanently: every entry has a TTL, the number of entries is capped, and
leftovers from a previous process are removed at startup. Identifiers are random UUID hex
strings validated before touching the filesystem (no path traversal).
"""

from __future__ import annotations

import json
import re
import shutil
import tempfile
import threading
import time
import uuid
from pathlib import Path

_ID_RE = re.compile(r"^[0-9a-f]{32}$")


def new_id() -> str:
    return uuid.uuid4().hex


def is_valid_id(value: str) -> bool:
    return bool(_ID_RE.match(value))


class TempStore:
    def __init__(self, root: Path | None, ttl_seconds: int, max_entries: int) -> None:
        self.root = Path(root) if root else Path(tempfile.gettempdir()) / "stratosense"
        self.ttl = ttl_seconds
        self.max_entries = max_entries
        self._lock = threading.Lock()
        shutil.rmtree(self.root, ignore_errors=True)  # drop anything left by a previous run
        self.root.mkdir(parents=True, exist_ok=True)

    def create(self, kind: str) -> tuple[str, Path]:
        """Create a new entry directory and return (id, path)."""
        with self._lock:
            self._evict_locked()
            entry_id = new_id()
            path = self.root / f"{kind}-{entry_id}"
            path.mkdir()
            return entry_id, path

    def get(self, kind: str, entry_id: str) -> Path | None:
        if not is_valid_id(entry_id):
            return None
        path = self.root / f"{kind}-{entry_id}"
        if not path.is_dir():
            return None
        if time.time() - path.stat().st_mtime > self.ttl:
            shutil.rmtree(path, ignore_errors=True)
            return None
        return path

    def expires_at(self, path: Path) -> float:
        return path.stat().st_mtime + self.ttl

    def delete(self, path: Path) -> None:
        shutil.rmtree(path, ignore_errors=True)

    def cleanup_expired(self) -> int:
        removed = 0
        with self._lock:
            now = time.time()
            for entry in self.root.iterdir():
                if entry.is_dir() and now - entry.stat().st_mtime > self.ttl:
                    shutil.rmtree(entry, ignore_errors=True)
                    removed += 1
        return removed

    def _evict_locked(self) -> None:
        entries = sorted(
            (p for p in self.root.iterdir() if p.is_dir()), key=lambda p: p.stat().st_mtime
        )
        while len(entries) >= self.max_entries:
            shutil.rmtree(entries.pop(0), ignore_errors=True)

    def count(self) -> int:
        return sum(1 for p in self.root.iterdir() if p.is_dir())


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data), encoding="utf-8")


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))
