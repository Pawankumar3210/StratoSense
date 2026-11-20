"""Generate the StratoSense logo kit (SVG) into frontend/public/brand.

Concept: an Earth disc built from pixel cells, a few lit as a cloud mask ("pixel by pixel"),
crossed by an orbital ring with a small satellite. The wordmark is converted to outlines from
IBM Plex Sans SemiBold (SIL OFL) so the SVGs need no installed fonts.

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

CLOUD = [(1, 1), (2, 1), (3, 1), (0, 2), (1, 2), (2, 2), (3, 2), (4, 2), (1, 3), (2, 3)]
DARK = dict(
    disc="#57D8F2",
    disc_op=0.2,
    cell="#F2F7FB",
    ring="#57D8F2",
    orbit="#68AFFF",
    sat="#F4B85B",
    text="#F2F7FB",
)
LIGHT = dict(
    disc="#0B7A94",
    disc_op=0.9,
    cell="#FFFFFF",
    ring="#0B7A94",
    orbit="#1F6FD6",
    sat="#9A5B00",
    text="#0B1E30",
)
MONO = dict(
    disc="#000000",
    disc_op=0.2,
    cell="#000000",
    ring="#000000",
    orbit="#000000",
    sat="#000000",
    text="#000000",
)


def icon_group(c: dict, uid: str) -> str:
    cell, x0 = 4.5, 10.5
    cells = "".join(
        f'<rect x="{x0 + col * cell + 0.4:.2f}" y="{x0 + row * cell + 0.4:.2f}" '
        f'width="{cell - 0.8:.2f}" height="{cell - 0.8:.2f}" fill="{c["cell"]}"/>'
        for col, row in CLOUD
    )
    return (
        f'<defs><clipPath id="d{uid}"><circle cx="24" cy="24" r="12"/></clipPath></defs>'
        f'<g clip-path="url(#d{uid})"><rect width="48" height="48" fill="{c["disc"]}" '
        f'fill-opacity="{c["disc_op"]}"/>{cells}</g>'
        f'<circle cx="24" cy="24" r="12" fill="none" stroke="{c["ring"]}" stroke-width="1.5"/>'
        f'<g transform="rotate(-28 24 24)"><ellipse cx="24" cy="24" rx="20" ry="7" fill="none" '
        f'stroke="{c["orbit"]}" stroke-width="1.4"/>'
        f'<rect x="42" y="22" width="4" height="4" fill="{c["sat"]}"/></g>'
    )


def wordmark(text: str, size: float, fill: str) -> tuple[str, float]:
    """Return (svg path group, advance width) with the text outlined at ``size`` px high em."""
    font = TTFont(FONT)
    glyphs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
    scale = size / font["head"].unitsPerEm
    x, parts = 0.0, []
    for ch in text:
        name = cmap[ord(ch)]
        pen = SVGPathPen(glyphs)
        glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, 0)))
        parts.append(pen.getCommands())
        x += hmtx[name][0] * scale
    return f'<path fill="{fill}" d="{" ".join(p for p in parts if p)}"/>', x


def svg(w: float, h: float, body: str, title: str, bg: str | None = None, radius: float = 0) -> str:
    rect = f'<rect width="{w}" height="{h}" rx="{radius}" fill="{bg}"/>' if bg else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" role="img" '
        f'aria-label="{title}"><title>{title}</title>{rect}{body}</svg>\n'
    )


def horizontal(c: dict, uid: str, bg: str | None = None) -> str:
    size = 26
    path, width = wordmark("StratoSense", size, c["text"])
    pad = 8 if bg else 0
    total_w = pad * 2 + 48 + 8 + width
    body = (
        f'<g transform="translate({pad} {pad})">{icon_group(c, uid)}</g>'
        f'<g transform="translate({pad + 56} {pad + 24 + size * 0.36:.2f})">{path}</g>'
    )
    return svg(round(total_w, 1), 48 + pad * 2, body, "StratoSense", bg, 10 if bg else 0)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    files = {
        "logo-horizontal.svg": horizontal(DARK, "h"),  # primary, for dark backgrounds
        "logo-dark.svg": horizontal(DARK, "k", bg="#071321"),  # on a dark tile
        "logo-light.svg": horizontal(LIGHT, "l"),  # for light backgrounds
        "logo-mono.svg": horizontal(MONO, "m"),
        "logo-icon.svg": svg(48, 48, icon_group(DARK, "i"), "StratoSense icon"),
        "app-icon.svg": svg(
            48,
            48,
            f'<g transform="translate(6 6) scale(0.75)">{icon_group(DARK, "a")}</g>',
            "StratoSense app icon",
            "#071321",
            11,
        ),
        "favicon.svg": svg(
            48,
            48,
            f'<g transform="translate(0 0)">{icon_group(DARK, "f")}</g>',
            "StratoSense",
            "#071321",
            10,
        ),
    }
    for name, content in files.items():
        (OUT / name).write_text(content, encoding="utf-8")
        print("wrote", OUT / name, f"{len(content):,} bytes")
    (ROOT / "frontend/public/favicon.svg").write_text(files["favicon.svg"], encoding="utf-8")


if __name__ == "__main__":
    main()
