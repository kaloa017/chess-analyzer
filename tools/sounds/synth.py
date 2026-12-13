#!/usr/bin/env python3
"""Synthesises the app's built-in sound set ("Wood"): wooden pieces on a wooden board, plus a small marimba for the
game start / end / notification cues. Everything is generated from scratch (modal synthesis), so the sounds are this
project's own and are covered by its licence. Run:  python3 tools/sounds/synth.py  (needs numpy, scipy, ffmpeg).

How a knock is made:
  contact  a 1-3 ms burst of filtered noise: the felt-and-wood contact, the "click" at the front of the sound
  piece    a few inharmonic, quickly damped modes (free-free bar ratios): the piece itself ringing, the "tock"
  board    lower, longer modes: the board and table answering, the warm "body" under the tock
  room     a short, quiet decaying-noise reverb, so it sounds like it happens in a room and not inside the speaker
Higher modes die faster, as in real wood. Each knock comes in three variants (slightly different modes, noise and
balance), and the app also varies the playback rate a little, so fast sequences of moves never sound machine-like.
"""
import os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'sounds', 'wood')
BAR = [1.0, 2.756, 5.404, 8.933]          # free-free bar mode ratios (wood block / piece)


def t_axis(sec):
    return np.arange(int(SR * sec)) / SR


def band(x, lo, hi, order=2):
    sos = butter(order, [lo / (SR / 2), min(hi / (SR / 2), 0.99)], btype='band', output='sos')
    return sosfilt(sos, x)


def lowpass(x, f, order=2):
    return sosfilt(butter(order, f / (SR / 2), output='sos'), x)


def highpass(x, f, order=2):
    return sosfilt(butter(order, f / (SR / 2), btype='high', output='sos'), x)


def modes(freqs, decays, amps, sec, rng, phase_rand=True):
    t = t_axis(sec)
    y = np.zeros_like(t)
    for f, d, a in zip(freqs, decays, amps):
        ph = rng.uniform(0, 2 * np.pi) if phase_rand else 0
        y += a * np.exp(-t / d) * np.sin(2 * np.pi * f * t + ph)
    return y


def contact(sec, rng, dur=0.0022, lo=1800, hi=9000, amp=1.0):
    n = int(SR * dur)
    burst = rng.standard_normal(n) * np.hanning(n * 2)[n:] ** 1.5      # sharp start, quick fall
    x = np.zeros(int(SR * sec))
    x[:n] = burst
    return amp * band(x, lo, hi)


def room(x, rng, length=0.13, level=0.07):
    n = int(SR * length)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / (SR * length / 5))
    ir = lowpass(ir, 3500)
    ir[: int(SR * 0.004)] = 0                                            # first reflections after ~4 ms
    wet = np.convolve(x, ir)[: len(x)]
    return x + level * wet / (np.max(np.abs(wet)) + 1e-9) * np.max(np.abs(x))


def knock(rng, sec=0.32, pitch=1.0, bright=1.0, weight=1.0, click=1.0):
    """One piece set down on the board. pitch scales the modes, bright the high content, weight the low body."""
    j = lambda s=0.035: 1 + rng.uniform(-s, s)
    f0 = 540 * pitch * j(0.03)
    piece = modes([f0 * r * j(0.02) for r in BAR],
                  [0.026, 0.012 / bright ** 0.5, 0.006, 0.004],
                  [1.0, 0.42 * bright, 0.16 * bright, 0.06 * bright], sec, rng)
    fb = 185 * pitch ** 0.5 * j(0.04)
    board = modes([fb, fb * 1.83 * j(), fb * 2.71 * j()], [0.044, 0.030, 0.022], [0.9 * weight, 0.45 * weight, 0.25 * weight], sec, rng)
    # the body swells over ~1.5 ms instead of starting at full level: a soft felt base, not a hammer
    env = 1 - np.exp(-t_axis(sec) / 0.0015)
    y = (piece * 0.85 + board) * env + contact(sec, rng, lo=1400, hi=6000, amp=0.32 * click * bright ** 0.7)
    return y


def marimba(freq, sec, rng, amp=1.0, decay=0.45):
    """A soft-mallet marimba bar (modes 1 : 3.93 : 9.2), for cues that are not piece moves."""
    t = t_axis(sec)
    y = modes([freq, freq * 3.93, freq * 9.2], [decay, decay * 0.22, decay * 0.07], [1.0, 0.32, 0.08], sec, rng, phase_rand=False)
    y += 0.25 * modes([freq / 2], [decay * 0.5], [1.0], sec, rng, phase_rand=False)      # resonator tube
    y *= 1 - np.exp(-t / 0.002)
    return amp * y + 0.15 * contact(sec, rng, dur=0.0015, lo=1200, hi=5000)


def place(total, *parts):
    """mix (offset_seconds, signal) parts into one buffer of `total` seconds"""
    y = np.zeros(int(SR * total))
    for off, x in parts:
        i = int(SR * off)
        n = min(len(x), len(y) - i)
        y[i:i + n] += x[:n]
    return y


