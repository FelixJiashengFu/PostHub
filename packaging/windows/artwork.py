#!/usr/bin/env python3
"""Generate PostHub's Windows application icon with Pillow.

This is an original redraw that carries the visual language of
packaging/macos/Artwork.m into the Windows icon grid: a rounded blue tile
with the #1951dd -> #499aff gradient, a folded white paper plane and a
light-blue crease. The artwork is defined in normalized tile coordinates,
rendered with supersampling and then downsampled with premultiplied alpha
so every edge stays clean.

Optical-size profiles:
  * 16-32 px: larger artwork, a thicker white outline, a wider and slightly
    deeper crease, tighter tile inset and no secondary shading.
  * 40-48 px: medium tile inset, a slightly heavier outline and no shadow.
  * 64-256 px: full detail with a soft tile shadow, rim light and plane shadow.

The ICO stores 16-128 px as 32-bit DIB images and 256 px as a PNG-compressed
image (Windows Vista+ reads this hybrid layout).

Run from the repository root:
    python packaging/windows/artwork.py

Output:
    packaging/windows/PostHub.ico
"""

from __future__ import annotations

import io
import math
import struct
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

Point = tuple[float, float]
RGB = tuple[int, int, int]

ICON_SIZES = (16, 20, 24, 32, 40, 48, 64, 128, 256)
PNG_SIZE = 256
SUPERSAMPLE = 8

GRADIENT_START = (0x19, 0x51, 0xDD)  # deep blue, lower-left
GRADIENT_END = (0x49, 0x9A, 0xFF)    # sky blue, upper-right
GRADIENT_ANGLE = 72.0                 # degrees, matches Artwork.m
FOLD_BLUE = (0xA9, 0xD1, 0xFF)
FOLD_BLUE_SMALL = (0x9F, 0xCF, 0xFF)  # slightly deeper for 16-32 px contrast
TILE_SHADOW_RGB = (0x10, 0x28, 0x63)
PLANE_SHADOW_RGB = (0x0B, 0x2A, 0x78)

REPO_ROOT = Path(__file__).resolve().parents[2]
OUTPUT_PATH = REPO_ROOT / "packaging" / "windows" / "PostHub.ico"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"

# The white plane silhouette in tile-normalized coordinates (x right, y down).
PLANE = (
    (0.170, 0.435),  # left wing tip
    (0.830, 0.180),  # nose
    (0.575, 0.840),  # lower tail
    (0.430, 0.555),  # wing/tail notch
)
# A single clean triangular fold: ridge near the nose, wing root, lower tail.
FOLD = (
    (0.735, 0.265),
    (0.335, 0.505),
    (0.360, 0.755),
)
# Simplified, wider fold for the compact optical profile.
FOLD_COMPACT = (
    (0.725, 0.258),
    (0.285, 0.505),
    (0.330, 0.765),
)


@dataclass(frozen=True)
class OpticalStyle:
    """Per-size optical adjustments; all lengths are tile-relative."""

    inset: float          # transparent margin around the tile (fraction of canvas)
    corner_ratio: float   # corner radius as a fraction of tile width
    art_scale: float      # scale around the tile center
    plane_outline: float  # width of the white rounded outline
    fold_outline: float   # corner softening for the crease
    fold: tuple[Point, ...]
    fold_color: RGB
    rim: bool             # thin white inner rim on larger sizes
    depth: bool           # soft tile and plane shadows


def optical_style(size: int) -> OpticalStyle:
    if size <= 32:
        return OpticalStyle(
            inset=0.026,
            corner_ratio=0.23,
            art_scale=1.12,
            plane_outline=0.068,
            fold_outline=0.032,
            fold=FOLD_COMPACT,
            fold_color=FOLD_BLUE_SMALL,
            rim=False,
            depth=False,
        )
    if size <= 48:
        return OpticalStyle(
            inset=0.048,
            corner_ratio=0.23,
            art_scale=1.02,
            plane_outline=0.045,
            fold_outline=0.014,
            fold=FOLD,
            fold_color=FOLD_BLUE,
            rim=True,
            depth=False,
        )
    return OpticalStyle(
        inset=0.055,
        corner_ratio=0.23,
        art_scale=1.0,
        plane_outline=0.040,
        fold_outline=0.012,
        fold=FOLD,
        fold_color=FOLD_BLUE,
        rim=True,
        depth=True,
    )


