#!/usr/bin/env python3
"""Screen asset batch B: icons, topology icons, inventory slots, ping packets.

Run:  python3 docs/art/ui/make_icons.py
Writes only its own files into ./out/ (never the batch A PNGs). Mock-ups prefer
./final/<name>.png. Never writes to ./final/.
"""
from PIL import Image, ImageChops, ImageDraw

import make_ui as ui
from make_ui import (BLUE, BUTTER, BUTTER_D, CREAM, CREAM2, FINAL, GREY, GREY2, GREY3,
                     MINT, MINT_D, MINT_M, OUT, PALETTE, PINK, PLUM, PLUM2, SKY, TAN,
                     TOMATO, TOMATO_D, TOMATO_L, frame, new, rgba, shape)

HARDWARE_OUT = ui.HERE.parent / "hardware" / "out"


def outline(img):
    """1 px plum outline on every transparent pixel touching the art."""
    solid = {(x, y) for y in range(img.height) for x in range(img.width)
             if img.getpixel((x, y))[3]}
    for x, y in solid:
        for p in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if p not in solid and 0 <= p[0] < img.width and 0 <= p[1] < img.height:
                img.putpixel(p, rgba(PLUM))
    return img


def blob(img, draw, face, light=None, dark=None):
    """Draw one shape in `face`, light its top edge and shade its bottom edge."""
    mask = Image.new("1", img.size, 0)
    draw(ImageDraw.Draw(mask))
    pixels = {(x, y) for y in range(img.height) for x in range(img.width)
              if mask.getpixel((x, y))}
    for x, y in pixels:
        colour = face
        if light and (x, y - 1) not in pixels:
            colour = light
        elif dark and (x, y + 1) not in pixels:
            colour = dark
        img.putpixel((x, y), rgba(colour))


def pixels(img, colour, *points):
    for p in points:
        img.putpixel(p, rgba(colour))


def rect(img, x0, y0, x1, y1, colour):
    ImageDraw.Draw(img).rectangle([x0, y0, x1, y1], fill=rgba(colour))


# ------------------------------------------------------------------ 16x16 icons
def check():
    img = new(16, 16)
    blob(img, lambda d: d.polygon(
        [(1, 8), (4, 5), (6, 8), (12, 2), (14, 5), (6, 13)], fill=1),
        MINT_M, MINT, MINT_D)
    return outline(img)


def cross():
    img = new(16, 16)
    blob(img, lambda d: d.polygon(
        [(1, 4), (4, 1), (7, 4), (8, 4), (11, 1), (14, 4), (11, 7), (11, 8),
         (14, 11), (11, 14), (8, 11), (7, 11), (4, 14), (1, 11), (4, 8), (4, 7)], fill=1),
        TOMATO, TOMATO_L, TOMATO_D)
    return outline(img)


def lock():
    img = new(16, 16)
    blob(img, lambda d: (d.rectangle([4, 3, 5, 8], fill=1), d.rectangle([10, 3, 11, 8], fill=1),
                         d.rectangle([5, 2, 10, 3], fill=1), d.rectangle([6, 1, 9, 2], fill=1)),
         GREY, CREAM, GREY2)
    outline(img)
    blob(img, lambda d: d.rounded_rectangle([2, 7, 13, 14], radius=2, fill=1),
         BUTTER, CREAM, BUTTER_D)
    outline(img)
    rect(img, 7, 9, 8, 10, PLUM)
    rect(img, 7, 11, 8, 12, PLUM2)
    return img


ARROW_RIGHT = [(2, 5), (8, 5), (8, 2), (14, 7), (14, 8), (8, 13), (8, 10), (2, 10)]


def arrow_next():
    img = new(16, 16)
    blob(img, lambda d: d.polygon(ARROW_RIGHT, fill=1), BUTTER, CREAM, BUTTER_D)
    return outline(img)


def arrow_back():
    img = new(16, 16)
    blob(img, lambda d: d.polygon([(15 - x, y) for x, y in ARROW_RIGHT], fill=1),
         BUTTER, CREAM, BUTTER_D)
    return outline(img)


