import json

import numpy as np
import rasterio

from ml.config import BAND_ORDER, SplitConfig
from ml.dataset import DatasetLayout, split_scenes
from ml.prepare_samples import main, prepare_samples
from ml.tests.conftest import SCENES


def test_samples_come_from_validation_scenes_with_valid_bands_and_gt(fake_root, tmp_path):
    layout = DatasetLayout.discover(fake_root, "train")
    entries = prepare_samples(layout, tmp_path, n=3)
    _, val = split_scenes(SCENES, SplitConfig())
    assert entries and all(e["scene_id"] in val for e in entries)
    manifest = json.loads((tmp_path / "manifest.json").read_text())
    assert manifest["samples"] == entries and "Apache" in manifest["attribution"]
    for e in entries:
        for f in e["files"].values():
            assert (tmp_path / f).is_file()
        with rasterio.open(tmp_path / e["files"]["tif"]) as src:
            assert src.count == 4 and src.dtypes[0] == "uint16"
            assert list(src.descriptions) == list(BAND_ORDER)
            assert src.read().min() > 0
        assert e["width"] == e["height"] == 384


def test_cli_writes_gallery(fake_root, tmp_path):
    assert main(["--data-root", str(fake_root), "--out-dir", str(tmp_path), "--n", "2"]) == 0
    assert np.all([(tmp_path / "manifest.json").is_file()])
