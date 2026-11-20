import json

import pytest

from ml.compare import compare_files


def run(bands, iou, scenes=("S1",)):
    keys = ("iou", "dice", "precision", "recall", "pixel_accuracy")
    return {
        "input_bands": bands,
        "training_seconds": 5.0,
        "valid_pixels": {
            "scene_average": dict.fromkeys(keys, iou),
            "scenes": [{"scene_id": s} for s in scenes],
        },
    }


def write(tmp_path, name, data):
    p = tmp_path / name
    p.write_text(json.dumps(data))
    return p


def test_compare_files_reports_the_measured_difference(tmp_path):
    rgb = write(tmp_path, "rgb.json", run(["red", "green", "blue"], 0.70))
    rgbn = write(tmp_path, "rgbn.json", run(["red", "green", "blue", "nir"], 0.75))
    out = tmp_path / "cmp.json"
    result = compare_files(rgb, rgbn, out)
    assert "RGB+NIR scored higher IoU" in result["conclusion"]
    assert json.loads(out.read_text())["delta_rgbnir_minus_rgb"]["iou"] == pytest.approx(0.05)


def test_compare_refuses_swapped_inputs_or_different_scenes(tmp_path):
    rgb = write(tmp_path, "rgb.json", run(["red", "green", "blue"], 0.7))
    rgbn = write(tmp_path, "rgbn.json", run(["red", "green", "blue", "nir"], 0.7))
    with pytest.raises(ValueError, match="which file is which"):
        compare_files(rgbn, rgb, tmp_path / "o.json")
    other = write(tmp_path, "o.json", run(["red", "green", "blue", "nir"], 0.7, scenes=("S2",)))
    with pytest.raises(ValueError, match="different scenes"):
        compare_files(rgb, other, tmp_path / "x.json")