def close():
    img = new(16, 16)
    blob(img, lambda d: d.ellipse([1, 1, 14, 14], fill=1), TOMATO, TOMATO_L, TOMATO_D)
    outline(img)
    for i in range(6):
        for x in (5 + i, 10 - i):
            pixels(img, CREAM, (x, 5 + i))
    return img


def route_passed():
    """Round badge with a check."""
    img = new(16, 16)
    blob(img, lambda d: d.ellipse([1, 1, 14, 14], fill=1), MINT, CREAM, MINT_M)
    outline(img)
    for x, y in ((4, 8), (5, 9), (6, 10), (7, 9), (8, 8), (9, 7), (10, 6), (11, 5)):
        pixels(img, MINT_D, (x, y), (x, y - 1))
    return img


def route_failed():
    """Diamond badge with an exclamation mark."""
    img = new(16, 16)
    blob(img, lambda d: d.polygon(
        [(7, 1), (8, 1), (14, 7), (14, 8), (8, 14), (7, 14), (1, 8), (1, 7)], fill=1),
        TOMATO, TOMATO_L, TOMATO_D)
    outline(img)
    rect(img, 7, 4, 8, 9, CREAM)
    rect(img, 7, 11, 8, 12, CREAM)
    return img


# --------------------------------------------------------- topology icons 32x24
def topo_pc():
    img = new(32, 24)
    blob(img, lambda d: (d.rectangle([14, 15, 17, 19], fill=1),
                         d.rounded_rectangle([9, 19, 22, 22], radius=1, fill=1)),
         GREY, CREAM, GREY2)
    blob(img, lambda d: d.rounded_rectangle([4, 1, 27, 16], radius=2, fill=1),
         GREY, CREAM, GREY2)
    outline(img)
    rect(img, 6, 3, 25, 14, PLUM)
    rect(img, 7, 4, 24, 13, BLUE)
    for i in range(5):
        pixels(img, SKY, (9 + i, 9 - i), (10 + i, 9 - i))
    return img


def topo_switch():
    """Flat box with two opposing arrows."""
    img = new(32, 24)
    blob(img, lambda d: d.polygon([(5, 3), (26, 3), (30, 8), (1, 8)], fill=1),
         MINT, CREAM)
    blob(img, lambda d: d.rectangle([1, 9, 30, 21], fill=1), MINT_D, MINT_M, PLUM2)
    outline(img)
    rect(img, 1, 8, 30, 8, PLUM)
    for y, x0, x1, tip, step in ((12, 6, 22, 25, -1), (18, 9, 25, 6, 1)):
        rect(img, x0, y, x1, y + 1, CREAM)
        for i in range(3):                 # tip column is 2 px, base 6 px
            x = tip + step * i
            rect(img, x, y - i, x, y + 1 + i, CREAM)
    return img


def topo_router():
    """Round puck with four arrows on top."""
    img = new(32, 24)
    blob(img, lambda d: (d.ellipse([1, 9, 30, 22], fill=1), d.rectangle([1, 8, 30, 15], fill=1)),
         BLUE, None, ui.PLUM2)
    outline(img)
    top = new(32, 24)
    blob(top, lambda d: d.ellipse([1, 1, 30, 15], fill=1), SKY, CREAM)
    outline(top)
    img.alpha_composite(top)
    # two arrows pointing in (left/right), two pointing out (up/down)
    rect(img, 5, 8, 12, 8, PLUM)
    rect(img, 19, 8, 26, 8, PLUM)
    for x, s in ((12, -1), (19, 1)):
        pixels(img, PLUM, (x + s, 7), (x + s, 9), (x + 2 * s, 6), (x + 2 * s, 10))
    up = ((2, 15, 16), (3, 14, 17), (4, 13, 18), (5, 15, 16), (6, 15, 16))
    for y, left, right in up:
        rect(img, left, y, right, y, PLUM)
        rect(img, left, 16 - y, right, 16 - y, PLUM)      # mirrored: down arrow
    return img


