"""Long-form electronic revoicing using only the supplied recording for timing and pitch."""
from promo_match_edit import SOURCE,DIGEST,RATE,OUT,STEP
from promo_electronic import kit,c
from scipy.io.wavfile import write,read
from scipy import signal,ndimage
import subprocess as sp, hashlib, imageio_ffmpeg, sys, numpy as np
FF=imageio_ffmpeg.get_ffmpeg_exe()
R=RATE
def decode(start,d):
    return np.frombuffer(sp.check_output([FF,'-v','error','-ss',str(start),'-i',SOURCE,
        '-t',str(d),'-ar',str(R),'-ac','2','-f','f32le','-']),'<f4').reshape(-1,2)
def voice():
    x=decode(0,6.77).copy()
    # The same backing recurs without the announcer. Align it at sample resolution.
    ref=decode(227,2.5)
    a,b=round(5.85*R),round(6.675*R)
    i=signal.correlate(ref.mean(1),x[a:b].mean(1),'valid').argmax()
    t=np.arange(len(x)-5*R)/R
    j=i-round(.85*R)
    x[5*R:]-=ref[j:j+len(t)]*np.clip(t-.62,0,1)[:,None]
    y=c.filt(x.mean(1),'high',146,4)
    y[-13440:]*=np.linspace(1,0,13440)**2
    return y/max(abs(y))*.73

def carrier(x,mode):
    # Read all active partials every 10 ms; per-band envelopes keep source articulation.
    z=signal.resample_poly(x.mean(1),1,4)
    win=1536
    hop=120
    _,_,spec=signal.stft(z,12000,nperseg=win,noverlap=win-hop,nfft=4096)
    mag=abs(spec)
    notes=np.arange(51,82)
    freqs=c.hz(notes)
    def bins(ratio):
        return mag[np.rint(freqs*ratio/12000*4096).astype(int)]
    energy=bins(1)+.34*bins(2)+.14*bins(3)
    energy=np.maximum(0,energy-.62*(bins(.95)+bins(1.05))*.5)
    energy=ndimage.gaussian_filter1d(energy,1.2,axis=1)
    loud=energy.max(axis=0)
    tone=np.maximum(energy-.36*loud,0)
    tone*=np.minimum(2.2,.07/(.001+np.linalg.norm(tone,axis=0)))
    tone=ndimage.gaussian_filter1d(tone,1.5,axis=1)
    out=np.zeros((len(z),2),'f')
    t=np.arange(len(z),dtype='f')/12000
    for n,f,env in zip(notes,freqs,tone):
        amp=np.interp(t,np.arange(len(env))*.01,env)
        q=np.float32(2*np.pi*f)*t
        fm=np.sin(q+.62*np.sin(2*q))
        pluck=np.sin(q+.51*np.sin(q))+.22*np.sin(2*q)
        wide=np.sin(q)+.36*np.sin(2*q)+.19*np.sin(3*q)
        w=[fm,pluck,wide][mode]
        v=w*amp*(.85 if n<57 else .74 if n>75 else 1.)
        pan=.24*np.sin(n*2.1)
        out[:,0]+=v*(1-pan)
        out[:,1]+=v*(1+pan)
    return signal.resample_poly(out,4,1,axis=0)[:len(x)]

