#!/usr/bin/env python3
"""Screen asset batch D: lab and terminal chrome (frames, icons, favicon, cursors).

Run:  python3 docs/art/ui/make_chrome.py
Writes only its own files into ./out/ plus ./out/nineslice_chrome.json. Hand-edited
art belongs in ./final/ (same file name), which this script never writes.
"""
import json

from PIL import Image, ImageDraw

import make_ui as ui
from make_icons import ARROW_RIGHT, blob, outline, pixels, rect, topo_router
from make_ui import (BLUE, BUTTER, BUTTER_D, CREAM, CREAM2, GREY, GREY2, GREY3, MINT,
                     MINT_M, OUT, PINK, PLUM, PLUM2, SKY, TAN, TOMATO, TOMATO_D,
                     TOMATO_L, bevel, erode, frame, new, paint, rgba, shape, stamp)

NIGHT = "1f161d"  # darkest palette colour, behind terminal text

# Colour of each cable type in the lab (src/game/cableColors.ts): (cable, highlight).
CABLES = {"straight": (TOMATO_L, PINK), "crossover": (BLUE, SKY), "usb": (SKY, CREAM)}


# --------------------------------------------------------------- nine-slices
def toolbar_frame():
    """Plum bar with a tan counter edge along the bottom."""
    img = new(24, 24)
    img.paste(rgba(PLUM), (0, 0, 24, 24))
    for y, colour in ((0, PLUM2), (19, PLUM2), (20, TAN), (21, CREAM2), (22, TAN), (23, PLUM)):
        rect(img, 0, y, 23, y, colour)
    return img


def tab(state):
    """Folder tab: rounded top, flat bottom."""
    img = new(24, 16)
    top = 0 if state == "active" else 2
    area = shape(0, top, 23, 19, ui.ROUND4) & shape(0, 0, 23, 15, ())
    paint(img, area, PLUM)
    inside = erode(area | {(x, 16) for x in range(24)})
    if state == "active":
        paint(img, inside, CREAM)
        bevel(img, inside, top=BUTTER)
        bevel(img, erode(inside) | {p for p in inside if p[1] == 15}, top=BUTTER_D)
        rect(img, 1, 15, 22, 15, CREAM)
    else:
        paint(img, inside, TAN)
        bevel(img, inside, top=CREAM2)
    return img


def key(state):
    """Quiet button for dark terminal areas."""
    img = new(24, 16)
    if state == "pressed":
        area = shape(0, 2, 23, 15, ui.ROUND3)
        inside = frame(img, area, [PLUM], PLUM2)
        bevel(img, inside, top=PLUM)
        return img
    if state == "disabled":
        area = shape(0, 1, 23, 14, ui.ROUND2)
        frame(img, area, [PLUM2], PLUM)
        return img
    ring, face, light = {"normal": (GREY2, PLUM2, GREY3), "hover": (BUTTER, GREY3, GREY2)}[state]
    area = shape(0, 0, 23, 15, ui.ROUND3)
    paint(img, area, PLUM)
    paint(img, erode(area), PLUM)
    top = shape(0, 0, 23, 13, ui.ROUND3)  # raised face above a 2 px lip
    inside = frame(img, top, [ring], face)
    bevel(img, inside, top=light)
    return img


def window_frame():
    """Window with a tomato title bar and a cream body."""
    img = new(32, 32)
    area = shape(0, 0, 31, 31, ui.ROUND4)
    inside = frame(img, area, [PLUM, CREAM2, TAN], CREAM)
    bar = {(x, y) for x, y in inside | erode(area) if y <= 16}
    paint(img, bar, TOMATO)
    bevel(img, bar, top=TOMATO_L)
    rect(img, 2, 16, 29, 16, TOMATO_D)
    rect(img, 1, 17, 30, 17, PLUM)
    stamp(img, 4, 7, ["yW", "dy"], {"y": BUTTER, "W": CREAM, "d": BUTTER_D})
    return img


def screen_frame():
    """Dark inset: the terminal output sits on it as real text."""
    img = new(24, 24)
    area = shape(0, 0, 23, 23, ui.ROUND3)
    frame(img, area, [PLUM, GREY2, GREY3, PLUM], NIGHT)
    return img


