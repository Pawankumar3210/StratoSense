import csv
import json

import numpy as np
import pytest
import torch
from torch import nn

from ml.checkpoint import LoadedModel, load_checkpoint
from ml.compute_stats import main as stats_main
from ml.config import SplitConfig, TrainConfig
from ml.dataset import (
    DatasetLayout,
    build_patch_index,
    records_for_scenes,
    split_scenes,
    unique_scene_ids,
)
from ml.evaluate import evaluate_test_scenes, write_outputs
from ml.metrics import Confusion
from ml.preprocessing import NormalizationStats
from ml.report import compare_experiments
from ml.tests.conftest import NODATA_ROWS, TEST_SCENE, TEST_SCENE_SHAPE
from ml.train import main as train_main
from ml.train import select_threshold, train_model

IDENTITY = NormalizationStats(mean=(0, 0, 0, 0), std=(1, 1, 1, 1))


def oracle(flip: bool = False) -> LoadedModel:
    """1x1 conv that thresholds the red band: a perfect cloud detector for the synthetic scene."""
    conv = nn.Conv2d(4, 1, 1)
    with torch.no_grad():
        conv.weight.zero_()
        conv.weight[0, 0, 0, 0] = -40.0 if flip else 40.0
        conv.bias.fill_(20.0 if flip else -20.0)
    return LoadedModel(
        model=conv.eval(),
        stats=IDENTITY,
        input_bands=("red", "green", "blue", "nir"),
        input_size=384,
        threshold=0.5,
        model_version="oracle",
        best_val_score=None,
        training_config={},
        dataset={},
    )


def test_oracle_scores_perfectly_proving_stitch_and_crop_geometry(fake_test_root):
    layout = DatasetLayout.discover(fake_test_root, "test")
    res = evaluate_test_scenes(oracle(), layout, device="cpu", batch_size=2)
    h, w = TEST_SCENE_SHAPE
    official, valid = res["official_all_pixels"], res["valid_pixels"]
    assert res["n_scenes"] == 1
    for proto in (official, valid):
        row = proto["scenes"][0]
        assert row["scene_id"] == TEST_SCENE
        assert row["fp"] == 0 and row["fn"] == 0
        assert row["iou"] == 1.0 and row["dice"] == 1.0
    assert official["pooled_counts"]["tp"] == 200 * 350
    # official protocol scores every pixel; valid protocol drops the interior nodata strip
    assert sum(official["pooled_counts"].values()) == h * w
    assert sum(valid["pooled_counts"].values()) == h * w - NODATA_ROWS * w


def test_flipped_model_is_scored_as_wrong_not_masked(fake_test_root):
    layout = DatasetLayout.discover(fake_test_root, "test")
    res = evaluate_test_scenes(oracle(flip=True), layout, device="cpu")
    row = res["valid_pixels"]["scenes"][0]
    assert row["tp"] == 0 and row["fn"] == 200 * 350 and row["iou"] == 0.0


def test_threshold_override_is_labelled_as_diagnostic(fake_test_root):
    layout = DatasetLayout.discover(fake_test_root, "test")
    res = evaluate_test_scenes(oracle(), layout, threshold=0.7)
    assert res["threshold"] == 0.7 and "diagnostic" in res["threshold_source"]
    assert "validation" in evaluate_test_scenes(oracle(), layout)["threshold_source"]


def test_outputs_written_and_valid_json(fake_test_root, tmp_path):
    layout = DatasetLayout.discover(fake_test_root, "test")
    res = evaluate_test_scenes(oracle(), layout)
    out = tmp_path / "metrics"
    paths = write_outputs(res, out)
    names = {p.name for p in paths}
    assert {
        "metrics.json",
        "metrics.csv",
        "scene_evaluation_results.csv",
        "confusion_matrix.png",
        "prediction_comparisons.png",
    } <= names
    data = json.loads((out / "metrics.json").read_text())  # NaN-free, strict JSON
    assert data["valid_pixels"]["scene_average"]["iou"] == 1.0
    rows = list(csv.DictReader((out / "scene_evaluation_results.csv").open()))
    assert {r["protocol"] for r in rows} == {"official_all_pixels", "valid_pixels"}
    assert all(p.stat().st_size > 0 for p in paths)


def test_select_threshold_prefers_best_iou_then_closest_to_half():
    good = Confusion(tp=90, fp=5, fn=5, tn=900)
    worse = Confusion(tp=50, fp=50, fn=50, tn=850)
    assert select_threshold({0.3: worse, 0.6: good})[0] == 0.6
    assert select_threshold({0.3: good, 0.6: good, 0.9: worse})[0] == 0.6  # tie -> nearer 0.5


