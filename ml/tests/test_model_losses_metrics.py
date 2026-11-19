import math

import numpy as np
import pytest
import torch

from ml.checkpoint import (
    CheckpointError,
    LoadedModel,
    load_checkpoint,
    save_checkpoint,
    sha256_file,
)
from ml.losses import CombinedLoss, bce_with_logits, dice_loss_with_logits
from ml.metrics import (
    Confusion,
    all_metrics,
    cloud_coverage,
    confusion_counts,
    dice,
    iou,
    json_safe,
    nanmean_with_count,
    pixel_accuracy,
    precision,
    recall,
)
from ml.model import UNet, build_model
from ml.preprocessing import NormalizationStats

STATS = NormalizationStats(mean=(0.1, 0.2, 0.3, 0.4), std=(0.5, 0.5, 0.5, 0.5))
SMALL = {"encoder_filters": (4, 8, 16, 32), "bottleneck_filters": 64}


# ---- model ------------------------------------------------------------------------------
def test_unet_default_shapes_and_filters():
    m = UNet()
    assert m.encoder_filters == (32, 64, 128, 256) and m.bottleneck_filters == 512
    out = m.eval()(torch.randn(1, 4, 384, 384))
    assert out.shape == (1, 1, 384, 384) and torch.isfinite(out).all()


def test_unet_rejects_sizes_not_divisible_by_16():
    with pytest.raises(ValueError, match="divisible"):
        UNet(**SMALL)(torch.randn(1, 4, 100, 100))


def test_unet_skip_connections_matter():
    """Decoder blocks take 2*f input channels, i.e. upsampled features + skip features."""
    m = UNet(**SMALL)
    assert [d.block[0].in_channels for d in m.decoders] == [64, 32, 16, 8]


def test_unet_trains_and_config_roundtrip():
    torch.manual_seed(0)
    m = UNet(in_channels=3, **SMALL)
    rebuilt = build_model(m.architecture_config())
    assert rebuilt.architecture_config() == m.architecture_config()
    x = torch.randn(2, 3, 32, 32)
    y = (torch.rand(2, 1, 32, 32) > 0.5).float()
    opt = torch.optim.Adam(m.parameters(), lr=1e-2)
    loss_fn = CombinedLoss()
    first = loss_fn(m(x), y).item()
    for _ in range(25):
        opt.zero_grad()
        loss = loss_fn(m(x), y)
        loss.backward()
        opt.step()
    assert loss.item() < first  # it can overfit a tiny batch


# ---- losses -----------------------------------------------------------------------------
def test_bce_matches_manual_and_is_stable_for_extreme_logits():
    logits = torch.tensor([[0.0, 100.0, -100.0]])
    targets = torch.tensor([[1.0, 1.0, 0.0]])
    loss = bce_with_logits(logits, targets)
    assert math.isclose(loss.item(), math.log(2) / 3, rel_tol=1e-5)
    assert torch.isfinite(bce_with_logits(torch.tensor([[1e4, -1e4]]), torch.tensor([[0.0, 1.0]])))


def test_dice_perfect_and_worst_and_empty():
    y = torch.zeros(1, 1, 4, 4)
    y[..., :2] = 1
    perfect = torch.where(y > 0, 20.0, -20.0)
    assert dice_loss_with_logits(perfect, y).item() < 1e-3
    assert dice_loss_with_logits(-perfect, y).item() > 0.7
    empty = torch.zeros(1, 1, 4, 4)
    assert dice_loss_with_logits(torch.full_like(empty, -20.0), empty).item() < 1e-3  # smoothing


def test_losses_ignore_invalid_pixels():
    y = torch.zeros(1, 1, 4, 4)
    logits = torch.full((1, 1, 4, 4), -10.0)
    valid = torch.ones(1, 1, 4, 4)
    valid[..., :2] = 0
    bad = logits.clone()
    bad[..., :2] = 10.0  # wrong, but only on invalid pixels
    loss = CombinedLoss()
    assert torch.isclose(loss(bad, y, valid), loss(logits, y, valid))
    assert not torch.isclose(loss(bad, y), loss(logits, y))


def test_combined_loss_weights_and_gradients():
    logits = torch.randn(2, 1, 8, 8, requires_grad=True)
    y = (torch.rand(2, 1, 8, 8) > 0.5).float()
    total = CombinedLoss(0.5, 0.5)(logits, y)
    expected = 0.5 * bce_with_logits(logits, y) + 0.5 * dice_loss_with_logits(logits, y)
    assert torch.isclose(total, expected)
    total.backward()
    assert torch.isfinite(logits.grad).all()


def test_loss_is_finite_in_half_precision_logits():
    logits = (torch.randn(1, 1, 8, 8) * 50).half()
    y = (torch.rand(1, 1, 8, 8) > 0.5).float()
    assert torch.isfinite(CombinedLoss()(logits, y))


