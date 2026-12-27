"""Refresh the optional desktop web fonts with fonttools[woff] from the original TTF.

Run with Python 3 and fonttools[woff] when the UI vocabulary changes substantially.
No font tooling is required for the app build. Missing characters still use the TTF.
"""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public" / "assets"
ORIGINAL = ASSETS / "NotoSansSC-VF.ttf"


def write_subset(name, codepoints):
    # Preserve the variable axis, outlines, hinting, shaping and license records.
    options = subset.Options()
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    selection = subset.Subsetter(options=options)
    selection.populate(unicodes=codepoints)
    with TTFont(ORIGINAL, recalcTimestamp=False) as font:
        selection.subset(font)
        font.flavor = "woff2"
        font.save(ASSETS / f"NotoSansSC-{name}.woff2")


def main():
    with TTFont(ORIGINAL) as font:
        supported = set(font.getBestCmap())
    # Keep punctuation and non-Han scripts together. The CSS fallback ranges
    # only cover the ideographs left out of this first download.
    ui = {u for u in supported if not (0x3400 <= u <= 0x9FFF or u >= 0x20000)}
    for path in (ROOT / "src").rglob("*"):
        if path.suffix in {".js", ".jsx", ".ts", ".tsx", ".css"}:
            ui.update(map(ord, path.read_text(encoding="utf-8")))
    # GB 2312 level one covers common names and course titles from the API.
    common = {
        ord(bytes([row, column]).decode("gb2312"))
        for row in range(0xB0, 0xD8)
        for column in range(0xA1, 0xFF)
        if row != 0xD7 or column <= 0xF9
    }
    write_subset("ui", ui)
    write_subset("common", common - ui)


if __name__ == "__main__":
    main()
