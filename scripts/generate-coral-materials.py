"""Export the tileable Default felt and rail WebP textures using NumPy and Pillow."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DESTINATION = Path(__file__).resolve().parents[1] / "public/assets/poker-coral"
SIZE = 384
rng = np.random.default_rng(488)


def stretched_noise(scale):
    samples = rng.normal(127, 30, (scale + 2, scale + 2)).clip(0, 255).astype(np.uint8)
    samples[-2:, :] = samples[:2, :]
    samples[:, -2:] = samples[:, :2]
    field = Image.fromarray(samples).resize((SIZE + 24, SIZE + 24), Image.Resampling.BICUBIC)
    return np.asarray(field.crop((12, 12, SIZE + 12, SIZE + 12)), dtype=np.float64) - 127


def export_tinted(name, color, tone):
    image = np.asarray(color)[None, None, :] + tone[:, :, None]
    Image.fromarray(image.clip(0, 255).astype(np.uint8)).save(
        DESTINATION / name, "WEBP", quality=91, method=6
    )


DESTINATION.mkdir(parents=True, exist_ok=True)
y, x = np.indices((SIZE, SIZE))
fine = rng.normal(0, 4.3, (SIZE, SIZE))
fine_weave = 1.6 * np.sin((2 * x + y) * np.pi / 3) + 1.1 * np.cos((x - y) * np.pi / 2)
fibers = Image.new("L", (SIZE, SIZE), 123)
draw = ImageDraw.Draw(fibers)
for _ in range(5200):
    fx, fy = rng.integers(0, SIZE, size=2)
    length = int(rng.integers(1, 6))
    value = int(rng.integers(99, 167))
    for ox, oy in ((0, 0), (-SIZE, 0), (0, -SIZE), (-SIZE, -SIZE)):
        draw.line((fx + ox, fy + oy, fx + length + ox, fy + 1 + oy), fill=value)
fiber_tone = np.asarray(fibers.filter(ImageFilter.GaussianBlur(0.42)), dtype=np.float64) - 123
export_tinted("felt.webp", (35, 82, 88), fine + fine_weave + fiber_tone * 0.48 + stretched_noise(26) * 0.16)

pebble = stretched_noise(114)
crease = np.sin(pebble * 0.08)
rail = crease * 5.8 + stretched_noise(38) * 0.12 + fine * 0.85
export_tinted("rail.webp", (41, 42, 40), rail)
