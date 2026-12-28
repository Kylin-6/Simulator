"""临界 · 16 bars, 150 BPM in half-time. Render with Python, NumPy and SciPy."""
from pathlib import Path
from functools import lru_cache
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000
STEP = .2
N = round(51.2 * SR)
rng = np.random.default_rng(2707)
music, drums, bass = [np.zeros((N, 2)) for _ in range(3)]


def filt(x, freq, kind='lowpass'):
    return signal.sosfilt(signal.butter(2, freq, fs=SR, btype=kind, output='sos'), x, axis=0)


def clock(duration):
    return np.arange(round(duration * SR)) / SR


def contour(t, attack, release):
    return np.clip(np.minimum(t / attack, (t[-1] - t) / release), 0, 1)


def play(bus, step, x, gain, pan=0):
    i = round(step * STEP * SR)
    n = min(N - i, len(x))
    if n > 0:
        bus[i:i+n] += x[:n, None] * gain * np.sqrt([1 - pan, 1 + pan])


def sine(cycles):
    return np.sin(2 * np.pi * cycles)


@lru_cache(None)
def voice(key, length, mode):
    t = clock(length * STEP)
    p = t * 440 * 2 ** ((key - 69) / 12)
    if mode == 'keys':
        x = sine(p + .115 * np.exp(-9*t) * sine(p*2.002))
        x += .36*sine(2.004*p)*np.exp(-3*t) + .14*sine(4.01*p)*np.exp(-9*t)
        return x * contour(t, .004, .2) * np.exp(-2.8*t)
    if mode == 'sub':
        x = sine(p) + .42*sine(p*2) + .22*sine(p*3) + .12*sine(p*5)
        return np.tanh(x*1.45) * contour(t, .014, .054) * (.7+.3*np.exp(-7*t))
    if mode == 'lead':
        p += .007*sine(t*4.7)*np.minimum(1, t*3) - .06*(1-np.exp(-60*t))
        x = sum((sine(p*h)+.46*sine(p*h*1.004)+.46*sine(p*h*.996))
                * h**-1.15 for h in range(1, 9))
        return filt(np.tanh(x*.77), 2950) * contour(t, .018, .075) * (.78+.22*np.exp(-7*t))
    p = p * (1 + .00045 * sine(t*.64))
    x = sum(sine(p*h) / h**1.4 for h in range(1, 6))
    return x * contour(t, .09, .32) * np.exp(-.36*t)


def percussion():
    t = clock(.8)
    noise = rng.standard_normal(len(t))
    kick = sine(48*t + 3.8*(1-np.exp(-39*t)) + 1.3*(1-np.exp(-9*t)))
    kick = np.tanh(kick*1.63)*np.exp(-7*t) + filt(noise, 3500)*np.exp(-195*t)*.38
    body = sine(178*t+.86*(1-np.exp(-68*t)))+.39*sine(272*t)
    air = filt(noise, [950, 7900], 'bandpass')
    snare = body*np.exp(-22*t) + air*np.exp(-13*t)*1.2
    for d in [.011, .019, .027]:
        snare += np.roll(air*np.exp(-60*t), round(SR*d))*.52
    hat = filt(noise, [6000, 12500], 'bandpass')
    tom = sine(97*t+1.9*(1-np.exp(-34*t))) * np.exp(-9*t)
    return [x*contour(t, .0008, .025) for x in
            (kick, snare, hat*np.exp(-59*t), hat*np.exp(-16*t), tom)]


