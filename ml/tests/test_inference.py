import numpy as np
import pytest
import torch
from torch import nn

from ml.checkpoint import LoadedModel
from ml.inference import (
    binarize,
    blend_window,
    predict_probabilities,
    run_inference,
    tile_starts,
)
from ml.model import UNet
from ml.preprocessing import NormalizationStats

STATS = NormalizationStats(mean=(0.1, 0.2, 0.3, 0.4), std=(0.5, 0.5, 0.5, 0.5))


def pixelwise_model():
    torch.manual_seed(0)
    return nn.Conv2d(4, 1, 1).eval()  # no spatial context: tiling must not change anything


def test_tile_starts_cover_everything_and_end_flush():
    for length, tile, stride in [(64, 64, 48), (150, 64, 48), (170, 64, 48), (200, 64, 64)]:
        starts = tile_starts(length, tile, stride)
        covered = np.zeros(length, bool)
        for s in starts:
            assert s >= 0 and s + tile <= length
            covered[s : s + tile] = True
        assert covered.all() and starts[-1] == length - tile


def test_blend_window_is_positive_symmetric_and_centre_weighted():
    w = blend_window(8)
    assert (w > 0).all() and np.allclose(w, w.T) and np.allclose(w, w[::-1, ::-1])
    assert w[4, 4] > w[0, 0] == 1.0


@pytest.mark.parametrize("shape", [(150, 170), (64, 64), (40, 50), (130, 64)])
def test_tiled_prediction_equals_full_image_for_pixelwise_model(shape):
    model = pixelwise_model()
    x = np.random.default_rng(1).normal(size=(4, *shape)).astype(np.float32)
    expected = torch.sigmoid(model(torch.from_numpy(x)[None]))[0, 0].detach().numpy()
    got = predict_probabilities(model, x, tile=64, overlap=16, batch_size=3)
    assert got.shape == shape and got.dtype == np.float32
    assert np.allclose(got, expected, atol=1e-6)  # no seams, correct borders, padding removed


def test_overlap_and_batch_size_do_not_change_pixelwise_result():
    model = pixelwise_model()
    x = np.random.default_rng(2).normal(size=(4, 100, 90)).astype(np.float32)
    a = predict_probabilities(model, x, tile=32, overlap=0, batch_size=1)
    b = predict_probabilities(model, x, tile=32, overlap=24, batch_size=7)
    assert np.allclose(a, b, atol=1e-6)


def test_unet_tiled_output_is_finite_probability_without_gaps():
    model = UNet(encoder_filters=(4, 8, 16, 32), bottleneck_filters=64).eval()
    x = np.random.default_rng(3).normal(size=(4, 100, 120)).astype(np.float32)
    p = predict_probabilities(model, x, tile=64, overlap=16)
    assert p.shape == (100, 120) and np.isfinite(p).all() and p.min() >= 0 and p.max() <= 1


def test_predict_rejects_bad_arguments():
    model = pixelwise_model()
    with pytest.raises(ValueError):
        predict_probabilities(model, np.zeros((4, 8)), tile=8)
    with pytest.raises(ValueError):
        predict_probabilities(model, np.zeros((4, 8, 8), np.float32), tile=8, overlap=8)


def test_binarize_respects_threshold_and_validity():
    prob = np.array([[0.2, 0.5], [0.9, 0.6]], np.float32)
    valid = np.array([[True, True], [True, False]])
    assert binarize(prob, 0.5, valid).tolist() == [[False, True], [True, False]]
    assert binarize(prob, 0.55).tolist() == [[False, False], [True, True]]


def test_run_inference_zeroes_nodata_and_uses_checkpoint_stats():
    unet = UNet(encoder_filters=(4, 8, 16, 32), bottleneck_filters=64).eval()
    loaded = LoadedModel(
        model=unet,
        stats=STATS,
        input_bands=("red", "green", "blue", "nir"),
        input_size=64,
        threshold=0.5,
        model_version="t",
        best_val_score=None,
        training_config={},
        dataset={},
    )
    raw = np.random.default_rng(4).integers(1000, 60000, (4, 90, 100), dtype=np.uint16)
    raw[:, :10, :] = 0
    out = run_inference(loaded, raw)
    assert out.probability.shape == (90, 100) and out.valid.shape == (90, 100)
    assert not out.valid[:10].any() and out.valid[10:].all()
    assert (out.probability[:10] == 0).all()
    assert out.probability[10:].min() > 0
