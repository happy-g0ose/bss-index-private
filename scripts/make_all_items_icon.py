"""
Build the icon for the "All items" category card in the trade picker.

A tight bunch of five real stickers: Bee Cub in front, four others peeking out
around it. Reads as "a bit of everything" and keeps a nearly square silhouette
so it fills the card instead of looking like a thin strip.

Run: python scripts/make_all_items_icon.py
Out: public/stickers/cat/all-categories.webp (256x256, transparent)
"""
import os

from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STICKERS = os.path.join(ROOT, 'stickers')
OUT = os.path.join(ROOT, 'public', 'stickers', 'cat')
WORK = 640
SIZE = 256

# Back to front: (file, centre x, centre y, scale, angle)
BUNCH = [
    ('025-convert-speed-voucher.webp', 0.33, 0.34, 0.40, -18),
    ('277-aquarius-star-sign.webp', 0.69, 0.33, 0.38, 14),
    ('300-candy-ring.webp', 0.73, 0.68, 0.34, 20),
    ('000-star-cub.webp', 0.29, 0.70, 0.36, -14),
    ('011-bee-cub.webp', 0.51, 0.54, 0.60, -4),
]


def paste_rotated(canvas, art, cx, cy, scale, angle):
    side = int(WORK * scale)
    k = side / max(art.width, art.height)
    art = art.resize((max(1, int(art.width * k)), max(1, int(art.height * k))), Image.LANCZOS)
    art = art.rotate(angle, resample=Image.BICUBIC, expand=True)
    x, y = int(cx - art.width / 2), int(cy - art.height / 2)

    shadow = Image.new('RGBA', art.size, (0, 0, 0, 0))
    shadow.putalpha(art.getchannel('A').point(lambda v: int(v * 0.42)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(WORK * 0.012))
    canvas.alpha_composite(shadow, (x + 7, y + 11))
    canvas.alpha_composite(art, (x, y))


def main():
    canvas = Image.new('RGBA', (WORK, WORK), (0, 0, 0, 0))
    for name, cx, cy, scale, angle in BUNCH:
        art = Image.open(os.path.join(STICKERS, name)).convert('RGBA')
        box = art.getbbox()
        if box:
            art = art.crop(box)
        paste_rotated(canvas, art, WORK * cx, WORK * cy, scale, angle)

    box = canvas.getbbox()
    if box:
        canvas = canvas.crop(box)
    pad = int(max(canvas.size) * 0.05)
    side = max(canvas.size) + pad * 2
    square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    square.alpha_composite(canvas, ((side - canvas.width) // 2, (side - canvas.height) // 2))
    icon = square.resize((SIZE, SIZE), Image.LANCZOS)

    os.makedirs(OUT, exist_ok=True)
    out = os.path.join(OUT, 'all-categories.webp')
    icon.save(out, 'WEBP', quality=94, method=6)
    print('wrote', out, icon.size)


if __name__ == '__main__':
    main()
