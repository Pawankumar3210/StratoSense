#!/usr/bin/env python3
"""Verify a running StratoSense deployment end to end (standard library only).

    python scripts/verify_deployment.py --api https://your-api.onrender.com \
        --frontend https://your-app.vercel.app --geotiff path/to/four_band.tif

Checks: frontend reachable, API health, model readiness, model info, samples, CORS for the frontend
origin (and refusal of a foreign origin), a sample prediction, threshold recompute, every rendered
image, every export, optionally a custom GeoTIFF upload, and the performance endpoint. Browser
console and mobile layout cannot be checked from here and are listed as manual steps.
Exit status is non-zero if any check fails. Free-tier hosts may need ~1 minute to wake: use --wait.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

PNG = b"\x89PNG\r\n\x1a\n"
results: list[tuple[str, str, str]] = []


def record(name: str, ok: bool | None, detail: str = "") -> bool:
    status = "SKIP" if ok is None else "PASS" if ok else "FAIL"
    results.append((status, name, detail))
    print(f"[{status}] {name}" + (f"  {detail}" if detail else ""), flush=True)
    return bool(ok)


def call(url, *, method="GET", data=None, headers=None, timeout=180):
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, dict(resp.headers), resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers), exc.read()
    except Exception as exc:  # network failure
        return 0, {}, str(exc).encode()


def jcall(url, **kw):
    status, headers, body = call(url, **kw)
    try:
        return status, headers, json.loads(body)
    except ValueError:
        return status, headers, None


def multipart(path: Path) -> tuple[bytes, str]:
    boundary = uuid.uuid4().hex
    ctype = mimetypes.guess_type(path.name)[0] or "image/tiff"
    head = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{path.name}"\r\n'
        f"Content-Type: {ctype}\r\n\r\n"
    ).encode()
    return (
        head + path.read_bytes() + f"\r\n--{boundary}--\r\n".encode(),
        f"multipart/form-data; boundary={boundary}",
    )


def main() -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--api", required=True)
    ap.add_argument("--frontend")
    ap.add_argument(
        "--geotiff", type=Path, help="Four-band uint16 GeoTIFF for the custom-upload check"
    )
    ap.add_argument(
        "--wait", type=int, default=120, help="Seconds to wait for the API/model to wake up"
    )
    args = ap.parse_args()
    api = args.api.rstrip("/")
    v1 = f"{api}/api/v1"

    if args.frontend:
        front = args.frontend.rstrip("/")
        s, _, body = call(front + "/")
        record("frontend: home page loads", s == 200 and b"StratoSense" in body, f"HTTP {s}")
        s, _, body = call(front + "/analyze")
        record(
            "frontend: deep link (SPA rewrite)",
            s == 200 and b'<div id="root">' in body,
            f"HTTP {s}",
        )
    else:
        record("frontend checks", None, "no --frontend given")

    deadline = time.time() + args.wait
    while True:
        s, _, h = jcall(f"{v1}/health", timeout=30)
        if s == 200 or time.time() > deadline:
            break
        time.sleep(5)
    record("api: /health", s == 200 and bool(h) and h.get("status") == "ok", f"HTTP {s}")
    if s != 200:
        print("API unreachable; stopping.")
        return 1

    while True:
        s, _, r = jcall(f"{v1}/ready")
        if (
            (s == 200 and r and r.get("ready"))
            or time.time() > deadline
            or (r and r.get("state") in ("failed", "unavailable"))
        ):
            break
        time.sleep(5)
    ready = s == 200 and bool(r) and r.get("ready") is True
    record(
        "api: /ready (real model loaded)",
        ready,
        f"state={r and r.get('state')} version={r and r.get('model_version')} {r and r.get('reason') or ''}",
    )
    if not ready:
        print("Model not ready; prediction checks skipped.")
        return 1

    s, _, info = jcall(f"{v1}/model/info")
    record(
        "api: /model/info",
        s == 200 and info["input_bands"] == ["red", "green", "blue", "nir"],
        f"version={info and info.get('model_version')} threshold={info and info.get('threshold')}",
    )

    s, _, samples = jcall(f"{v1}/samples")
    record(
        "api: /samples",
        s == 200 and isinstance(samples, list) and len(samples) > 0,
        f"{len(samples or [])} samples",
    )
    if args.frontend:
        origin = urllib.parse.urlsplit(args.frontend)
        origin = f"{origin.scheme}://{origin.netloc}"
        _, hd, _ = call(f"{v1}/health", headers={"Origin": origin})
        record(
            "cors: frontend origin allowed",
            hd.get("access-control-allow-origin") == origin,
            hd.get("access-control-allow-origin", "(none)"),
        )
        _, hd, _ = call(f"{v1}/health", headers={"Origin": "https://evil.example"})
        record("cors: foreign origin refused", "access-control-allow-origin" not in hd)

    if samples:
        sample = samples[0]
        s, _, body = call(api + sample["preview_url"])
        record("api: sample preview image", s == 200 and body.startswith(PNG), f"HTTP {s}")
        t0 = time.time()
        s, _, a = jcall(
            f"{v1}/predict/sample",
            method="POST",
            data=json.dumps({"sample_id": sample["id"]}).encode(),
            headers={"Content-Type": "application/json"},
        )
        cov = a and a.get("coverage")
        record(
            "predict: sample",
            s == 200
            and bool(cov)
            and abs(cov["cloud_percent"] + cov["clear_percent"] - 100) < 1e-6,
            f"cloud={cov and round(cov['cloud_percent'], 2)}% in {time.time() - t0:.1f}s",
        )
        if s == 200:
            check_analysis(api, v1, a)
    else:
        record("predict: sample", None, "no samples on server")

    if args.geotiff:
        body, ctype = multipart(args.geotiff)
        s, _, up = jcall(f"{v1}/uploads", method="POST", data=body, headers={"Content-Type": ctype})
        record(
            "upload: GeoTIFF accepted", s == 200 and bool(up), f"HTTP {s} {'' if s == 200 else up}"
        )
        if s == 200:
            band_map = up["suggested_band_map"] or [1, 2, 3, 4]
            req = {"upload_id": up["upload_id"], "band_map": band_map, "confirm_band_order": True}
            s, _, a = jcall(
                f"{v1}/predict",
                method="POST",
                data=json.dumps(req).encode(),
                headers={"Content-Type": "application/json"},
            )
            record(
                "predict: custom upload",
                s == 200,
                f"HTTP {s} sensor={a and a.get('sensor')} {'' if s == 200 else a}",
            )
            if s == 200:
                check_analysis(api, v1, a, label="custom ")
    else:
        record("upload: custom GeoTIFF", None, "no --geotiff given")

    s, _, perf = jcall(f"{v1}/performance")
    record(
        "api: /performance",
        s == 200 and perf is not None,
        f"available={perf and perf.get('available')}",
    )

    print(
        "\nManual checks still required: browser console has no errors; mobile layout; "
        "free-tier cold start behaviour."
    )
    fails = [r for r in results if r[0] == "FAIL"]
    print(
        f"\n{len([r for r in results if r[0] == 'PASS'])} passed, {len(fails)} failed, "
        f"{len([r for r in results if r[0] == 'SKIP'])} skipped"
    )
    return 1 if fails else 0


def check_analysis(api: str, v1: str, a: dict, label: str = "") -> None:
    aid = a["analysis_id"]
    s, _, lo = jcall(f"{v1}/analyses/{aid}?threshold=0.05")
    _, _, hi = jcall(f"{v1}/analyses/{aid}?threshold=0.95")
    ok = s == 200 and lo["coverage"]["cloud_pixels"] >= hi["coverage"]["cloud_pixels"]
    record(
        f"{label}threshold recompute",
        ok,
        f"0.05 -> {lo and lo['coverage']['cloud_pixels']} px, 0.95 -> {hi and hi['coverage']['cloud_pixels']} px",
    )
    for kind in ("rgb", "mask", "cloud_layer", "probability", "overlay"):
        s, _, body = call(f"{v1}/analyses/{aid}/images/{kind}")
        record(f"{label}image: {kind}", s == 200 and body.startswith(PNG), f"{len(body):,} bytes")
    for kind, check in (
        ("mask", PNG),
        ("probability", PNG),
        ("comparison", PNG),
        ("report_json", b"{"),
        ("report_csv", b"analysis_id"),
    ):
        s, hd, body = call(f"{v1}/exports/{aid}/{kind}?threshold=0.5")
        ok = (
            s == 200
            and body.startswith(check)
            and "attachment" in hd.get("Content-Disposition", hd.get("content-disposition", ""))
        )
        record(f"{label}export: {kind}", ok, f"{len(body):,} bytes")


if __name__ == "__main__":
    sys.exit(main())
