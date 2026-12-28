"""原创电子试听曲 · ARTINX战队｜ARTINX-Soul模拟器公开测试
Run python scripts/promo_electronic.py. No samples, loops or external stems.
"""
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.io.wavfile import write
from promo_listen import c, OUT, export

SR, PI2 = c.SR, c.TAU
sin, exp = np.sin, np.exp
TRACKS = [
    ('switch', '04-变线', 132, 18, 41),
    ('ratchet', '05-咬合', 124, 20, 38),
    ('relay', '06-接力', 174, 24, 43)
]


def clock(seconds):
    return np.arange(round(seconds*SR))/SR


def phase(freq):
    return PI2*np.cumsum(freq)/SR


def gate(t, release=.012, attack=.001):
    return np.minimum(t/attack, 1)*np.minimum((t[-1]-t)/release, 1)


def kit(style, rng):
    t = clock(.32)
    noise = rng.normal(size=len(t))
    p = phase([51, 47, 55][style] + 112*exp(-t/.023) + 325*exp(-t/.003))
    kick = np.tanh(1.8*sin(p))*exp(-t/[.102,.115,.084][style])
    kick += .18*c.filt(noise,'low',3400)*exp(-t/.004)
    wires = c.filt(noise, 'band', (1050, 7900))
    body = sin(phase([203,171,223][style]+92*exp(-t/.009)))
    snare = .69*body*exp(-t/.043) + .48*wires*exp(-t/[.075,.045,.086][style])
    if style == 0:
        for d in [0,.009,.021]:
            snare += .55*c.filt(noise,'band',(850,3600))*exp(-abs(t-d)/.005)
    if style == 1:
        snare += .33*sin(PI2*392*t+1.7*sin(PI2*610*t))*exp(-t/.028)
    hat = c.filt(noise,'band',(5400,11200))
    rim = sin(PI2*487*t+1.6*sin(PI2*827*t))*exp(-t/.019)
    return [x*gate(t) for x in (kick,snare,hat*exp(-t/.023),hat*exp(-t/.072),rim)]


def low(style, note, length, morph):
    t = clock(length)
    f = c.hz(note)
    p = phase(f*(1+.32*exp(-t/.016)+morph*.32*exp(-t/.046)))
    if style == 0:  # spring bass, closing FM envelope
        x = sin(p) + .52*sin(2*p + (2.6+morph)*exp(-t/.055)*sin(p))
    elif style == 1:  # stepped change of modulator ratio
        index = 1.45*exp(-t/.096)+.15
        x = sin(p)+.52*sin(3*p+index*sin((2+2*morph)*p))+.23*sin(2*p)
    else:  # split detuned midrange above a mono fundamental
        q = PI2*(1.6+morph*1.8)*t
        x = sin(p)+.36*(sin(2*p+q)+sin(2*p-q))+.27*sin(3*p+1.5*sin(q))
    return np.tanh(x*1.26)*gate(t,.023,.004)*(.79+.21*exp(-t/.12))


def voice(style, note, length, variant):
    t = clock(length)
    f = c.hz(note)
    p = PI2*f*t
    if style == 0:
        # Hollow key stabs with a short pitched attack.
        x = sin(p+(.32+1.5*exp(-t/.025))*sin(2*p))+.18*sin(2.006*p)
        x *= exp(-t/.135)
    elif style == 1:
        # Servo chirp switches between two resonant bands.
        q = phase(f*(1+.48*exp(-t/.014)))
        x = sin(q+1.35*sin(q*(2+variant)))*.7+.3*sin(q*2.01)
        x *= exp(-t/.079)
    else:
        # Bent, narrow pulse with bright upper partials only on the attack.
        q = phase(f*(1-.14*exp(-t/.018)))
        x = sin(q)+.38*sin(2.005*q)+.23*sin(3*q+sin(38*t))
        x *= (.64+.36*exp(-t/.045))
    return c.filt(x,'low',3100)*gate(t,.019,.003)


