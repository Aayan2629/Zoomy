#!/usr/bin/env python3
# Usage: python3 scripts/make-sound-effects.py public/sfx   (needs numpy + scipy)
"""Synthesize Zoomy's built-in sound effects (original, royalty-free).

Every sound is generated from scratch with numpy, so there are no licensing
questions. Output: 44.1 kHz, 16-bit mono WAVs, peak-normalised to -1 dBFS.
"""
import sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 44100
rng = np.random.default_rng(7)
OUT = sys.argv[1]

def t(sec): return np.arange(int(SR * sec)) / SR
def env(n, attack=0.005, release=0.05, curve=4.0):
    """Quick attack, exponential-ish decay envelope."""
    x = np.linspace(0, 1, n)
    a = max(1, int(SR * attack))
    e = np.exp(-curve * x)
    e[:a] *= np.linspace(0, 1, a)
    r = max(1, int(SR * release))
    e[-r:] *= np.linspace(1, 0, r)
    return e
def bandpass(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], btype="band", fs=SR, output="sos"), x)
def lowpass(x, f, order=2):
    return sosfilt(butter(order, f, btype="low", fs=SR, output="sos"), x)
def highpass(x, f, order=2):
    return sosfilt(butter(order, f, btype="high", fs=SR, output="sos"), x)
def sweep(f0, f1, sec, shape="exp"):
    tt = t(sec)
    f = f0 * (f1 / f0) ** (tt / sec) if shape == "exp" else np.linspace(f0, f1, len(tt))
    return np.sin(2 * np.pi * np.cumsum(f) / SR)
def bell(freq, sec, partials=((1, 1), (2.76, 0.4), (5.4, 0.2), (8.9, 0.08)), decay=5):
    tt = t(sec)
    out = sum(a * np.sin(2 * np.pi * freq * m * tt) * np.exp(-decay * m ** 0.5 * tt) for m, a in partials)
    return out * env(len(tt), 0.002, 0.05, 0)
def pad(x, sec): return np.concatenate([x, np.zeros(int(SR * sec))])
def at(total_sec, *parts):
    """Mix (start_sec, signal) parts into one buffer."""
    out = np.zeros(int(SR * total_sec))
    for start, sig in parts:
        i = int(SR * start)
        n = min(len(sig), len(out) - i)
        out[i:i + n] += sig[:n]
    return out

def whoosh(sec=0.9, lo=300, hi=3500):
    n = int(SR * sec)
    noise = rng.standard_normal(n)
    # Filter sweeps up then down while volume swells: an air "whoosh".
    chunks, step = [], 512
    for i in range(0, n, step):
        p = i / n
        centre = lo + (hi - lo) * np.sin(np.pi * p) ** 1.5
        chunks.append(bandpass(noise[i:i + step], max(60, centre * 0.6), min(SR / 2 - 100, centre * 1.4), 1))
    x = np.concatenate(chunks)[:n]
    return x * np.sin(np.pi * np.linspace(0, 1, n)) ** 2

