"""Composes assets/music.m4a from scratch: electric piano, upright bass and finger snaps, slow and swinging.
Every sound is made by code. Nothing is sampled, so there is nothing to license. Needs numpy and ffmpeg.   python3 video/music.py [seconds]"""
import subprocess
import sys
from pathlib import Path

import numpy as np

SR, BPM, SWING = 44100, 92, 0.64
BEAT = 60 / BPM
LENGTH = float(sys.argv[1]) if len(sys.argv) > 1 else 76.0
N = int(SR * LENGTH)
rng = np.random.default_rng(11)
mix, room = np.zeros((N, 2)), np.zeros((N, 2))
hz = lambda m: 440 * 2 ** ((m - 69) / 12)


def put(s, at, gain, pan=0.0, wet=0.2):
    i = int(at * SR)
    if 0 <= i < N:
        s = s[: N - i, None] * gain * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)])
        mix[i : i + len(s)] += s
        room[i : i + len(s)] += s * wet


def tine(m, beats, hard=0.6):
    """Electric piano: a soft tone that a second one bends, with a short bell at the start."""
    n = int(SR * (beats * BEAT + 0.35))
    t = np.arange(n) / SR
    w = 2 * np.pi * hz(m) * t
    body = np.sin(w + hard * 1.5 * np.exp(-3.2 * t) * np.sin(w))
    bell = 0.22 * hard * np.sin(14 * w) * np.exp(-16 * t) if hz(m) * 14 < 17000 else 0
    wave = 1 + 0.16 * np.sin(2 * np.pi * 4.3 * t)
    return (body + bell) * wave * np.exp(-(0.9 + (m - 48) * 0.022) * t) * np.minimum(1, t * 350) * np.clip((n / SR - t) / 0.3, 0, 1)


def string(m, beats):
    """Upright bass: a plucked string by Karplus and Strong, with the wooden body around it."""
    n, f = int(SR * beats * BEAT), hz(m)
    p = int(SR / f - 0.5)
    y = np.zeros(n + p + 1)
    pluck = np.convolve(rng.uniform(-1, 1, p + 40), np.ones(28) / 28, "same")[20 : 20 + p]
    y[1 : p + 1] = pluck / np.abs(pluck).max()
    for a in range(p + 1, n + p, p):
        b = min(a + p, n + p + 1)
        seg = y[a - p : a - p + (b - a)]
        prev = y[a - p - 1 : a - p - 1 + (b - a)]
        y[a:b] = 0.4965 * (seg + prev)
    t = np.arange(n) / SR
    s = y[1 : n + 1] + 0.55 * np.sin(2 * np.pi * f * t) * np.exp(-2.6 * t)
    return s * np.minimum(1, t * 220) * np.clip((n / SR - t) * 28, 0, 1)


def band(long, low, high, decay):
    n = int(SR * long)
    s, f = np.fft.rfft(rng.normal(0, 1, n)), np.fft.rfftfreq(n, 1 / SR)
    x = np.fft.irfft(s * np.exp(-(((np.log(f + 1) - np.log((low * high) ** 0.5)) / np.log(high / low) * 2.2) ** 2)), n)
    return x / np.abs(x).max() * np.exp(-decay * np.arange(n) / SR)


def snap():
    a, b = band(0.16, 1500, 3400, 46), band(0.16, 900, 2600, 60)
    k = int(0.011 * SR)
    a[k:] += 0.6 * b[:-k]
    return a


def brush(long=0.3):
    s = band(long, 3000, 11000, 6)
    return s * np.minimum(1, np.arange(len(s)) / SR * 22)


