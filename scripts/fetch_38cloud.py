"""Fetch 38-Cloud from Kaggle into the layout expected by ``ml.dataset``.

The full dataset is ~12 GB. This helper can download the complete test split and a
scene-diverse subset of the training split, which is enough for CPU-scale training while
keeping the official directory structure, patch names and scene IDs intact.

Examples::

    # 100 nonempty training patches from each of the 18 training scenes
    python scripts/fetch_38cloud.py --split train --per-scene 100 --data-root ~/stratosense-data/38-Cloud

    # every official test patch + the 20 complete-scene ground truths
    python scripts/fetch_38cloud.py --split test --data-root ~/stratosense-data/38-Cloud

Kaggle serves public datasets without credentials through the same endpoints the official
``kagglehub`` client uses. Only the 38-Cloud dataset is fetched; nothing is redistributed.
"""

from __future__ import annotations

import argparse
import csv
import random
import sys
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import quote

import requests

OWNER = "sorour"
DATASET = "38cloud-cloud-segmentation-in-satellite-images"
VERSION = 4
BASE = f"https://www.kaggle.com/api/v1/datasets/download/{OWNER}/{DATASET}"
TRAIN_DIR = "38-Cloud_training"
TEST_DIR = "38-Cloud_test"
BANDS = ("red", "green", "blue", "nir")
TIFF_MAGIC = (b"II*\x00", b"MM\x00*", b"II+\x00", b"MM\x00+")

_print_lock = threading.Lock()


def fetch_file(relative_path: str, destination: Path, retries: int = 4) -> None:
    """Download one dataset member to ``destination`` (resumable, verified as TIFF)."""
    if destination.is_file() and destination.stat().st_size > 0:
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    url = f"{BASE}?datasetVersionNumber={VERSION}&fileName={quote(relative_path)}&raw=true"
    for attempt in range(1, retries + 1):
        try:
            with requests.get(url, stream=True, timeout=(15, 120)) as response:
                response.raise_for_status()
                tmp = destination.with_suffix(destination.suffix + ".part")
                with tmp.open("wb") as handle:
                    for chunk in response.iter_content(1 << 16):
                        handle.write(chunk)
                if destination.suffix.lower() in (".tif", ".tiff"):
                    with tmp.open("rb") as handle:
                        magic = handle.read(4)
                    if not any(magic.startswith(m) for m in TIFF_MAGIC):
                        tmp.unlink(missing_ok=True)
                        raise ValueError(f"{relative_path}: not a TIFF ({magic!r})")
                tmp.replace(destination)
                return
        except Exception as exc:  # noqa: BLE001 - retried with backoff, then surfaced
            if attempt == retries:
                raise RuntimeError(f"Failed {relative_path}: {exc}") from exc
            time.sleep(2 * attempt)


def fetch_many(pairs: list[tuple[str, Path]], workers: int, label: str) -> None:
    done = 0
    total = len(pairs)
    started = time.time()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(fetch_file, rel, dest): rel for rel, dest in pairs}
        for future in as_completed(futures):
            future.result()
            done += 1
            if done % 250 == 0 or done == total:
                rate = done / max(time.time() - started, 1e-6)
                with _print_lock:
                    print(f"  {label}: {done}/{total} files ({rate:.1f}/s)", flush=True)


def read_names(path: Path) -> list[str]:
    with path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        column = next(f for f in reader.fieldnames or [] if f.strip().lower() == "name")
        return [row[column].strip() for row in reader if row[column].strip()]


def scene_of(patch_name: str) -> str:
    """Extract the Landsat scene id from ``patch_{i}_{row}_by_{col}_{scene}``."""
    parts = patch_name.split("_", 4)
    if len(parts) != 5 or parts[0] != "patch" or parts[3] != "by":
        raise ValueError(f"Unexpected patch name: {patch_name!r}")
    return parts[4].split("_", 1)[1]


def metadata_pairs(root: Path, split: str) -> list[tuple[str, Path]]:
    folder = TRAIN_DIR if split == "train" else TEST_DIR
    target = root / folder
    if split == "train":
        names = [
            "training_patches_38-Cloud.csv",
            "training_sceneids_38-Cloud.csv",
            "training_patches_38-cloud_nonempty.csv",
        ]
    else:
        names = ["test_patches_38-Cloud.csv", "test_sceneids_38-Cloud.csv"]
    pairs = []
    for name in names:
        rel = name if name == "training_patches_38-cloud_nonempty.csv" else f"{folder}/{name}"
        pairs.append((rel, target / name))
    return pairs


def train_pairs(root: Path, per_scene: int, seed: int) -> list[tuple[str, Path]]:
    target = root / TRAIN_DIR
    nonempty = target / "training_patches_38-cloud_nonempty.csv"
    names = read_names(nonempty if nonempty.is_file() else target / "training_patches_38-Cloud.csv")
    by_scene: dict[str, list[str]] = defaultdict(list)
    for name in names:
        by_scene[scene_of(name)].append(name)
    rng = random.Random(seed)
    chosen: list[str] = []
    for scene in sorted(by_scene):
        pool = sorted(set(by_scene[scene]))
        rng.shuffle(pool)
        chosen.extend(pool[:per_scene])
    pairs: list[tuple[str, Path]] = []
    for name in chosen:
        for band in BANDS:
            pairs.append(
                (
                    f"{TRAIN_DIR}/train_{band}/{band}_{name}.TIF",
                    target / f"train_{band}" / f"{band}_{name}.TIF",
                )
            )
        pairs.append(
            (f"{TRAIN_DIR}/train_gt/gt_{name}.TIF", target / "train_gt" / f"gt_{name}.TIF")
        )
    print(f"training subset: {len(chosen)} patches from {len(by_scene)} scenes")
    return pairs


def test_pairs(root: Path) -> list[tuple[str, Path]]:
    target = root / TEST_DIR
    names = read_names(target / "test_patches_38-Cloud.csv")
    pairs: list[tuple[str, Path]] = []
    for name in names:
        for band in BANDS:
            pairs.append(
                (
                    f"{TEST_DIR}/test_{band}/{band}_{name}.TIF",
                    target / f"test_{band}" / f"{band}_{name}.TIF",
                )
            )
    with (target / "test_sceneids_38-Cloud.csv").open(newline="", encoding="utf-8-sig") as handle:
        scenes = [line.strip() for line in handle if line.strip()][1:]
    for scene in scenes:
        filename = f"edited_corrected_gts_{scene}.TIF"
        pairs.append(
            (f"{TEST_DIR}/Entire_scene_gts/{filename}", target / "Entire_scene_gts" / filename)
        )
    print(f"test split: {len(names)} patches from {len(scenes)} scenes")
    return pairs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--data-root", type=Path, default=Path.home() / "stratosense-data" / "38-Cloud"
    )
    parser.add_argument("--split", choices=["train", "test"], required=True)
    parser.add_argument("--per-scene", type=int, default=100, help="Training patches per scene")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--workers", type=int, default=16)
    args = parser.parse_args(argv)

    root = args.data_root.expanduser()
    meta = metadata_pairs(root, args.split)
    print(f"metadata -> {root / (TRAIN_DIR if args.split == 'train' else TEST_DIR)}")
    fetch_many(meta, min(args.workers, len(meta)), "metadata")
    pairs = (
        train_pairs(root, args.per_scene, args.seed) if args.split == "train" else test_pairs(root)
    )
    print(f"downloading {len(pairs)} files with {args.workers} workers")
    fetch_many(pairs, args.workers, args.split)
    print("done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