SOUNDS = {
    "whoosh": lambda: whoosh(0.9),
    "swoosh": lambda: whoosh(0.4, 600, 6000),
    "swipe-up": lambda: whoosh(0.5, 400, 5000) * 0.8 + 0.15 * sweep(300, 1200, 0.5) * env(int(SR * 0.5), 0.05, 0.1, 2),
    "pop": lambda: sweep(900, 220, 0.12) * env(int(SR * 0.12), 0.001, 0.02, 6),
    "bubble": lambda: sweep(400, 1300, 0.09) * env(int(SR * 0.09), 0.002, 0.02, 3),
    "click": lambda: highpass(rng.standard_normal(int(SR * 0.03)), 2000) * env(int(SR * 0.03), 0.0005, 0.005, 12)
        + 0.4 * np.sin(2 * np.pi * 2400 * t(0.03)) * env(int(SR * 0.03), 0.0005, 0.005, 20),
    "mouse-click": lambda: at(0.12,
        (0, bandpass(rng.standard_normal(int(SR * 0.02)), 1500, 6000) * env(int(SR * 0.02), 0.0005, 0.003, 15)),
        (0.07, 0.7 * bandpass(rng.standard_normal(int(SR * 0.02)), 1200, 5000) * env(int(SR * 0.02), 0.0005, 0.003, 15))),
    "ding": lambda: bell(1318.5, 1.4),
    "chime": lambda: at(1.4, (0, bell(1046.5, 1.0, decay=6)), (0.14, bell(1568.0, 1.2, decay=5))),
    "notification": lambda: at(0.9, (0, 0.8 * bell(1760, 0.5, decay=9)), (0.11, bell(2349.3, 0.8, decay=7))),
    "success": lambda: at(1.1, *[(i * 0.09, 0.8 * bell(f, 0.8, decay=7)) for i, f in enumerate([523.25, 659.25, 783.99, 1046.5])]),
    "error": lambda: at(0.55, *[(i * 0.17, 0.5 * np.sign(np.sin(2 * np.pi * f * t(0.16))) * env(int(SR * 0.16), 0.005, 0.03, 2)) for i, f in enumerate([233.08, 174.61])]),
    "typing": lambda: at(1.6, *[(s, (0.5 + 0.5 * rng.random()) * bandpass(rng.standard_normal(int(SR * 0.025)), 1800 + 1500 * rng.random(), 7000) * env(int(SR * 0.025), 0.0005, 0.004, 14))
        for s in np.cumsum(0.06 + 0.11 * rng.random(14))[:12]]),
    "camera-shutter": lambda: at(0.3,
        (0, bandpass(rng.standard_normal(int(SR * 0.05)), 800, 8000) * env(int(SR * 0.05), 0.0005, 0.01, 10)),
        (0.09, 0.8 * bandpass(rng.standard_normal(int(SR * 0.07)), 500, 6000) * env(int(SR * 0.07), 0.0005, 0.01, 8))),
    "impact": lambda: (sweep(110, 38, 1.2) * env(int(SR * 1.2), 0.002, 0.1, 4)
        + 0.6 * lowpass(rng.standard_normal(int(SR * 1.2)), 900) * env(int(SR * 1.2), 0.001, 0.1, 9)),
    "riser": lambda: (lambda n: (0.6 * whoosh(2.0, 200, 8000) * np.linspace(0.2, 1, n)
        + 0.25 * sweep(180, 1400, 2.0) * np.linspace(0, 1, n) ** 2) * np.concatenate([np.ones(n - 800), np.linspace(1, 0, 800)]))(int(SR * 2.0)),
    "sparkle": lambda: at(1.2, *[(s, 0.35 * bell(2000 + 3000 * rng.random(), 0.5, decay=10)) for s in np.sort(rng.random(9) * 0.6)]),
    "tick": lambda: at(1.0, *[(i * 0.25, (1.0 if i % 2 == 0 else 0.7) * np.sin(2 * np.pi * 3200 * t(0.015)) * env(int(SR * 0.015), 0.0005, 0.003, 18)) for i in range(4)]),
    "coin": lambda: at(0.8, (0, 0.7 * bell(1975.5, 0.3, decay=10)), (0.08, bell(2637.0, 0.7, decay=6))),
    "boing": lambda: (lambda tt: np.sin(2 * np.pi * np.cumsum(220 + 120 * np.sin(2 * np.pi * 9 * tt) * np.exp(-3 * tt)) / SR) * env(len(tt), 0.003, 0.05, 3))(t(0.7)),
}

for name, make in SOUNDS.items():
    x = make().astype(np.float64)
    x -= x.mean()
    x = pad(x, 0.05)
    fade = min(len(x) // 4, int(SR * 0.004))  # click-free start/end
    x[:fade] *= np.linspace(0, 1, fade)
    x[-fade:] *= np.linspace(1, 0, fade)
    peak = np.max(np.abs(x)) or 1
    x = x / peak * 10 ** (-1 / 20)
    wavfile.write(f"{OUT}/{name}.wav", SR, (x * 32767).astype(np.int16))
    print(f"{name:16s} {len(x)/SR:5.2f}s")