# Two bars each. Bass note, chord, and the notes a tune may land on.
A = [(40, [55, 59, 62, 66]), (45, [55, 60, 64, 71]), (38, [54, 57, 61, 64]), (43, [54, 59, 62, 69])]
B = [(36, [52, 55, 59, 62]), (35, [54, 57, 62, 66]), (40, [55, 59, 62, 66]), (45, [55, 59, 61, 66])]
TUNE = {
    0: [(0, 78, 1), (1.5, 76, 0.5), (2, 74, 1.5), (4.5, 71, 0.5), (5, 74, 2)],
    1: [(0, 76, 1.5), (2, 72, 1), (3.5, 71, 0.5), (4, 69, 3)],
    2: [(0.5, 73, 0.5), (1, 76, 1), (2.5, 78, 0.5), (3, 81, 2), (5.5, 78, 0.5), (6, 76, 1.5)],
    3: [(0, 74, 1.5), (2.5, 71, 0.5), (3, 69, 1), (4, 66, 3)],
    4: [(0, 79, 2), (2.5, 78, 0.5), (3, 76, 1), (4.5, 74, 0.5), (5, 71, 2)],
    5: [(0, 78, 2), (2.5, 74, 0.5), (3, 73, 1), (5, 69, 2)],
    6: [(0, 71, 0.5), (0.5, 74, 0.5), (1, 78, 2), (3.5, 83, 0.5), (4, 81, 3)],
    7: [(0, 78, 1), (1.5, 76, 0.5), (2, 73, 2), (5, 69, 1), (6, 71, 1.5)],
}
swing = lambda b: (np.floor(b) + (SWING if abs(b % 1 - 0.5) < 0.01 else b % 1)) * BEAT
parts = (A, A, B, A)
long = 8 * BEAT
count = int((LENGTH - 4.2) / long)
for k in range(count):
    here, (part, i) = k * long, (parts[(k // 4) % 4], k % 4)
    bass, chord = part[i]
    follow = parts[((k + 1) // 4) % 4][(k + 1) % 4][0]
    late = lambda b: here + swing(b) + rng.normal(0, 0.005)
    if k >= 1:
        for b, m, d in [(0, bass, 1.4), (1.5, bass + 12, 0.5), (2, bass + 7, 1), (3, bass + 12, 1), (4, bass, 1.4), (5.5, bass + 7, 0.5), (6, bass + 10 if i % 2 else bass + 7, 1), (7, follow + (1 if follow < bass else -1), 0.9)]:
            put(string(m, d), late(b), 0.34, 0, 0.05)
    for b, d, g in [(0, 2.2, 1), (2.5, 1.2, 0.7), (4.5, 2.4, 0.85)] if k else [(0, 3.5, 1), (4, 3.5, 0.8)]:
        for j, m in enumerate(chord):
            put(tine(m, d, 0.45 * g), late(b) + j * 0.007, 0.085 * g, -0.35 + j * 0.22, 0.3)
    if k >= 2 and k % 8 != 7:
        for b, m, d in TUNE[(k // 4 % 4 == 2) * 4 + i]:
            put(tine(m, d, 0.9), late(b), 0.15, 0.18, 0.4)
    for b in range(8):
        if b % 2 and (k or b > 3):
            put(snap(), late(b), 0.34, 0.12, 0.5)
            if k % 4 == 3 and b == 7:
                put(snap(), late(7.5), 0.24, -0.4, 0.5)
        if k >= 2:
            put(brush(), late(b), 0.05, -0.25, 0.1)
            put(brush(0.12), late(b + 0.5), 0.035, -0.25, 0.1)
end = count * long
for j, m in enumerate([40, 55, 59, 62, 66, 74, 78]):
    put(tine(m, 6, 0.4), end + j * 0.05, 0.11, -0.4 + j * 0.13, 0.5)
put(string(28 + 12, 5), end, 0.4, 0, 0.1)
put(snap(), end + BEAT, 0.34, 0.12, 0.6)

# A small room: a few hundred quiet echoes that fade out.
n = int(SR * 1.3)
ir = np.zeros((n, 2))
for c in range(2):
    at = (rng.random(420) ** 1.4 * (n - 900)).astype(int) + 700
    ir[at, c] = rng.normal(0, 1, 420) * np.exp(-at / SR * 4.2)
size = 1 << int(np.ceil(np.log2(N + n)))
wet = np.stack([np.fft.irfft(np.fft.rfft(room[:, c], size) * np.fft.rfft(ir[:, c], size), size)[:N] for c in range(2)], 1)
out = mix + wet * 0.09
out = np.tanh(out / np.abs(out).max() * 1.35)
out *= 0.84 / np.abs(out).max()
raw = (np.clip(out, -1, 1) * 32767).astype("<i2").tobytes()
to = Path(__file__).parent / "assets/music.m4a"
to.parent.mkdir(exist_ok=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "aac", "-b:a", "160k", str(to)], input=raw, check=True)
print(f"{LENGTH:.0f} seconds")