# ---- metrics (hand-verifiable) ---------------------------------------------------------
def test_confusion_and_metrics_hand_computed():
    pred = np.array([[1, 1, 0, 0], [1, 0, 0, 0]])
    target = np.array([[1, 0, 1, 0], [1, 0, 0, 0]])
    c = confusion_counts(pred, target)
    assert (c.tp, c.fp, c.fn, c.tn) == (2, 1, 1, 4)
    assert math.isclose(iou(c), 2 / 4)
    assert math.isclose(dice(c), 4 / 6)
    assert math.isclose(precision(c), 2 / 3)
    assert math.isclose(recall(c), 2 / 3)
    assert math.isclose(pixel_accuracy(c), 6 / 8)


def test_valid_mask_excludes_nodata_from_counts():
    pred = np.array([[1, 1], [0, 0]])
    target = np.array([[1, 0], [0, 0]])
    valid = np.array([[True, False], [True, True]])  # the false positive is on nodata
    c = confusion_counts(pred, target, valid)
    assert (c.tp, c.fp, c.fn, c.tn) == (1, 0, 0, 2)
    assert c.total == 3


def test_empty_masks_and_zero_denominators():
    zero = np.zeros((3, 3))
    c = confusion_counts(zero, zero)
    assert iou(c) == 1.0 and dice(c) == 1.0
    assert math.isnan(precision(c)) and math.isnan(recall(c))
    assert pixel_accuracy(c) == 1.0
    none = confusion_counts(zero, zero, np.zeros((3, 3), bool))
    assert math.isnan(pixel_accuracy(none))
    missed = confusion_counts(zero, np.ones((3, 3)))
    assert iou(missed) == 0.0 and math.isnan(precision(missed)) and recall(missed) == 0.0


def test_nanmean_and_json_safe():
    assert nanmean_with_count([1.0, float("nan"), 3.0]) == (2.0, 2)
    assert math.isnan(nanmean_with_count([float("nan")])[0])
    assert json_safe({"a": float("nan"), "b": [1.0, float("nan")]}) == {"a": None, "b": [1.0, None]}


def test_confusion_addition_and_all_metrics_keys():
    c = Confusion(1, 2, 3, 4) + Confusion(1, 1, 1, 1)
    assert (c.tp, c.fp, c.fn, c.tn) == (2, 3, 4, 5)
    assert set(all_metrics(c)) == {"iou", "dice", "precision", "recall", "pixel_accuracy"}


def test_cloud_coverage_excludes_nodata():
    pred = np.zeros((4, 4), bool)
    pred[:2, :2] = True  # 4 cloud pixels
    valid = np.ones((4, 4), bool)
    valid[3, :] = False  # 4 nodata pixels
    out = cloud_coverage(pred, valid)
    assert out["valid_pixels"] == 12 and out["cloud_pixels"] == 4
    assert math.isclose(out["cloud_percent"], 100 * 4 / 12)
    assert math.isclose(out["cloud_percent"] + out["clear_percent"], 100.0)
    pred[3, :] = True  # cloud predicted on nodata must not count
    assert cloud_coverage(pred, valid)["cloud_pixels"] == 4
    with pytest.raises(ValueError):
        cloud_coverage(pred, np.zeros((4, 4), bool))


# ---- checkpoint ------------------------------------------------------------------------
def _save(tmp_path, model=None, **kw):
    model = model or UNet(**SMALL)
    path = tmp_path / "m.pth"
    save_checkpoint(
        path,
        model,
        stats=STATS,
        training_config={"lr": 1e-3},
        best_val_score=0.9,
        threshold=0.42,
        model_version="9.9.9",
        dataset={"name": "unit-test"},
        **kw,
    )
    return path, model


def test_checkpoint_roundtrip_restores_weights_and_metadata(tmp_path):
    path, model = _save(tmp_path)
    loaded = load_checkpoint(path)
    assert isinstance(loaded, LoadedModel) and loaded.is_four_band
    assert loaded.threshold == 0.42 and loaded.model_version == "9.9.9"
    assert loaded.stats == STATS and loaded.input_size == 384
    x = torch.randn(1, 4, 32, 32)
    assert torch.allclose(model.eval()(x), loaded.model(x), atol=1e-6)
    assert not loaded.model.training
    assert len(sha256_file(path)) == 64


def test_checkpoint_rejects_missing_corrupt_and_bad_threshold(tmp_path):
    with pytest.raises(CheckpointError, match="not found"):
        load_checkpoint(tmp_path / "nope.pth")
    bad = tmp_path / "bad.pth"
    bad.write_bytes(b"garbage")
    with pytest.raises(CheckpointError):
        load_checkpoint(bad)
    torch.save({"model_state": {}}, tmp_path / "partial.pth")
    with pytest.raises(CheckpointError, match="missing required keys"):
        load_checkpoint(tmp_path / "partial.pth")
    with pytest.raises(CheckpointError, match="threshold"):
        save_checkpoint(
            tmp_path / "t.pth",
            UNet(**SMALL),
            stats=STATS,
            training_config={},
            best_val_score=None,
            threshold=1.5,
            model_version="1",
            dataset={},
        )


def test_rgb_checkpoint_is_flagged_not_four_band(tmp_path):
    m = UNet(in_channels=3, **SMALL)
    path, _ = _save(tmp_path, m, input_bands=("red", "green", "blue"))
    assert not load_checkpoint(path).is_four_band
