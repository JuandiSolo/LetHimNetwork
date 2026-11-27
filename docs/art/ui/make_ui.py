#!/usr/bin/env python3
"""Screen asset batch A: nine-slice UI kit.

Run:  python3 docs/art/ui/make_ui.py
Writes only into ./out/ (regenerated on every run). Hand-edited art belongs in
./final/, which this script never writes; the mock-ups use final/<name>.png when
it exists.

Nine-slice rule (checked on every run): between the insets, all columns are
identical and all rows are identical, so edges and centre stretch cleanly.
Anything that marks a state therefore lives inside a corner.
"""
import json
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
FINAL = HERE / "final"
DRAFTS = HERE.parent / "drafts"
PALETTE = {
    line.strip().lstrip("#").lower()
    for line in (HERE.parent / "palette.hex").read_text().split()
}

PLUM, PLUM2 = "3b2433", "5c3a4a"
CREAM, CREAM2, TAN = "fff8e7", "f2e3c9", "d4bfa6"
GREY, GREY2, GREY3 = "b8b4bc", "7e7886", "4f4a5c"
TOMATO_L, TOMATO, TOMATO_D = "f26b5b", "c93f45", "8a2a3f"
BUTTER, BUTTER_D = "ffd964", "f2a93b"
MINT, MINT_M, MINT_D = "a8e0b8", "5cb88a", "347a6a"
SKY, BLUE = "8ccff0", "3f8fd6"
PINK, PINK_D = "ffb3b8", "e87f93"

# Rounded corner profiles: pixels cut from each end of the first rows.
ROUND4 = (4, 2, 1, 1)
ROUND3 = (3, 1, 1)
ROUND2 = (2, 1)
NOTCH = (3, 3, 3)  # square bite, used by "wrong"


def rgba(h):
    return tuple(bytes.fromhex(h)) + (255,)


def new(w, h):
    return Image.new("RGBA", (w, h), (0, 0, 0, 0))


def shape(x0, y0, x1, y1, corners):
    """Pixel set of a rectangle (inclusive) with the given corner profile."""
    pixels = set()
    for y in range(y0, y1 + 1):
        edge = min(y - y0, y1 - y)
        cut = corners[edge] if edge < len(corners) else 0
        pixels.update((x, y) for x in range(x0 + cut, x1 - cut + 1))
    return pixels


def erode(pixels):
    return {
        (x, y) for x, y in pixels
        if {(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)} <= pixels
    }


def paint(img, pixels, colour):
    for p in pixels:
        img.putpixel(p, rgba(colour))


def frame(img, area, rings, fill):
    """Concentric 1 px rings from the outside in, then the fill. Returns inside."""
    for colour in rings:
        inner = erode(area)
        paint(img, area - inner, colour)
        area = inner
    paint(img, area, fill)
    return area


def bevel(img, area, top=None, bottom=None):
    """Colour the uppermost / lowermost pixel of every column of area."""
    if top:
        paint(img, {(x, y) for x, y in area if (x, y - 1) not in area}, top)
    if bottom:
        paint(img, {(x, y) for x, y in area if (x, y + 1) not in area}, bottom)


def stamp(img, x, y, rows, colours):
    for dy, row in enumerate(rows):
        for dx, ch in enumerate(row):
            if ch != ".":
                img.putpixel((x + dx, y + dy), rgba(colours[ch]))


# ---------------------------------------------------------------- buttons 24x16
BUTTON_INSETS = (6, 6, 7, 7)  # left, right, top, bottom


