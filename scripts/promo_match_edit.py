"""Edit only the project-supplied match recording. Run python scripts/promo_match_edit.py."""
import hashlib
import subprocess as sp
from pathlib import Path
import imageio_ffmpeg
import numpy as np
from scipy import signal, ndimage
from scipy.io.wavfile import write
from promo_listen import OUT, export

SOURCE = Path(__file__).resolve().parents[1]/'frontend/public/assets/audio/match-bgm.mp3'
DIGEST = '56065AE989FBF303BCCB3C5792BE219A334D341D5270595BE150AADF4B5C89C5'
RATE = 48000
ORIGIN = 6.67
STEP = 60/140/4
NAME = '08-对战原轨-电子重编'


def tick(i):
    return round(i*STEP*RATE)


def split(x):
    # Apply a shared stereo mask so drum rearrangement preserves the centre image.
    args = dict(nperseg=2048, noverlap=1536)
    _,_,z = signal.stft(x.T,**args)
    mag = np.abs(z).mean(0)
    pitched = ndimage.median_filter(mag,size=(1,19))
    hits = ndimage.median_filter(mag,size=(19,1))
    mask = hits**2/(hits**2+1.7*pitched**2+1.e-12)
    drums = signal.istft(z*mask,**args)[1].T[:len(x)]
    return x-drums, drums


def filt(x, hz, kind):
    return signal.sosfiltfilt(signal.butter(2,hz,kind,fs=RATE,output='sos'),x,axis=0)


def extract(src, bar, bars):
    i = round(RATE*ORIGIN)+tick(bar*16)
    return src[i:i+tick(bars*16)].copy()


def smooth(a):
    return ndimage.gaussian_filter1d(a,95,mode='nearest',truncate=3)


def edit(src, start, bars, mode):
    x = extract(src,start,bars)
    music, hits = split(x)
    center = music.mean(1,keepdims=True)
    side = music-center
    # Keep the tune continuous. Sculpt the low end and stereo edges separately.
    lead = filt(center,(285,2900),'bandpass')
    bass = filt(music,175,'lowpass')
    air = filt(music,5600,'highpass')
    core = music-.17*side+.22*lead-.23*air
    groove = np.ones(len(x))
    drum_gain = np.ones(len(x))
    accents = np.zeros_like(x)
    for bar in range(bars):
        for s in range(16):
            k = bar*16+s
            sl = slice(tick(k),tick(k+1))
            if mode=='break':
                groove[sl]=[1,.12,.44,.99,.25,.87,.16,.94,1,.15,.85,.26,.86,.18,.9,.25][s]
                drum_gain[sl]=.38
            else:
                groove[sl]=[.85,.62,.96,1][s%4]
                drum_gain[sl]=1.09 if s in (0,4,8,12) else .87
            if mode=='out' and bar==bars-1: continue
            if mode=='break':
                pattern = [{0:0,3:0,6:6,8:8,11:0,14:6},
                           {0:0,2:6,5:0,8:8,10:6,13:0,15:6}][bar%2]
            else:
                pattern = {3:0,11:8} if bar%2==0 else {6:0,14:8}
            if s in pattern:
                # Re-trigger transients taken from this recording, with tiny edge fades.
                j=tick((bar//2)*32+pattern[s])
                a=tick(k)
                n=tick(k+1)-a
                clip=hits[j:j+n].copy()
                clip*=signal.windows.tukey(n,.19)[:,None]
                accents[sl]=clip*(1.18 if mode=='break' else .33)
    shaped = core+bass*(smooth(groove)[:,None]-1)
    if mode=='break':
        # Thin the sustained layer for the four-bar drum answer.
        shaped=.57*shaped+.16*lead
        t=np.linspace(0,1,len(x))[:,None]
        shaped+=.32*t**3*(core-filt(core,1200,'lowpass'))
    if mode=='lift':
        # Open the upper mids over the first two bars.
        t=np.minimum(np.arange(len(x))/tick(32),1)[:,None]
        shaped-=.65*(1-t)*(core-filt(core,1550,'lowpass'))
    y=shaped+hits*smooth(drum_gain)[:,None]+accents
    if mode=='break':
        # Two short repeats and a pickup rest before the full theme.
        for k in [60,61,62]:
            n=tick(k+1)-tick(k)
            y[tick(k):tick(k+1)]=y[tick(58):tick(58)+n]*signal.windows.tukey(n,.17)[:,None]*(.92-.22*(k-60))
        y[tick(63):]=0
    if mode=='out':
        y[-tick(5):]*=np.linspace(1,0,tick(5))[:,None]**2
    y[:240]*=np.linspace(0,1,240)[:,None]
    y[-480:]*=np.linspace(1,0,480)[:,None]
    return y


if __name__=='__main__':
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest().upper()==DIGEST
    raw=sp.check_output([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-xerror','-i',SOURCE,
                         '-t','117','-ar','48000','-ac','2','-f','f32le','-'])
    src=np.frombuffer(raw,np.float32).reshape(-1,2)
    parts=[edit(src,*args) for args in [(8,8,'theme'),(16,4,'break'),(32,8,'lift'),(56,8,'out')]]
    y=np.concatenate(parts)
    assert abs(len(y)-48*RATE)<=2
    y=y[:48*RATE]  # Trim one extra sample from rounding the four cuts.
    OUT.mkdir(exist_ok=True,parents=True)
    write(OUT/'match_edit.wav',RATE,np.int16(y/np.max(abs(y))*31000))
    export(('match_edit',NAME))