# Bass roots, open voicings and melodic calls in F sharp minor.
chords = [(30, [49, 57, 64]), (26, [50, 57, 61]), (33, [52, 59, 61]), (28, [52, 56, 59])]
calls = [
    [(0, 73, 3), (3, 69, 2), (6, 68, 2), (8, 66, 5)],
    [(2, 66, 2), (4, 69, 3), (7, 73, 2), (10, 71, 4)],
    [(0, 73, 3), (3, 76, 2), (6, 73, 2), (8, 71, 2), (10, 69, 4)],
    [(0, 68, 4), (5, 64, 2), (8, 68, 3), (11, 71, 3)],
]
kick, snare, hat, open_hat, tom = percussion()
duck = np.ones(N)
for bar in range(16):
    at = 16 * bar
    j = bar % 4 if bar < 15 else 0
    root, chord = chords[j]
    drop = 8 <= bar < 15
    stop = {3: 14, 7: 12, 14: 12}.get(bar, 16)
    for i, key in enumerate(chord):
        play(music, at+i*.037, voice(key, stop, 'pad'), .054 if drop else .046, (i-1)*.55)
        if bar < 8 or bar == 15:
            play(music, at+i*.09, voice(key+12, 9, 'keys'), .085, (i-1)*.46)
    if bar < 4 or drop:
        for pos, note, length in calls[j]:
            if pos >= stop:
                continue
            v = voice(note, min(length, stop-pos), 'lead' if drop else 'keys')
            play(music, at+pos, v, .196 if drop else .16)
            play(music, at+pos+1.5, v, .033, .56)
    if 4 <= bar < 8 or 12 <= bar < 15:
        for i, pos in enumerate([0, 3, 6, 8, 11, 14]):
            if pos < stop:
                key = chord[[0, 1, 2, 1, 0, 2][i]]+12
                play(music, at+pos, voice(key, 2, 'keys'), .064 if drop else .146, .45*(-1)**i)
    if bar == 15:
        for pos, key in [(0, 73), (1.5, 69), (3, 66)]:
            play(music, at+pos, voice(key, 11, 'keys'), .142)
    pulses = [0, 3, 6, 8, 11, 14] if drop or 4 <= bar < 8 else [0]
    pulses = [x for x in pulses if x < stop]
    for pos, end in zip(pulses, pulses[1:]+[stop]):
        play(bass, at+pos, voice(root+(12 if pos == 14 else 0), end-pos, 'sub'),
             .232 if drop else .15 if bar >= 2 else .09)
    hits = [0] if bar < 2 or bar == 15 else [0, 6, 10] if bar < 6 else [0, 3, 6, 10, 12]
    if drop and bar % 2:
        hits = [0, 3, 7, 10, 13]
    for pos in hits:
        if pos >= stop:
            continue
        play(drums, at+pos, kick, (.62 if drop else .46) * (1 if pos == 0 else .84))
        i = round((at+pos)*SR*STEP)
        t = clock(.18)
        duck[i:i+len(t)] = 1-.78*np.exp(-18*t)
    if 2 <= bar < 15:
        for pos in [4, 12]:
            if pos < stop:
                play(drums, at+pos+.025, snare, .285 if drop else .19)
        for pos in range(0, stop, 1 if drop or bar == 6 else 2):
            if pos not in (4, 12):
                play(drums, at+pos+.035*(pos%2), open_hat if pos in (6,14) else hat,
                     .079 if pos%2 == 0 else .038, .29*(-1)**(pos//2))
    if bar in (3, 7, 11, 14):
        for pos in [stop-3, stop-2, stop-1.5, stop-1]:
            play(drums, at+pos, tom if pos%2 else snare, .148, .25*(pos-stop+2))

for end in (64, 124, 192, 236):
    t = clock(1.55)
    x = filt(rng.standard_normal(len(t)), [430, 4800], 'bandpass') * (t/t[-1])**2
    play(drums, end-7.75, x * contour(t, .1, .075), .085)
for pos in (0, 128, 192, 240):
    t = clock(2.4)
    x = filt(rng.standard_normal(len(t)), [3300, 9800], 'bandpass')
    play(drums, pos, x*np.exp(-2.7*t)*contour(t, .005, .1), .065, -.37)

# Short stereo reflections on pitched instruments only.
for ch, delay in enumerate([.073, .109]):
    k = round(SR*delay)
    music[k:, ch] += .16 * music[:-k, 1-ch]
mix = music*(.64+.36*duck[:, None]) + bass*duck[:, None] + drums
mix = filt(filt(mix, 31, 'highpass'), 13500)
mix *= contour(clock(51.2), .0005, 1.6)[:, None]
mix = np.tanh(1.22*mix)
mix *= .82 / np.max(np.abs(mix))
out = Path(__file__).resolve().parents[1] / 'build' / 'recut' / 'score.wav'
out.parent.mkdir(exist_ok=True, parents=True)
wavfile.write(out, SR, np.int16(mix*32767))
print(out)
