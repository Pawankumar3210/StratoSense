"""Training entry point (runs on Google Colab GPU or locally on CPU).

Example::

    python -m ml.train --data-root /content/38-Cloud --epochs 15 --version 1.0.0

Pipeline: discover dataset -> index patches by name -> scene-level split -> load training-only
normalization stats -> train with BCE+Dice, AdamW, plateau LR schedule, early stopping and
mixed precision (CUDA) -> pick the best epoch by validation IoU -> choose the decision
threshold on *validation* patches only -> save checkpoint, history and figures.
"""

from __future__ import annotations

import argparse
import json
import random
import time
from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader

from ml.checkpoint import save_checkpoint
from ml.config import BAND_ORDER, REPO_ROOT, SplitConfig, TrainConfig, data_root_from_env
from ml.dataset import (
    DatasetLayout,
    PatchRecord,
    build_patch_index,
    filter_nonempty,
    load_patch,
    read_names_csv,
    records_for_scenes,
    split_scenes,
    unique_scene_ids,
)
from ml.losses import CombinedLoss
from ml.metrics import Confusion, iou
from ml.model import UNet
from ml.preprocessing import NormalizationStats, compute_valid_mask
from ml.report import plot_comparisons, plot_training_history
from ml.torch_dataset import CloudPatchDataset
from ml.visualize import rgb_composite

THRESHOLDS = tuple(round(t, 2) for t in np.arange(0.05, 0.951, 0.05))


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def resolve_device(name: str = "auto") -> torch.device:
    if name == "auto":
        return torch.device("cuda" if torch.cuda.is_available() else "cpu")
    return torch.device(name)


@torch.inference_mode()
def evaluate_loader(
    model: UNet,
    loader: DataLoader,
    device: torch.device,
    loss_fn: CombinedLoss,
    thresholds: tuple[float, ...] = (0.5,),
) -> dict:
    """Validation loss plus pooled confusion counts (valid pixels only) per threshold."""
    model.eval()
    total_loss, n_batches = 0.0, 0
    counts = {t: np.zeros(4, dtype=np.int64) for t in thresholds}  # tp, fp, fn, tn
    for x, y, v in loader:
        x, y, v = x.to(device), y.to(device), v.to(device)
        logits = model(x)
        total_loss += loss_fn(logits, y, v).item()
        n_batches += 1
        probs, target, valid = torch.sigmoid(logits.float()), y > 0.5, v > 0.5
        for t in thresholds:
            pred = (probs >= t) & valid
            tgt = target & valid
            counts[t] += np.array(
                [
                    (pred & tgt).sum().item(),
                    (pred & ~tgt).sum().item(),
                    (~pred & tgt & valid).sum().item(),
                    (~pred & ~tgt & valid).sum().item(),
                ]
            )
    confusions = {t: Confusion(*map(int, c)) for t, c in counts.items()}
    return {"loss": total_loss / max(n_batches, 1), "confusion": confusions}


def select_threshold(confusions: dict[float, Confusion]) -> tuple[float, float]:
    """Threshold with the highest pooled validation IoU (ties -> closest to 0.5)."""
    best = max(confusions, key=lambda t: (round(iou(confusions[t]), 6), -abs(t - 0.5)))
    return best, iou(confusions[best])


@dataclass
class TrainResult:
    checkpoint_path: Path
    history: list[dict]
    best_epoch: int
    best_val_iou: float
    threshold: float
    training_seconds: float


