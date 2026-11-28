#!/usr/bin/env python3
"""Hardware batch 3: rack frame, cable organizer, mini devices, desk patch panel,
PC port strip.

Run:  python3 docs/art/hardware/make_cage_desk.py
Writes only its own files into ./out/ and merges its ports into out/ports.json.
Mock-ups prefer a hand-edited ./final/<name>.png over ./out/<name>.png.
Never writes to ./final/ and never writes earlier batches' PNGs.
"""
from PIL import Image, ImageDraw

import make_hardware as hw
from make_hardware import HERE, OUT, PITCH, PORT_SIZE, c, sprite

DESK_BG = HERE.parent / "drafts" / "bg_pc_desk_v1.png"

SCREW = [
    ".oo.",
    "oWLo",
    "oLdo",
    ".oo.",
]

# --- USB port, 12x12: wide and low, so it differs from the square RJ45 by shape.
USB_EMPTY = [
    "............",
    "............",
    "oooooooooooo",
    "oLLLLLLLLLLo",
    "oLkkkkkkkkDo",
    "oLkbBBBBbkDo",
    "oLkbbbbbbkDo",
    "oLkkkkkkkkDo",
    "oDDDDDDDDDDo",
    "oooooooooooo",
    "............",
    "............",
]

# Selected: wide, square-cornered yellow frame (unlike the RJ45 octagon) with
# the same down arrow.
USB_SELECTED = [
    "............",
    "oooooooooooo",
    "oWWWYYYYYYyo",
    "oWooooooooyo",
    "oYokkWWkkoyo",
    "oYoWWWWWWoyo",
    "oYokWWWWkoyo",
    "oYokkWWkkoyo",
    "oYooooooooyo",
    "oyyyyyyyyyyo",
    "oooooooooooo",
    "............",
]

# Occupied: cream console-adapter plug with its light blue cord leaving downward.
USB_OCCUPIED = [
    "............",
    "............",
    "oooooooooooo",
    "oLLLLLLLLLLo",
    "oooooooooooo",
    "oWWWWWWWWWwo",
    "oWWWWWWWWWwo",
    "oWwwwwwwwwwo",
    "oooBBBBboooo",
    "ooooBBbooooo",
    "...oBBbo....",
    "...oBBbo....",
]


def box(d, x0, y0, x1, y1, fill, outline="o"):
    d.rectangle([x0, y0, x1, y1], fill=c(fill), outline=c(outline) if outline else None)


def canvas(w, h):
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def rail(d, x, h):
    """Black rack rail, 8 px wide, with square screw holes."""
    box(d, x, 0, x + 7, h - 1, "k")
    d.line([(x + 1, 1), (x + 1, h - 2)], fill=c("d"))
    for y in range(4, h - 5, 8):
        box(d, x + 2, y, x + 5, y + 3, "d", "o")
        d.point((x + 4, y + 2), fill=c("L"))


def rack_frame():
    img, d = canvas(320, 180)
    rail(d, 0, 180)
    rail(d, 312, 180)
    return img


def cable_organizer():
    img, d = canvas(304, 28)
    box(d, 0, 0, 303, 27, "k")
    for x in (0, 296):                     # mounting ears
        box(d, x, 0, x + 7, 27, "d")
        for y in (3, 21):
            img.alpha_composite(sprite(SCREW), (x + 2, y))
    # hinged lid
    box(d, 10, 6, 293, 21, "d")
    d.line([(11, 7), (292, 7)], fill=c("D"))
    d.line([(11, 17), (292, 17)], fill=c("k"))
    for x in range(30, 280, 60):           # hinges on the top edge
        box(d, x, 3, x + 13, 7, "D")
        d.line([(x + 4, 4), (x + 4, 6)], fill=c("o"))
        d.line([(x + 9, 4), (x + 9, 6)], fill=c("o"))
    for x in range(16, 290, 12):           # finger slots along the bottom
        box(d, x, 23, x + 5, 26, "d")
    box(d, 142, 18, 161, 20, "D")          # latch
    return img


def mini_router_2900():
    img, d = canvas(64, 12)
    box(d, 0, 0, 63, 11, "L")
    d.line([(1, 1), (62, 1)], fill=c("W"))
    d.line([(3, 5), (60, 5)], fill=c("o"))
    for x in (4, 18):
        box(d, x, 2, x + 11, 4, "D", None)
    for y in (7, 9):
        for x in range(5 + (y == 9), 29, 2):
            d.point((x, y), fill=c("o"))
    for x in (46, 49):
        box(d, x, 2, x + 1, 3, "R", None)
    box(d, 53, 2, 55, 3, "B", None)
    box(d, 34, 7, 45, 9, "W", None)
    box(d, 51, 7, 58, 9, "Y", None)
    return img