# ------------------------------------------------------------ inventory 32x32
def slot(state):
    img = new(32, 32)
    if state == "normal":
        area = shape(0, 0, 31, 31, ui.ROUND4)
        frame(img, area, [PLUM, TAN, CREAM2, TAN], CREAM)
    elif state == "selected":
        area = shape(0, 0, 31, 31, ui.ROUND4)
        frame(img, area, [PLUM, BUTTER, BUTTER, BUTTER_D, PLUM], CREAM)
        # tomato corner brackets break the silhouette of the ring
        for x, y, sx, sy in ((0, 0, 1, 1), (31, 0, -1, 1), (0, 31, 1, -1), (31, 31, -1, -1)):
            for long, short, colour in [(i, j, PLUM if j in (0, 4) or i == 10 else TOMATO)
                                        for i in range(11) for j in range(5)]:
                pixels(img, colour, (x + sx * long, y + sy * short),
                       (x + sx * short, y + sy * long))
            for i in range(1, 10):
                for j in range(1, 4):
                    pixels(img, TOMATO, (x + sx * i, y + sy * j), (x + sx * j, y + sy * i))
    else:  # empty: dashed outline, no raised frame
        area = shape(1, 1, 30, 30, ui.ROUND4)
        inside = ui.erode(area)
        ui.paint(img, inside, CREAM2)
        ui.paint(img, {(x, y) for x, y in area - inside if (x + y) % 6 < 3}, PLUM)
        rect(img, 12, 15, 19, 16, TAN)
        rect(img, 15, 12, 16, 19, TAN)
    return img


# --------------------------------------------------------- ping packets 12x12
BOB = (0, -1, 0, 1)


def packet_request(i):
    """Pointed butter arrowhead flying right, speed lines behind."""
    img = new(12, 12)
    y = BOB[i]
    blob(img, lambda d: d.polygon([(5, 2 + y), (6, 2 + y), (10, 5 + y), (10, 6 + y),
                                   (6, 9 + y), (5, 9 + y)], fill=1),
         BUTTER, CREAM, BUTTER_D)
    outline(img)
    for row, phase in ((4, 0), (7, 2)):
        x = 3 - (i + phase) % 4
        pixels(img, BUTTER_D, *[(px, row + y) for px in (x, x + 1) if 0 <= px <= 3])
    return img


def packet_reply(i):
    """Round mint bubble with a ring hole, flying left."""
    img = new(12, 12)
    y = -BOB[i]
    blob(img, lambda d: d.ellipse([1, 2 + y, 8, 9 + y], fill=1), MINT, CREAM, MINT_M)
    outline(img)
    rect(img, 4, 5 + y, 5, 6 + y, MINT_D)
    for row, phase in ((4, 0), (7, 2)):
        x = 9 + (i + phase) % 4
        pixels(img, MINT_M, *[(px, row + y) for px in (x, x - 1) if 10 <= px <= 11])
    return img


def build():
    art = {
        "icon_check": check(), "icon_cross": cross(), "icon_lock": lock(),
        "arrow_next": arrow_next(), "arrow_back": arrow_back(), "icon_close": close(),
        "route_passed": route_passed(), "route_failed": route_failed(),
        "topology_pc": topo_pc(), "topology_switch": topo_switch(),
        "topology_router": topo_router(),
    }
    for state in ("normal", "selected", "empty"):
        art[f"slot_{state}"] = slot(state)
    for kind, make in (("request", packet_request), ("reply", packet_reply)):
        sheet = new(48, 12)
        for i in range(4):
            art[f"ping_{kind}_{i + 1}"] = make(i)
            sheet.alpha_composite(art[f"ping_{kind}_{i + 1}"], (i * 12, 0))
        art[f"ping_{kind}_sheet"] = sheet
    return art


def check_art(name, img):
    for _, (r, g, b, a) in img.getcolors(img.width * img.height):
        assert a in (0, 255), f"{name}: partial alpha"
        assert a == 0 or f"{r:02x}{g:02x}{b:02x}" in PALETTE, f"{name}: off-palette"


