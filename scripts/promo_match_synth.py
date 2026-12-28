"""Electronic re-instrumentation of the user-supplied match recording.
Run python scripts/promo_match_synth.py. No samples of the backing mix go to the master.
The local transcription and its amplitude followers refer exclusively to that recording.
"""
import hashlib
import subprocess
import numpy as np
from scipy import signal, ndimage
from scipy.io.wavfile import write
from promo_match_edit import SOURCE, DIGEST, RATE, STEP, ORIGIN, tick, OUT, imageio_ffmpeg
from promo_electronic import kit, gate, clock, c, phase
from promo_listen import export

TITLE = '09-对战主题-电子变奏'
# Local onset guide, units are sixteenths measured from each source phrase.
A = [(0,60),(3,62),(6,63),(17,60),(24,58),(38,57),(50,53),(54,60),
     (66,63),(68,62),(70,63),(84,65),(88,67),(124,None)]
B = [(0,62),(2,64),(6,65),(18,62),(24,60),(38,59),(50,55),(56,62),
     (67,64),(70,65),(84,67),(89,69),(120,62)]
C = [(0,62),(2,64),(7,65),(16,None),(24,60),(38,59),(49,None),(56,62),
     (67,64),(70,65),(85,67),(89,69),(120,None)]
# Root and supporting pitches from the same changes, without doubled octaves.
LOW = [(0,36,55,60),(6,32,51,60),(24,34,53,62),(38,29,53,60),
       (56,32,51,60),(70,39,58,63),(88,31,55,60),(104,31,55,59),(112,38,50,59),(120,35,54,62)]
HIGH = [(0,38,57,62),(6,34,53,62),(24,36,55,64),(38,31,55,62),
        (56,34,53,62),(70,29,53,60),(88,33,52,62),(104,33,52,61),(120,38,57,62)]
BLOCKS = [(8,A,LOW),(32,B,HIGH),(56,C,HIGH[:-1])]
SIN, TAU = np.sin, 2*np.pi


def follow(src, n, note):
    # Narrow-band envelopes from the two strongest octaves, sampled every 5 ms.
    t = np.arange(n)/RATE
    z = src[:n]
    e = np.zeros(n)
    for mul in (1,2):
        a = z*np.exp(-1j*TAU*c.hz(note)*mul*t)
        e += np.abs(ndimage.uniform_filter1d(a,1920))
    return ndimage.gaussian_filter1d(e[::240],2)


def solo(t, note, mode, env):
    freq = c.hz(note)
    p = phase(freq*(1-.024*np.exp(-t/.009)+.003*np.sin(32*t)*np.clip((t-.16)*4,0,1)))
    # Switch from hollow FM keys to a wide pulse pair with a rounded attack.
    fm = SIN(p+(.27+1.36*np.exp(-t/.049))*SIN(2*p))+.2*SIN(2*p)
    glow = sum((SIN(h*p)+.48*SIN(h*p*1.004)+.48*SIN(h*p*.996))/h
               for h in range(1,8))*.51
    body = [.78,.22,.36][mode]*fm+[.22,.85,.66][mode]*glow
    if mode==2:
        body += .2*SIN(p+.72*SIN(3*p)*np.exp(-t/.095))
    amp = np.interp(t, np.arange(len(env))*.005, env/(np.percentile(env,88)+1.e-8))
    amp = .68+.32*np.minimum(amp,1.1)
    return c.filt(body,'low',3100)*gate(t,.036,.005)*amp*(.8+.2*np.exp(-11*t))


def synth_bass(t,n,mode):
    p=phase(c.hz(n)*(1+.22*np.exp(-t/.009)))
    depth=[1.9,1.15,2.45][mode]*np.exp(-t/.055)
    y=SIN(p)+.48*SIN(2*p+depth*SIN(p))+.16*SIN(3*p)
    return c.filt(np.tanh(y*1.3),'low',560)*gate(t,.029,.003)