def button(state):
    img = new(24, 16)
    if state == "pressed":
        # sinks 2 px: no lip, shaded top edge
        area = shape(0, 2, 23, 15, ROUND4)
        inside = frame(img, area, [PLUM], TOMATO)
        bevel(img, inside, top=TOMATO_D)
        bevel(img, erode(inside), top=TOMATO_D)
        return img
    if state == "disabled":
        # flat, dashed corners, no lip
        area = shape(0, 1, 23, 14, ROUND2)
        frame(img, area, [PLUM], GREY)
        for x, y in ((2, 5), (3, 4), (4, 3), (2, 10), (3, 11), (4, 12)):
            for px in (x, 23 - x):
                img.putpixel((px, y), rgba(GREY2))
        return img
    face, light, lip = {
        "normal": (TOMATO, TOMATO_L, TOMATO_D),
        "hover": (TOMATO_L, PINK, TOMATO),
    }[state]
    area = shape(0, 0, 23, 15, ROUND4)
    paint(img, area, PLUM)
    paint(img, erode(area), lip)
    top = shape(0, 0, 23, 12, ROUND4)  # raised face above a 3 px lip
    inside = frame(img, top, [PLUM], face)
    bevel(img, inside, top=light)
    if state == "hover":
        # butter sparkles in both upper corners
        spark = [".y.", "yWy", ".y."]
        for x in (2, 19):
            stamp(img, x, 2, spark, {"y": BUTTER, "W": CREAM})
    return img


# --------------------------------------------------------- panel, dialog, tag
def panel():
    img = new(24, 24)
    area = shape(0, 0, 23, 23, ROUND4)
    inside = frame(img, area, [PLUM, TOMATO_L, TOMATO, TOMATO_D, PLUM], CREAM)
    bevel(img, inside, bottom=CREAM2)
    rivet = ["yW", "dy"]
    for x in (2, 20):
        for y in (2, 20):
            stamp(img, x, y, rivet, {"y": BUTTER, "W": CREAM, "d": BUTTER_D})
    return img


def dialog_box():
    img = new(24, 24)
    area = shape(0, 0, 23, 23, ROUND4)
    inside = frame(img, area, [PLUM, CREAM, BUTTER, BUTTER_D, PLUM], CREAM)
    bevel(img, inside, bottom=CREAM2)
    heart = [".r.r.", "rrrrr", ".rrr.", "..r.."]
    stamp(img, 13, 14, heart, {"r": PINK_D})
    return img


def name_tag():
    img = new(48, 14)
    area = shape(0, 0, 47, 13, (5, 3, 2, 1, 1))
    inside = frame(img, area, [PLUM, CREAM], TOMATO)
    bevel(img, inside, bottom=TOMATO_D)
    dot = ["yy", "yd"]
    for x in (4, 42):
        stamp(img, x, 6, dot, {"y": BUTTER, "d": BUTTER_D})
    return img


# ------------------------------------------------- input and answer, 24x16
MARKED_INSETS = (5, 13, 12, 3)  # the right/top corner holds the state mark

BANG = [
    ".ooo.",
    "oRRRo",
    "oRWRo",
    "oRWRo",
    "oRRRo",
    "oRWRo",
    "oRRRo",
    ".ooo.",
]
ARROW = [
    "oo....",
    "oTo...",
    "oTTo..",
    "oTTTo.",
    "oTTo..",
    "oTo...",
    "oo....",
]
CHECK = [
    "......oo",
    ".....oGo",
    "oo..oGGo",
    "oGooGGo.",
    "oGGGGo..",
    ".oGGo...",
    "..oo....",
]
CROSS = [
    "oo...oo",
    "oRo.oRo",
    ".oRoRo.",
    "..oRo..",
    ".oRoRo.",
    "oRo.oRo",
    "oo...oo",
]
MARK_COLOURS = {
    "o": PLUM, "R": TOMATO, "W": CREAM, "T": TOMATO, "G": MINT_M,
}


def input_field(state):
    img = new(24, 16)
    area = shape(0, 0, 23, 15, ROUND2)
    if state == "normal":
        inside = frame(img, area, [PLUM], CREAM)
        bevel(img, inside, top=TAN, bottom=CREAM)
    elif state == "focused":
        # thick double ring
        frame(img, area, [PLUM, BLUE, SKY, PLUM], CREAM)
    else:  # error: red ring plus "!" badge
        frame(img, area, [PLUM, TOMATO, PLUM], CREAM)
        stamp(img, 14, 4, BANG, MARK_COLOURS)
    return img