def train_model(
    *,
    train_records: list[PatchRecord],
    val_records: list[PatchRecord],
    stats: NormalizationStats,
    cfg: TrainConfig,
    checkpoint_path: Path,
    history_path: Path,
    device: torch.device,
    model_version: str,
    dataset_info: dict,
    num_workers: int = 0,
    log=print,
) -> TrainResult:
    set_seed(cfg.seed)
    model = UNet(
        in_channels=len(cfg.bands),
        out_channels=cfg.out_channels,
        encoder_filters=cfg.encoder_filters,
        bottleneck_filters=cfg.bottleneck_filters,
    ).to(device)
    pin = device.type == "cuda"
    generator = torch.Generator().manual_seed(cfg.seed)
    train_loader = DataLoader(
        CloudPatchDataset(train_records, stats, augment=True, bands=cfg.bands),
        batch_size=cfg.batch_size,
        shuffle=True,
        num_workers=num_workers,
        pin_memory=pin,
        drop_last=len(train_records) > cfg.batch_size,
        generator=generator,
    )
    val_loader = DataLoader(
        CloudPatchDataset(val_records, stats, bands=cfg.bands),
        batch_size=cfg.batch_size,
        shuffle=False,
        num_workers=num_workers,
        pin_memory=pin,
    )
    loss_fn = CombinedLoss(cfg.bce_weight, cfg.dice_weight)
    optimizer = torch.optim.AdamW(
        model.parameters(), lr=cfg.learning_rate, weight_decay=cfg.weight_decay
    )
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer, mode="min", factor=0.5, patience=2
    )
    amp = cfg.use_mixed_precision and device.type == "cuda"
    scaler = torch.amp.GradScaler("cuda", enabled=amp)

    history: list[dict] = []
    best_iou, best_epoch, best_state, stale = -1.0, 0, None, 0
    started = time.time()
    for epoch in range(1, cfg.max_epochs + 1):
        t0 = time.time()
        model.train()
        running, steps = 0.0, 0
        for x, y, v in train_loader:
            x, y, v = x.to(device), y.to(device), v.to(device)
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device.type, enabled=amp):
                logits = model(x)
            loss = loss_fn(logits, y, v)  # computed in float32 inside the loss
            scaler.scale(loss).backward()
            scaler.step(optimizer)
            scaler.update()
            running += loss.item()
            steps += 1
        val = evaluate_loader(model, val_loader, device, loss_fn)
        conf = val["confusion"][0.5]
        entry = {
            "epoch": epoch,
            "train_loss": running / max(steps, 1),
            "val_loss": val["loss"],
            "val_iou": iou(conf),
            "lr": optimizer.param_groups[0]["lr"],
            "epoch_seconds": time.time() - t0,
        }
        history.append(entry)
        scheduler.step(val["loss"])
        history_path.parent.mkdir(parents=True, exist_ok=True)
        history_path.write_text(json.dumps(history, indent=2) + "\n")
        log(
            f"epoch {epoch:02d} train {entry['train_loss']:.4f} val {entry['val_loss']:.4f} "
            f"val-IoU {entry['val_iou']:.4f} lr {entry['lr']:.2e}"
        )
        if entry["val_iou"] > best_iou:
            best_iou, best_epoch, stale = entry["val_iou"], epoch, 0
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            # Keep a usable checkpoint on disk while training continues, so an interrupted
            # long run still leaves the best weights. The final save below replaces it with
            # the validation-selected threshold.
            save_checkpoint(
                checkpoint_path,
                model,
                stats=stats,
                training_config=cfg.to_dict(),
                best_val_score=best_iou,
                threshold=0.5,
                model_version=model_version,
                dataset=dataset_info,
                input_bands=cfg.bands,
                extra={"best_epoch": best_epoch, "interim": True, "device": str(device)},
            )
        else:
            stale += 1
            if stale >= cfg.early_stopping_patience:
                log(f"early stopping at epoch {epoch} (no val-IoU gain for {stale} epochs)")
                break

    assert best_state is not None
    model.load_state_dict(best_state)
    final = evaluate_loader(model, val_loader, device, loss_fn, THRESHOLDS)
    threshold, val_iou_at_threshold = select_threshold(final["confusion"])
    log(
        f"best epoch {best_epoch}; validation-selected threshold {threshold} "
        f"(IoU {val_iou_at_threshold:.4f})"
    )
    seconds = time.time() - started
    save_checkpoint(
        checkpoint_path,
        model,
        stats=stats,
        training_config=cfg.to_dict(),
        best_val_score=val_iou_at_threshold,
        threshold=threshold,
        model_version=model_version,
        dataset=dataset_info,
        input_bands=cfg.bands,
        extra={
            "best_epoch": best_epoch,
            "training_seconds": seconds,
            "device": str(device),
            "threshold_sweep_val_iou": {str(t): iou(c) for t, c in final["confusion"].items()},
        },
    )
    return TrainResult(
        checkpoint_path, history, best_epoch, val_iou_at_threshold, threshold, seconds
    )