def mini_router_2800():
    img, d = canvas(64, 8)
    box(d, 0, 0, 63, 7, "d")
    for x in (1, 61):
        box(d, x, 1, x + 1, 6, "L", None)
    d.line([(3, 1), (60, 1)], fill=c("n"))
    d.line([(3, 6), (60, 6)], fill=c("n"))
    d.point((5, 4), fill=c("g"))
    for x in (9, 12):
        box(d, x, 3, x + 1, 4, "R", None)
    box(d, 16, 3, 18, 4, "B", None)
    for x in (22, 35, 48):
        box(d, x, 2, x + 11, 5, "D", None)
    box(d, 37, 3, 44, 4, "w", None)
    return img


def mini_switch():
    img, d = canvas(64, 10)
    box(d, 0, 0, 63, 9, "d")
    for x in (1, 61):
        box(d, x, 1, x + 1, 8, "L", None)
    d.line([(3, 1), (60, 1)], fill=c("t"))
    d.line([(3, 8), (60, 8)], fill=c("t"))
    for i in range(24):                    # 24 per row, 2 px apart
        for y in (3, 6):
            d.point((8 + i * 2, y), fill=c("r"))
            d.point((8 + i * 2, y - 1), fill=c("o"))
    return img


def mini_patch_panel():
    img, d = canvas(64, 8)
    box(d, 0, 0, 63, 7, "L")
    for x in (2, 61):
        d.point((x, 2), fill=c("o"))
        d.point((x, 5), fill=c("o"))
    box(d, 8, 2, 55, 2, "W", None)
    for i in range(24):
        box(d, 8 + i * 2, 4, 8 + i * 2, 5, "R", None)
    return img


def desk_patch_panel():
    img, d = canvas(304, 48)
    # blue bundle behind the panel, fanning down from the back window
    def cable(path, colour):
        d.line(path, fill=c("o"), width=4)
        d.line(path, fill=c(colour), width=2)

    for layer, (offset, colours) in enumerate(((9, ("n", "n", "n")), (3, ("b", "n", "b")))):
        for i in range(44):
            x = 12 + offset + i * 6
            if x > 274:
                break
            colour = "g" if layer and i == 43 - 1 else colours[i % 3]
            cable([(x + 18, 4), (x + 12, 8), (x + 4, 12), (x, 19)], colour)
    cable([(286, 4), (282, 9), (276, 13), (272, 19)], "g")
    # mini rack: side posts, top and bottom bars
    rail(d, 0, 48)
    rail(d, 296, 48)
    for y0, y1 in ((0, 6), (41, 47)):
        box(d, 0, y0, 303, y1, "k")
        d.line([(1, y0 + 1), (302, y0 + 1)], fill=c("d"))
    # metal panel across the posts
    box(d, 0, 17, 303, 39, "L")
    d.line([(1, 18), (302, 18)], fill=c("W"))
    d.line([(1, 38), (302, 38)], fill=c("D"))
    box(d, 7, 19, 296, 25, "W")
    for i in range(1, 24):
        d.line([(8 + i * PITCH, 21), (8 + i * PITCH, 23)], fill=c("w"))
    for x in (2, 298):
        for y in (21, 32):
            img.alpha_composite(sprite(SCREW), (x, y))
    ports = []
    jack = sprite(hw.JACK_EMPTY)
    for i in range(24):
        x, y = 8 + i * PITCH, 26
        img.alpha_composite(jack, (x, y))
        ports.append(port(i + 1, x, y))
    return img, ports


def port(pid, x, y, kind="ethernet"):
    half = PORT_SIZE // 2
    return {
        "id": pid,
        "kind": kind,
        "topLeft": {"x": x, "y": y},
        "center": {"x": x + half, "y": y + half},
    }


PLATE = "d"


def pc_port_strip(sprites):
    img, d = canvas(96, 32)
    box(d, 0, 0, 95, 31, PLATE)
    d.line([(1, 1), (94, 1)], fill=c("D"))
    d.line([(1, 30), (94, 30)], fill=c("o"))
    for x in (3, 89):
        for y in (3, 25):
            img.alpha_composite(sprite(SCREW), (x, y))
    ports = [port("NIC", 22, 15), port("USB", 62, 15, "usb")]
    for p in ports:
        x = p["topLeft"]["x"]
        box(d, x - 8, 4, x + 19, 11, "W")          # blank label area
        d.line([(x - 7, 10), (x + 18, 10)], fill=c("w"))
    for p in ports:
        key = "nic" if p["id"] == "NIC" else "usb"
        img.alpha_composite(sprites[key]["empty"], (p["topLeft"]["x"], p["topLeft"]["y"]))
    return img, ports