def render():
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest().upper()==DIGEST
    raw=subprocess.check_output([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-xerror',
        '-i',SOURCE,'-t','117','-ar',str(RATE),'-ac','1','-f','f32le','-'])
    src=np.frombuffer(raw,np.float32)
    size=tick(384)
    beat,sub,lead,keys=[np.zeros((size,2)) for _ in range(4)]
    duck=np.ones(size)
    sounds=kit(1,np.random.default_rng(2027))
    checks=[]

    def put(bus,step,x,gain,pan=0):
        i=tick(offset+step)
        n=min(size-i,len(x))
        if n>0:
            bus[i:i+n]+=x[:n,None]*gain*np.sqrt([1-pan,1+pan])

    for mode,(bar,melody,changes) in enumerate(BLOCKS):
        offset=mode*128
        start=round(ORIGIN*RATE)+tick(bar*16)
        phrase=src[start:start+tick(128)]
        for (k,n),(end,_) in zip(melody,melody[1:]+[(128,None)]):
            if n is None: continue
            length=tick(end)-tick(k)
            t=np.arange(length)/RATE
            env=follow(phrase[tick(k):],length,n)
            checks.append((offset+k,end-k,n))
            y=solo(t,n,mode,env)
            if end-k>10:
                # Keep the pitch intact and pulse the sustained note on the source grid.
                sweep=.5+.5*np.cos(TAU*t/(STEP*4))
                warm=c.filt(y,'low',c.hz(n)*1.25)
                y=(.76+.24*sweep)*(.68*y+.32*(sweep*y+(1-sweep)*warm))
                if end-k>=16:
                    for hz,pan in [(-2.4,-.76),(2.4,.76)]:
                        halo=SIN(TAU*(c.hz(n)+hz)*t)*gate(t,.06,.21)
                        put(keys,k,halo*(1-sweep),.073,pan)
            put(lead,k,y,.36)
            for lag,vol,pan in [(3,.063,-.55),(6,.03,.65)]:
                put(keys,k+lag,c.filt(y,'low',1700),vol,pan)
            if mode and end-k>=6:
                put(keys,k,SIN(TAU*c.hz(n+12)*t)*gate(t,.025,.004)*np.exp(-t/.14),.074,.31)
        for (k,n,third,fifth),(end,*_) in zip(changes,changes[1:]+[(128,)]):
            # Re-articulate sustained bass in the pockets between the original accents.
            pulses=sorted({k,*[i for i in range(k+3,end-1) if i%16 in (2,6,10,14)]})
            for i,j in zip(pulses,pulses[1:]+[end]):
                if mode==2 and (16<=i<24 or 49<=i<56 or i>=120): continue
                t=clock(min(j-i,3.65)*STEP)
                put(sub,i,synth_bass(t,n,mode),(.427 if i==k else .337)*(.8 if mode==0 and i<64 else 1))
            for i in range(k,end):
                if i%16 not in ([6,14],[2,6,10,14],[3,10,14])[mode]: continue
                if any(abs(i-a)<1.5 for a,_ in melody): continue
                if mode==2 and (16<=i<24 or 49<=i<56 or i>=120): continue
                for pitch,pan in [(third,-.55),(fifth,.55)]:
                    t=clock(.195)
                    p=TAU*c.hz(pitch)*t
                    x=SIN(p+.63*SIN(2*p))*np.exp(-t/.078)*gate(t,.022,.002)
                    put(keys,i,x,.156,pan)
        for b in range(8):
            # The syncopated low accents, backbeat and pauses follow the recorded bars.
            for j in range(16):
                i=b*16+j
                if (mode==2 and (16<=i<24 or 49<=i<56 or i>=120)) or (mode==0 and i>=124): continue
                kicks=([0,6,10,14] if b%2==0 else [0,8,14])
                if mode==1 and b>=4: kicks=[0,4,8,12]
                if j in kicks:
                    put(beat,i,sounds[0],(.72 if j==0 else .57)*(.81 if mode==0 and b<4 else 1))
                    a=tick(offset+i)
                    t=clock(.18)
                    duck[a:a+len(t)]*=1-.8*np.exp(-t/.052)
                if j in (4,12):
                    put(beat,i,sounds[1],.5)
                if j%4==2 or (mode and j in (5,15)):
                    put(beat,i,sounds[3 if j==14 else 2],.164 if j%2==0 else .085,.34*(-1)**(j//2))
                if j in (3,11) and b%2: put(beat,i,sounds[4],.09,-.35)
    # Last phrase rings into a filtered stereo delay, with no new melodic content.
    tail=tick(376)
    for lag,level,pan in [(3,.29,-.6),(6,.13,.6)]:
        i=tick(lag)
        keys[tail:]+=lead[tail-i:size-i]*level*np.sqrt([1-pan,1+pan])
    music=lead*(.82+.18*duck[:,None])+keys
    mix=music+beat+sub*duck[:,None]
    mix[-tick(4):]*=np.linspace(1,0,tick(4))[:,None]**2
    OUT.mkdir(exist_ok=True,parents=True)
    write(OUT/'match_synth.wav',RATE,np.int16(31000*mix/np.max(abs(mix))))
    export(('match_synth',TITLE))
    return checks


if __name__=='__main__':
    render()
