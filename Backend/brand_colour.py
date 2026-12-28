"""Take a brand's card colour from the brand's own logo.

The brand rail draws each brand on a card filled with that brand's colour. The
colour is not typed in by anyone: it is read out of the logo file itself, so a
new brand gets its colour by being uploaded.

Two shapes of logo need two answers, and the file decides which applies:

* a flat mark - a wordmark or a symbol in one ink - has no colour of its own, only
  the ink. The card takes that ink and the mark is reversed out of it.
* a mark that already sits in a coloured shape - a disc, an oval - keeps its own
  artwork, because reversing it would throw the shape away.

Everything here returns plain values so the result can be stored on the record
and reused without opening the image again.
"""

from __future__ import annotations

from collections import Counter
from pathlib import Path
from typing import Optional

try:  # Pillow is only needed when a logo is actually read
    from PIL import Image
except Exception:  # pragma: no cover - the API still runs without it
    Image = None  # type: ignore

NEUTRAL = "#1B1B1B"
INK_DARK = "#16150F"
INK_LIGHT = "#FFFFFF"


def _mix_toward_white(hex_colour: str, ratio: float) -> str:
    value = hex_colour.lstrip("#")
    red, green, blue = (int(value[index:index + 2], 16) for index in (0, 2, 4))
    lift = lambda channel: round(channel + (255 - channel) * ratio)
    return "#%02X%02X%02X" % (lift(red), lift(green), lift(blue))


def readable_ink(hex_colour: str) -> str:
    """White on a dark card, near-black on a light one."""
    value = hex_colour.lstrip("#")
    try:
        channels = [int(value[index:index + 2], 16) / 255 for index in (0, 2, 4)]
    except ValueError:
        return INK_LIGHT
    linear = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    luminance = 0.2126 * linear(channels[0]) + 0.7152 * linear(channels[1]) + 0.0722 * linear(channels[2])
    return INK_LIGHT if luminance < 0.42 else INK_DARK


def palette_from_file(path: Path) -> Optional[dict]:
    """Read one logo and describe the card it should sit on."""
    if Image is None or not path or not Path(path).exists():
        return None
    try:
        image = Image.open(path).convert("RGBA")
    except Exception:
        return None
    box = image.getbbox()
    if box:
        image = image.crop(box)
    width, height = image.size
    if not width or not height:
        return None

    pixels = image.load()
    vivid: Counter = Counter()
    everything: Counter = Counter()
    whites = 0
    total = width * height
    for y in range(height):
        for x in range(width):
            red, green, blue, alpha = pixels[x, y]
            if alpha < 100:
                continue
            everything[(red // 16, green // 16, blue // 16)] += 1
            if red > 238 and green > 238 and blue > 238:
                whites += 1
            high, low = max(red, green, blue), min(red, green, blue)
            if high and (high - low) / high > 0.28 and high > 40:
                vivid[(red // 16, green // 16, blue // 16)] += 1

    if not everything:
        return None

    if vivid:
        bucket, count = vivid.most_common(1)[0]
    else:
        bucket, count = everything.most_common(1)[0]

    colour = "#%02X%02X%02X" % tuple(min(255, channel * 16 + 8) for channel in bucket)
    # A coloured shape plus knockout lettering inside it means the artwork already
    # carries its own plate, so the card must not be filled flat underneath it.
    plate = bool(vivid) and (count / total) > 0.15 and (whites / total) > 0.03

    # The card is always filled flat, which is what the approved sample shows.
    # `plate` only decides whether the mark is reversed out in white or drawn as
    # it was made - a mark that already carries its own coloured shape must keep
    # its artwork, or reversing it would throw the shape away.
    return {
        "brandColor": colour,
        "brandInk": readable_ink(colour),
        "brandPlate": plate,
        "brandCard": colour,
    }


def palette_for_logo(logo: Optional[str], roots: list[Path]) -> Optional[dict]:
    """Resolve a stored media path against the media roots and read its colour."""
    if not logo:
        return None
    text = str(logo).strip()
    if not text or text.startswith(("http://", "https://", "data:")):
        return None
    relative = text.lstrip("/")
    for root in roots:
        candidate = Path(root) / relative
        if candidate.exists() and candidate.is_file():
            return palette_from_file(candidate)
    return None
