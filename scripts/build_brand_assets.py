"""Generate the StratoSense logo kit (SVG) into frontend/public/brand.

Concept: an orbital S monogram on a deep-space tile, traced by a cyan-to-violet
gradient and marked with a warm sensor dot. The wordmark is converted to outlines
from IBM Plex Sans SemiBold (SIL OFL) so the SVGs need no installed fonts.

    python scripts/build_brand_assets.py        (requires: pip install fonttools)
"""

from __future__ import annotations

from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONT = (
    ROOT
    / "frontend/node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff"
)
OUT = ROOT / "frontend/public/brand"

S_PATH = "M33 15.5C33 11.6 29 9 24 9s-9 3-9 6.8c0 3.6 3.6 5.3 9 6.4s9 2.8 9 6.5c0 3.8-4 6.3-9 6.3s-9-2.6-9-6.5"

DARK = dict(
    tile_a="#0b1f36",
    tile_b="#06101e",
    mark_a="#67e8f9",
    mark_b="#818cf8",
    mark_c="#c084fc",
    dot="#ffcf70",
    text="#f2f7fb",
    accent="#7c9cff",
    sub="#7f97ad",
)
LIGHT = dict(
    tile_a="#0b1f36",
    tile_b="#06101e",
    mark_a="#67e8f9",
    mark_b="#818cf8",
    mark_c="#c084fc",
    dot="#ffb84d",
    text="#08192a",
    accent="#4b5cff",
    sub="#71869a",
)
MONO = dict(
    tile_a="#000000",
    tile_b="#000000",
    mark_a="#ffffff",
    mark_b="#ffffff",
    mark_c="#ffffff",
    dot="#ffffff",
    text="#000000",
    accent="#000000",
    sub="#000000",
    mono=True,
)


def mark_group(c: dict, uid: str, full: bool = False) -> str:
    if full:
        x, y, w, h, rx = 0, 0, 48, 48, 11
        edge_x, edge_y, edge_w, edge_h, edge_rx = 0.55, 0.55, 46.9, 46.9, 10.45
    else:
        x, y, w, h, rx = 3, 3, 42, 42, 12
        edge_x, edge_y, edge_w, edge_h, edge_rx = 3.55, 3.55, 40.9, 40.9, 11.45

    if c.get("mono"):
        return (
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{c["tile_a"]}"/>'
            f'<rect x="{edge_x}" y="{edge_y}" width="{edge_w}" height="{edge_h}" rx="{edge_rx}" '
            f'fill="none" stroke="{c["mark_a"]}" stroke-opacity=".25" stroke-width="1.1"/>'
            f'<path d="{S_PATH}" fill="none" stroke="{c["mark_a"]}" stroke-width="4.9" stroke-linecap="round"/>'
            f'<circle cx="36" cy="13" r="2.1" fill="{c["dot"]}"/>'
        )

    return (
        f"<defs>"
        f'<linearGradient id="tile-{uid}" x1="5" y1="4" x2="43" y2="45" gradientUnits="userSpaceOnUse">'
        f'<stop stop-color="{c["tile_a"]}"/><stop offset="1" stop-color="{c["tile_b"]}"/>'
        f"</linearGradient>"
        f'<linearGradient id="mark-{uid}" x1="15" y1="10" x2="34" y2="38" gradientUnits="userSpaceOnUse">'
        f'<stop stop-color="{c["mark_a"]}"/><stop offset=".52" stop-color="{c["mark_b"]}"/>'
        f'<stop offset="1" stop-color="{c["mark_c"]}"/>'
        f"</linearGradient>"
        f'<linearGradient id="edge-{uid}" x1="5" y1="4" x2="43" y2="45" gradientUnits="userSpaceOnUse">'
        f'<stop stop-color="{c["mark_a"]}" stop-opacity=".55"/>'
        f'<stop offset=".55" stop-color="{c["mark_b"]}" stop-opacity=".22"/>'
        f'<stop offset="1" stop-color="{c["mark_c"]}" stop-opacity=".45"/>'
        f"</linearGradient>"
        f'<radialGradient id="shine-{uid}" cx="26%" cy="15%" r="85%">'
        f'<stop stop-color="#ffffff" stop-opacity=".14"/><stop offset=".62" stop-color="#ffffff" stop-opacity="0"/>'
        f"</radialGradient>"
        f'<radialGradient id="glow-{uid}" cx="50%" cy="50%" r="50%">'
        f'<stop stop-color="{c["mark_a"]}" stop-opacity=".1"/>'
        f'<stop offset=".7" stop-color="{c["mark_a"]}" stop-opacity="0"/>'
        f"</radialGradient>"
        f"</defs>"
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="url(#tile-{uid})"/>'
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="url(#shine-{uid})"/>'
        f'<circle cx="24" cy="24" r="20" fill="url(#glow-{uid})"/>'
        f'<rect x="{edge_x}" y="{edge_y}" width="{edge_w}" height="{edge_h}" rx="{edge_rx}" '
        f'fill="none" stroke="url(#edge-{uid})" stroke-width="1.1"/>'
        f'<path d="{S_PATH}" fill="none" stroke="url(#mark-{uid})" stroke-width="4.9" stroke-linecap="round"/>'
        f'<circle cx="36" cy="13" r="2.1" fill="{c["dot"]}"/>'
    )


