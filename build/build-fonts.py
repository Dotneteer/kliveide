#!/usr/bin/env python3
"""Builds the bundled fonts of the new Klive IDE (UI shell plan, V8-V11) as subset TTF files.

The TTF files and their licences are committed in src/Klive.Theming/Fonts; run this only to
upgrade a font or change what the fonts cover. It needs Python 3 with fonttools and brotli:

    python3 -m venv .fontenv && .fontenv/bin/pip install fonttools brotli
    .fontenv/bin/python build/build-fonts.py <sources> [<iosevka>]

<sources> is a folder holding the upstream files, all under the SIL Open Font License 1.1:
    Inter-4.1/InterVariable-Italic.ttf        https://github.com/rsms/inter/releases (v4.1)
    JetBrainsMono-2.304/fonts/variable/*.ttf  https://github.com/JetBrains/JetBrainsMono/releases
    Fira_Code_v6.2/variable_ttf/FiraCode-VF.ttf  https://github.com/tonsky/FiraCode/releases
    Inconsolata[wdth,wght].ttf, NotoSansMono[wdth,wght].ttf  https://github.com/google/fonts (ofl/)
<iosevka> is the `files` folder of the @fontsource/iosevka npm package (5.3.0), whose Latin
WOFF2 files the current Klive IDE builds from too. It defaults to the current Klive IDE's
node_modules.

What it does, for every font:
  - keeps Latin, Latin Extended-A and -B, punctuation, arrows, math, box drawing, block
    elements and geometric shapes, as the current Klive IDE does;
  - keeps only the OpenType features that place accents (ccmp, locl, mark, mkmk), so ligatures
    and contextual alternates are off for code and data;
  - makes static Regular and Bold instances of the variable fonts, at normal width: Avalonia
    12.2 draws a variable font only at its default instance, so a variable Bold would be a faked
    one (the UI shell plan, V10);
  - points Iosevka's zero at its slashed form, so 0 and O differ in hex dumps;
  - builds Inter (the UI font) from the same release in Regular, Medium, SemiBold, Bold and Italic,
    with tabular digits and kerning. Klive ships Inter itself rather than through
    Avalonia.Fonts.Inter: Avalonia does not merge two collections' styles of one family, so an
    italic of our own could not join that package's Inter.
"""

import subprocess
import sys
import tempfile
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / "src/Klive.Theming/Fonts"

UNICODES = ",".join([
    "U+0000-00FF",  # Basic Latin, Latin-1 Supplement
    "U+0100-024F",  # Latin Extended-A and -B
    "U+02B0-02FF,U+0300-036F",  # spacing modifiers, combining marks
    "U+2000-206F,U+2070-209F,U+20A0-20BF,U+2100-214F",  # punctuation, super/subscripts, currency
    "U+2190-21FF,U+2200-22FF,U+2300-23FF",  # arrows, math, technical
    "U+2500-257F,U+2580-259F,U+25A0-25FF",  # box drawing, blocks, shapes
    "U+FFFD",
])
FEATURES = "ccmp,locl,mark,mkmk"
ZERO_VARIANT = "zero.cv76-2"  # Iosevka's slashed zero

# (output file, source path relative to <sources>, the axis values of the static instance)
STATIC_INSTANCES = [
    ("Inconsolata-Regular", "Inconsolata[wdth,wght].ttf", {"wdth": 100, "wght": 400}),
    ("Inconsolata-Bold", "Inconsolata[wdth,wght].ttf", {"wdth": 100, "wght": 700}),
    ("NotoSansMono-Regular", "NotoSansMono[wdth,wght].ttf", {"wdth": 100, "wght": 400}),
    ("NotoSansMono-Bold", "NotoSansMono[wdth,wght].ttf", {"wdth": 100, "wght": 700}),
    ("JetBrainsMono-Regular", "JetBrainsMono-2.304/fonts/variable/JetBrainsMono[wght].ttf", {"wght": 400}),
    ("JetBrainsMono-Bold", "JetBrainsMono-2.304/fonts/variable/JetBrainsMono[wght].ttf", {"wght": 700}),
    ("JetBrainsMono-Italic", "JetBrainsMono-2.304/fonts/variable/JetBrainsMono-Italic[wght].ttf", {"wght": 400}),
    ("FiraCode-Regular", "Fira_Code_v6.2/variable_ttf/FiraCode-VF.ttf", {"wght": 400}),
    ("FiraCode-Bold", "Fira_Code_v6.2/variable_ttf/FiraCode-VF.ttf", {"wght": 700}),
    ("Inter-Regular", "Inter-4.1/InterVariable.ttf", {"opsz": 14, "wght": 400}),
    ("Inter-Medium", "Inter-4.1/InterVariable.ttf", {"opsz": 14, "wght": 500}),
    ("Inter-SemiBold", "Inter-4.1/InterVariable.ttf", {"opsz": 14, "wght": 600}),
    ("Inter-Bold", "Inter-4.1/InterVariable.ttf", {"opsz": 14, "wght": 700}),
    ("Inter-Italic", "Inter-4.1/InterVariable-Italic.ttf", {"opsz": 14, "wght": 400}),
]

