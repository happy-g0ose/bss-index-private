"""
Build one "group" icon per category: a small collage of several real items
from that category, so the card reads as "all the signs / all the cubs"
instead of a single sticker.

Run:  python scripts/make_category_icons.py
Out:  public/stickers/cat/<slug>.webp  (256x256, transparent)
      public/stickers/cat/index.json   (category -> file, item count)
"""
import json
import os

from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STICKERS = os.path.join(ROOT, 'stickers')
MANIFEST = os.path.join(STICKERS, 'manifest.json')
OUT = os.path.join(ROOT, 'public', 'stickers', 'cat')

SIZE = 256
WORK = 512
COUNT = 4

SLUGS = {
    'Скины на каба': 'cub-skins',
    'Скины на улей': 'hive-skins',
    'Ваучеры': 'vouchers',
    'Стикеры пчел': 'bee-stickers',
    'Стикеры медведей': 'bear-stickers',
    'Стикеры мобов': 'mob-stickers',
    'Искусство': 'art',
    'Драгоценности': 'gems',
    'Иконки нектара': 'nectar-icons',
    'Цветы': 'flowers',
    'Грибы': 'mushrooms',
    'Листья': 'leaves',
    'Инструменты': 'tools',
    'Марки': 'stamps',
    'Стикеры Пчелождества': 'beesmas-stickers',
    'Разное': 'misc',
    'Звездные знаки': 'star-signs',
    'Биквипы': 'beequips',
}


def score(img):
    """How much solid artwork the image actually has."""
    a = img.getchannel('A')
    w, h = img.size
    if not w or not h:
        return 0.0
    solid = sum(1 for v in a.getdata() if v > 40) / (w * h)
    box = img.getbbox()
    fill = 1.0
    if box:
        fill = ((box[2] - box[0]) * (box[3] - box[1])) / (w * h)
    return solid * (0.5 + 0.5 * fill)


def spread(entries):
    """Pick items that look different from each other (different files)."""
    entries = sorted(entries, key=lambda e: e[1], reverse=True)
    if len(entries) <= COUNT:
        return entries
    picked = []
    step = len(entries) / COUNT
    for i in range(COUNT):
        picked.append(entries[int(i * step)])
    return picked


def place(canvas, art, cx, cy, scale, angle, shadow=True):
    size = int(WORK * scale)
    k = size / max(art.width, art.height)
    art = art.resize((max(1, int(art.width * k)), max(1, int(art.height * k))), Image.LANCZOS)
    art = art.rotate(angle, resample=Image.BICUBIC, expand=True)

    x = int(cx - art.width / 2)
    y = int(cy - art.height / 2)

    if shadow:
        sh = Image.new('RGBA', art.size, (0, 0, 0, 0))
        sh.putalpha(art.getchannel('A').point(lambda v: int(v * 0.45)))
        sh = sh.filter(ImageFilter.GaussianBlur(WORK * 0.012))
        canvas.alpha_composite(sh, (x + int(WORK * 0.008), y + int(WORK * 0.014)))

    canvas.alpha_composite(art, (x, y))


def build(arts):
    canvas = Image.new('RGBA', (WORK, WORK), (0, 0, 0, 0))
    # Back pair, slightly tilted outwards.
    place(canvas, arts[0], WORK * 0.27, WORK * 0.63, 0.50, 15)
    place(canvas, arts[1], WORK * 0.73, WORK * 0.60, 0.50, -15)
    # Middle and front, so the group reads as a stack.
    place(canvas, arts[2], WORK * 0.50, WORK * 0.40, 0.52, 5)
    place(canvas, arts[3], WORK * 0.50, WORK * 0.67, 0.62, -4)

    box = canvas.getbbox()
    if box:
        canvas = canvas.crop(box)
    # A little breathing room, then a square canvas so cards line up.
    pad = int(max(canvas.size) * 0.04)
    side = max(canvas.size) + pad * 2
    square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    square.alpha_composite(canvas, ((side - canvas.width) // 2, (side - canvas.height) // 2))
    return square.resize((SIZE, SIZE), Image.LANCZOS)


def main():
    with open(MANIFEST, encoding='utf-8') as fh:
        manifest = json.load(fh)

    by_cat = {}
    for entry in manifest:
        path = os.path.join(STICKERS, entry['file'])
        try:
            img = Image.open(path).convert('RGBA')
        except Exception:
            continue
        box = img.getbbox()
        if box:
            img = img.crop(box)
        if img.width < 16 or img.height < 16:
            continue
        by_cat.setdefault(entry['category'], []).append((entry, score(img), img))

    os.makedirs(OUT, exist_ok=True)
    index = {}

    for category, entries in sorted(by_cat.items()):
        slug = SLUGS.get(category)
        if not slug:
            print('no slug for', category)
            continue
        picked = spread([(e, s) for e, s, _ in entries])
        arts = []
        for e, _ in picked:
            path = os.path.join(STICKERS, e['file'])
            img = Image.open(path).convert('RGBA')
            box = img.getbbox()
            if box:
                img = img.crop(box)
            arts.append(img)
        while len(arts) < COUNT:
            arts.append(arts[-1])

        icon = build(arts)
        name = slug + '.webp'
        icon.save(os.path.join(OUT, name), 'WEBP', quality=92, method=6)
        index[category] = {'file': name, 'count': len(entries), 'slug': slug}
        print('%-24s %2d items -> %s' % (category, len(entries), name))

    with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as fh:
        json.dump(index, fh, ensure_ascii=False, indent=2)
    print('wrote', OUT)


if __name__ == '__main__':
    main()
