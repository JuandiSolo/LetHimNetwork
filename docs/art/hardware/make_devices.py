#!/usr/bin/env python3
"""Hardware batch 2: router 2900, router 2800 and the switch.

Run:  python3 docs/art/hardware/make_devices.py [--switch-ports 48]
Writes only its own files into ./out/ and merges its ports into out/ports.json.
It never writes batch 1 PNGs and never touches ./final/.
"""
import argparse

from PIL import Image, ImageDraw

import make_hardware as hw
from make_hardware import OUT, PITCH, PORT_SIZE, c, sprite

W = 304
EAR = 8

# Console bezel, 16x16: light blue, clipped corners. The jack sits at (+2, +2),
# so the console differs from network ports by outline shape as well as colour.
CONSOLE_BEZEL = [
    "....oooooooo....",
    "...oBBBBBBBBo...",
    "..oBBBBBBBBBBo..",
    ".oBBBBBBBBBBBbo.",
    "oBBBBBBBBBBBBBbo",
    "oBBBBBBBBBBBBBbo",
    "oBBBBBBBBBBBBBbo",
    "oBBBBBBBBBBBBBbo",
    "oBBBBBBBBBBBBBbo",
    "oBBBBBBBBBBBBBbo",
    "oBBBBBBBBBBBBBbo",
    "oBBBBBBBBBBBBBbo",
    ".oBBBBBBBBBBBbo.",
    "..obbbbbbbbbbo..",
    "...obbbbbbbbo...",
    "....oooooooo....",
]

SCREW = [
    ".oo.",
    "oWLo",
    "oLdo",
    ".oo.",
]

THUMBSCREW = [
    ".oooo.",
    "oWWLDo",
    "oWoodo",
    "oLoodo",
    "oDdddo",
    ".oooo.",
]


def port(pid, x, y, kind="ethernet"):
    half = PORT_SIZE // 2
    return {
        "id": pid,
        "kind": kind,
        "topLeft": {"x": x, "y": y},
        "center": {"x": x + half, "y": y + half},
    }


def box(d, x0, y0, x1, y1, fill, outline="o"):
    d.rectangle([x0, y0, x1, y1], fill=c(fill), outline=c(outline) if outline else None)


