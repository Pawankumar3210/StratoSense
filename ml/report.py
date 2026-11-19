"""Figures and experiment summaries generated from *real* training/evaluation outputs only."""

from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from ml.metrics import Confusion  # noqa: E402


def plot_training_history(history: list[dict], out_dir: Path, suffix: str = "") -> list[Path]:
    """Write ``training_loss.png`` and ``validation_loss.png`` from recorded epochs."""
    if not history:
        raise ValueError("Empty training history; nothing to plot.")
    out_dir.mkdir(parents=True, exist_ok=True)
    epochs = [h["epoch"] for h in history]
    paths = []

    fig, ax = plt.subplots(figsize=(6, 4))
    ax.plot(epochs, [h["train_loss"] for h in history], marker="o")
    ax.set(xlabel="Epoch", ylabel="Training loss (0.5·BCE + 0.5·Dice)", title="Training loss")
    ax.grid(alpha=0.3)
    paths.append(out_dir / f"training_loss{suffix}.png")
    fig.tight_layout()
    fig.savefig(paths[-1], dpi=150)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(6, 4))
    ax.plot(epochs, [h["val_loss"] for h in history], marker="o", color="tab:red", label="Val loss")
    ax.set(xlabel="Epoch", ylabel="Validation loss", title="Validation loss and IoU")
    ax2 = ax.twinx()
    ax2.plot(
        epochs, [h["val_iou"] for h in history], marker="s", color="tab:green", label="Val IoU"
    )
    ax2.set_ylabel("Validation IoU")
    ax.grid(alpha=0.3)
    fig.legend(loc="upper right", bbox_to_anchor=(0.88, 0.88))
    paths.append(out_dir / f"validation_loss{suffix}.png")
    fig.tight_layout()
    fig.savefig(paths[-1], dpi=150)
    plt.close(fig)
    return paths


def plot_confusion(c: Confusion, path: Path, title: str = "Pixel confusion matrix") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    mat = np.array([[c.tn, c.fp], [c.fn, c.tp]], dtype=np.float64)
    norm = mat / np.maximum(mat.sum(axis=1, keepdims=True), 1)
    fig, ax = plt.subplots(figsize=(4.6, 4.2))
    ax.imshow(norm, cmap="Blues", vmin=0, vmax=1)
    for i in range(2):
        for j in range(2):
            ax.text(
                j,
                i,
                f"{int(mat[i, j]):,}\n({norm[i, j]:.1%})",
                ha="center",
                va="center",
                color="white" if norm[i, j] > 0.5 else "black",
                fontsize=9,
            )
    ax.set(
        xticks=[0, 1],
        yticks=[0, 1],
        xticklabels=["Clear", "Cloud"],
        yticklabels=["Clear", "Cloud"],
        xlabel="Predicted",
        ylabel="Reference",
        title=title,
    )
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)
    return path


def plot_comparisons(items: list[dict], path: Path, title: str) -> Path:
    """Each item: title, rgb (H,W,3 uint8), reference (H,W bool), prediction (H,W bool)."""
    if not items:
        raise ValueError("No items to plot.")
    path.parent.mkdir(parents=True, exist_ok=True)
    fig, axes = plt.subplots(len(items), 3, figsize=(9, 3 * len(items)), squeeze=False)
    for row, item in zip(axes, items, strict=True):
        row[0].imshow(item["rgb"])
        row[0].set_title(item["title"], fontsize=8)
        row[1].imshow(item["reference"], cmap="gray", vmin=0, vmax=1)
        row[1].set_title("Reference", fontsize=8)
        row[2].imshow(item["prediction"], cmap="gray", vmin=0, vmax=1)
        row[2].set_title("Prediction", fontsize=8)
        for a in row:
            a.axis("off")
    fig.suptitle(title)
    fig.tight_layout()
    fig.savefig(path, dpi=120)
    plt.close(fig)
    return path


def compare_experiments(rgb: dict, rgbn: dict) -> dict:
    """Side-by-side summary of the RGB and RGB+NIR runs on the same official test scenes.

    The ``conclusion`` field only states what the numbers show; it never assumes NIR helps.
    """
    keys = ["iou", "dice", "precision", "recall", "pixel_accuracy"]
    a = rgb["valid_pixels"]["scene_average"]
    b = rgbn["valid_pixels"]["scene_average"]
    delta = {k: (b[k] - a[k]) if a[k] is not None and b[k] is not None else None for k in keys}
    iou_delta = delta["iou"]
    if iou_delta is None:
        conclusion = "IoU could not be compared."
    elif abs(iou_delta) < 0.005:
        conclusion = "No meaningful IoU difference (|Δ| < 0.005) between RGB and RGB+NIR."
    elif iou_delta > 0:
        conclusion = f"RGB+NIR scored higher IoU by {iou_delta:.4f} in this run."
    else:
        conclusion = f"RGB-only scored higher IoU by {-iou_delta:.4f} in this run."
    return {
        "rgb": a,
        "rgb_nir": b,
        "delta_rgbnir_minus_rgb": delta,
        "conclusion": conclusion,
        "training_seconds": {
            "rgb": rgb.get("training_seconds"),
            "rgb_nir": rgbn.get("training_seconds"),
        },
    }