@lru_cache(maxsize=1)
def _gradient_base() -> Image.Image:
    """A small, smooth lower-left -> upper-right linear gradient."""
    resolution = 256
    angle = math.radians(GRADIENT_ANGLE)
    dx, dy = math.cos(angle), math.sin(angle)
    extent = abs(dx) + abs(dy)
    r0, g0, b0 = GRADIENT_START
    r1, g1, b1 = GRADIENT_END
    pixels = bytearray(resolution * resolution * 3)
    for y in range(resolution):
        v = (y + 0.5) / resolution
        for x in range(resolution):
            u = (x + 0.5) / resolution
            # Image y grows downward, so subtract the upward gradient component.
            t = 0.5 + ((u - 0.5) * dx - (v - 0.5) * dy) / extent
            t = min(1.0, max(0.0, t))
            offset = (y * resolution + x) * 3
            pixels[offset] = round(r0 + (r1 - r0) * t)
            pixels[offset + 1] = round(g0 + (g1 - g0) * t)
            pixels[offset + 2] = round(b0 + (b1 - b0) * t)
    return Image.frombytes("RGB", (resolution, resolution), bytes(pixels))


def _gradient(width: int, height: int) -> Image.Image:
    return _gradient_base().resize((width, height), Image.Resampling.BICUBIC)


def _rounded_polygon(draw: ImageDraw.ImageDraw, points: list[Point], fill, outline_width: float) -> None:
    """Fill a polygon and round its corners with a round-joined outline."""
    draw.polygon(points, fill=fill)
    if outline_width <= 0:
        return
    draw.line([*points, points[0]], fill=fill, width=max(1, round(outline_width)), joint="curve")
    radius = outline_width / 2.0
    for x, y in points:
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=fill)


def _downsample(canvas: Image.Image, size: int) -> Image.Image:
    """Lanczos-downsample in premultiplied alpha space to avoid dark fringes."""
    alpha = canvas.getchannel("A")
    rgb = canvas.convert("RGB")
    premultiplied = Image.merge(
        "RGBA",
        (*(ImageChops.multiply(band, alpha) for band in rgb.split()), alpha),
    ).resize((size, size), Image.Resampling.LANCZOS)
    red, green, blue, alpha = premultiplied.split()
    out = bytearray(size * size * 4)
    for index, (r, g, b, a) in enumerate(
        zip(red.tobytes(), green.tobytes(), blue.tobytes(), alpha.tobytes())
    ):
        if a:
            scale = 255.0 / a
            offset = index * 4
            out[offset] = min(255, round(r * scale))
            out[offset + 1] = min(255, round(g * scale))
            out[offset + 2] = min(255, round(b * scale))
            out[offset + 3] = a
    return Image.frombytes("RGBA", (size, size), bytes(out))