def answer(state):
    img = new(24, 16)
    if state == "normal":
        area = shape(0, 0, 23, 15, ROUND3)
        inside = frame(img, area, [PLUM], CREAM)
        bevel(img, inside, bottom=TAN)
    elif state == "selected":
        # thick frame and pointer
        area = shape(0, 0, 23, 15, ROUND3)
        frame(img, area, [PLUM, BUTTER_D, PLUM], BUTTER)
        stamp(img, 12, 4, ARROW, MARK_COLOURS)
    elif state == "correct":
        # very round, double ring, check mark
        area = shape(0, 0, 23, 15, (5, 3, 2, 1, 1))
        frame(img, area, [PLUM, MINT_D, CREAM], MINT)
        stamp(img, 11, 4, CHECK, MARK_COLOURS)
    else:  # wrong: notched corners, cross
        area = shape(0, 0, 23, 15, NOTCH)
        frame(img, area, [PLUM, TOMATO], PINK)
        stamp(img, 12, 4, CROSS, MARK_COLOURS)
    return img


def build():
    assets = {}
    for state in ("normal", "hover", "pressed", "disabled"):
        assets[f"button_{state}"] = (button(state), BUTTON_INSETS)
    assets["panel"] = (panel(), (8, 8, 8, 8))
    assets["dialog_box"] = (dialog_box(), (8, 12, 8, 12))
    assets["name_tag"] = (name_tag(), (8, 8, 8, 5))
    for state in ("normal", "focused", "error"):
        assets[f"input_{state}"] = (input_field(state), MARKED_INSETS)
    for state in ("normal", "selected", "correct", "wrong"):
        assets[f"answer_{state}"] = (answer(state), MARKED_INSETS)
    return assets


def check(name, img, insets):
    for _, (r, g, b, a) in img.getcolors(img.width * img.height):
        assert a in (0, 255), f"{name}: partial alpha"
        assert a == 0 or f"{r:02x}{g:02x}{b:02x}" in PALETTE, f"{name}: off-palette"
    left, right, top, bottom = insets
    w, h = img.size
    assert left + right < w and top + bottom < h, f"{name}: insets too big"
    cols = {img.crop((x, 0, x + 1, h)).tobytes() for x in range(left, w - right)}
    rows = {img.crop((0, y, w, y + 1)).tobytes() for y in range(top, h - bottom)}
    assert len(cols) == 1, f"{name}: stretch columns differ"
    assert len(rows) == 1, f"{name}: stretch rows differ"


def nine(img, insets, w, h):
    """Stretch a nine-slice image to w x h with nearest-neighbour."""
    left, right, top, bottom = insets
    assert w >= left + right and h >= top + bottom, (w, h, insets)
    xs = [(0, left, 0, left),
          (left, img.width - right, left, w - right),
          (img.width - right, img.width, w - right, w)]
    ys = [(0, top, 0, top),
          (top, img.height - bottom, top, h - bottom),
          (img.height - bottom, img.height, h - bottom, h)]
    out = new(w, h)
    for sx0, sx1, dx0, dx1 in xs:
        for sy0, sy1, dy0, dy1 in ys:
            if dx1 > dx0 and dy1 > dy0:
                piece = img.crop((sx0, sy0, sx1, sy1))
                out.paste(piece.resize((dx1 - dx0, dy1 - dy0), Image.NEAREST), (dx0, dy0))
    return out


def main():
    (OUT / "preview").mkdir(parents=True, exist_ok=True)
    assets = build()
    spec = {}
    for name, (img, insets) in assets.items():
        check(name, img, insets)
        img.save(OUT / f"{name}.png")
        img.resize((img.width * 6, img.height * 6), Image.NEAREST).save(
            OUT / "preview" / f"{name}_x6.png")
        left, right, top, bottom = insets
        spec[name] = {
            "image": f"{name}.png",
            "size": {"w": img.width, "h": img.height},
            "insets": {"left": left, "right": right, "top": top, "bottom": bottom},
        }
    (OUT / "nineslice.json").write_text(json.dumps(spec, indent=2) + "\n")
    mocks(assets)
    print("wrote", OUT)


