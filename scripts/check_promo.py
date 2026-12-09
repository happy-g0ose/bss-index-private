"""Numeric sanity check for the promo frames (no eyes needed)."""
import glob
import os
from PIL import Image

for path in sorted(glob.glob(os.path.join('promo', 'check_*.png'))):
    img = Image.open(path).convert('RGB')
    w, h = img.size
    small = img.resize((96, 54))
    px = list(small.getdata())
    mean = tuple(round(sum(c[i] for c in px) / len(px)) for i in range(3))
    # Caption strip sits around y=940..1010 in the 1080p frame.
    strip = img.crop((90, 930, 1300, 1020))
    sp = list(strip.getdata())
    bright = sum(1 for (r, g, b) in sp if r > 180 and g > 180 and b > 180)
    print(os.path.basename(path), 'size', (w, h), 'mean', mean, 'brightCaptionPx', bright)
