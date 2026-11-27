#!/usr/bin/env python3
"""Hardware batch 4: RJ45 plug layers and T568A / T568B wire-order close-ups.

Run:  python3 docs/art/hardware/make_cables.py
Writes only its own files into ./out/. Mock-ups prefer ./final/<name>.png.
Never writes to ./final/ and never writes earlier batches' PNGs.
"""
from PIL import Image, ImageChops, ImageDraw

import make_hardware as hw
from make_hardware import HERE, OUT, c, rgba, sprite

# ------------------------------------------------------------ RJ45 plug, 12x20
# Each state is two aligned layers: "body" (clear plastic, never tinted) and
# "boot" (boot plus cable stub in a neutral cream/grey ramp; multiply-tint it).
# Light from top left: W highlight, L mid, D shade.

# Inserted in a jack: tip up, cable leaving downward.
PLUG_INSERTED_BODY = [
    "..oooooooo..",
    "..oWyWyWyo..",
    "..oWywywyo..",
    "..oWwwwwLo..",
    "..oWwoowLo..",
] + ["............"] * 15

PLUG_INSERTED_BOOT = ["............"] * 5 + [
    ".oooooooooo.",
    ".oWWLLLLLDo.",
    ".oWLLLLLLDo.",
    ".oooooooooo.",
    ".oWLLLLLLDo.",
    ".oooooooooo.",
    "..oWLLLLDo..",
    "..oWLLLLDo..",
    "...oWLLDo...",
    "...oWLLDo...",
    "...oWLLDo...",
    "...oWLLDo...",
    "...oWLLDo...",
    "...oWLLDo...",
    "...oWLLDo...",
]

# Loose end dangling: cable from above, contacts at the bottom tip.
PLUG_HANGING_BOOT = [
    "...oWLLDo...",
    "...oWLLDo...",
    "...oWLLDo...",
    "...oWLLDo...",
    "..oWLLLLDo..",
    ".oooooooooo.",
    ".oWLLLLLLDo.",
    ".oooooooooo.",
    ".oWWLLLLLDo.",
    ".oooooooooo.",
] + ["............"] * 10

PLUG_HANGING_BODY = ["............"] * 10 + [
    ".oWwwwwwwLo.",
    ".oWwoooowLo.",
    ".oWwoWLowLo.",
    ".oWwoWLowLo.",
    ".oWwwoowwLo.",
    ".oWwwwwwwLo.",
    ".oWywywywyo.",
    ".oWywywywyo.",
    ".oLywywywyo.",
    ".oooooooooo.",
]

# --------------------------------------------------- wire-order close-up, 64x96
# pin 1 is the leftmost wire; clip faces away, contacts face the viewer
T568A = ["white-green", "green", "white-orange", "blue",
         "white-blue", "orange", "white-brown", "brown"]
T568B = ["white-orange", "orange", "white-green", "blue",
         "white-blue", "green", "white-brown", "brown"]

# (light, base, dark) per wire colour; chosen for strong hue and value contrast
WIRE = {
    "green": ("a8e0b8", "5cb88a", "347a6a"),
    "blue": ("3f8fd6", "2c5599", "2c5599"),
    "orange": ("ffd964", "f2a93b", "b87333"),
    "brown": ("8c5a3c", "7d4a2a", "5a3d3a"),
}
WHITE, WHITE_SHADE = "fff8e7", "f2e3c9"

WIRE_X0, WIRE_PITCH, WIRE_W = 8, 6, 5
WIRE_TOP, WIRE_BOTTOM = 14, 70


def wire_pixel(name, dx, y):
    striped = name.startswith("white-")
    light, base, dark = WIRE[name.split("-")[-1]]
    if striped:
        # diagonal bands, 4 px colour / 4 px white
        if (y + dx) % 8 < 4:
            return base
        return WHITE_SHADE if dx == WIRE_W - 1 else WHITE
    return light if dx == 0 else dark if dx == WIRE_W - 1 else base


def box(d, x0, y0, x1, y1, fill, outline="o"):
    d.rectangle([x0, y0, x1, y1], fill=c(fill), outline=c(outline) if outline else None)


