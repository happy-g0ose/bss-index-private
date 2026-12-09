"""Synthesise a short original music bed for the BSS Index promo.

No samples, no downloads: everything is generated with numpy/scipy, so the
track is licence-free. 120 BPM, A minor, 31 s, 48 kHz stereo.

Structure per 2-second bar: pad + eighth-note bass + sixteenth arpeggio +
kick/snare/hats, with a synthetic reverb tail.
"""
import math
import wave

import numpy as np
from scipy import signal

SR = 48000
DUR = 31.0
BPM = 120.0
BEAT = 60.0 / BPM
BAR = BEAT * 4

N = int(SR * DUR)
t = np.arange(N) / SR
mix = np.zeros((N, 2))

rng = np.random.default_rng(7)


def add(buf, start, sig, gain=1.0):
    i = int(start * SR)
    if i >= N:
        return
    j = min(N, i + len(sig))
    buf[i:j] += sig[: j - i] * gain


def env_ad(n, attack, decay, curve=3.0):
    a = max(1, int(attack * SR))
    d = max(1, n - a)
    e = np.concatenate([np.linspace(0, 1, a), np.exp(-np.linspace(0, curve, d))])
    return e[:n]


def saw(freq, n, detune=0.0):
    tt = np.arange(n) / SR
    ph = (freq * (1 + detune) * tt) % 1.0
    return 2.0 * ph - 1.0


def note(freq, n, kind="pluck"):
    if kind == "pluck":
        w = 0.62 * saw(freq, n) + 0.38 * np.sin(2 * np.pi * freq * np.arange(n) / SR)
        return w * env_ad(n, 0.004, 0.28, 4.5)
    w = 0.5 * np.sin(2 * np.pi * freq * np.arange(n) / SR)
    return w


# --- chords -----------------------------------------------------------------
prog = [
    # (root Hz, semitone offsets, name)  Am - F - C - G
    (110.00, [0, 3, 7]),
    (87.31, [0, 4, 7]),
    (130.81, [0, 4, 7]),
    (98.00, [0, 4, 7]),
]

nbar = int(math.ceil(DUR / BAR))
for b in range(nbar):
    root, intervals = prog[b % len(prog)]
    start = b * BAR
    nbar_s = int(BAR * SR) + SR // 2

    # sustained pad, two detuned saws per chord tone
    pad = np.zeros(nbar_s)
    for st in intervals:
        f = root * 2 ** (st / 12) * 2.0
        pad += saw(f, nbar_s, 0.0025) + saw(f, nbar_s, -0.0025)
    pad /= max(1, len(intervals) * 2)
    b_lp, a_lp = signal.butter(2, 1400 / (SR / 2), "low")
    pad = signal.lfilter(b_lp, a_lp, pad)
    pad *= env_ad(nbar_s, 0.25, 0.55, 1.2) * 0.30
    add(mix, start, np.column_stack([pad, np.roll(pad, 240)]), 0.9)

    # bass: root on every eighth note, octave lift on the off-beats
    for k in range(8):
        f = root * (2 if k % 2 else 1)
        n = int(BEAT / 2 * SR)
        s = np.sin(2 * np.pi * f * np.arange(n) / SR) + 0.3 * saw(f, n)
        s *= env_ad(n, 0.005, 0.18, 3.2)
        add(mix, start + k * BEAT / 2, np.column_stack([s, s]), 0.34)

    # arpeggio: sixteenth notes over the chord, one octave up
    arp = [0, 1, 2, 3, 2, 1]
    for k in range(16):
        st = intervals[arp[k % len(arp)] % len(intervals)]
        f = root * 2 ** (st / 12) * 4
        n = int(SR * 0.16)
        s = note(f, n, "pluck")
        pan = 0.5 + 0.35 * math.sin(k * 0.9)
        add(mix, start + k * BEAT / 4, np.column_stack([s * (1 - pan), s * pan]), 0.12)

# --- drums ------------------------------------------------------------------
def kick(n):
    tt = np.arange(n) / SR
    f = 120 * np.exp(-tt * 22) + 44
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 7.5)


def snare(n):
    tt = np.arange(n) / SR
    noise = rng.standard_normal(n)
    band = signal.lfilter(*signal.butter(2, [1200 / (SR / 2), 5200 / (SR / 2)], "band"), noise)
    tone = np.sin(2 * np.pi * 185 * tt) * 0.5
    return (band * 0.8 + tone) * np.exp(-tt * 16)


def hat(n):
    noise = rng.standard_normal(n)
    hp = signal.lfilter(*signal.butter(2, 6500 / (SR / 2), "high"), noise)
    return hp * np.exp(-np.arange(n) / SR * 55)


kick_n, snare_n, hat_n = int(0.4 * SR), int(0.3 * SR), int(0.12 * SR)
for b in range(nbar):
    start = b * BAR
    for beat in range(4):
        add(mix, start + beat * BEAT, np.column_stack([kick(kick_n)] * 2), 0.55)
        if beat in (1, 3):
            s = snare(snare_n)
            add(mix, start + beat * BEAT, np.column_stack([s * 0.9, s]), 0.28)
    for k in range(8):
        n = hat_n if k % 2 else int(hat_n * 0.7)
        s = hat(n)
        add(mix, start + k * BEAT / 2, np.column_stack([s * 0.6, s]), 0.12)

# --- reverb + master --------------------------------------------------------
ir_len = int(1.4 * SR)
ir = rng.standard_normal(ir_len) * np.exp(-np.arange(ir_len) / SR * 4.0)
ir /= np.sqrt(np.sum(ir ** 2))
wet = np.column_stack([signal.fftconvolve(mix[:, 0], ir)[:N], signal.fftconvolve(mix[:, 1], ir)[:N]])
mix = mix * 0.82 + wet * 0.22

fade_in = int(0.4 * SR)
fade_out = int(1.6 * SR)
mix[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
mix[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None] ** 1.4

peak = np.max(np.abs(mix)) or 1.0
mix = mix / peak * 0.89
pcm = (mix * 32767).astype(np.int16)

out = "promo/music.wav"
with wave.open(out, "wb") as f:
    f.setnchannels(2)
    f.setsampwidth(2)
    f.setframerate(SR)
    f.writeframes(pcm.tobytes())
print("wrote", out, f"{DUR:.1f}s", pcm.shape)
