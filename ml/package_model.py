"""Print the values needed to publish a trained checkpoint as a versioned artifact.

    python -m ml.package_model artifacts/checkpoints/stratosense_unet.pth

The SHA-256 goes into the MODEL_SHA256 environment variable; the backend refuses a download
that does not match it.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from ml.checkpoint import load_checkpoint, sha256_file


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("checkpoint", type=Path)
    args = ap.parse_args(argv)
    loaded = load_checkpoint(args.checkpoint)  # also validates the file
    if not loaded.is_four_band:
        raise SystemExit("This is not the four-band product model; do not deploy it.")
    size_mb = args.checkpoint.stat().st_size / 1e6
    print(f"file        : {args.checkpoint.name} ({size_mb:.1f} MB)")
    print(f"version     : {loaded.model_version}")
    print(f"threshold   : {loaded.threshold} (selected on validation scenes)")
    print(f"val IoU     : {loaded.best_val_score}")
    print("\nSet these on the backend host:")
    print(f"MODEL_VERSION={loaded.model_version}")
    print(f"MODEL_SHA256={sha256_file(args.checkpoint)}")
    print("MODEL_ARTIFACT_URL=<public https URL where you uploaded the file>")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
