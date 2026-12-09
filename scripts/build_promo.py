"""Compose the BSS Index promo video from the captured screenshots.

Each still gets a slow Ken Burns move plus a lower-third caption, then the
clips are joined with cross fades. No audio track is added on purpose.
"""
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROMO = os.path.join(ROOT, 'promo')
FPS = 25
XFADE = 0.7
W, H = 1920, 1080

SCENES = [
    ('00-title.png', 4.5, None),
    ('02-catalog.png', 6.0, 'CATALOG  ·  every sticker, voucher and beequip'),
    ('03-compare.png', 7.0, 'COMPARE  ·  up to three items on one chart'),
    ('05-calc-trade.png', 6.5, 'CALCULATOR  ·  see who wins the trade'),
    ('06-item.png', 5.5, 'ITEM PAGE  ·  price history, demand and rolls'),
    ('07-outro.png', 5.0, None),
]


def ffmpeg():
    found = shutil.which('ffmpeg')
    if found:
        return found
    base = os.path.join(os.environ['LOCALAPPDATA'], 'Microsoft', 'WinGet', 'Packages')
    for name in os.listdir(base):
        if name.startswith('Gyan.FFmpeg'):
            for root, _dirs, files in os.walk(os.path.join(base, name)):
                if 'ffmpeg.exe' in files:
                    return os.path.join(root, 'ffmpeg.exe')
    sys.exit('ffmpeg not found')


FF = ffmpeg()


def caption_filter(text):
    return (
        "drawtext=fontfile=fonts/mont.ttf:text='" + text + "'"
        ":fontsize=34:fontcolor=0xf4f4f5:box=1:boxcolor=0x0b0f19@0.72:boxborderw=18"
        ":x=90:y=h-130"
    )


def build_clip(index, name, duration, caption):
    out = os.path.join(PROMO, 'clip%02d.mp4' % index)
    frames = int(round(duration * FPS))
    zoom_step = 0.00045
    zoom = "z='1.05+%.6f*on'" % zoom_step
    # Alternate a slow push-in with a slow pull-out so the video breathes.
    if index % 2 == 0:
        zoom = "z='1.12-%.6f*on'" % zoom_step

    vf = (
        'scale=3840:2160:flags=lanczos,'
        'zoompan=' + zoom + ":x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
        ':d=1:s=%dx%d:fps=%d,' % (W, H, FPS)
    )
    if caption:
        vf += caption_filter(caption) + ','
    vf += 'format=yuv420p'

    cmd = [
        FF, '-y', '-loop', '1', '-t', '%.3f' % duration,
        '-i', os.path.join(PROMO, name),
        '-vf', vf,
        '-frames:v', str(frames),
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
        '-r', str(FPS), out,
    ]
    subprocess.run(cmd, cwd=ROOT, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    print('clip', out, duration)
    return out


def main():
    clips = [build_clip(i, name, dur, cap) for i, (name, dur, cap) in enumerate(SCENES)]

    # Chain xfade and keep the running offset in sync with the cut durations.
    parts = []
    offset = SCENES[0][1] - XFADE
    prev = '0:v'
    for i in range(1, len(clips)):
        out_label = 'v%d' % i
        parts.append(
            '[%s][%d:v]xfade=transition=fade:duration=%.2f:offset=%.2f[%s]'
            % (prev, i, XFADE, offset, out_label)
        )
        prev = out_label
        offset += SCENES[i][1] - XFADE

    graph = ';'.join(parts)
    inputs = []
    for c in clips:
        inputs += ['-i', c]

    final = os.path.join(ROOT, 'BSS_Index_promo.mp4')
    cmd = [FF, '-y'] + inputs + [
        '-filter_complex', graph,
        '-map', '[' + prev + ']',
        '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart', '-r', str(FPS), final,
    ]
    subprocess.run(cmd, cwd=ROOT, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    print('video', final, os.path.getsize(final))


if __name__ == '__main__':
    main()
