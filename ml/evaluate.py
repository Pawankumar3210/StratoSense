"""Scene-level evaluation on the 20 official 38-Cloud test scenes.

Procedure (mirrors the official evaluation): predict every test patch, stitch the
non-overlapping tiles into a padded scene, centre-crop to the reference mask, then score the
*complete scene* against ``Entire_scene_gts``. Metrics are computed per scene and averaged.
Two protocols are reported:

* ``official_all_pixels`` -- every pixel of the cropped scene, as the official script does;
* ``valid_pixels``        -- nodata pixels (all bands zero) excluded, as the product requires.

The decision threshold comes from the checkpoint (selected on validation scenes). The test
scenes must never be used to tune it; the optional ``threshold`` override is for diagnostics.
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import rasterio
import torch

from ml.checkpoint import LoadedModel, load_checkpoint, sha256_file
from ml.config import REPO_ROOT, data_root_from_env
from ml.dataset import (
    DatasetError,
    DatasetLayout,
    PatchRecord,
    build_patch_index,
    decode_scene_mask,
    load_patch,
)
from ml.metrics import (
    Confusion,
    all_metrics,
    confusion_counts,
    confusion_dict,
    json_safe,
    nanmean_with_count,
)
from ml.preprocessing import normalize, select_bands
from ml.report import plot_comparisons, plot_confusion
from ml.scene import reconstruct_scene
from ml.visualize import rgb_composite

METRIC_KEYS = ("iou", "dice", "precision", "recall", "pixel_accuracy")
PROTOCOLS = ("official_all_pixels", "valid_pixels")


def find_scene_gt(layout: DatasetLayout, scene_id: str) -> Path:
    if layout.scene_gt_dir is None:
        raise DatasetError("This split has no Entire_scene_gts directory.")
    matches = [
        p
        for p in layout.scene_gt_dir.iterdir()
        if scene_id in p.name and p.suffix.lower() in (".tif", ".tiff")
    ]
    if len(matches) != 1:
        raise DatasetError(f"Expected one reference mask for {scene_id}, found {len(matches)}.")
    return matches[0]


def read_scene_gt(path: Path) -> np.ndarray:
    with rasterio.open(path) as src:
        return decode_scene_mask(src.read(1)).astype(bool)


@torch.inference_mode()
def _predict_patches(
    loaded: LoadedModel, records: list[PatchRecord], device, batch_size: int, keep_rgb: bool
):
    probs, valids, rgb = {}, {}, ([{}, {}, {}] if keep_rgb else None)
    for i in range(0, len(records), batch_size):
        chunk = records[i : i + batch_size]
        xs = []
        for rec in chunk:
            raw, _ = load_patch(rec)
            x, valid = normalize(raw, loaded.stats)
            xs.append(select_bands(x, loaded.input_bands))
            valids[rec.patch.name] = valid
            if rgb is not None:
                for c in range(3):
                    rgb[c][rec.patch.name] = raw[c]
        out = torch.sigmoid(loaded.model(torch.from_numpy(np.stack(xs)).to(device)))[:, 0]
        for rec, p in zip(chunk, out.float().cpu().numpy(), strict=True):
            probs[rec.patch.name] = p
    return probs, valids, rgb


def _summarize(rows: list[dict], pooled: Confusion) -> dict:
    average, counted = {}, {}
    for k in METRIC_KEYS:
        average[k], counted[k] = nanmean_with_count(r[k] for r in rows)
    return {
        "scenes": rows,
        "scene_average": average,
        "scenes_counted_per_metric": counted,
        "pooled_counts": confusion_dict(pooled),
        "pooled_metrics": all_metrics(pooled),
    }


def evaluate_test_scenes(
    loaded: LoadedModel,
    layout: DatasetLayout,
    *,
    device: str | torch.device = "cpu",
    batch_size: int = 8,
    threshold: float | None = None,
    scenes: list[str] | None = None,
    comparison_scenes: int = 4,
    log=print,
) -> dict:
    """Evaluate complete test scenes. Returns the metrics dict plus ``_comparison_items``."""
    thr = loaded.threshold if threshold is None else threshold
    records = build_patch_index(layout, with_gt=False)
    by_scene: dict[str, list[PatchRecord]] = defaultdict(list)
    for rec in records:
        by_scene[rec.scene_id].append(rec)
    scene_ids = sorted(by_scene) if scenes is None else sorted(scenes)

    rows: dict[str, list[dict]] = {p: [] for p in PROTOCOLS}
    pooled = {p: Confusion() for p in PROTOCOLS}
    comparison_items = []
    for n, scene_id in enumerate(scene_ids):
        log(f"[{n + 1}/{len(scene_ids)}] {scene_id}")
        gt = read_scene_gt(find_scene_gt(layout, scene_id))
        probs, valids, rgb = _predict_patches(
            loaded, by_scene[scene_id], device, batch_size, keep_rgb=n < comparison_scenes
        )
        prob = reconstruct_scene(probs, scene_id, gt.shape)
        valid = reconstruct_scene(valids, scene_id, gt.shape)
        pred = prob >= thr
        for protocol, mask in (("official_all_pixels", None), ("valid_pixels", valid)):
            conf = confusion_counts(pred, gt, mask)
            pooled[protocol] += conf
            rows[protocol].append(
                {"scene_id": scene_id, **confusion_dict(conf), **all_metrics(conf)}
            )
        if rgb is not None:
            planes = [reconstruct_scene(rgb[c], scene_id, gt.shape) for c in range(3)]
            raw_rgb = np.stack(planes + [planes[0]])  # 4th plane unused by rgb_composite
            step = max(1, max(gt.shape) // 700)
            sl = (slice(None, None, step), slice(None, None, step))
            comparison_items.append(
                {
                    "title": scene_id,
                    "rgb": rgb_composite(raw_rgb, valid)[sl],
                    "reference": gt[sl],
                    "prediction": (pred & valid)[sl],
                }
            )
        del probs, valids, prob, valid, pred, gt

    result = {
        "model_version": loaded.model_version,
        "input_bands": list(loaded.input_bands),
        "threshold": thr,
        "threshold_source": "checkpoint (selected on validation scenes)"
        if threshold is None
        else "manual override (diagnostic only; do not tune on test)",
        "n_scenes": len(scene_ids),
        "evaluated_utc": datetime.now(UTC).isoformat(timespec="seconds"),
        "training_seconds": loaded.extra.get("training_seconds"),
        "best_val_iou": loaded.best_val_score,
        "protocol_notes": {
            "official_all_pixels": "All pixels of the cropped scene, as in the official script.",
            "valid_pixels": "Nodata pixels (all bands zero) excluded.",
        },
        **{p: _summarize(rows[p], pooled[p]) for p in PROTOCOLS},
    }
    result["_comparison_items"] = comparison_items
    return result


def write_outputs(result: dict, out_dir: Path, tag: str = "") -> list[Path]:
    """Write metrics.json/csv, scene_evaluation_results.csv, confusion_matrix.png and
    prediction_comparisons.png."""
    out_dir.mkdir(parents=True, exist_ok=True)
    items = result.pop("_comparison_items", [])
    paths = []

    p = out_dir / f"metrics{tag}.json"
    p.write_text(json.dumps(json_safe(result), indent=2) + "\n")
    paths.append(p)

    p = out_dir / f"metrics{tag}.csv"
    with p.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["protocol", "aggregation", *METRIC_KEYS])
        for proto in PROTOCOLS:
            w.writerow(
                [proto, "scene_average", *[result[proto]["scene_average"][k] for k in METRIC_KEYS]]
            )
            w.writerow(
                [proto, "pooled", *[result[proto]["pooled_metrics"][k] for k in METRIC_KEYS]]
            )
    paths.append(p)

    p = out_dir / f"scene_evaluation_results{tag}.csv"
    with p.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["protocol", "scene_id", "tp", "fp", "fn", "tn", *METRIC_KEYS])
        for proto in PROTOCOLS:
            for r in result[proto]["scenes"]:
                w.writerow(
                    [
                        proto,
                        r["scene_id"],
                        r["tp"],
                        r["fp"],
                        r["fn"],
                        r["tn"],
                        *[r[k] for k in METRIC_KEYS],
                    ]
                )
    paths.append(p)

    paths.append(
        plot_confusion(
            Confusion(**result["valid_pixels"]["pooled_counts"]),
            out_dir / f"confusion_matrix{tag}.png",
            "Test scenes, valid pixels (pooled)",
        )
    )
    if items:
        paths.append(
            plot_comparisons(
                items,
                out_dir / f"prediction_comparisons{tag}.png",
                "Official test scenes: RGB, reference, prediction",
            )
        )
    result["_comparison_items"] = items
    return paths


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument(
        "--checkpoint", type=Path, default=REPO_ROOT / "artifacts/checkpoints/stratosense_unet.pth"
    )
    ap.add_argument("--data-root", type=Path)
    ap.add_argument("--out-dir", type=Path, default=REPO_ROOT / "artifacts/metrics")
    ap.add_argument("--tag", default="", help="Suffix for output files, e.g. _rgb")
    ap.add_argument("--batch-size", type=int, default=8)
    ap.add_argument("--device", default="auto")
    args = ap.parse_args(argv)

    device = torch.device(
        "cuda"
        if args.device == "auto" and torch.cuda.is_available()
        else "cpu"
        if args.device == "auto"
        else args.device
    )
    loaded = load_checkpoint(args.checkpoint, device)
    layout = DatasetLayout.discover(args.data_root or data_root_from_env(), "test")
    result = evaluate_test_scenes(loaded, layout, device=device, batch_size=args.batch_size)
    result["checkpoint_sha256"] = sha256_file(args.checkpoint)
    for path in write_outputs(result, args.out_dir, args.tag):
        print("wrote", path)
    avg = result["valid_pixels"]["scene_average"]
    print(
        "valid-pixel scene averages:",
        {k: round(v, 4) if v is not None else None for k, v in avg.items()},
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