def wire_closeup(order):
    img = Image.new("RGBA", (64, 96), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # cable sheath
    box(d, 14, 78, 49, 95, "L")
    d.line([(15, 79), (15, 94)], fill=c("W"))
    d.line([(16, 79), (16, 94)], fill=c("W"))
    d.line([(46, 79), (46, 94)], fill=c("D"))
    d.rectangle([47, 79, 48, 94], fill=c("D"))
    # clear plug shell
    d.rounded_rectangle([2, 1, 61, 79], radius=4, fill=c("w"), outline=c("o"))
    d.line([(3, 5), (3, 75)], fill=c("W"))
    d.line([(4, 5), (4, 75)], fill=c("W"))
    d.rectangle([59, 5, 60, 75], fill=c("L"))
    # strain-relief bar clamping the sheath
    box(d, 7, 72, 56, 76, "L")
    d.line([(8, 73), (55, 73)], fill=c("W"))
    for i, name in enumerate(order):
        x = WIRE_X0 + i * WIRE_PITCH
        # gold contact above each wire
        box(d, x, 4, x + 4, 11, "Y")
        d.line([(x + 3, 5), (x + 3, 10)], fill=c("y"))
        d.line([(x + 1, 5), (x + 1, 7)], fill=c("W"))
        # wire with a plum separator on both sides
        box(d, x - 1, WIRE_TOP - 1, x + WIRE_W, WIRE_BOTTOM + 1, "o")
        for y in range(WIRE_TOP, WIRE_BOTTOM + 1):
            for dx in range(WIRE_W):
                img.putpixel((x + dx, y), rgba(wire_pixel(name, dx, y)))
    return img


def tint(img, hex_colour):
    """Multiply tint, as the game would do it (preview only)."""
    colour = Image.new("RGBA", img.size, rgba(hex_colour))
    return ImageChops.multiply(img, colour)


def source(name):
    edited = HERE / "final" / f"{name}.png"
    if edited.exists():
        print("mock uses final/", edited.name)
    return Image.open(edited if edited.exists() else OUT / f"{name}.png").convert("RGBA")


def main():
    (OUT / "preview").mkdir(parents=True, exist_ok=True)
    layers = {
        "rj45_inserted_body": sprite(PLUG_INSERTED_BODY),
        "rj45_inserted_boot": sprite(PLUG_INSERTED_BOOT),
        "rj45_hanging_body": sprite(PLUG_HANGING_BODY),
        "rj45_hanging_boot": sprite(PLUG_HANGING_BOOT),
    }
    for state in ("inserted", "hanging"):
        body = layers[f"rj45_{state}_body"]
        boot = layers[f"rj45_{state}_boot"]
        assert body.size == boot.size == (12, 20)
        overlap = ImageChops.multiply(body.getchannel("A"), boot.getchannel("A")).getbbox()
        assert not overlap, f"{state}: layers overlap"
    for name, img in layers.items():
        hw.save(name, img)
    hw.save("wires_t568a", wire_closeup(T568A))
    hw.save("wires_t568b", wire_closeup(T568B))

    # mock: close-ups, plugs in the cage panel, loose ends, tinted by "code"
    tints = ("3f8fd6", "f26b5b", "5cb88a", "ffd964")
    mock = Image.new("RGBA", (320, 180), c("d"))
    mock.alpha_composite(source("patch_panel_cage"), (8, 6))
    for port, colour in zip((3, 8, 14, 20), tints):
        x, y = 8 + 8 + (port - 1) * 12, 6 + 16
        mock.alpha_composite(source("rj45_inserted_body"), (x, y))
        mock.alpha_composite(tint(source("rj45_inserted_boot"), colour), (x, y))
        d = ImageDraw.Draw(mock)
        d.rectangle([x + 3, y + 20, x + 8, y + 31], fill=c("o"))
        d.rectangle([x + 4, y + 20, x + 7, y + 31], fill=rgba(colour))
    mock.alpha_composite(source("wires_t568a"), (60, 76))
    mock.alpha_composite(source("wires_t568b"), (148, 76))
    for i, colour in enumerate(tints):
        x, y = 232 + i * 20, 96 + (i % 2) * 14
        d = ImageDraw.Draw(mock)
        d.rectangle([x + 3, 54, x + 8, y], fill=c("o"))
        d.rectangle([x + 4, 54, x + 7, y], fill=rgba(colour))
        mock.alpha_composite(source("rj45_hanging_body"), (x, y))
        mock.alpha_composite(tint(source("rj45_hanging_boot"), colour), (x, y))
    mock.save(OUT / "preview_cables_320x180.png")
    mock.resize((1920, 1080), Image.NEAREST).save(
        OUT / "preview" / "preview_cables_320x180_x6.png")
    print("wrote", OUT)


if __name__ == "__main__":
    main()
