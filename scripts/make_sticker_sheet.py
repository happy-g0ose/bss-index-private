"""Pack public/stickers/*.webp into one sheet + rect table.

The sticker wall used to request all 330 webp files one by one on every page
load (330 CDN requests per visit). One sheet image + one small JSON replaces
that with two requests, with no change to the artwork.
"""
import json
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, 'public', 'stickers')
MAX_W = 2048
PAD = 2

with open(os.path.join(DIR, 'files.json'), encoding='utf-8') as fh:
    names = json.load(fh)

imgs = []
for name in names:
    im = Image.open(os.path.join(DIR, name)).convert('RGBA')
    imgs.append((name, im))

# Shelf packing: rows of MAX_W, each row as tall as its tallest sticker.
order = sorted(range(len(imgs)), key=lambda i: -imgs[i][1].height)
rects = [None] * len(imgs)
x = y = 0
row_h = 0
placed = []
for i in order:
    im = imgs[i][1]
    w, h = im.size
    if x + w + PAD > MAX_W and x > 0:
        x = 0
        y += row_h + PAD
        row_h = 0
    rects[i] = [x, y, w, h]
    placed.append((i, x, y))
    x += w + PAD
    row_h = max(row_h, h)
total_h = y + row_h
total_w = MAX_W

sheet = Image.new('RGBA', (total_w, total_h), (0, 0, 0, 0))
for i, px, py in placed:
    sheet.paste(imgs[i][1], (px, py))

out_img = os.path.join(DIR, 'sheet.webp')
out_meta = os.path.join(DIR, 'sheet.json')
sheet.save(out_img, 'WEBP', quality=88, method=6)
with open(out_meta, 'w', encoding='utf-8') as fh:
    json.dump({'image': 'sheet.webp', 'width': total_w, 'height': total_h, 'files': names, 'rects': rects}, fh, separators=(',', ':'))

print('sheet', total_w, 'x', total_h, 'img', os.path.getsize(out_img), 'meta', os.path.getsize(out_meta), 'files', len(names))
