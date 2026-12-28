"""Five-minute cut of 09. Run python scripts/promo_full_score.py from the repo.

All pitch and expression data come from the supplied match recording via
promo_match_synth. The voice-over belongs to the video mix. Leave its slot blank.
"""
import hashlib
import subprocess as sp

import numpy as np
from scipy.io.wavfile import write

from promo_match_synth import (BLOCKS, SOURCE, DIGEST, ORIGIN, OUT, RATE, STEP,
                               TAU, c, clock, follow, gate, imageio_ffmpeg, kit,
                               solo, synth_bass, tick)

FF = imageio_ffmpeg.get_ffmpeg_exe()
BAR = 16 * STEP


def source_phrases():
    if hashlib.sha256(SOURCE.read_bytes()).hexdigest().upper() != DIGEST:
        raise ValueError('match-bgm.mp3 has changed. Review the transcription first.')
    raw = sp.check_output([FF, '-v', 'error', '-xerror', '-i', SOURCE, '-t', '117',
                           '-ar', str(RATE), '-ac', '1', '-f', 'f32le', '-'])
    src = np.frombuffer(raw, '<f4')
    result = []
    for bar, melody, changes in BLOCKS:
        start = round(ORIGIN * RATE) + tick(bar * 16)
        phrase = src[start:start+tick(128)]
        notes = []
        for (i, key), (j, _) in zip(melody, melody[1:]+[(128, None)]):
            if key is not None:
                notes.append((i, j, key, follow(phrase[tick(i):], tick(j)-tick(i), key)))
        result.append((notes, changes))
    return result


# Each row uses a window of one of the three phrases of 09. The different
# orchestrations are deliberate: some foreground only the accompanying parts.
# start (seconds), phrase, first step, length, solo colour, drums, lead, bass, keys
def arrangement():
    def main(bar):
        return 32 + bar*BAR

    def lan(bar):
        return 227.6 + bar*BAR

    return [
        (0,         0,   0, 128, 0, 'sync', 1, .87, .90),
        (8*BAR,     1,   0, 104, 1, 'lift', .93, .92, .91),
        (main(0),   2,   0, 128, 2, 'break', 1, 1, 1),
        (main(8),   1,  64,  64, 1, 'drive', .36, 1, 1.1),
        (main(12),  0,   0, 128, 1, 'four', .93, 1, .87),
        # Assembly, then flight. Sparse attacks, space for the mechanism.
        (main(20),  1,   0,  64, 0, 'rim', 0, .65, 1.25),
        (main(24),  1,  64,  64, 0, 'half', .79, .83, 1),
        (main(28),  2,   0, 128, 0, 'lift', .83, .90, .95),
        # Heavy, then the sustained hold. Drop to a pulse before armour opens.
        (main(36),  0,   0, 128, 2, 'half', .85, 1, 1),
        (main(44),  1,   0,  96, 0, 'hold', .48, .81, .87),
        (117.94,    1,  96,  29, 1, 'drive', .93, 1, .9),
        # Six 8-second windows. Play 18 beats, then leave the cut breathing room.
        (121.143,   0,   0,  72, 1, 'sync', 1, 1, 1),
        (129.143,   2,  56,  72, 2, 'half', .86, 1, 1.15),
        (137.143,   1,   0,  72, 1, 'four', .97, 1, 1),
        (145.143,   1,  56,  72, 0, 'hold', .48, 1, 1.08),
        (153.143,   2,   0,  72, 2, 'break', .92, 1, 1),
        (161.143,   1,  56,  72, 1, 'lift', 1, 1, 1),
        # Return to the main game for 30 bars, then the scoreboard.
        (169.143,          0,   0, 128, 0, 'half', .73, .93, 1),
        (169.143+8*BAR,    1,  32,  96, 2, 'drive', .47, 1, 1.14),
        (169.143+14*BAR,   2,   0, 128, 2, 'sync', 1, 1, 1),
        (169.143+22*BAR,   1,   0, 128, 1, 'lift', 1, 1, 1),
        (220.8,     1, 120,   8, 1, 'bell', 1, 1, .9),
        # Local game. Trade short attacks across the stereo field.
        (lan(0),    0,   0, 128, 0, 'rim', .75, .77, .94),
        (lan(8),    2,   0, 128, 0, 'duet', .86, .88, 1),
        (lan(16),   1,   0, 128, 2, 'sync', .90, .94, .87),
        (lan(24),   0,   0, 120, 2, 'half', .70, .96, .93),
        (281.6,     1,   0, 118, 1, 'four', 1, .97, .95),
        (294.4,     1, 120,   8, 0, 'bell', .94, .94, 1),
    ]