def make(style):
    src, title, bpm, bars, base = TRACKS[style]
    rng = np.random.default_rng(2027+style)
    step = 15/bpm
    size = round(((bars-1)*16+9)*step*SR)
    drums, bass, top = [np.zeros((size,2)) for _ in range(3)]
    duck = np.ones(size)
    sounds = kit(style,rng)

    def put(bus, beat, sig, vol, pan=0):
        i = round((bar*16+beat+(.17 if style==0 and beat%2==1 else 0))*step*SR)
        n = min(len(sig),size-i)
        if n>0:
            bus[i:i+n] += sig[:n,None]*vol*np.sqrt([1-pan,1+pan])

    for bar in range(bars):
        section = bar%4
        last = bar==bars-1
        gap = bar in ([7,11,15],[3,11,15,18],[7,15,19,22])[style]
        sparse = bar in ([8,9],[8,9],[12,13,14])[style]
        stop = 6 if last else (12 if gap else 16)
        if style == 0:
            kicks = [[0,7,10],[0,6,11],[0,7,10,14],[0,3,10]][section]
            snares, hats = [4,12], [2,5,6,9,10,14,15]
            root = base+[0,-2,-4,-2][section]
            line = [(1,0,2.4),(6,12,1.3),(8,0,1.6),(11,7,2.2),(14,10,1.5)]
            if section%2:
                line = [(0,0,2.5),(3,7,1),(7,0,3.2),(13,12,1.25),(15,7,.85)]
            chord = [[15,19,22,26],[16,19,23,26],[16,19,23,26],[16,19,23,26]][section]
            hook = [(0,0,1.6),(3,0,1.2),(9,0,1.5)] if section%2==0 else [(5,0,1.5),(12,0,1.8)]
        elif style == 1:
            kicks = [[0,3,8,10],[0,6,9,14],[0,3,7,10],[0,2,8,11]][section]
            snares, hats = [4,12], [2,6,9,11,14]
            root = base+[0,0,3,-2][section]
            line = [(0,0,2.3),(3,12,.85),(6,0,1.5),(10,0,1.6),(13,7,1.1),(15,0,.85)]
            if section%2:
                line = [(1,0,2.4),(5,0,1.25),(8,12,.85),(9,10,1.8),(14,0,1.6)]
            hook = [(2,24,.85),(5,31,1.4),(8,27,.82),(12,24,1.1)] if not section%2 else [(3,22,1),(7,19,1),(11,24,1.5)]
        else:
            kicks = [[0,10],[0,7,10],[0,10,15],[0,6,10]][section]
            snares, hats = [4,12], list(range(0,16,2))
            root = base+[0,-2,-4,-5][section]
            line = [(0,0,3.7),(6,7,1.3),(8,0,3.45),(13,12,1.7)]
            if section%2:
                line = [(0,0,5.5),(7,12,1.4),(10,0,4.3)]
            hook = [[(2,24,1.5),(5,27,1.7),(9,31,2.4)],[(1,28,2),(6,26,2.8)],
                    [(2,28,1.5),(5,31,1.7),(9,35,2.4)],[(1,31,2),(6,28,2.8),(11,26,1.6)]][section]
        if bar >= (10,10,16)[style] and not last:
            # Answer the opening motif from the opposing player's perspective.
            if style == 0:
                hook = [(1,0,1.25),(6,0,1),(10,0,1.65)] if section%2==0 else [(3,0,1.6),(11,0,1.5)]
                chord = [chord[-1]-12,*chord[:-1]]
                line = [(j,n+12 if j==1 else n,d) for j,n,d in line]
            elif style == 1:
                hook = [(1,24,1),(3,27,.85),(6,31,1.4),(11,22,.95)] if section%2==0 else [(2,31,1),(8,24,1.7)]
                if section==2:
                    kicks, line = [0,5,8,10], [(0,0,3),(5,7,1.4),(8,0,1.3),(11,12,1.5),(14,7,1)]
            else:
                hook = [(0,31,2.5),(5,34,1.5),(8,31,2),(13,27,1.5)] if section==0 else hook
                if section in (1,3):
                    hook = [(2,28,1.2),(5,26,1.8),(10,24,3)]
                    line = [(0,0,3),(5,12,1.3),(8,0,1.6),(10,0,4.5)]
                hats += [3,11]
        if last:
            root, kicks, snares, hats = base,[0,4],[],[]
            line, hook = [(0,0,2.5),(4,0,1.9)],[(0,31,1.7),(4,24,1.85)]
        if sparse:
            kicks, snares, hats, line = [0],[8],[2,6,10,14],line[:1]
        for j in kicks:
            if j>=stop: continue
            put(drums,j,sounds[0],.82 if j==0 else .72)
            i = round((bar*16+j+(.17 if style==0 and j%2 else 0))*step*SR)
            t = clock(.18)
            duck[i:i+len(t)] *= 1-.78*exp(-t/.056)
        for j in snares:
            if j<stop: put(drums,j,sounds[1],.57)
        for j in hats:
            if j<stop:
                put(drums,j,sounds[3 if j==14 and section%2 else 2],.19 if j%4==2 else .102,.26*(-1)**(j//2))
        if not (last or sparse):
            for j in ([3,11],[1,7,13],[7,9,15])[style]:
                if j<stop: put(drums,j,sounds[4 if style!=2 else 1],.098 if style==2 else .127,.44*(-1)**j)
        for j,n,d in line:
            if j<stop:
                put(bass,j,low(style,root+n,min(d,stop-j)*step,(bar//2+j)%2),.48)
        for j,n,d in hook:
            if j>=stop or (bar in (2,6,10) and j>5): continue
            notes = chord if style==0 and not last else [n]
            for k,offset in enumerate(notes):
                x = voice(style,root+offset,d*step,(bar//4)%2)
                pan = (.14*k-.21) if len(notes)>1 else .24*(-1)**(bar+int(bar>=bars//2))
                put(top,j,x,.147 if len(notes)>1 else .285,pan)
                if not gap and j+d+2.5<16:
                    put(top,j+2.5,x,.032 if len(notes)>1 else .055,-pan*2)
        if style==0 and not last:
            for j,n in ([(7,31),(11,34)] if section%2==0 else [(2,35),(10,31)]):
                if j<stop: put(top,j,voice(0,root+n,step*1.45,0),.235,.29*(-1)**bar)
        if gap:
            # Leave three sixteenths vacant for a camera cut, then a pickup.
            t = clock(.86*step)
            put(top,15,sin(phase(330*2**(2*t/t[-1])))*gate(t,.015,.008),.105,.42)
    mix = drums+bass*duck[:,None]+top
    mix[-2400:] *= np.linspace(1,0,2400)[:,None]
    write(OUT/(src+'.wav'),SR,np.int16(31000*mix/np.max(abs(mix))))
    export((src,title))


if __name__=='__main__':
    OUT.mkdir(exist_ok=True,parents=True)
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(make,range(3)))
