"""变线 · 主旋律版. Run python scripts/promo_switch.py from the project root.
Original F minor top line over the 04 garage kit and spring bass. No reference audio input.
"""
import numpy as np
from scipy.io.wavfile import write
from promo_electronic import SR, PI2, TRACKS, clock, phase, gate, kit, low, voice, c, OUT, export

_, _, BPM, _, BASE = TRACKS[0]
STEP = 15 / BPM
NAME = '07-变线-主题变奏'
# Swung sixteenth index, MIDI note, length in straight sixteenths.
CALL = [(0,72,2.4),(3,68,1.3),(5,70,1.3),(7,72,3.6),(12,65,2.5)]
ANSWER = [(1,67,2),(4,70,1.4),(6,67,2.7),(10,63,3.6)]
THEME = [CALL, ANSWER, CALL, [(1,70,2.2),(4,67,1.5),(7,63,2.5),(11,65,3.5)]]
TURN = [
    CALL[:3]+[(7,75,2.4),(10,72,1.4),(13,68,1.8)],
    [(1,70,2.4),(5,67,2.5),(9,63,1.4),(12,67,2.6)],
    [(0,68,2.4),(3,65,1.3),(5,68,1.3),(7,72,3.5),(12,73,2.4)],
    [(0,70,2.4),(3,67,1.3),(5,63,1.4),(7,65,3.2)]
]
BRIDGE = [CALL[:3], ANSWER[2:], [(0,65,3),(5,68,2),(9,72,4)], [(0,70,2),(3,67,1.4),(5,63,2)]]
PLAN = THEME + THEME[:3] + [TURN[3]] + TURN + BRIDGE + THEME + [[(0,72,1.7),(3,68,1.2),(5,65,4)]]
KICKS = [[0,7,10],[0,6,11],[0,7,10,14],[0,3,10]]
BASS = [
    [(1,0,2.4),(6,12,1.3),(8,0,1.6),(11,7,2.2),(14,10,1.5)],
    [(0,0,2.5),(3,7,1),(7,0,3.2),(13,12,1.25),(15,7,.85)]
]


def synth(note, duration, color):
    t = clock(duration)
    # A slight scoop into each attack, then a stable, centred vowel.
    p = phase(c.hz(note)*(1-.047*np.exp(-t/.012)+.002*np.sin(33*t)*np.minimum(3*t,1)))
    edge = (.33+.12*color)+.66*np.exp(-t/.032)
    tone = np.sin(p+edge*np.sin(p))+.17*np.sin(2.006*p)+.12*np.sin(3*p)
    return c.filt(tone,'low',3000)*gate(t,.041,.005)*(.72+.28*np.exp(-t/.074))


def at(bar, pos):
    return round((16*bar+pos+(.17 if pos%2==1 else 0))*STEP*SR)


def render():
    size = at(20,12)
    rhythm, bass, keys, lead = [np.zeros((size,2)) for _ in range(4)]
    duck = np.ones(size)
    drums = kit(0,np.random.default_rng(2027))

    def put(bus, pos, wave, gain, pan=0):
        i = at(b,pos)
        count = min(size-i,len(wave))
        if count > 0:
            bus[i:i+count] += wave[:count,None]*gain*np.sqrt([1-pan,1+pan])

    for b, notes in enumerate(PLAN):
        root = BASE+[0,-2,-4,-2][b%4]
        rest = 12<=b<16
        stop = 11 if b in (7,11) else 8 if b==15 else 16
        kicks = [0,5] if b==20 else [0] if rest else KICKS[b%4]
        for j in kicks:
            if j>=stop: continue
            put(rhythm,j,drums[0],.74 if j==0 else .65)
            i = at(b,j)
            t = clock(.18)
            duck[i:i+len(t)] *= 1-.78*np.exp(-t/.056)
        if b!=20:
            for j in ([8] if rest else [4,12]):
                if j<stop: put(rhythm,j,drums[1],.43 if rest else .5)
            for j in ([2,6,14] if rest else [2,5,6,9,10,14,15]):
                if j<stop:
                    put(rhythm,j,drums[3 if j==14 and b%2 else 2],.144 if j%4==2 else .078,.28*(-1)**(j//2))
            if b in (5,9,17,18):
                put(rhythm,11,drums[4],.093,-.37)
        line = BASS[b%2]
        if rest: line = line[:1]
        if b==20: line = [(0,0,2.2),(5,0,3.5)]
        for j, offset, d in line:
            if j<stop:
                put(bass,j,low(0,root+offset,STEP*min(d,stop-j),(b//2+j)%2),.43)
        # Offbeat chord answers only in space between lead phrases.
        if b!=20:
            for j in [2,6,10,14]:
                if j>=stop or any(a-1<=j<a+d for a,_,d in notes): continue
                for k, offset in enumerate([15 if b%4==0 else 16,19,22 if b%4==0 else 23]):
                    put(keys,j,voice(0,root+offset,.105,0),.105,(k-1)*.58)
        for j,n,d in notes:
            color = 1 if 8<=b<12 or 16<=b<20 else 0
            x = synth(n,STEP*d,color)
            if rest:
                x = .48*x+.55*voice(0,n,STEP*d,0)
            put(lead,j,x,.358 if d>2 else .317)
            if j+d+3<stop and b<20:
                put(keys,j+3,x,.039,.62*(-1)**b)
            if 16<=b<20 and d>=2.4:
                put(keys,j,voice(0,n-12,STEP*d,0),.119,-.24)
    backing = rhythm+c.filt(bass*duck[:,None],'low',490)+keys
    mix = backing+lead
    mix[-2400:] *= np.linspace(1,0,2400)[:,None]
    # Compare theme and accompaniment in the lead register, on active notes only.
    active = abs(lead[:,0])>.05
    def power(bus):
        return 10*np.log10(np.mean(c.filt(bus,'band',(295,1800))[active]**2))
    print('Lead over backing, dB:',round(power(lead)-power(backing),2))
    OUT.mkdir(exist_ok=True,parents=True)
    write(OUT/'switch_theme.wav',SR,np.int16(31000*mix/np.max(abs(mix))))
    export(('switch_theme',NAME))


if __name__=='__main__':
    render()