def shape(x,mode):
    # Drum transients retain their original phase; re-colour the bass by waveshaping.
    sub=c.filt(c.filt(x,'low',137,5),'high',37,3).mean(1)
    bass=c.filt(np.tanh(sub*[6,8,10][mode]),'low',480)[:,None]
    raw=carrier(x,mode)
    f,t,z=signal.stft(x.T,R,nperseg=1536,noverlap=1152)
    a=abs(z).mean(0)
    transient=ndimage.median_filter(a,(15,1))
    bed=ndimage.median_filter(a,(1,17))
    mask=transient**2/(transient**2+bed**2+1e-12)
    drums=signal.istft(z*mask,R,nperseg=1536,noverlap=1152)[1].T[:len(x)]
    # Suppress the sustained cymbal wash between hits, preserving drum attacks.
    drums=c.filt(drums,'high',125)
    body=signal.sosfiltfilt(signal.butter(3,2750,fs=R,output='sos'),drums,axis=0)
    env=np.sqrt(ndimage.uniform_filter1d(np.mean(drums**2,axis=1),720).clip(0))
    gate=np.clip((env-.007)/.028,0,1)[:,None]
    drums=body*(.52+.48*gate)+(drums-body)*(.09+.37*gate)
    ref=c.filt(c.filt(x,'high',200),'low',5400)
    # Preserve a quiet guide for glides and consonant-like attacks between pitches.
    y=raw*2.65+ref*.105+bass*.228+drums*.41
    # Drive the electronic kit with recorded attacks. Do not impose a second backbeat.
    sounds=kit(1,np.random.default_rng(2027))
    for i in range(0,round(len(x)/(STEP*R)),2):
        at=round(i*STEP*R)
        sl=slice(at,at+round(.126*R))
        level=np.sqrt(np.mean(sub[sl]**2))
        bright=np.sqrt(np.mean(drums[sl]**2))
        def hit(j,gain):
            n=min(len(x)-at,len(sounds[j]))
            y[at:at+n]+=sounds[j][:n,None]*gain
        if i%16==0 and bright>.009:
            hit(1,min(.168,bright*6))
        if level>.036 and i%4==2:
            hit(0,min(.46,level*4.1))
    return y

def save(name,y):
    write(OUT/name,R,np.int16(np.clip(y,-.999,.999)*32767))

if __name__=='__main__':
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest().upper()==DIGEST
    save('voice_only.wav',voice())
    if 'demo' in sys.argv:
        for k,start in enumerate([20.38,61.53,102.67]):
            save(f'beat{k}.wav',shape(decode(start,13.714),k))

def long_track():
    # Full contiguous takes. The repeated backing at 111.067375 s is in the source.
    # Render in overlapping eight-bar blocks to bound memory; never reset the playhead
    # at a view change. Phase offsets follow the measured repeats of the backing.
    result=np.zeros((300*R,2),'f')
    def take(dest,origin,duration,modes,fade=.22):
        first=round(dest*R)
        length=round(duration*R)
        block=round(128*STEP*R)
        raw=decode(origin,duration+.04)
        audio=np.zeros((length,2),'f')
        for j in range(0,length,block):
            stop=min(length,j+block+4800)
            y=shape(raw[j:stop],modes[(j//block)%len(modes)])
            if j:
                n=min(4800,len(y))
                w=np.linspace(0,1,n)[:,None]
                y[:n]=y[:n]*w+audio[j:j+n]*(1-w)
            audio[j:stop]=y
            print(round(dest+j/R,2),flush=True)
        audio[:480]*=np.linspace(0,1,480)[:,None]
        n=round(fade*R)
        audio[-n:]*=np.linspace(1,0,n)[:,None]**2
        result[first:first+length]+=audio
    def opening(): take(0,20.3842857,25.18,[0,1],.62)
    def first(): take(32,6.67,111.067375,[1,2,0,1,2,1,0,2],.035)
    def second(): take(143.067375,117.737375,77.732625,[2,0,1,2,1,0],.46)
    def win(): take(220.8,102.67,6.8,[1],.65)
    def lan(): take(227.6,228.78877+16*12/7,54,[0,1,2,0],.5)
    def end(): take(281.6,102.67,13.05,[2],.57)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda work:work(),[first,second,lan,opening,win,end]))
    # A very short reverse tail from the new instrumentation leads into the first attack.
    n=round(.46*R)
    result[32*R-n:32*R]=c.filt(result[32*R:32*R+n][::-1],'low',1650)*(.22*np.linspace(0,1,n)**2)[:,None]
    # End on the last chord, with the QR held over its decay.
    end=round(294.4*R)
    for j in range(1,12):
        gap=round(j*4*STEP*R)
        result[end+gap-20571:end+gap]+=result[end-20571:end]*.67**j
    result[-R:]*=np.linspace(1,0,R)[:,None]
    y=c.limit(result*10**((-15-c.loudness(result))/20),.755)
    print('score loudness',c.loudness(y),flush=True)
    save('continuous.wav',y)
    sp.run([FF,'-y','-v','error','-i',OUT/'continuous.wav','-b:a','320k',OUT/'continuous.mp3'],check=True)

if __name__=='__main__' and 'full' in sys.argv:long_track()
