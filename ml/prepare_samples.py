"""Create the demonstration-sample gallery from real 38-Cloud patches.

    python -m ml.prepare_samples --data-root /path/to/38-Cloud --out-dir samples --n 6

Patches come from the *validation* scenes (held out from training) and are chosen to span clear
to heavily clouded skies. Each sample gets the four-band GeoTIFF the model needs (with band
descriptions), an RGB preview and the ground-truth mask. Only a handful of attributed patches
are exported; the full dataset is never redistributed.
"""

from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image

from ml.config import BAND_ORDER, REPO_ROOT, SplitConfig, data_root_from_env
from ml.dataset import (
    DatasetLayout,
    build_patch_index,
    filter_nonempty,
    load_patch,
    read_names_csv,
    records_for_scenes,
    split_scenes,
    unique_scene_ids,
)
from ml.preprocessing import compute_valid_mask
from ml.visualize import rgb_composite

ATTRIBUTION = (
    "38-Cloud dataset by S. Mohajerani and P. Saeedi (Simon Fraser University), "
    "Apache License 2.0. https://github.com/SorourMo/38-Cloud-A-Cloud-Segmentation-Dataset"
)


def prepare_samples(
    layout: DatasetLayout,
    out_dir: Path,
    *,
    n: int = 6,
    seed: int = 0,
    scan_limit: int = 600,
    min_valid: float = 0.98,
) -> list[dict]:
    records = build_patch_index(layout, with_gt=True)
    if layout.nonempty_csv is not None:
        records = filter_nonempty(records, read_names_csv(layout.nonempty_csv))
    _, val_scenes = split_scenes(unique_scene_ids(records), SplitConfig())
    pool = records_for_scenes(records, val_scenes)
    random.Random(seed).shuffle(pool)

    candidates = []
    for rec in pool[:scan_limit]:
        raw, mask = load_patch(rec)
        valid = compute_valid_mask(raw)
        if valid.mean() >= min_valid:
            candidates.append((float(mask[valid].mean()), rec))
    if not candidates:
        raise RuntimeError("No suitable validation patches found for samples.")
    candidates.sort(key=lambda c: (c[0], c[1].patch.name))
    picks = [
        candidates[round(i * (len(candidates) - 1) / max(n - 1, 1))]
        for i in range(min(n, len(candidates)))
    ]
    picks = list({rec.patch.name: (frac, rec) for frac, rec in picks}.values())

    out_dir.mkdir(parents=True, exist_ok=True)
    entries = []
    for i, (frac, rec) in enumerate(picks, start=1):
        sid = f"sample-{i:02d}"
        raw, mask = load_patch(rec)
        with rasterio.open(rec.band_paths[0]) as ref:
            profile = ref.profile
        profile.update(count=4, dtype="uint16", compress="deflate", predictor=2)
        with rasterio.open(out_dir / f"{sid}.tif", "w", **profile) as dst:
            dst.write(raw)
            for b, name in enumerate(BAND_ORDER, start=1):
                dst.set_band_description(b, name)
        Image.fromarray(rgb_composite(raw, compute_valid_mask(raw)), "RGB").save(
            out_dir / f"{sid}_preview.png"
        )
        Image.fromarray((mask * 255).astype(np.uint8), "L").save(out_dir / f"{sid}_gt.png")
        entries.append(
            {
                "id": sid,
                "name": f"Patch {rec.patch.row}×{rec.patch.col} · {frac:.0%} cloud (reference)",
                "scene_id": rec.scene_id,
                "patch_name": rec.patch.name,
                "satellite": "Landsat 8",
                "width": int(raw.shape[2]),
                "height": int(raw.shape[1]),
                "bands": list(BAND_ORDER),
                "split_note": "Patch from a validation scene held out from model training.",
                "reference_cloud_percent": round(100 * frac, 2),
                "files": {
                    "tif": f"{sid}.tif",
                    "preview": f"{sid}_preview.png",
                    "ground_truth": f"{sid}_gt.png",
                },
            }
        )
    manifest = {"dataset": "38-Cloud", "attribution": ATTRIBUTION, "samples": entries}
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return entries


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--data-root", type=Path)
    ap.add_argument("--out-dir", type=Path, default=REPO_ROOT / "samples")
    ap.add_argument("--n", type=int, default=6)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args(argv)
    layout = DatasetLayout.discover(args.data_root or data_root_from_env(), "train")
    entries = prepare_samples(layout, args.out_dir, n=args.n, seed=args.seed)
    for e in entries:
        print(e["id"], e["patch_name"], f"{e['reference_cloud_percent']}% cloud")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
