"""Extract 38-Cloud members from the official Kaggle archive with HTTP range requests.

The Kaggle API can issue a signed URL for the complete dataset archive (about 12 GiB). This
script downloads only the byte ranges needed for the requested split, then extracts the TIFFs
into the same layout that ``ml.dataset`` expects. It is useful when per-file downloads are
rate-limited, because all requests go straight to object storage.

Generate the signed URL (no Kaggle credentials needed for this public dataset)::

    curl -sS -o /dev/null -D headers.txt \\
      "https://www.kaggle.com/api/v1/datasets/download/sorour/38cloud-cloud-segmentation-in-satellite-images?datasetVersionNumber=4"
    grep -i '^location:' headers.txt | cut -d' ' -f2- > /tmp/gcs_url.txt

Then run::

    python scripts/extract_38cloud_zip.py --split all --url-file /tmp/gcs_url.txt
"""

from __future__ import annotations

import argparse
import json
import os
import struct
import sys
import threading
import time
import zlib
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import requests

CHUNK_SIZE = 8 << 20
TIFF_MAGIC = (b"II*\x00", b"MM\x00*", b"II+\x00", b"MM\x00+")
TRAIN = "38-Cloud_training"
TEST = "38-Cloud_test"

_print_lock = threading.Lock()


def log(message: str) -> None:
    with _print_lock:
        print(message, flush=True)


def load_entries(manifest: Path) -> list[dict]:
    entries = json.loads(manifest.read_text())
    entries.sort(key=lambda entry: entry["lho"])
    return entries


def entry_ends(entries: list[dict], fallback_end: int) -> dict[str, int]:
    ends: dict[str, int] = {}
    for i, entry in enumerate(entries):
        ends[entry["name"]] = entries[i + 1]["lho"] if i + 1 < len(entries) else fallback_end
    return ends


def target_groups(split: str) -> list[tuple[str, str | None]]:
    groups: list[tuple[str, str | None]] = []
    if split in ("train", "all"):
        groups += [
            (f"{TRAIN}/train_red/", None),
            (f"{TRAIN}/train_green/", None),
            (f"{TRAIN}/train_blue/", None),
            (f"{TRAIN}/train_nir/", None),
            (f"{TRAIN}/train_gt/", None),
            (f"{TRAIN}/Entire_scene_gts/", None),
            (f"{TRAIN}/training_patches_38-Cloud.csv", f"{TRAIN}/training_patches_38-Cloud.csv"),
            (f"{TRAIN}/training_sceneids_38-Cloud.csv", f"{TRAIN}/training_sceneids_38-Cloud.csv"),
            ("training_patches_38-cloud_nonempty.csv", None),
        ]
    if split in ("test", "all"):
        groups += [
            (f"{TEST}/test_red/", None),
            (f"{TEST}/test_green/", None),
            (f"{TEST}/test_blue/", None),
            (f"{TEST}/test_nir/", None),
            (f"{TEST}/Entire_scene_gts/", None),
            (f"{TEST}/test_patches_38-Cloud.csv", f"{TEST}/test_patches_38-Cloud.csv"),
            (f"{TEST}/test_sceneids_38-Cloud.csv", f"{TEST}/test_sceneids_38-Cloud.csv"),
        ]
    return groups


def select_entries(entries: list[dict], prefix: str, exact: str | None) -> list[dict]:
    if exact is not None:
        selected = [entry for entry in entries if entry["name"] == exact]
        if not selected:
            raise SystemExit(f"Archive does not contain {exact}")
        return selected
    selected = [entry for entry in entries if entry["name"].startswith(prefix)]
    if not selected:
        raise SystemExit(f"Archive does not contain entries under {prefix}")
    return selected