def tooltip_frame():
    img = new(24, 24)
    area = shape(0, 0, 23, 23, ui.ROUND3)
    frame(img, area, [CREAM2, PLUM2], PLUM)
    return img


def toast_warning():
    img = new(24, 24)
    area = shape(0, 0, 23, 23, ui.ROUND3)
    frame(img, area, [PLUM, TOMATO, TOMATO_L, PLUM], CREAM)
    return img


# --------------------------------------------------------------- 16x16 icons
def arrow(direction):
    img = new(16, 16)
    turn = {"up": lambda x, y: (y, 15 - x), "down": lambda x, y: (y, x)}[direction]
    blob(img, lambda d: d.polygon([turn(x, y) for x, y in ARROW_RIGHT], fill=1),
         BUTTER, CREAM, BUTTER_D)
    return outline(img)


def zoom(sign):
    img = new(16, 16)
    blob(img, lambda d: d.line([(9, 9), (13, 13)], fill=1, width=3), TAN, CREAM2)
    outline(img)
    lens = new(16, 16)
    blob(lens, lambda d: d.ellipse([1, 1, 11, 11], fill=1), SKY, CREAM, BLUE)
    img.alpha_composite(outline(lens))
    rect(img, 4, 6, 8, 6, PLUM)
    if sign == "in":
        rect(img, 6, 4, 6, 8, PLUM)
    return img


def icon_cage():
    """Rack cabinet with three units."""
    img = new(16, 16)
    blob(img, lambda d: d.rectangle([2, 1, 13, 14], fill=1), GREY, CREAM, GREY2)
    outline(img)
    for y in (4, 7, 10):
        rect(img, 4, y, 11, y + 1, PLUM)
        pixels(img, MINT_M, (10, y))
    return img


def icon_pc():
    img = new(16, 16)
    blob(img, lambda d: (d.rectangle([7, 10, 8, 12], fill=1), d.rectangle([4, 13, 11, 14], fill=1)),
         GREY, CREAM, GREY2)
    blob(img, lambda d: d.rectangle([1, 1, 14, 11], fill=1), GREY, CREAM, GREY2)
    outline(img)
    rect(img, 3, 3, 12, 9, BLUE)
    pixels(img, SKY, (4, 6), (5, 5), (6, 4))
    return img


QUESTION = [".www.", "w...w", "....w", "...w.", "..w..", ".....", "..w.."]


def icon_help():
    img = new(16, 16)
    blob(img, lambda d: d.ellipse([1, 1, 14, 14], fill=1), BLUE, SKY, PLUM2)
    outline(img)
    stamp(img, 5, 4, QUESTION, {"w": CREAM})
    return img


def icon_warning():
    img = new(16, 16)
    blob(img, lambda d: d.polygon([(7, 1), (8, 1), (14, 13), (14, 14), (1, 14), (1, 13)], fill=1),
         BUTTER, CREAM, BUTTER_D)
    outline(img)
    rect(img, 7, 5, 8, 9, PLUM)
    rect(img, 7, 11, 8, 12, PLUM)
    return img


def cable_icon(kind):
    """Plug seen from above with a curled cable. Shapes differ as well as colours."""
    colour, light = CABLES[kind]
    img = new(16, 16)
    draw = ImageDraw.Draw(img)
    draw.line([(5, 8), (5, 11), (7, 13), (11, 13), (13, 11), (13, 8)],
              fill=rgba(colour), width=2)
    outline(img)
    rect(img, 3, 7, 8, 9, colour)  # boot
    rect(img, 3, 7, 8, 7, light)
    if kind == "usb":  # wide metal USB-A plug
        rect(img, 2, 2, 9, 6, GREY)
        rect(img, 2, 2, 9, 2, CREAM)
        rect(img, 3, 3, 4, 4, PLUM)
        rect(img, 7, 3, 8, 4, PLUM)
    else:  # narrow RJ45 plug with contacts
        rect(img, 3, 1, 8, 6, CREAM2)
        for x in (4, 6, 8):
            rect(img, x, 1, x, 3, BUTTER_D)
    outline(img)
    if kind == "crossover":  # crossed badge: readable without colour
        for i in range(4):
            for x in (11 + i, 14 - i):
                pixels(img, TOMATO, (x, 2 + i))
                pixels(img, TOMATO, (x - 1 if x > 10 else x, 2 + i))
        outline(img)
    return img


