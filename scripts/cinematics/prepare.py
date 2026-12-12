"""Encode BLACK GLASS masters as full-size and data-saver WebP files."""
import argparse
import json
from pathlib import Path
from PIL import Image, ImageOps

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('masters', type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[2]
scenes = json.loads((root / 'src/cinema/manifest.json').read_text())['scenes']
sheets = {
    'club-sheet': ['glass-hall', 'empty-chair', 'lounge', 'second-room'],
    'player-sheet': ['resting-hands', 'considered-chip', 'seated-silhouette', 'wrist-detail'],
}
tiles = {}
for name, ids in sheets.items():
    with Image.open(args.masters / f'{name}.png') as sheet:
        cx, cy = sheet.width // 2, sheet.height // 2
        tiles.update(zip(ids, (sheet.crop(box) for box in [
            (0, 0, cx, cy), (cx, 0, sheet.width, cy),
            (0, cy, cx, sheet.height), (cx, cy, sheet.width, sheet.height)
        ])))

for scene in scenes:
    identity = scene['id']
    if scene['type'] != 'image':
        continue
    if identity in tiles:
        source = tiles[identity]
    else:
        original = args.masters / f'{identity}.png'
        source = Image.open(original if original.exists() else args.masters / 'render' / original.name)
    for key, maximum, quality in [('source', 1440, 84), ('economy', 640, 76)]:
        target = root / 'public' / scene[key].lstrip('/')
        target.parent.mkdir(parents=True, exist_ok=True)
        frame = ImageOps.exif_transpose(source).convert('RGB')
        frame.thumbnail((maximum, maximum), Image.Resampling.LANCZOS)
        frame.save(target, format='WEBP', quality=quality, method=6)