def source(name, folder=OUT):
    edited = FINAL / f"{name}.png"
    if folder == OUT and edited.exists():
        print("mock uses final/", edited.name)
        return Image.open(edited).convert("RGBA")
    return Image.open(folder / f"{name}.png").convert("RGBA")


def upscale(img, name):
    img.resize((img.width * 6, img.height * 6), Image.NEAREST).save(
        OUT / "preview" / f"{name}_x6.png")


def mock():
    canvas = Image.new("RGBA", (320, 180), rgba(TAN))

    def put(name, x, y):
        canvas.alpha_composite(source(name), (x, y))

    panel = source("panel")
    canvas.alpha_composite(ui.nine(panel, (8, 8, 8, 8), 308, 172), (6, 4))
    put("icon_close", 292, 14)
    # topology: PC - switch - router - router
    nodes = (("topology_pc", 22), ("topology_switch", 98),
             ("topology_router", 178), ("topology_router", 256))
    draw = ImageDraw.Draw(canvas)
    draw.rectangle([38, 49, 272, 51], fill=rgba(PLUM2))
    for name, x in nodes:
        put(name, x, 38)
    put("ping_request_1", 62, 44)
    put("ping_request_3", 80, 44)
    put("ping_reply_2", 144, 44)
    put("ping_reply_4", 222, 44)
    put("route_passed", 68, 22)
    put("route_passed", 146, 22)
    put("route_failed", 224, 22)
    # inventory
    hardware = [source(f"rj45_hanging_{part}", HARDWARE_OUT) for part in ("body", "boot")]
    for i, state in enumerate(("normal", "selected", "normal", "normal", "empty", "empty")):
        x = 47 + i * 38
        put(f"slot_{state}", x, 76)
        if state != "empty":
            tint = Image.new("RGBA", (12, 20), rgba((BLUE, TOMATO_L, MINT_M, BUTTER)[i]))
            canvas.alpha_composite(hardware[0], (x + 10, 82))
            canvas.alpha_composite(ImageChops.multiply(hardware[1], tint), (x + 10, 82))
    put("icon_lock", 175, 90)
    # status icons and navigation
    put("icon_check", 130, 124)
    put("icon_cross", 174, 124)
    put("arrow_back", 22, 150)
    put("arrow_next", 282, 150)
    canvas.save(OUT / "mock_icons_320x180.png")
    canvas.resize((1920, 1080), Image.NEAREST).save(
        OUT / "preview" / "mock_icons_320x180_x6.png")


def main():
    (OUT / "preview").mkdir(parents=True, exist_ok=True)
    art = build()
    for name, img in art.items():
        check_art(name, img)
        img.save(OUT / f"{name}.png")
        upscale(img, name)
    rows = (
        ("icon_check", "icon_cross", "icon_lock", "icon_close", "arrow_back", "arrow_next",
         "route_passed", "route_failed"),
        ("topology_pc", "topology_switch", "topology_router"),
        ("slot_normal", "slot_selected", "slot_empty"),
        ("ping_request_sheet", "ping_reply_sheet"),
    )
    sheet = Image.new("RGBA", (168, 112), rgba(GREY))
    y = 4
    for row in rows:
        x = 4
        for name in row:
            sheet.alpha_composite(art[name], (x, y))
            x += art[name].width + 4
        y += art[row[0]].height + 6
    sheet.save(OUT / "preview_icons_sheet.png")
    upscale(sheet, "preview_icons_sheet")
    frames = Image.new("RGBA", (112, 36), rgba(GREY))
    for row, kind in enumerate(("request", "reply")):
        for i in range(4):
            frames.alpha_composite(art[f"ping_{kind}_{i + 1}"], (6 + i * 26, 4 + row * 17))
    frames.resize((896, 288), Image.NEAREST).save(OUT / "preview" / "ping_frames_x8.png")
    mock()
    print("wrote", OUT)


if __name__ == "__main__":
    main()