# ---------------------------------------------------------------- mock-ups
def mocks(assets):
    def put(canvas, name, x, y, w=None, h=None):
        img, insets = assets[name]
        edited = FINAL / f"{name}.png"
        if edited.exists():
            print("mock uses final/", edited.name)
            img = Image.open(edited).convert("RGBA")
        canvas.alpha_composite(
            nine(img, insets, w or img.width, h or img.height), (x, y))

    def line(canvas, x, y, w, colour=PLUM2):
        """Placeholder bar where the game will draw text."""
        canvas.paste(rgba(colour), (x, y, x + w, y + 3))

    def save(name, canvas):
        canvas.save(OUT / f"{name}.png")
        canvas.resize((1920, 1080), Image.NEAREST).save(OUT / "preview" / f"{name}_x6.png")

    # X / Y form
    form = Image.new("RGBA", (320, 180), rgba(TAN))
    put(form, "panel", 52, 8, 216, 164)
    put(form, "name_tag", 100, 14, 120)
    line(form, 130, 19, 60, CREAM)
    for y, state, typed in ((48, "focused", 14), (74, "error", 22)):
        line(form, 74, y + 6, 40)
        put(form, f"input_{state}", 130, y, 112)
        line(form, 138, y + 7, typed)
    line(form, 130, 94, 80, TOMATO)            # error message
    line(form, 74, 108, 168, TAN)              # preview text
    line(form, 74, 116, 132, TAN)
    put(form, "button_disabled", 74, 136, 76, 18)
    line(form, 94, 143, 36, GREY3)
    put(form, "button_normal", 168, 134, 76, 20)
    line(form, 188, 141, 36, CREAM)
    save("mock_form_320x180", form)

    # quiz
    quiz = Image.new("RGBA", (320, 180), rgba(TAN))
    put(quiz, "panel", 12, 6, 296, 168)
    line(quiz, 34, 19, 220)
    line(quiz, 34, 27, 150)
    states = ("normal", "selected", "correct", "wrong")
    for i, state in enumerate(states):
        y = 40 + i * 22
        put(quiz, f"answer_{state}", 30, y, 260)
        line(quiz, 40, y + 7, (90, 130, 70, 110)[i])
    for x, state, colour in ((30, "normal", CREAM), (122, "hover", CREAM),
                             (214, "pressed", CREAM)):
        put(quiz, f"button_{state}", x, 138, 76, 20)
        line(quiz, x + 20, 146 if state == "pressed" else 144, 36, colour)
    save("mock_quiz_320x180", quiz)

    # character dialog over the draft menu background
    talk = Image.open(DRAFTS / "menu_bg_full_v1.png").convert("RGBA")
    talk.alpha_composite(Image.open(DRAFTS / "sofi_v3.png").convert("RGBA"), (14, 6))
    put(talk, "dialog_box", 6, 120, 308, 56)
    put(talk, "name_tag", 16, 112, 72)
    line(talk, 34, 117, 36, CREAM)
    for y, w in ((133, 250), (143, 272), (153, 180)):
        line(talk, 20, y, w)
    put(talk, "button_normal", 238, 154, 52, 16)
    line(talk, 252, 159, 24, CREAM)
    save("mock_dialog_320x180", talk)

    # every piece at native size
    sheet = Image.new("RGBA", (160, 112), rgba(GREY))
    rows = (
        ("button_normal", "button_hover", "button_pressed", "button_disabled"),
        ("input_normal", "input_focused", "input_error"),
        ("answer_normal", "answer_selected", "answer_correct", "answer_wrong"),
        ("panel", "dialog_box", "name_tag"),
    )
    y = 6
    for row in rows:
        x = 6
        for name in row:
            put(sheet, name, x, y)
            x += assets[name][0].width + 8
        y += max(assets[n][0].height for n in row) + 8
    sheet.save(OUT / "preview_sheet.png")
    sheet.resize((960, 672), Image.NEAREST).save(OUT / "preview" / "preview_sheet_x6.png")


if __name__ == "__main__":
    main()