def chassis(h, body, light, shade):
    """Outlined body with bevel and a silver rack ear with screws at each end."""
    img = Image.new("RGBA", (W, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    box(d, 0, 0, W - 1, h - 1, body)
    d.line([(1, 1), (W - 2, 1)], fill=c(light))
    d.line([(1, h - 2), (W - 2, h - 2)], fill=c(shade))
    for x in (0, W - EAR):
        box(d, x, 0, x + EAR - 1, h - 1, "L")
        d.line([(x + 1, 1), (x + 1, h - 2)], fill=c("W"))
        for y in (3, h - 7):
            img.alpha_composite(sprite(SCREW), (x + 2, y))
    return img, d


def vents(d, x0, y0, x1, y1, step=4):
    """Staggered grid of 2x2 holes."""
    for row, y in enumerate(range(y0, y1 - 1, step)):
        for x in range(x0 + (row % 2) * (step // 2), x1 - 1, step):
            d.rectangle([x, y, x + 1, y + 1], fill=c("o"))
            d.point((x + 1, y + 1), fill=c("d"))


def place_ports(img, jack, ports_list):
    for p in ports_list:
        x, y = p["topLeft"]["x"], p["topLeft"]["y"]
        if p["kind"] == "console":
            img.alpha_composite(sprite(CONSOLE_BEZEL), (x - 2, y - 2))
        img.alpha_composite(jack, (x, y))


def router_2900(jack):
    img, d = chassis(48, "L", "W", "D")
    ports_list = [
        port("G0/0", 232, 8),
        port("G0/1", 244, 8),
        port("Console", 266, 8, "console"),
    ]
    # divider between the two stacked sections
    d.line([(EAR, 23), (W - EAR - 1, 23)], fill=c("o"))
    d.line([(EAR, 24), (W - EAR - 1, 24)], fill=c("W"))
    # upper section: two module faceplates, left of the ports
    for x0 in (12, 112):
        box(d, x0, 4, x0 + 94, 19, "L", "D")
        vents(d, x0 + 12, 7, x0 + 52, 14, 4)
        box(d, x0 + 12, 15, x0 + 52, 17, "w", "D")  # blank label strip
        for x in (x0 + 2, x0 + 86):
            img.alpha_composite(sprite(THUMBSCREW), (x, 8))
    # blank label strips above the port group
    box(d, 232, 3, 255, 6, "W")
    box(d, 264, 2, 279, 4, "W")
    # decorative slots right of the console (not interactive)
    for y in (6, 13):
        box(d, 284, y, 292, y + 4, "d")
    # lower section: perforated grille, handles, blank label, yellow sticker
    box(d, 12, 27, 140, 44, "L", "D")
    vents(d, 15, 29, 138, 43, 4)
    for x in (146, 232):
        d.ellipse([x, 29, x + 13, 42], fill=c("D"), outline=c("o"))
        d.ellipse([x + 3, 32, x + 10, 39], fill=c("L"), outline=c("d"))
    img.alpha_composite(sprite(THUMBSCREW), (160, 33))
    box(d, 168, 31, 224, 41, "W")
    d.line([(169, 40), (223, 40)], fill=c("w"))
    box(d, 254, 28, 286, 43, "Y")
    d.line([(255, 42), (285, 42)], fill=c("y"))
    d.polygon([(260, 32), (257, 38), (263, 38)], fill=c("o"))  # warning mark
    for y in (31, 35, 39):
        d.line([(267, y), (282, y)], fill=c("y"))
    place_ports(img, jack, ports_list)
    return img, ports_list


def router_2800(jack):
    img, d = chassis(28, "d", "D", "o")
    ports_list = [
        port("F0/0", 40, 10),
        port("F0/1", 52, 10),
        port("Console", 74, 10, "console"),
    ]
    # blue trim lines along the thin chassis
    d.line([(EAR, 2), (W - EAR - 1, 2)], fill=c("n"))
    d.line([(EAR, 25), (W - EAR - 1, 25)], fill=c("n"))
    box(d, 12, 5, 30, 10, "L")          # blank badge
    for x in (14, 22):                  # status dots (decorative)
        box(d, x, 16, x + 3, 19, "g")
    box(d, 40, 4, 63, 7, "W")           # blank label strips
    box(d, 72, 3, 87, 5, "W")
    # module bays
    for x0, x1 in ((96, 160), (164, 228), (232, 292)):
        box(d, x0, 5, x1, 22, "D")
        d.line([(x0 + 1, 6), (x1 - 1, 6)], fill=c("L"))
        for x in (x0 + 2, x1 - 7):
            img.alpha_composite(sprite(THUMBSCREW), (x, 11))
    for x in (112, 136):
        box(d, x, 11, x + 16, 16, "d")
        d.line([(x + 3, 13), (x + 13, 13)], fill=c("n"))
    box(d, 172, 9, 220, 19, "w")        # blank tape label
    vents(d, 244, 9, 280, 20, 4)
    place_ports(img, jack, ports_list)
    return img, ports_list


def switch(jack, count):
    img, d = chassis(40, "d", "D", "o")
    columns = count // 2
    x0 = W - EAR - columns * PITCH       # right-aligned; 48 ports fill the face
    rows_y = (6, 22)
    # odd ids on the top row, even ids below, left to right
    ports_list = [
        port(f"Eth{n}", x0 + ((n - 1) // 2) * PITCH, rows_y[(n - 1) % 2])
        for n in range(1, count + 1)
    ]
    d.line([(EAR, 3), (W - EAR - 1, 3)], fill=c("t"))
    d.line([(EAR, 19), (W - EAR - 1, 19)], fill=c("D"))
    d.line([(EAR, 35), (W - EAR - 1, 35)], fill=c("t"))
    # a blank label only if there is clear room left of the jacks
    if x0 - EAR >= 40:
        box(d, EAR + 4, 14, x0 - 6, 25, "W")
        d.line([(EAR + 5, 24), (x0 - 7, 24)], fill=c("w"))
    place_ports(img, jack, ports_list)
    return img, ports_list


def switch_port_count(text):
    n = int(text)
    if n % 2 or not 2 <= n <= 48:
        raise argparse.ArgumentTypeError("must be an even number from 2 to 48")
    return n


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--switch-ports", type=switch_port_count, default=48)
    count = args.parse_args().switch_ports
    (OUT / "preview").mkdir(parents=True, exist_ok=True)
    jack = sprite(hw.JACK_EMPTY)
    switch_name = f"switch_{count}"
    devices = {
        "router_2900": router_2900(jack),
        "router_2800": router_2800(jack),
        "switch": switch(jack, count),
    }
    entries = {}
    for key, (img, ports_list) in devices.items():
        name = switch_name if key == "switch" else key
        for p in ports_list:
            x, y = p["topLeft"]["x"], p["topLeft"]["y"]
            assert EAR <= x and x + PORT_SIZE <= W - EAR and 0 <= y <= img.height - PORT_SIZE
        hw.save(name, img)
        entries[key] = hw.asset_entry(f"{name}.png", img.size, ports_list)
    # keep the batch 1 panel listed even if ports.json is still in its old shape
    entries["patch_panel_cage"] = hw.asset_entry(
        "patch_panel_cage.png", (hw.PANEL_W, hw.PANEL_H), hw.ports())
    hw.update_ports_json(entries)

    # assembled mock-up
    canvas = Image.new("RGBA", (320, 180), c("o"))
    d = ImageDraw.Draw(canvas)
    for x in (0, 312):                   # rack posts
        box(d, x, 0, x + 7, 179, "d")
        for y in range(6, 180, 12):
            box(d, x + 3, y, x + 4, y + 1, "k", None)
    states = {
        "router_2900": {"G0/0": "occupied", "Console": "selected"},
        "router_2800": {"F0/1": "occupied", "Console": "occupied"},
        "switch": {"Eth1": "occupied", "Eth4": "occupied", "Eth9": "selected"},
    }
    jacks = {"selected": sprite(hw.JACK_SELECTED), "occupied": sprite(hw.JACK_OCCUPIED)}
    for key, oy in (("router_2900", 18), ("router_2800", 78), ("switch", 118)):
        img, ports_list = devices[key]
        shown = img.copy()
        for p in ports_list:
            state = states[key].get(p["id"])
            if state:
                x, y = p["topLeft"]["x"], p["topLeft"]["y"]
                # clear the empty jack back to its surround before drawing the state
                around = "B" if p["kind"] == "console" else ("L" if key == "router_2900" else "d")
                ImageDraw.Draw(shown).rectangle(
                    [x, y, x + PORT_SIZE - 1, y + PORT_SIZE - 1], fill=c(around))
                shown.alpha_composite(jacks[state], (x, y))
        canvas.alpha_composite(shown, (8, oy))
    hw.save("preview_devices_320x180", canvas)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