def test_compare_experiments_never_assumes_nir_helps():
    def mk(iou):
        keys = ("iou", "dice", "precision", "recall", "pixel_accuracy")
        return {"valid_pixels": {"scene_average": dict.fromkeys(keys, iou)}}

    assert "No meaningful" in compare_experiments(mk(0.80), mk(0.802))["conclusion"]
    assert "RGB-only scored higher" in compare_experiments(mk(0.85), mk(0.80))["conclusion"]
    assert "RGB+NIR scored higher" in compare_experiments(mk(0.80), mk(0.85))["conclusion"]


# ---- training smoke tests (tiny network; verifies mechanics, not accuracy) ------------------
TINY = {"encoder_filters": (4, 8, 16, 32), "bottleneck_filters": 64}


def test_train_model_saves_loadable_checkpoint_history_and_threshold(fake_root, tmp_path):
    records = build_patch_index(DatasetLayout.discover(fake_root, "train"))
    train_s, val_s = split_scenes(unique_scene_ids(records), SplitConfig())
    cfg = TrainConfig(
        max_epochs=2, batch_size=2, early_stopping_patience=5, use_mixed_precision=False, **TINY
    )
    result = train_model(
        train_records=records_for_scenes(records, train_s)[:4],
        val_records=records_for_scenes(records, val_s),
        stats=IDENTITY,
        cfg=cfg,
        checkpoint_path=tmp_path / "ck" / "m.pth",
        history_path=tmp_path / "h.json",
        device=torch.device("cpu"),
        model_version="0.0.1",
        dataset_info={"name": "synthetic-fixture"},
        log=lambda *_: None,
    )
    assert len(result.history) == 2 and (tmp_path / "h.json").is_file()
    assert all(
        np.isfinite([h["train_loss"], h["val_loss"], h["val_iou"]]).all() for h in result.history
    )
    loaded = load_checkpoint(result.checkpoint_path)
    assert loaded.model_version == "0.0.1" and 0 < loaded.threshold < 1 and loaded.is_four_band
    assert loaded.dataset["name"] == "synthetic-fixture"
    assert loaded.extra["best_epoch"] == result.best_epoch


def test_early_stopping_halts_training(fake_root, tmp_path):
    records = build_patch_index(DatasetLayout.discover(fake_root, "train"))
    cfg = TrainConfig(
        max_epochs=10,
        batch_size=2,
        early_stopping_patience=1,
        learning_rate=0.0,
        use_mixed_precision=False,
        **TINY,
    )  # lr 0 -> no improvement after epoch 1
    result = train_model(
        train_records=records[:2],
        val_records=records[2:4],
        stats=IDENTITY,
        cfg=cfg,
        checkpoint_path=tmp_path / "m.pth",
        history_path=tmp_path / "h.json",
        device=torch.device("cpu"),
        model_version="0",
        dataset_info={},
        log=lambda *_: None,
    )
    assert len(result.history) < 10


def test_cli_end_to_end_with_rgb_experiment(fake_root, tmp_path):
    stats_path, out = tmp_path / "normalization.json", tmp_path / "artifacts"
    assert stats_main(["--data-root", str(fake_root), "--out", str(stats_path)]) == 0
    base = [
        "--data-root",
        str(fake_root),
        "--stats",
        str(stats_path),
        "--out-dir",
        str(out),
        "--epochs",
        "1",
        "--batch-size",
        "2",
        "--encoder-filters",
        "4",
        "8",
        "16",
        "32",
        "--bottleneck-filters",
        "64",
        "--num-workers",
        "0",
        "--device",
        "cpu",
        "--max-train-patches",
        "4",
    ]
    assert train_main(base) == 0
    assert train_main([*base, "--bands", "rgb"]) == 0
    assert load_checkpoint(out / "checkpoints" / "stratosense_unet.pth").is_four_band
    rgb = load_checkpoint(out / "checkpoints" / "stratosense_unet_rgb.pth")
    assert rgb.input_bands == ("red", "green", "blue") and not rgb.is_four_band
    for name in [
        "training_history.json",
        "training_loss.png",
        "validation_loss.png",
        "validation_examples.png",
        "training_history_rgb.json",
    ]:
        assert (out / "metrics" / name).is_file(), name


def test_cli_refuses_stats_from_a_different_split(fake_root, tmp_path):
    stats = NormalizationStats(
        mean=(0.1,) * 4, std=(0.1,) * 4, provenance={"train_scenes": ["other"]}
    )
    stats.save(tmp_path / "n.json")
    with pytest.raises(SystemExit, match="different training scenes"):
        train_main(
            [
                "--data-root",
                str(fake_root),
                "--stats",
                str(tmp_path / "n.json"),
                "--out-dir",
                str(tmp_path / "o"),
                "--epochs",
                "1",
                "--device",
                "cpu",
            ]
        )
