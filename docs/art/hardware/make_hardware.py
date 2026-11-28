#!/usr/bin/env python3
"""Hardware batch 1: RJ45 jack states, link lights, cage patch panel.

Run:  python3 docs/art/hardware/make_hardware.py
Writes only into ./out/ (regenerated on every run). Hand-edited art belongs in
./final/, which this script never touches.

Sprites are text maps: one character per pixel, colours listed in KEY.
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
PALETTE = {
    line.strip().lstrip("#").lower()
    for line in (HERE.parent / "palette.hex").read_text().split()
}

KEY = {
    ".": None,       # transparent
    "o": "3b2433",   # plum outline
    "k": "1f161d",   # jack opening
    "W": "fff8e7",   # cream white
    "w": "f2e3c9",   # cream shade
    "L": "b8b4bc",   # light metal
    "D": "7e7886",   # metal shadow
    "d": "4f4a5c",   # dark metal
    "P": "ffb3b8",   # pink (red highlight)
    "r": "f26b5b",   # red light
    "R": "c93f45",   # red mid
    "m": "8a2a3f",   # red dark
    "Y": "ffd964",   # yellow
    "y": "f2a93b",   # orange (gold pins)
    "G": "a8e0b8",   # green light
    "g": "5cb88a",   # green mid
    "t": "347a6a",   # green dark
    "B": "8ccff0",   # blue light
    "b": "3f8fd6",   # blue mid
    "n": "2c5599",   # blue dark
}

# --- RJ45 jack, 12x12. Columns 0 and 11 stay clear so neighbours at a 12 px
# pitch keep a 2 px gap of panel metal between them.
JACK_EMPTY = [
    ".oooooooooo.",
    ".orrrrrrrro.",
    ".oRRRRRRRRo.",
    ".oRooooooRo.",
    ".oRoykkyoRo.",
    ".oRokkkkoRo.",
    ".oRokkkkoRo.",
    ".oRookkooRo.",
    ".oRRoooomRo.",
    ".oRRRRRRRmo.",
    ".ommmmmmmmo.",
    ".oooooooooo.",
]

# Selected: different silhouette (full-width octagon ring) plus a down arrow.
JACK_SELECTED = [
    "..oooooooo..",
    ".oWWWYYYYYo.",
    "oWYooooooYyo",
    "oWokkWWkkoyo",
    "oWokkWWkkoyo",
    "oYoWWWWWWoyo",
    "oYokWWWWkoyo",
    "oYokkWWkkoyo",
    "oYokkkkkkoyo",
    "oYYooooooyyo",
    ".oyyyyyyyyo.",
    "..oooooooo..",
]

# Occupied: plug boot covers the opening, cable leaves through the bottom.
JACK_OCCUPIED = [
    ".oooooooooo.",
    ".orrrrrrrro.",
    ".oRooooooRo.",
    ".oRoWwwLoRo.",
    ".oooooooooo.",
    ".oBbbbbbbno.",
    ".oBbbbbbbno.",
    ".oobbbbbnoo.",
    ".oRoBbbnoRo.",
    ".omoBbbnomo.",
    ".oooBbbnooo.",
    "...oBbbno...",
]

# Plug boot per cable type, after the cable art: red straight, blue crossover,
# light blue console adapter. Maps the three boot shades of JACK_OCCUPIED.
PLUG_SHADES = {"straight": "PrR", "crossover": "Bbn", "usb": "WBb"}


def occupied_variants():
    return {
        kind: sprite([row.translate(str.maketrans("Bbn", shades)) for row in JACK_OCCUPIED])
        for kind, shades in PLUG_SHADES.items()
    }


LIGHT_OFF = [
    ".oo.",
    "oDdo",
    "oddo",
    ".oo.",
]
LIGHT_ON = [
    ".oo.",
    "oWGo",
    "oGgo",
    ".oo.",
]

PANEL_W, PANEL_H = 304, 32
PORTS, PITCH, PORT_SIZE = 24, 12, 12
PORT_X0, PORT_Y = 8, 16


def sprite(rows):
    w, h = len(rows[0]), len(rows)
    assert all(len(r) == w for r in rows), "ragged sprite map"
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if KEY[ch]:
                img.putpixel((x, y), rgba(KEY[ch]))
    return img


def rgba(hex_colour):
    return tuple(bytes.fromhex(hex_colour)) + (255,)


def c(key):
    return rgba(KEY[key])


def patch_panel(jack):
    img = Image.new("RGBA", (PANEL_W, PANEL_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    right, bottom = PANEL_W - 1, PANEL_H - 1
    # metal body: outline, top/left highlight, bottom/right shadow
    d.rectangle([0, 0, right, bottom], fill=c("L"), outline=c("o"))
    d.line([(1, 1), (right - 1, 1)], fill=c("W"))
    d.line([(1, 1), (1, bottom - 1)], fill=c("W"))
    d.line([(1, bottom - 1), (right - 1, bottom - 1)], fill=c("D"))
    d.line([(right - 1, 2), (right - 1, bottom - 1)], fill=c("D"))
    # blank label strip, one faint divider per port
    strip_right = PORT_X0 + PORTS * PITCH
    d.rectangle([PORT_X0 - 1, 4, strip_right, 12], fill=c("W"), outline=c("o"))
    d.line([(PORT_X0, 11), (strip_right - 1, 11)], fill=c("w"))
    for i in range(1, PORTS):
        x = PORT_X0 + i * PITCH
        d.line([(x, 6), (x, 10)], fill=c("w"))
    # recess line under the jacks
    d.line([(PORT_X0, PORT_Y + PORT_SIZE), (strip_right - 1, PORT_Y + PORT_SIZE)], fill=c("D"))
    # screws at both ends
    screw = sprite([
        ".oo.",
        "oWLo",
        "oLdo",
        ".oo.",
    ])
    for x in (2, PANEL_W - 6):
        for y in (6, 22):
            img.alpha_composite(screw, (x, y))
    for i in range(PORTS):
        img.alpha_composite(jack, (PORT_X0 + i * PITCH, PORT_Y))
    return img


def ports():
    half = PORT_SIZE // 2
    return [
        {
            "id": i + 1,
            "topLeft": {"x": PORT_X0 + i * PITCH, "y": PORT_Y},
            "center": {"x": PORT_X0 + i * PITCH + half, "y": PORT_Y + half},
        }
        for i in range(PORTS)
    ]


def asset_entry(image, size, ports_list):
    return {
        "image": image,
        "size": {"w": size[0], "h": size[1]},
        "portSize": {"w": PORT_SIZE, "h": PORT_SIZE},
        "pitch": PITCH,
        "ports": ports_list,
    }


def update_ports_json(entries):
    """Merge entries into out/ports.json under "assets", keeping other assets."""
    path = OUT / "ports.json"
    data = json.loads(path.read_text()) if path.exists() else {}
    assets = data.get("assets", {})
    assets.update(entries)
    path.write_text(json.dumps({"assets": assets}, indent=2) + "\n")


def check(name, img):
    for _, (r, g, b, a) in img.getcolors(img.width * img.height):
        assert a in (0, 255), f"{name}: partial alpha"
        assert a == 0 or f"{r:02x}{g:02x}{b:02x}" in PALETTE, f"{name}: off-palette {r},{g},{b}"


def save(name, img, preview=True):
    check(name, img)
    img.save(OUT / f"{name}.png")
    if preview:
        big = img.resize((img.width * 6, img.height * 6), Image.NEAREST)
        big.save(OUT / "preview" / f"{name}_x6.png")


def main():
    (OUT / "preview").mkdir(parents=True, exist_ok=True)
    jacks = {
        "empty": sprite(JACK_EMPTY),
        "selected": sprite(JACK_SELECTED),
        "occupied": sprite(JACK_OCCUPIED),
    }
    off, on = sprite(LIGHT_OFF), sprite(LIGHT_ON)
    for state, img in jacks.items():
        assert img.size == (PORT_SIZE, PORT_SIZE)
        save(f"jack_{state}", img)
    for kind, img in occupied_variants().items():
        save(f"jack_occupied_{kind}", img)
    assert off.size == on.size == (4, 4)
    save("light_off", off)
    save("light_on", on)
    panel = patch_panel(jacks["empty"])
    save("patch_panel_cage", panel)

    # assembled mock-up: port 5 selected, ports 2, 11 and 12 occupied
    canvas = Image.new("RGBA", (320, 180), c("d"))
    px, py = (320 - PANEL_W) // 2, 70
    canvas.alpha_composite(panel, (px, py))
    states = {5: "selected", 2: "occupied", 11: "occupied", 12: "occupied"}
    for p in ports():
        x, y = px + p["topLeft"]["x"], py + p["topLeft"]["y"]
        state = states.get(p["id"])
        if state:
            # repaint the cell so the empty jack does not show behind the new state
            canvas.paste(panel.crop((7, 13, 8, 14)).resize((PORT_SIZE, PORT_SIZE)), (x, y))
            canvas.alpha_composite(jacks[state], (x, y))
        canvas.alpha_composite(on if state == "occupied" else off, (x + 4, py + PANEL_H + 2))
    save("preview_assembled_320x180", canvas)

    update_ports_json({
        "patch_panel_cage": asset_entry("patch_panel_cage.png", (PANEL_W, PANEL_H), ports()),
    })
    print("wrote", OUT)


if __name__ == "__main__":
    main()