def source(name):
    """The user's edited PNG if there is one, else the generated one."""
    edited = HERE / "final" / f"{name}.png"
    path = edited if edited.exists() else OUT / f"{name}.png"
    if edited.exists():
        print("mock uses final/", edited.name)
    return Image.open(path).convert("RGBA")


def with_states(img, ports, states, surround):
    """Copy of img with the given port ids redrawn in another state."""
    shown = img.copy()
    for p in ports:
        if p["id"] in states:
            x, y = p["topLeft"]["x"], p["topLeft"]["y"]
            ImageDraw.Draw(shown).rectangle(
                [x, y, x + PORT_SIZE - 1, y + PORT_SIZE - 1], fill=c(surround))
            shown.alpha_composite(states[p["id"]], (x, y))
    return shown


def main():
    (OUT / "preview").mkdir(parents=True, exist_ok=True)
    sprites = {
        "nic": {
            "empty": sprite(hw.JACK_EMPTY),
            "selected": sprite(hw.JACK_SELECTED),
            "occupied": sprite(hw.JACK_OCCUPIED),
        },
        "usb": {
            "empty": sprite(USB_EMPTY),
            "selected": sprite(USB_SELECTED),
            "occupied": sprite(USB_OCCUPIED),
        },
    }
    for kind, states in sprites.items():
        for state, img in states.items():
            assert img.size == (PORT_SIZE, PORT_SIZE), (kind, state)
            hw.save(f"pc_{kind}_{state}", img)
    for cable, img in hw.occupied_variants().items():
        hw.save(f"pc_nic_occupied_{cable}", img)
    desk, desk_ports = desk_patch_panel()
    strip, strip_ports = pc_port_strip(sprites)
    for name, img in {
        "rack_frame": rack_frame(),
        "cable_organizer": cable_organizer(),
        "router_2900_mini": mini_router_2900(),
        "router_2800_mini": mini_router_2800(),
        "switch_mini": mini_switch(),
        "patch_panel_mini": mini_patch_panel(),
        "patch_panel_desk": desk,
        "pc_port_strip": strip,
    }.items():
        hw.save(name, img)

    strip_entry = hw.asset_entry("pc_port_strip.png", strip.size, strip_ports)
    strip_entry["pitch"] = None
    strip_entry["states"] = {
        p["id"]: {s: f"pc_{p['id'].lower()}_{s}.png" for s in ("empty", "selected", "occupied")}
        for p in strip_ports
    }
    hw.update_ports_json({
        "patch_panel_desk": hw.asset_entry("patch_panel_desk.png", desk.size, desk_ports),
        "pc_port_strip": strip_entry,
    })

    # rack mock-up: five items stacked inside the frame
    rack = Image.new("RGBA", (320, 180), c("o"))
    for name, y in (("patch_panel_cage", 2), ("cable_organizer", 35), ("switch_24", 64),
                    ("router_2900", 105), ("router_2800", 152)):
        rack.alpha_composite(source(name), (8, y))
    rack.alpha_composite(source("rack_frame"), (0, 0))
    hw.save("preview_rack_320x180", rack)

    # desk mock-up over the PixelLab background (not palette-checked: draft art)
    mock = Image.open(DESK_BG).convert("RGBA")
    mock.alpha_composite(with_states(
        source("patch_panel_desk"), desk_ports,
        {3: sprites["nic"]["occupied"], 9: sprites["nic"]["selected"]}, "L"), (8, 130))
    mock.alpha_composite(with_states(
        source("pc_port_strip"), strip_ports,
        {"NIC": sprites["nic"]["occupied"], "USB": sprites["usb"]["selected"]}, PLATE), (200, 82))
    mock.save(OUT / "preview_desk_320x180.png")
    mock.resize((1920, 1080), Image.NEAREST).save(OUT / "preview" / "preview_desk_320x180_x6.png")

    # state and mini sheet for review
    sheet = Image.new("RGBA", (320, 72), c("D"))
    for row, kind in enumerate(("nic", "usb")):
        for col, state in enumerate(("empty", "selected", "occupied")):
            sheet.alpha_composite(source(f"pc_{kind}_{state}"), (8 + col * 18, 8 + row * 18))
    sheet.alpha_composite(source("pc_port_strip"), (66, 6))
    for i, name in enumerate(("router_2900_mini", "router_2800_mini",
                              "switch_mini", "patch_panel_mini")):
        sheet.alpha_composite(source(name), (172 + (i % 2) * 72, 10 + (i // 2) * 20))
    hw.save("preview_ports_minis", sheet)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