def finish(y, rng, peak_db=-1.5, rms_db=None, reverb=0.05):
    y = highpass(y, 60)
    y = room(y, rng, level=reverb)
    y -= np.mean(y)
    if rms_db is not None:                                             # equal loudness inside a family of sounds
        head = y[: int(SR * 0.12)]
        y *= 10 ** (rms_db / 20) / (np.sqrt(np.mean(head ** 2)) + 1e-12)
    pk = np.max(np.abs(y))
    lim = 10 ** (peak_db / 20)
    if pk > lim:
        y *= lim / pk
    fade = int(SR * 0.03)                                              # silent, click-free end
    y[-fade:] *= np.linspace(1, 0, fade) ** 2
    y[:16] *= np.linspace(0, 1, 16)
    return y


def write(name, y):
    os.makedirs(OUT, exist_ok=True)
    wav = os.path.join(OUT, name + '.wav')
    pcm = (np.clip(y, -1, 1) * 32767).astype('<i2')
    import wave
    with wave.open(wav, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    mp3 = os.path.join(OUT, name + '.mp3')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '96k', mp3], check=True)
    os.remove(wav)
    return mp3


def main():
    made = []
    for v in (1, 2, 3):
        rng = np.random.default_rng(100 + v)
        # your own move: a clean, warm tock
        made.append(write(f'move-self-{v}', finish(knock(rng), rng, rms_db=-17)))
        rng = np.random.default_rng(200 + v)
        # the opponent's move: a little lower and softer, so you can tell them apart without looking
        made.append(write(f'move-opponent-{v}', finish(knock(rng, pitch=0.86, bright=0.8, click=0.8), rng, rms_db=-18.5)))
        rng = np.random.default_rng(300 + v)
        # capture: the taken piece is knocked (a bright, hard clack) and the capturing piece lands a moment later
        hit = knock(rng, sec=0.36, pitch=1.3, bright=1.9, weight=0.55, click=1.7)
        land = knock(rng, sec=0.36, pitch=0.95, bright=1.1, weight=1.1)
        made.append(write(f'capture-{v}', finish(place(0.40, (0, hit), (0.028, 0.7 * land)), rng, rms_db=-14.5)))
    rng = np.random.default_rng(400)
    # castling: king, then rook
    made.append(write('castle', finish(place(0.46, (0, knock(rng, pitch=0.95)), (0.105, 0.9 * knock(rng, pitch=1.08, bright=1.1))), rng, rms_db=-16.5)))
    rng = np.random.default_rng(500)
    # check: a firm knock with a short, bright two-note marimba accent on top
    made.append(write('move-check', finish(place(0.62, (0, knock(rng, bright=1.3, click=1.3)), (0.012, 0.34 * marimba(659.25, 0.5, rng, decay=0.2)),
                                                 (0.075, 0.32 * marimba(880, 0.5, rng, decay=0.22))), rng, rms_db=-15.5)))
    rng = np.random.default_rng(600)
    # promotion: the knock, then a rising shimmer
    made.append(write('promote', finish(place(0.8, (0, knock(rng)), (0.05, 0.28 * marimba(1046.5, 0.6, rng, decay=0.3)),
                                              (0.11, 0.28 * marimba(1318.5, 0.6, rng, decay=0.3)), (0.17, 0.3 * marimba(1568, 0.6, rng, decay=0.35))), rng, rms_db=-17)))
    rng = np.random.default_rng(700)
    # game start: two soft ascending notes; game end: a short settling phrase
    made.append(write('game-start', finish(place(0.9, (0, 0.6 * marimba(523.25, 0.8, rng)), (0.12, 0.6 * marimba(784, 0.78, rng))), rng, rms_db=-20, reverb=0.12)))
    made.append(write('game-end', finish(place(1.2, (0, 0.6 * marimba(784, 1.0, rng)), (0.13, 0.55 * marimba(659.25, 1.0, rng)), (0.26, 0.6 * marimba(523.25, 0.94, rng, decay=0.6))), rng, rms_db=-20, reverb=0.12)))
    rng = np.random.default_rng(800)
    # notification (good move found, puzzle solved): bright and short
    made.append(write('notify', finish(place(0.6, (0, 0.6 * marimba(1046.5, 0.55, rng, decay=0.28)), (0.07, 0.6 * marimba(1568, 0.5, rng, decay=0.3))), rng, rms_db=-20)))
    rng = np.random.default_rng(900)
    # illegal move: two dull, damped low knocks (a piece bumping back), never harsh
    dull = lambda: lowpass(knock(rng, pitch=0.6, bright=0.4, weight=1.3, click=0.3), 1400)
    made.append(write('illegal', finish(place(0.34, (0, dull()), (0.09, 0.8 * dull())), rng, rms_db=-19)))
    total = sum(os.path.getsize(f) for f in made)
    print(f'{len(made)} sounds, {total / 1024:.0f} KB')


if __name__ == '__main__':
    sys.exit(main())