def save_validation_examples(
    model, val_records, stats, bands, device, path: Path, threshold: float, n: int = 6
):
    """Figure of real validation patches: RGB, reference mask and model prediction."""
    from ml.preprocessing import normalize, select_bands

    items = []
    step = max(1, len(val_records) // n)
    model.eval()
    for rec in val_records[::step][:n]:
        raw, mask = load_patch(rec)
        x, valid = normalize(raw, stats)
        x = select_bands(x, bands)
        with torch.inference_mode():
            prob = torch.sigmoid(model(torch.from_numpy(x)[None].to(device)))[0, 0].cpu().numpy()
        items.append(
            {
                "title": rec.patch.name[:48],
                "rgb": rgb_composite(raw, compute_valid_mask(raw)),
                "reference": mask.astype(bool),
                "prediction": (prob >= threshold) & valid,
            }
        )
    return plot_comparisons(items, path, "Validation examples (scenes held out from training)")


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    p.add_argument("--data-root", type=Path)
    p.add_argument("--stats", type=Path, default=REPO_ROOT / "artifacts" / "normalization.json")
    p.add_argument("--out-dir", type=Path, default=REPO_ROOT / "artifacts")
    p.add_argument(
        "--bands", choices=["rgbn", "rgb"], default="rgbn", help="rgb = comparison experiment only"
    )
    p.add_argument("--version", default="1.0.0")
    p.add_argument("--epochs", type=int)
    p.add_argument("--patience", type=int, help="Early-stopping patience in epochs")
    p.add_argument("--batch-size", type=int)
    p.add_argument("--lr", type=float)
    p.add_argument("--encoder-filters", type=int, nargs="+")
    p.add_argument("--bottleneck-filters", type=int)
    p.add_argument("--max-train-patches", type=int, help="CPU scale: limit training patches")
    p.add_argument(
        "--max-val-patches", type=int, help="CPU scale: limit validation patches for scoring"
    )
    p.add_argument("--all-patches", action="store_true", help="Do not restrict to nonempty patches")
    p.add_argument("--num-workers", type=int, default=2)
    p.add_argument("--device", default="auto")
    args = p.parse_args(argv)

    bands = BAND_ORDER if args.bands == "rgbn" else BAND_ORDER[:3]
    cfg = replace(TrainConfig(), bands=bands, in_channels=len(bands))
    overrides = {
        "max_epochs": args.epochs,
        "early_stopping_patience": args.patience,
        "batch_size": args.batch_size,
        "learning_rate": args.lr,
        "encoder_filters": tuple(args.encoder_filters) if args.encoder_filters else None,
        "bottleneck_filters": args.bottleneck_filters,
        "use_nonempty_patches_only": False if args.all_patches else None,
    }
    cfg = replace(cfg, **{k: v for k, v in overrides.items() if v is not None})

    layout = DatasetLayout.discover(args.data_root or data_root_from_env(), "train")
    records = build_patch_index(layout, with_gt=True)
    if cfg.use_nonempty_patches_only:
        if layout.nonempty_csv is None:
            raise SystemExit("No *_nonempty.csv found; pass --all-patches to train without it.")
        records = filter_nonempty(records, read_names_csv(layout.nonempty_csv))
    train_scenes, val_scenes = split_scenes(unique_scene_ids(records), SplitConfig())
    train_records = records_for_scenes(records, train_scenes)
    val_records = records_for_scenes(records, val_scenes)
    if args.max_train_patches:
        train_records = train_records[: args.max_train_patches]
    if args.max_val_patches:
        val_records = val_records[: args.max_val_patches]

    stats = NormalizationStats.load(args.stats)
    if stats.provenance.get("train_scenes") != train_scenes:
        raise SystemExit(
            "Normalization stats were computed on different training scenes than this "
            "split. Re-run `python -m ml.compute_stats` with the same settings."
        )
    tag = "" if args.bands == "rgbn" else "_rgb"
    device = resolve_device(args.device)
    print(f"device={device} train={len(train_records)} val={len(val_records)} bands={bands}")
    result = train_model(
        train_records=train_records,
        val_records=val_records,
        stats=stats,
        cfg=cfg,
        checkpoint_path=args.out_dir / "checkpoints" / f"stratosense_unet{tag}.pth",
        history_path=args.out_dir / "metrics" / f"training_history{tag}.json",
        device=device,
        model_version=args.version,
        num_workers=args.num_workers,
        dataset_info={
            "name": "38-Cloud",
            "train_scenes": train_scenes,
            "validation_scenes": val_scenes,
            "n_train_patches": len(train_records),
            "n_val_patches": len(val_records),
            "nonempty_only": cfg.use_nonempty_patches_only,
            "max_train_patches": args.max_train_patches,
            "max_val_patches": args.max_val_patches,
            "cpu_scaled": bool(args.max_train_patches or args.max_val_patches),
        },
    )
    from ml.checkpoint import load_checkpoint

    loaded = load_checkpoint(result.checkpoint_path, device)
    plot_training_history(result.history, args.out_dir / "metrics", suffix=tag)
    save_validation_examples(
        loaded.model,
        val_records,
        stats,
        bands,
        device,
        args.out_dir / "metrics" / f"validation_examples{tag}.png",
        loaded.threshold,
    )
    print(f"Saved {result.checkpoint_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
