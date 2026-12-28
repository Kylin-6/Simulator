"""Two original trailer cues. Run from the repository root with Python."""
from pathlib import Path
import sys
import numpy as np
from scipy.io.wavfile import write

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'assets/audio'))
import compose_score as c

OUT = Path(__file__).resolve().parents[1] / 'build/recut'


def lead(note, length, seed):
    t = np.arange(int((length + .22)*c.SR))/c.SR
    f = c.hz(note)
    p = c.TAU*f*t + .032*np.sin(32*t)*np.minimum(t*3, 1)
    tone = np.sin(p + (.38+.68*np.exp(-15*t))*np.sin(p)) + .13*np.sin(3*p)
    return tone * c.envelope(len(t), .012, length, .22) * (.65+.35*np.exp(-6*t))


def render(s, name, bars, room):
    x, levels = s.mix({
        'drums': dict(gain=.64 if name=="apex" else 1., lp=9500, send={'hall': .045*room}),
        'bass': dict(duck=.8, lp=800),
        'keys': dict(hp=145, lp=4400, duck=.48, send={'hall': .19*room}),
        'hook': dict(hp=110, lp=3700, send={'hall': .21*room}),
        'space': dict(hp=80, lp=3200, send={'hall': .32*room}),
    }, {'hall': (1.55*room, .023, .55, 27)})
    print(name, levels, flush=True)
    x = x[:round(s.t(bars)*c.SR)]
    x[-c.SR:] *= np.linspace(1, 0, c.SR)[:, None]**2
    x[:240] *= np.linspace(0, 1, 240)[:, None]
    write(OUT / (name+'.wav'), c.SR, np.int16(x/np.max(abs(x))*31000))


def apex():
    s = c.Score(128, 32, 27)
    # A two-bar question and reply, traded between the two sides of the field.
    harmony = [(38,[57,61,64,66]), (40,[56,59,62,66]),
               (42,[57,61,64,68]), (37,[56,59,61,64])]
    hooks = [[(0,69,.7),(1,73,.32),(1.5,76,.85),(3,73,.4)],
             [(.5,71,.6),(1.5,68,.4),(2.5,66,1.15)],
             [(0,69,.7),(1,73,.32),(1.5,76,.7),(2.5,80,.35),(3,78,.8)],
             [(.5,76,.7),(1.5,73,1.45)]]
    for b in range(27):
        end = b == 26
        root, chord = harmony[2 if end else b%4]
        t = lambda beat: s.t(b,beat)
        full = 8 <= b < 16 or 18 <= b < 26
        if full or b in (4,5,6,7):
            for j in range(2 if b==7 else 4):
                s.kick(t(j), .76 if full else .58)
                if j%2: s.hit('drums', t(j)+.009, c.snare, .29)
                s.hit('drums',t(j+.51),c.hat,.24,(-1)**j*.26,open_=j==3)
                if full and b%4 in (2,3):
                    s.hit('drums',t(j+.78),c.shaker,.058,.34)
            for j in ([.5,1.5] if b==7 else [.5,1.5,2.5,3.25,3.6]):
                s.play('bass',t(j),c.synth_bass,root+(12 if j==3.25 else 0),
                       .18 if j<3 else .105,gain=.39 if j<3 else .26)
        elif b%2==0:
            s.play('bass',t(0),c.synth_bass,root,1.25,gain=.21)
        for j,n in enumerate(chord):
            s.play('space',t(0),c.piano,n,1.18,gain=.135 if full else .21,pan=(j-1.5)*.33)
            if full:
                for a in (.5,2.5):
                    s.play('keys',t(a),c.synth_pluck,n,.18,gain=.205,pan=(j-1.5)*.45,cut=1450)
        if full or b<4 or b==16:
            for a,n,d in hooks[b%4]:
                if not full and a>1.5: continue
                sound = lead if full else c.piano
                s.play('hook',t(a),sound,n,d*s.beat,gain=.245 if full else .32,pan=.11*(-1)**b)
                s.play('keys',t(a+.75),sound,n,.12,gain=.057,pan=-.67*(-1)**b)
        if b in (7,17):
            s.play('space', t(0), c.riser, 3*s.beat, gain=.095,top=2800)
        if b in (8,18,26):
            s.hit('drums', t(0), c.crash, .065)
        if end:
            s.kick(t(0),.63)
            for i,n in enumerate([66,73,78]):
                s.play('hook',t(i*.25),c.piano,n,1.42,gain=.35)
    render(s,'apex',28,.86)



def fortress():
    s = c.Score(108, 28, 77)
    # A 3+3+2 grouping under a long horn line. Five bars from the watch to the release.
    chords = [(38,53,57,62),(34,53,58,62),(41,53,57,60),(36,52,55,60),
              (31,50,55,58),(34,50,53,58),(33,52,57,61),(38,53,57,62)]
    calls = [[(0,62,2.2),(2.5,65,.4),(3,69,.82)],
             [(0,70,2.75),(3,65,.8)],
             [(0,69,1.25),(1.5,67,.8),(2.5,65,1.2)],
             [(0,64,3.1)],
             [(0,62,1.3),(1.5,67,1.25),(3,70,.85)],
             [(0,74,2.25),(2.5,72,.4),(3,70,.8)],
             [(0,69,1.3),(1.5,64,.85),(2.5,61,1.15)],
             [(0,62,3.1)]]
    for b,k in enumerate([0,1,4,6,0,1,2,3,4,5,6,7,4,5,6,0,1,2,3,4,5,6,7]):
        root,*notes = chords[k]
        assault = 4<=b<11 or 15<=b<=21
        t = lambda beat: s.t(b,beat)
        for j,n in enumerate(notes):
            s.play('space', t(0), c.strings,n,1.9,gain=.112 if assault else .085,
                   bright=.62,attack=.22,pan=(j-1)*.43)
        if b<=3 or b in (11,12,13,14,22):
            for j,n in enumerate(notes):
                s.play('hook',t(j*.5),c.piano,n+12,1.3,gain=.24,pan=-.28+j*.24)
        if b not in (11,14):
            s.play('bass',t(0),c.timpani,root,gain=.25)
        if b in (0,4,15,22):
            s.hit('drums',t(0),c.boom,.36)
            s.hit('drums',t(0),c.crash,.052)
        if assault or b in (2,3,12,13,14):
            for j in range(5 if b==14 else 8):
                strong = j in (0,3,6)
                n = root+12 if strong else notes[0 if j%2 else 1]
                s.play('keys',t(j*.5),c.spiccato,n,.145,gain=.43 if strong else .19,
                       pan=-.34 if strong else .36)
                if strong or (b in (3,10,21) and j==7):
                    s.hit('drums',t(j*.5),c.taiko,.43 if j==0 else .285,
                          pitch=65 if j==0 else 103,decay=.27,pan=.12*(-1)**j)
        if assault or b==22:
            for a,n,d in calls[k]:
                s.play('hook',t(a),c.brass,n-12,d*s.beat,gain=.43,bright=.56)
                if b>=15:
                    s.play('hook',t(a),c.strings,n,d*s.beat,gain=.19,attack=.072,
                           bright=.7,release=.29,pan=-.2)
        if b in (3,14,21):
            s.hit('space',t(0),c.swell,.115,length=3.5*s.beat)
    render(s,'fortress',24,1.34)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True, parents=True)
    apex()
    fortress()
