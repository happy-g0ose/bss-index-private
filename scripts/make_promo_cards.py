"""Title and outro cards for the BSS Index promo video (1920x1080)."""
from PIL import Image, ImageFilter, ImageDraw, ImageFont
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROMO = os.path.join(ROOT, 'promo')
W, H = 1920, 1080
AMBER = (245, 158, 11)

bg = Image.open(os.path.join(PROMO, '02-catalog.png')).convert('RGB').resize((W, H))
bg = bg.filter(ImageFilter.GaussianBlur(24))


def darken(img, strength):
    layer = Image.new('RGB', img.size, (5, 7, 12))
    return Image.blend(img, layer, strength)


def center_text(draw, text, font, y, fill, letter_spacing=0):
    if letter_spacing == 0:
        w = draw.textlength(text, font=font)
        draw.text(((W - w) / 2, y), text, font=font, fill=fill)
        return
    widths = [draw.textlength(ch, font=font) for ch in text]
    total = sum(widths) + letter_spacing * (len(text) - 1)
    x = (W - total) / 2
    for ch, cw in zip(text, widths):
        draw.text((x, y), ch, font=font, fill=fill)
        x += cw + letter_spacing


def load_font(rel, size):
    # PIL on Windows cannot open a font whose path has non-ASCII characters,
    # so hand it the bytes instead.
    import io
    with open(os.path.join(ROOT, rel), 'rb') as fh:
        return ImageFont.truetype(io.BytesIO(fh.read()), size)


def make_card(name, title, subtitle, small, logo_size):
    img = darken(bg, 0.72).convert('RGBA')
    draw = ImageDraw.Draw(img)

    logo = Image.open(os.path.join(ROOT, 'public', 'logo.png')).convert('RGBA')
    logo.thumbnail((logo_size, logo_size), Image.LANCZOS)
    img.alpha_composite(logo, (int((W - logo.width) / 2), 250 - logo.height // 2))

    title_font = load_font('fonts/poppins.ttf', 132)
    sub_font = load_font('fonts/mont.ttf', 42)
    small_font = load_font('fonts/mont.ttf', 30)

    center_text(draw, title, title_font, 470, (245, 245, 245), 6)

    bar_w = 220
    draw.rounded_rectangle([(W - bar_w) / 2, 660, (W + bar_w) / 2, 668], radius=4, fill=AMBER)

    center_text(draw, subtitle, sub_font, 710, (200, 200, 210))
    center_text(draw, small, small_font, 860, (140, 140, 155))

    img.convert('RGB').save(os.path.join(PROMO, name), quality=95)
    print('wrote', name)


make_card(
    '00-title.png',
    'BSS INDEX',
    'Sticker, voucher and beequip values for Bee Swarm Simulator',
    'LIVE PRICES  ·  PRICE HISTORY  ·  TRADE CALCULATOR',
    300,
)

make_card(
    '07-outro.png',
    'BSS INDEX',
    'Prices you can check, trades you can trust',
    'made by happy goose',
    240,
)