def download_range(url: str, start: int, end: int, destination: Path, workers: int) -> None:
    size = end - start
    if size <= 0:
        return
    done_path = destination.with_suffix(destination.suffix + ".done")
    if destination.is_file() and destination.stat().st_size == size:
        done = set()
        if done_path.is_file():
            done = {int(line) for line in done_path.read_text().split()}
        if len(done) == (size + CHUNK_SIZE - 1) // CHUNK_SIZE:
            log(f"  cached {destination.name} ({size / 1e6:.1f} MB)")
            return
    destination.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(destination, os.O_CREAT | os.O_RDWR, 0o644)
    os.ftruncate(fd, size)
    done = set()
    if done_path.is_file():
        done = {int(line) for line in done_path.read_text().split() if line.strip()}
    chunks = [
        (index, start + index * CHUNK_SIZE, min(CHUNK_SIZE, size - index * CHUNK_SIZE))
        for index in range((size + CHUNK_SIZE - 1) // CHUNK_SIZE)
    ]
    pending = [chunk for chunk in chunks if chunk[0] not in done]
    log(f"  downloading {destination.name}: {size / 1e6:.1f} MB, {len(pending)} chunks")
    started = time.time()
    completed = 0
    write_lock = threading.Lock()
    done_handle = done_path.open("a", encoding="utf-8")

    def fetch(chunk: tuple[int, int, int]) -> None:
        index, chunk_start, length = chunk
        last_error: Exception | None = None
        for attempt in range(1, 6):
            try:
                response = requests.get(
                    url,
                    headers={"Range": f"bytes={chunk_start}-{chunk_start + length - 1}"},
                    stream=True,
                    timeout=(20, 180),
                )
                if response.status_code not in (200, 206):
                    raise RuntimeError(f"HTTP {response.status_code}")
                data = bytearray()
                for block in response.iter_content(1 << 20):
                    data.extend(block)
                if len(data) != length:
                    raise RuntimeError(f"expected {length} bytes, received {len(data)}")
                os.pwrite(fd, data, chunk_start - start)
                with write_lock:
                    done_handle.write(f"{index}\n")
                    done_handle.flush()
                return
            except Exception as exc:  # noqa: BLE001 - retried with backoff
                last_error = exc
                time.sleep(2 * attempt)
        raise RuntimeError(f"chunk {index} failed: {last_error}")

    try:
        with ThreadPoolExecutor(max_workers=min(workers, max(len(pending), 1))) as pool:
            futures = [pool.submit(fetch, chunk) for chunk in pending]
            for future in as_completed(futures):
                future.result()
                completed += 1
                if completed % 25 == 0 or completed == len(pending):
                    elapsed = max(time.time() - started, 1e-6)
                    rate = completed * CHUNK_SIZE / elapsed / 1e6
                    log(f"    {completed}/{len(pending)} chunks, {rate:.2f} MB/s")
    finally:
        done_handle.close()
        os.close(fd)
    log(f"  downloaded {destination.name} in {time.time() - started:.0f}s")


def destination_for(name: str, data_root: Path) -> Path:
    if name == "training_patches_38-cloud_nonempty.csv":
        return data_root / TRAIN / name
    return data_root / name


def all_present(selected: list[dict], data_root: Path) -> bool:
    return all(
        (path := destination_for(entry["name"], data_root)).is_file()
        and path.stat().st_size == entry["usize"]
        for entry in selected
    )


def extract_range(
    blob: Path,
    start: int,
    end: int,
    selected: list[dict],
    data_root: Path,
    ends: dict[str, int],
) -> None:
    written = skipped = 0
    with blob.open("rb") as handle:
        for entry in selected:
            if not (start <= entry["lho"] < end):
                continue
            destination = destination_for(entry["name"], data_root)
            if destination.is_file() and destination.stat().st_size == entry["usize"]:
                skipped += 1
                continue
            handle.seek(entry["lho"] - start)
            header = handle.read(30)
            if len(header) != 30 or header[:4] != b"PK\x03\x04":
                raise RuntimeError(f"Bad local header for {entry['name']}")
            name_length, extra_length = struct.unpack_from("<HH", header, 26)
            data_offset = entry["lho"] - start + 30 + name_length + extra_length
            handle.seek(data_offset)
            compressed = handle.read(entry["csize"])
            if len(compressed) != entry["csize"]:
                raise RuntimeError(f"Short read for {entry['name']}")
            if entry["method"] == 8:
                raw = zlib.decompress(compressed, -15)
            elif entry["method"] == 0:
                raw = compressed
            else:
                raise RuntimeError(f"Unsupported compression method {entry['method']}")
            if len(raw) != entry["usize"] or zlib.crc32(raw) & 0xFFFFFFFF != entry["crc"]:
                raise RuntimeError(f"Integrity check failed for {entry['name']}")
            if destination.suffix.lower() in (".tif", ".tiff") and not any(
                raw.startswith(magic) for magic in TIFF_MAGIC
            ):
                raise RuntimeError(f"Not a TIFF: {entry['name']}")
            destination.parent.mkdir(parents=True, exist_ok=True)
            tmp = destination.with_suffix(destination.suffix + ".part")
            tmp.write_bytes(raw)
            tmp.replace(destination)
            written += 1
    log(f"  extracted {written} files ({skipped} already present)")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url-file", type=Path, default=Path("/tmp/gcs_url.txt"))
    parser.add_argument(
        "--manifest",
        type=Path,
        default=Path.home() / "stratosense-data" / "zip_manifest.json",
    )
    parser.add_argument(
        "--data-root", type=Path, default=Path.home() / "stratosense-data" / "38-Cloud"
    )
    parser.add_argument(
        "--cache-dir", type=Path, default=Path.home() / "stratosense-data" / "zipcache"
    )
    parser.add_argument("--split", choices=["train", "test", "all"], default="all")
    parser.add_argument("--workers", type=int, default=16)
    args = parser.parse_args(argv)

    url = args.url_file.read_text().strip()
    if not url:
        raise SystemExit(f"Empty signed URL file: {args.url_file}")
    entries = load_entries(args.manifest)
    fallback_end = max(entry["lho"] + entry["csize"] for entry in entries) + (1 << 20)
    ends = entry_ends(entries, fallback_end)
    args.cache_dir.mkdir(parents=True, exist_ok=True)

    for prefix, exact in target_groups(args.split):
        selected = select_entries(entries, prefix, exact)
        if all_present(selected, args.data_root):
            log(f"{exact or prefix}: already complete")
            continue
        if exact is not None:
            ranges = [(entry["lho"], ends[entry["name"]], [entry]) for entry in selected]
        else:
            start = selected[0]["lho"]
            end = max(ends[entry["name"]] for entry in selected)
            ranges = [(start, end, selected)]
        label = exact or prefix
        log(
            f"{label}: {len(selected)} files, {sum(end - start for start, end, _ in ranges) / 1e6:.1f} MB"
        )
        for start, end, group in ranges:
            blob = args.cache_dir / f"{start:012d}-{end:012d}.bin"
            download_range(url, start, end, blob, args.workers)
            extract_range(blob, start, end, group, args.data_root, ends)
            blob.unlink(missing_ok=True)
            blob.with_suffix(blob.suffix + ".done").unlink(missing_ok=True)
    log("done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
