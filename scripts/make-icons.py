"""Draws the toolbar icons (a shield with a redaction bar). Run once; the PNGs are committed."""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

NAVY = (20, 33, 61, 255)
AMBER = (252, 163, 17, 255)
WHITE = (255, 255, 255, 255)


def draw(size: int) -> Image.Image:
    s = 8  # draw large, then shrink for smooth edges
    big = size * s
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    u = big / 100
    shield = [
        (50 * u, 6 * u), (88 * u, 20 * u), (88 * u, 52 * u),
        (78 * u, 74 * u), (50 * u, 94 * u),
        (22 * u, 74 * u), (12 * u, 52 * u), (12 * u, 20 * u),
    ]
    d.polygon(shield, fill=NAVY)
    # three "text" lines, the middle one blacked out in amber
    d.rounded_rectangle((28 * u, 30 * u, 72 * u, 38 * u), radius=3 * u, fill=WHITE)
    d.rounded_rectangle((28 * u, 46 * u, 72 * u, 56 * u), radius=3 * u, fill=AMBER)
    d.rounded_rectangle((28 * u, 64 * u, 58 * u, 72 * u), radius=3 * u, fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


for px in (16, 48, 128):
    draw(px).save(OUT / f"icon{px}.png")
    print("wrote", OUT / f"icon{px}.png")
