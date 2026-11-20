"""Write ``rgb_vs_rgbnir.json`` from the two evaluation runs (same official test scenes).

    python -m ml.compare --rgb artifacts/metrics/metrics_rgb.json --rgbn artifacts/metrics/metrics.json

Both models must have been evaluated by ``ml.evaluate`` on the same scenes, each with a
threshold chosen on validation data. The conclusion only reports what the numbers show.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from ml.config import REPO_ROOT
from ml.metrics import json_safe
from ml.report import compare_experiments


def compare_files(rgb_path: Path, rgbn_path: Path, out_path: Path) -> dict:
    rgb = json.loads(rgb_path.read_text())
    rgbn = json.loads(rgbn_path.read_text())
    if rgb["input_bands"] != ["red", "green", "blue"] or rgbn["input_bands"] != [
        "red",
        "green",
        "blue",
        "nir",
    ]:
        raise ValueError("Expected an RGB run and an RGB+NIR run (check which file is which).")
    scenes = lambda m: [r["scene_id"] for r in m["valid_pixels"]["scenes"]]  # noqa: E731
    if scenes(rgb) != scenes(rgbn):
        raise ValueError(
            "The two runs were evaluated on different scenes; they are not comparable."
        )
    result = json_safe(compare_experiments(rgb, rgbn))
    out_path.write_text(json.dumps(result, indent=2) + "\n")
    return result


def main(argv: list[str] | None = None) -> int:
    metrics = REPO_ROOT / "artifacts" / "metrics"
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--rgb", type=Path, default=metrics / "metrics_rgb.json")
    ap.add_argument("--rgbn", type=Path, default=metrics / "metrics.json")
    ap.add_argument("--out", type=Path, default=metrics / "rgb_vs_rgbnir.json")
    args = ap.parse_args(argv)
    print(compare_files(args.rgb, args.rgbn, args.out)["conclusion"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