def render():
    phrases = source_phrases()
    sounds = kit(1, np.random.default_rng(2027))
    mix = np.zeros((300 * RATE, 2), 'f')
    for offset, section, start, count, mode, drums, melody, bass, keys in arrangement():
        notes, changes = phrases[section]
        stop = start + count
        bell = drums == 'bell'
        length = tick(count) + round(RATE * (5.9 if offset == 220.8 else 4.7 if bell else .67))
        front, low, hits = [np.zeros((length, 2), 'f') for _ in range(3)]
        duck = np.ones(length, 'f')

        def put(bus, i, wave, volume, pan=0):
            at = tick(i-start)
            size = min(length-at, len(wave))
            if size > 0:
                bus[at:at+size] += wave[:size, None]*volume*np.sqrt([1-pan, 1+pan])

        def rest(i):
            return ((drums in ('break', 'duet') and
                     (16 <= i < 24 or 49 <= i < 56 or i >= 120))
                    or (drums == 'hold' and i >= 88)
                    or (drums == 'lift' and i >= stop-4)
                    or (section == 0 and i >= 124))

        for a, b, key, env in notes:
            i, j = max(a, start), min(b, stop)
            if i >= j or not melody:
                continue
            t = clock((j-i)*STEP)
            y = solo(t, key, mode, env[round((i-a)*STEP/.005):])
            if drums in ('rim', 'duet', 'hold'):
                y *= .32+.68*np.exp(-t/.32)
            if j-i > 10:
                sweep = .5+.5*np.cos(TAU*t/(STEP*4))
                warm = c.filt(y, 'low', c.hz(key)*1.25)
                y = (.76+.24*sweep)*(.68*y+.32*(sweep*y+(1-sweep)*warm))
                if j-i >= 16 and drums in ('sync', 'four', 'half'):
                    for detune, pan in [(-2.4, -.76), (2.4, .76)]:
                        halo = np.sin(TAU*(c.hz(key)+detune)*t)*gate(t, .06, .21)
                        put(front, i, halo*(1-sweep), .073*melody, pan)
            position = .31*(-1)**(i//16) if drums == 'duet' else 0
            put(front, i, y, .36*melody, position)
            echo = c.filt(y, 'low', 1700)
            for lag, gain, pan in [(3, .063, -.55), (6, .03, .65)]:
                put(front, i+lag, echo, gain*melody, pan)
            if mode and j-i >= 6:
                x = np.sin(TAU*c.hz(key+12)*t)*gate(t, .025, .004)*np.exp(-t/.14)
                put(front, i, x, .074*melody, .31)

        for (a, root, left, right), (b, *_) in zip(changes, changes[1:]+[(128,)]):
            i, j = max(start, a), min(stop, b)
            if i >= j:
                continue
            accents = (6, 14) if drums in ('rim', 'half', 'hold') else (2, 6, 10, 14)
            pulses = [i]+[p for p in range(i+3, j-1) if p % 16 in accents and not bell]
            for p, end in zip(pulses, pulses[1:]+[j]):
                if rest(p):
                    continue
                t = clock(min(end-p, 7 if bell else 3.65)*STEP)
                put(low, p, synth_bass(t, root, mode), (.427 if p == i else .337)*bass)
            if drums in ('rim', 'hold', 'half', 'bell'):
                t = clock(5.45 if offset == 220.8 else 4.2 if bell else (j-i)*STEP)
                for key, pan in [(left, -.53), (right, .53)]:
                    pad = np.sin(TAU*c.hz(key)*t)*gate(t, .25, .055)
                    put(front, i, pad*np.exp(-t/(1.55 if bell else .86)), .128*keys, pan)
            for p in range(i, j):
                if bell or rest(p) or p % 16 not in ([6, 14], [2, 6, 10, 14], [3, 10, 14])[mode]:
                    continue
                if melody > .7 and any(abs(p-n[0]) < 1.5 for n in notes):
                    continue
                for key, pan in [(left, -.55), (right, .55)]:
                    t = clock(.195)
                    q = TAU*c.hz(key)*t
                    x = np.sin(q+.63*np.sin(2*q))*np.exp(-t/.078)*gate(t, .022, .002)
                    put(front, p, x, .156*keys, pan)

        for i in range(start, stop):
            if rest(i):
                continue
            bar, s = divmod(i-start, 16)
            kicks = [0, 6, 10, 14] if bar % 2 == 0 else [0, 8, 14]
            snares = [4, 12]
            if drums in ('four', 'drive') or (drums == 'lift' and bar >= 4):
                kicks = [0, 4, 8, 12]
            elif drums in ('half', 'hold'):
                kicks, snares = [0, 3, 10] if bar % 2 else [0, 6, 11], [8]
            elif drums == 'rim':
                kicks, snares = [0, 10], []
            elif bell:
                kicks, snares = [0], []
            if s in kicks:
                gain = .72 if s == 0 else .57
                if drums == 'rim' or (offset == 0 and bar < 4):
                    gain *= .81
                put(hits, i, sounds[0], gain)
                at = tick(i-start)
                t = clock(.18)
                duck[at:at+len(t)] *= 1-.8*np.exp(-t/.052)
            if bell:
                continue
            if s in snares:
                put(hits, i, sounds[1], .50 if drums != 'hold' else .25)
            if drums in ('rim', 'hold'):
                if s in (4, 12):
                    put(hits, i, sounds[4], .145, -.21)
                continue
            if s % 4 == 2 or (mode and s in (5, 15)):
                put(hits, i, sounds[3 if s == 14 else 2],
                    .154 if s % 2 == 0 else .08, .34*(-1)**(s//2))
            if s in (3, 11) and bar % 2:
                put(hits, i, sounds[4], .09, -.35)

        cue = front*(.82+.18*duck[:, None])+low*duck[:, None]+hits
        if bell:
            for lag in range(1, 10):
                delay = tick(lag*4)
                cue[delay:] += front[:-delay, ::-1]*.62**lag
        cue[-tick(2):] *= np.linspace(1, 0, tick(2))[:, None]**2
        at = round(offset*RATE)
        mix[at:at+len(cue)] += cue

    # Picture-specific dips. Keep the game countdown on its own isolated bus.
    points = [(0, 1), (24.52, 1), (25.18, 0), (31.99, 0), (32, 1),
              (65.87, 1), (66.25, .65), (66.35, .96), (93.3, .96), (93.68, .62),
              (93.714, 1), (114.6, 1), (117.51, .3), (117.93, .24), (117.94, 1),
              (168.8, 1), (169.13, .65), (169.143, 1), (220.25, 1), (220.78, .27),
              (220.8, 1), (227.6, .93), (281.6, 1), (294.16, 1), (294.39, .33),
              (294.4, 1), (298.3, 1), (299.89, 0)]
    times, levels = zip(*points)
    for i in range(0, len(mix), RATE):
        mix[i:i+RATE] *= np.interp(i/RATE+np.arange(RATE)/RATE, times, levels)[:, None]
    return mix


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True, parents=True)
    audio, stats = c.master(render(), target=-15, peak=-1.8)
    audio[round(25.2*RATE):32*RATE] = 0
    pcm = np.int16(audio*32767)
    assert len(pcm) == 300*RATE and not pcm[round(25.2*RATE):32*RATE].any()
    path = OUT/'full_score.wav'
    write(path, RATE, pcm)
    sp.run([FF, '-v', 'error', '-xerror', '-y', '-i', path, '-c:a', 'libmp3lame',
            '-b:a', '320k', '-metadata', 'title=对战主题 · 电子变奏',
            '-metadata', 'album=ARTINXSoul', path.with_suffix('.mp3')], check=True)
    print(path, stats)