def wordmark(text: str, size: float, fill: str, tracking: float = 0.0) -> tuple[str, float]:
    """Return (svg path group, advance width) with the text outlined at ``size`` px high em."""
    font = TTFont(FONT)
    glyphs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
    scale = size / font["head"].unitsPerEm
    x, parts = 0.0, []
    for index, ch in enumerate(text):
        name = cmap[ord(ch)]
        pen = SVGPathPen(glyphs)
        glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, 0)))
        parts.append(pen.getCommands())
        x += hmtx[name][0] * scale
        if index < len(text) - 1:
            x += tracking
    return f'<path fill="{fill}" d="{" ".join(p for p in parts if p)}"/>', x


def svg(w: float, h: float, body: str, title: str, bg: str | None = None, radius: float = 0) -> str:
    rect = f'<rect width="{w}" height="{h}" rx="{radius}" fill="{bg}"/>' if bg else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" role="img" '
        f'aria-label="{title}"><title>{title}</title>{rect}{body}</svg>\n'
    )


def horizontal(c: dict, uid: str, bg: str | None = None) -> str:
    size, tracking = 26, -0.62
    strato_path, strato_width = wordmark("Strato", size, c["text"], tracking)
    sense_path, _ = wordmark("Sense", size, c["accent"], tracking)
    text_x, baseline = 68, 33
    body = (
        f'<g transform="translate(8 8)">{mark_group(c, uid)}</g>'
        f'<g transform="translate({text_x} {baseline})">{strato_path}'
        f'<g transform="translate({strato_width + tracking} 0)">{sense_path}</g></g>'
        f'<text x="{text_x}" y="47.5" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" '
        f'font-size="7.4" font-weight="500" letter-spacing="2.1" fill="{c["sub"]}">'
        f"ORBITAL CLOUD INTELLIGENCE</text>"
    )
    return svg(240, 64, body, "StratoSense", bg, 12 if bg else 0)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    files = {
        "logo-horizontal.svg": horizontal(DARK, "h"),
        "logo-dark.svg": horizontal(DARK, "k", bg="#071321"),
        "logo-light.svg": horizontal(LIGHT, "l"),
        "logo-mono.svg": horizontal(MONO, "m"),
        "logo-icon.svg": svg(48, 48, mark_group(DARK, "i"), "StratoSense icon"),
        "app-icon.svg": svg(48, 48, mark_group(DARK, "a", full=True), "StratoSense app icon"),
        "favicon.svg": svg(48, 48, mark_group(DARK, "f", full=True), "StratoSense"),
    }
    for name, content in files.items():
        (OUT / name).write_text(content, encoding="utf-8")
        print("wrote", OUT / name, f"{len(content):,} bytes")
    (ROOT / "frontend/public/favicon.svg").write_text(files["favicon.svg"], encoding="utf-8")


if __name__ == "__main__":
    main()