# ----------------------------------------------------------- favicon, cursors
def favicon():
    img = new(32, 32)
    area = shape(0, 0, 31, 31, (7, 5, 3, 2, 2, 1, 1))
    inside = frame(img, area, [PLUM, TOMATO_L], TOMATO)
    bevel(img, inside, bottom=TOMATO_D)
    puck = topo_router().crop((0, 0, 32, 24))
    puck = puck.crop(puck.getbbox())  # native size: resampling would break the arrows
    img.alpha_composite(puck, ((32 - puck.width) // 2, (32 - puck.height) // 2))
    return img


POINTER = [
    "o...........",
    "oo..........",
    "owo.........",
    "owwo........",
    "owwwo.......",
    "owwwwo......",
    "owwwwwo.....",
    "owwwwwwo....",
    "owwwwwwwo...",
    "owwwwwoooo..",
    "owwowwo.....",
    "owo.owwo....",
    "oo..owwo....",
    ".....owwo...",
    ".....owwo...",
    "......oo....",
]
HAND = [
    ".....oo.........",
    "....owwo........",
    "....owwo........",
    "....owwo........",
    "....owwooo......",
    "....owwowwooo...",
    "....owwowwowwo..",
    ".oo.owwowwowwoo.",
    "owwoowwwwwwwwowo",
    "owwwowwwwwwwwwwo",
    ".owwwwwwwwwwwwwo",
    "..owwwwwwwwwwwwo",
    "..owwwwwwwwwwwo.",
    "...owwwwwwwwwwo.",
    "....orrrrrrrro..",
    "....oooooooooo..",
]


def cursor(rows):
    """Drawn on 16x16, saved at x2 so the browser shows it at pixel-art scale."""
    img = new(16, 16)
    stamp(img, 0, 0, rows, {"o": PLUM, "w": CREAM, "r": TOMATO})
    return img.resize((32, 32), Image.NEAREST)


# --------------------------------------------------------------------- output
NINE = {  # name: (builder, insets left, right, top, bottom)
    "toolbar_frame": (toolbar_frame, (4, 4, 4, 6)),
    "tab_normal": (lambda: tab("normal"), (6, 6, 7, 3)),
    "tab_active": (lambda: tab("active"), (6, 6, 7, 3)),
    **{f"key_{s}": ((lambda s=s: key(s)), (5, 5, 6, 6))
       for s in ("normal", "hover", "pressed", "disabled")},
    "window_frame": (window_frame, (8, 8, 19, 6)),
    "screen_frame": (screen_frame, (6, 6, 6, 6)),
    "tooltip_frame": (tooltip_frame, (5, 5, 5, 5)),
    "toast_warning": (toast_warning, (6, 6, 6, 6)),
}


def singles():
    art = {
        "icon_up": arrow("up"), "icon_down": arrow("down"),
        "icon_zoom_in": zoom("in"), "icon_zoom_out": zoom("out"),
        "icon_cage": icon_cage(), "icon_pc": icon_pc(),
        "icon_help": icon_help(), "icon_warning": icon_warning(),
    }
    for kind in CABLES:
        art[f"cable_icon_{kind}"] = cable_icon(kind)
    art.update(favicon=favicon(), cursor_arrow=cursor(POINTER), cursor_hand=cursor(HAND))
    return art


def chosen(name, img):
    edited = ui.FINAL / f"{name}.png"
    if edited.exists():
        print("mock uses final/", edited.name)
        return Image.open(edited).convert("RGBA")
    return img


def save_big(img, path, factor=6):
    img.resize((img.width * factor, img.height * factor), Image.NEAREST).save(path)


def mock(art):
    """How the pieces look assembled: lab bar and hints above a terminal window."""
    canvas = Image.new("RGBA", (320, 180), rgba(NIGHT))

    def put(name, x, y, w=None, h=None):
        if name in NINE:
            img = chosen(name, art[name])
            canvas.alpha_composite(ui.nine(img, NINE[name][1], w or img.width, h or img.height),
                                   (x, y))
        elif name in art:
            canvas.alpha_composite(chosen(name, art[name]), (x, y))
        else:  # art from batches A and B
            canvas.alpha_composite(Image.open(OUT / f"{name}.png").convert("RGBA"), (x, y))

    def line(x, y, w, colour=CREAM):
        rect(canvas, x, y, x + w - 1, y + 2, colour)

    # lab bar
    put("toolbar_frame", 0, 0, 320, 30)
    put("tab_active", 6, 6, 52, 18)
    put("icon_cage", 10, 7)
    line(30, 14, 22, PLUM)
    for i, x in enumerate((62, 104)):
        put("tab_normal", x, 6, 40, 18)
        put("icon_pc", x + 5, 8)
        line(x + 24, 15, 11, PLUM)
    for i, kind in enumerate(CABLES):
        x = 180 + i * 46
        put("tab_active" if i == 0 else "tab_normal", x, 6, 44, 18)
        put(f"cable_icon_{kind}", x + 6, 7)
        line(x + 25, 14, 12, PLUM)
    # hints
    put("tooltip_frame", 8, 34, 128, 18)
    line(16, 41, 104)
    put("toast_warning", 142, 34, 136, 18)
    put("icon_warning", 146, 35)
    line(166, 41, 100, PLUM)
    # cage controls
    for i, name in enumerate(("icon_up", "icon_down", "icon_zoom_in", "icon_zoom_out")):
        y = 34 + i * 22
        put("key_normal", 292, y, 22, 20)
        put(name, 295, y + 1)
    # terminal window
    put("window_frame", 8, 56, 272, 118)
    line(24, 63, 80)
    put("icon_close", 258, 57)
    put("screen_frame", 14, 76, 260, 66)
    for y, w in ((84, 150), (92, 210), (100, 176), (108, 60)):
        line(22, y, w, MINT)
    for i, state in enumerate(("normal", "hover", "pressed", "disabled")):
        x = 16 + i * 62
        put(f"key_{state}", x, 148, 56, 18)
        line(x + 14, 156 if state == "pressed" else 154, 28,
             GREY2 if state == "disabled" else CREAM)
    put("icon_help", 264, 149)
    put("cursor_hand", 96, 144)
    canvas.save(OUT / "mock_chrome_320x180.png")
    canvas.resize((1920, 1080), Image.NEAREST).save(OUT / "preview" / "mock_chrome_320x180_x6.png")


def sheet(art):
    """Every piece at native size."""
    canvas = Image.new("RGBA", (200, 128), rgba(GREY))
    rows = (
        ("toolbar_frame", "tab_normal", "tab_active", "screen_frame", "tooltip_frame",
         "toast_warning"),
        ("key_normal", "key_hover", "key_pressed", "key_disabled"),
        ("icon_up", "icon_down", "icon_zoom_in", "icon_zoom_out", "icon_cage", "icon_pc",
         "icon_help", "icon_warning"),
        ("cable_icon_straight", "cable_icon_crossover", "cable_icon_usb"),
        ("window_frame", "favicon", "cursor_arrow", "cursor_hand"),
    )
    y = 4
    for row in rows:
        x = 4
        for name in row:
            canvas.alpha_composite(chosen(name, art[name]), (x, y))
            x += art[name].width + 5
        y += max(art[n].height for n in row) + 5
    canvas.save(OUT / "preview_chrome_sheet.png")
    save_big(canvas, OUT / "preview" / "preview_chrome_sheet_x6.png")


def main():
    (OUT / "preview").mkdir(parents=True, exist_ok=True)
    art, spec = {}, {}
    for name, (build, insets) in NINE.items():
        art[name] = img = build()
        ui.check(name, img, insets)
        left, right, top, bottom = insets
        spec[name] = {
            "image": f"{name}.png",
            "size": {"w": img.width, "h": img.height},
            "insets": {"left": left, "right": right, "top": top, "bottom": bottom},
        }
    for name, img in singles().items():
        art[name] = img
        ui.check(name, img, (0, img.width - 1, 0, img.height - 1))  # palette and alpha only
    for name, img in art.items():
        img.save(OUT / f"{name}.png")
        save_big(img, OUT / "preview" / f"{name}_x6.png")
    (OUT / "nineslice_chrome.json").write_text(json.dumps(spec, indent=2) + "\n")
    sheet(art)
    mock(art)
    print(f"wrote {len(art)} images to {OUT}")


if __name__ == "__main__":
    main()