def _render_frame(size: int) -> Image.Image:
    """Render one RGBA icon frame at 8x resolution, then downsample it."""
    style = optical_style(size)
    work = size * SUPERSAMPLE
    canvas = Image.new("RGBA", (work, work), (0, 0, 0, 0))

    margin = style.inset * work
    tile_span = work - 2 * margin
    radius = style.corner_ratio * tile_span
    tile_mask = Image.new("L", (work, work), 0)
    ImageDraw.Draw(tile_mask).rounded_rectangle(
        (margin, margin, work - margin, work - margin), radius=radius, fill=255
    )

    # Soft shadow under the tile. Kept inside the transparent margin at all sizes.
    if style.depth:
        shadow_mask = Image.new("L", (work, work), 0)
        offset_y = 0.010 * work
        spread_in = 0.012 * tile_span
        ImageDraw.Draw(shadow_mask).rounded_rectangle(
            (
                margin + spread_in,
                margin + offset_y,
                work - margin - spread_in,
                work - margin + offset_y,
            ),
            radius=radius * 0.98,
            fill=92,
        )
        shadow_mask = shadow_mask.filter(ImageFilter.GaussianBlur(0.014 * work))
        shadow = Image.new("RGBA", (work, work), TILE_SHADOW_RGB + (0,))
        shadow.putalpha(shadow_mask)
        canvas = Image.alpha_composite(canvas, shadow)

    # Gradient tile plus an optional soft inner rim (brighter at the top edge).
    tile = Image.new("RGBA", (work, work), (0, 0, 0, 0))
    tile.paste(_gradient(work, work).convert("RGBA"), (0, 0), tile_mask)
    if style.rim:
        thickness = max(2, round(0.006 * tile_span))
        inner_mask = Image.new("L", (work, work), 0)
        ImageDraw.Draw(inner_mask).rounded_rectangle(
            (
                margin + thickness,
                margin + thickness,
                work - margin - thickness,
                work - margin - thickness,
            ),
            radius=max(1.0, radius - thickness),
            fill=255,
        )
        ring = ImageChops.subtract(tile_mask, inner_mask)
        rim_alpha = Image.linear_gradient("L").resize((work, work), Image.Resampling.BILINEAR)
        rim_alpha = rim_alpha.point(lambda p: round(92 + (28 - 92) * p / 255.0))
        rim_alpha = ImageChops.multiply(rim_alpha, ring)
        rim = Image.new("RGBA", (work, work), (255, 255, 255, 0))
        rim.putalpha(rim_alpha)
        tile = Image.alpha_composite(tile, rim)
    canvas = Image.alpha_composite(canvas, tile)

    def to_canvas(point: Point) -> Point:
        u, v = point
        u = 0.5 + (u - 0.5) * style.art_scale
        v = 0.5 + (v - 0.5) * style.art_scale
        return (margin + u * tile_span, margin + v * tile_span)

    plane_points = [to_canvas(point) for point in PLANE]
    plane_outline_px = style.plane_outline * tile_span
    art = Image.new("RGBA", (work, work), (0, 0, 0, 0))

    # A soft navy contact shadow gives the white plane depth on larger icons.
    if style.depth:
        plane_shadow_mask = Image.new("L", (work, work), 0)
        shifted = [
            (x + 0.004 * tile_span, y + 0.012 * tile_span)
            for x, y in plane_points
        ]
        _rounded_polygon(
            ImageDraw.Draw(plane_shadow_mask), shifted, 96, plane_outline_px
        )
        plane_shadow_mask = plane_shadow_mask.filter(
            ImageFilter.GaussianBlur(0.014 * tile_span)
        )
        plane_shadow_mask = ImageChops.multiply(plane_shadow_mask, tile_mask)
        plane_shadow = Image.new("RGBA", (work, work), PLANE_SHADOW_RGB + (0,))
        plane_shadow.putalpha(plane_shadow_mask)
        art = Image.alpha_composite(art, plane_shadow)

    draw = ImageDraw.Draw(art)
    _rounded_polygon(draw, plane_points, (255, 255, 255, 255), plane_outline_px)
    fold_points = [to_canvas(point) for point in style.fold]
    _rounded_polygon(
        draw,
        fold_points,
        style.fold_color + (255,),
        style.fold_outline * tile_span,
    )
    canvas = Image.alpha_composite(canvas, art)
    return _downsample(canvas, size)


def _encode_dib(frame: Image.Image) -> bytes:
    """Encode a frame as a 32-bit bottom-up DIB for an ICO directory."""
    buffer = io.BytesIO()
    frame.save(buffer, format="DIB")
    data = bytearray(buffer.getvalue())
    header_size, width, height, planes, bit_count = struct.unpack_from("<IiiHH", data, 0)
    if (header_size, width, planes, bit_count) != (40, frame.width, 1, 32):
        raise ValueError("Pillow produced an unexpected DIB header")
    # ICO BMP frames declare twice the height: XOR pixels plus the AND mask.
    struct.pack_into("<I", data, 8, height * 2)
    return bytes(data)


def _encode_png(frame: Image.Image) -> bytes:
    buffer = io.BytesIO()
    frame.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


def _build_ico(frames: dict[int, Image.Image]) -> bytes:
    """Pack Pillow-encoded frames into a multi-resolution Windows ICO.

    Smaller frames use 32-bit DIB for broad Windows compatibility; only the
    256 px frame is PNG-compressed, as recommended by the ICO format.
    """
    payloads = {
        size: (_encode_png(frame) if size == PNG_SIZE else _encode_dib(frame))
        for size, frame in frames.items()
    }
    directory_size = 6 + 16 * len(ICON_SIZES)
    offset = directory_size
    directory = bytearray()
    blobs: list[bytes] = []
    for size in ICON_SIZES:
        payload = payloads[size]
        dimension = 0 if size == 256 else size  # 0 means 256 in ICONDIRENTRY
        directory += struct.pack(
            "<BBBBHHII", dimension, dimension, 0, 0, 1, 32, len(payload), offset
        )
        blobs.append(payload)
        offset += len(payload)
    header = struct.pack("<HHH", 0, 1, len(ICON_SIZES))
    return header + bytes(directory) + b"".join(blobs)