# Names to set after instancing: the variable sources call themselves "Inter Variable".
RENAME = {
    "Inter-Regular": ("Inter", "Regular"),
    "Inter-Medium": ("Inter", "Medium"),
    "Inter-SemiBold": ("Inter", "SemiBold"),
    "Inter-Bold": ("Inter", "Bold"),
    "Inter-Italic": ("Inter", "Italic"),
}

# Inter's digits are made tabular in the font itself (its .tf forms), so numbers that change do
# not jitter, whatever the view asks for. Inter keeps its kerning.
TABULAR_DIGITS = ("Inter-",)
INTER_FEATURES = FEATURES + ",kern"

IOSEVKA = {
    "Iosevka-Regular": "iosevka-latin-400-normal.woff2",
    "Iosevka-Bold": "iosevka-latin-700-normal.woff2",
    "Iosevka-Italic": "iosevka-latin-400-italic.woff2",
}


def subset(src: Path, dest: Path, features: str = FEATURES) -> None:
    subprocess.run(
        [sys.executable, "-m", "fontTools.subset", str(src), f"--output-file={dest}",
         f"--unicodes={UNICODES}", f"--layout-features={features}", "--no-hinting",
         "--desubroutinize", "--name-IDs=*", "--name-languages=*"],
        check=True,
    )


def tabular_digits(font: TTFont) -> None:
    names = set(font.getGlyphOrder())
    for table in font["cmap"].tables:
        for codepoint in range(0x30, 0x3A):
            glyph = table.cmap.get(codepoint)
            if glyph and f"{glyph}.tf" in names:
                table.cmap[codepoint] = f"{glyph}.tf"


def instance(src: Path, dest: Path, axes: dict, names: tuple | None, tabular: bool) -> None:
    """A static instance: every axis of the variable font is pinned, to its default if not given."""
    font = TTFont(src)
    pinned = {a.axisTag: axes.get(a.axisTag, a.defaultValue) for a in font["fvar"].axes}
    instancer.instantiateVariableFont(font, pinned, inplace=True, updateFontNames=True)
    if names:
        family, style = names
        table = font["name"]
        for record in list(table.names):
            if record.nameID in (1, 2, 4, 6, 16, 17):
                table.removeNames(nameID=record.nameID)
        table.setName(family, 1, 3, 1, 0x409)
        table.setName(style, 2, 3, 1, 0x409)
        table.setName(f"{family} {style}", 4, 3, 1, 0x409)
        table.setName(f"{family}-{style}".replace(" ", ""), 6, 3, 1, 0x409)
    if tabular:
        tabular_digits(font)
    font.save(dest)


def report(path: Path) -> None:
    print(f"  {path.name}: {path.stat().st_size // 1024} KB")


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sources = Path(sys.argv[1])
    iosevka = Path(sys.argv[2]) if len(sys.argv) > 2 else \
        ROOT.parent / "kliveide/node_modules/@fontsource/iosevka/files"
    DEST.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        for stem, name in IOSEVKA.items():
            font = TTFont(iosevka / name)
            for table in font["cmap"].tables:
                if 0x0030 in table.cmap and ZERO_VARIANT in font.getGlyphOrder():
                    table.cmap[0x0030] = ZERO_VARIANT
            font.flavor = None
            staged = tmp / f"{stem}.ttf"
            font.save(staged)
            subset(staged, DEST / f"{stem}.ttf")
            report(DEST / f"{stem}.ttf")

        for stem, name, axes in STATIC_INSTANCES:
            staged = tmp / f"{stem}.ttf"
            inter = stem.startswith(TABULAR_DIGITS)
            instance(sources / name, staged, axes, RENAME.get(stem), tabular=inter)
            subset(staged, DEST / f"{stem}.ttf", INTER_FEATURES if inter else FEATURES)
            report(DEST / f"{stem}.ttf")


if __name__ == "__main__":
    main()
