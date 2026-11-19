"""Training losses: numerically stable BCE-with-logits + soft Dice, both nodata-aware.

Why both? BCE gives smooth per-pixel gradients and good calibration early in training, but
clouds can be a minority class and BCE alone can favour the majority. Dice measures overlap
directly, so it is insensitive to class imbalance, but its gradients are noisy at the start
and vanish when the prediction and target do not overlap. The weighted sum (0.5 / 0.5) trains
stably and optimises region overlap.

``valid`` (1 = real data, 0 = nodata margin) removes nodata pixels from both terms.
"""

from __future__ import annotations

import torch
import torch.nn.functional as F
from torch import nn


def bce_with_logits(
    logits: torch.Tensor, targets: torch.Tensor, valid: torch.Tensor | None = None
) -> torch.Tensor:
    """Mean BCE over valid pixels only (uses the stable logits formulation)."""
    loss = F.binary_cross_entropy_with_logits(logits.float(), targets.float(), reduction="none")
    if valid is None:
        return loss.mean()
    valid = valid.float()
    return (loss * valid).sum() / valid.sum().clamp(min=1.0)


def dice_loss_with_logits(
    logits: torch.Tensor,
    targets: torch.Tensor,
    valid: torch.Tensor | None = None,
    smooth: float = 1.0,
) -> torch.Tensor:
    """``1 - soft Dice`` averaged over the batch; ``smooth`` keeps empty masks well-defined."""
    probs = torch.sigmoid(logits.float())
    targets = targets.float()
    if valid is not None:
        valid = valid.float()
        probs, targets = probs * valid, targets * valid
    dims = tuple(range(1, probs.ndim))
    intersection = (probs * targets).sum(dim=dims)
    denominator = probs.sum(dim=dims) + targets.sum(dim=dims)
    dice = (2.0 * intersection + smooth) / (denominator + smooth)
    return 1.0 - dice.mean()


class CombinedLoss(nn.Module):
    """``bce_weight * BCE + dice_weight * Dice`` (defaults 0.5 / 0.5)."""

    def __init__(self, bce_weight: float = 0.5, dice_weight: float = 0.5, smooth: float = 1.0):
        super().__init__()
        self.bce_weight, self.dice_weight, self.smooth = bce_weight, dice_weight, smooth

    def forward(
        self, logits: torch.Tensor, targets: torch.Tensor, valid: torch.Tensor | None = None
    ) -> torch.Tensor:
        return self.bce_weight * bce_with_logits(
            logits, targets, valid
        ) + self.dice_weight * dice_loss_with_logits(logits, targets, valid, self.smooth)