def build_icon(output_path: Path = OUTPUT_PATH) -> Path:
    frames = {size: _render_frame(size) for size in ICON_SIZES}
    blob = _build_ico(frames)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(blob)
    return output_path


def _directory_entries(blob: bytes) -> list[tuple[int, int, int, bytes]]:
    reserved, kind, count = struct.unpack_from("<HHH", blob, 0)
    if (reserved, kind, count) != (0, 1, len(ICON_SIZES)):
        raise ValueError("invalid ICONDIR header")
    entries: list[tuple[int, int, int, bytes]] = []
    for index in range(count):
        width, height, colours, _reserved, planes, bits, length, offset = struct.unpack_from(
            "<BBBBHHII", blob, 6 + 16 * index
        )
        width = width or 256
        height = height or 256
        if colours != 0 or planes != 1 or bits != 32:
            raise ValueError("unexpected ICO directory metadata")
        if offset + length > len(blob):
            raise ValueError("ICO entry exceeds file bounds")
        entries.append((width, height, bits, blob[offset : offset + length]))
    return entries


def validate_icon(path: Path = OUTPUT_PATH) -> dict[str, object]:
    """Validate directory metadata, per-frame encodings and Pillow readability."""
    if not path.is_file():
        raise FileNotFoundError(path)
    byte_count = path.stat().st_size
    if byte_count > 1024 * 1024:
        raise ValueError(f"icon is larger than 1 MiB: {byte_count} bytes")
    blob = path.read_bytes()
    entries = _directory_entries(blob)
    if [entry[0] for entry in entries] != list(ICON_SIZES):
        raise ValueError("ICO directory sizes do not match the requested set")
    if any(width != height for width, height, _, _ in entries):
        raise ValueError("ICO contains a non-square frame")
    for size, (width, height, _bits, payload) in zip(ICON_SIZES, entries):
        if size == PNG_SIZE:
            if not payload.startswith(PNG_SIGNATURE):
                raise ValueError("256 px frame is not PNG-compressed")
            png_width, png_height = struct.unpack_from(">II", payload, 16)
            if (png_width, png_height) != (256, 256):
                raise ValueError("256 px PNG has unexpected dimensions")
        else:
            header = struct.unpack_from("<IiiHH", payload, 0)
            if header != (40, size, size * 2, 1, 32):
                raise ValueError(f"{size} px DIB header is invalid: {header}")

    # Reopen with Pillow: it must expose every size and decode every frame.
    with Image.open(path) as icons:
        if icons.format != "ICO":
            raise ValueError("file is not recognized as an ICO by Pillow")
        pillow_sizes = sorted(width for width, _height in icons.ico.sizes())
        if pillow_sizes != list(ICON_SIZES):
            raise ValueError(f"unexpected Pillow size list: {pillow_sizes}")
        decoded: list[int] = []
        for size in ICON_SIZES:
            icons.size = (size, size)
            icons.load()
            frame = icons.copy()
            alpha = frame.getchannel("A").getextrema()
            if frame.size != (size, size) or frame.mode != "RGBA":
                raise ValueError(f"Pillow decoded an invalid {size} px frame")
            if alpha[0] != 0 or alpha[1] == 0:
                raise ValueError(f"{size} px frame has no usable transparency")
            decoded.append(size)
    return {"bytes": byte_count, "sizes": pillow_sizes, "decoded": decoded}


def main() -> int:
    path = build_icon()
    result = validate_icon(path)
    sizes = ", ".join(f"{size}x{size}" for size in result["sizes"])
    print(f"Wrote {path}")
    print(f"File size: {result['bytes']:,} bytes (limit 1,048,576 bytes)")
    print(f"Pillow sizes: {sizes}")
    print("Encoding: 16-128 px = 32-bit DIB, 256 px = PNG; all 9 frames decoded")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
