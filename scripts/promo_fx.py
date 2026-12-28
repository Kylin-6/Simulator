"""Cut-centred transitions, frame counts and timing unchanged."""
from pathlib import Path
import av,sys,cv2 as cv,numpy as np,subprocess as sp
import promo_master as m
from promo_story import CACHE,FF,WORK
cv.setNumThreads(3)
# Angles in degrees. Preserve unobstructed play on both sides of each event.
moves=[
 (18.8,'push',0,8),
 (22.8,'blade',1,11),(32,'push',0,9),(34.7,'iris',0,8),(49.55,'roll',4,11),
 (60.283,'blade',-1,9),(66.283,'pull',0,10),(75.717,'roll',-5,12),
 (84,'push',0,8),(90.867,'blade',1,9),(105.15,'pull',0,10),
 (121.15,'blade',-1,9),(129.15,'roll',4,10),(130.65,'iris',0,8),
 (137.15,'blade',1,10),(143.25,'push',0,6),(145.15,'iris',0,11),
 (153.15,'roll',-4,10),(161.15,'push',0,8),(169.15,'blade',-1,8),
 (177.15,'pull',0,8),(185.15,'roll',3,10),(194.45,'push',0,7),
 (204.05,'blade',1,11),(219.25,'pull',0,10),(232.8,'blade',1,9),
 (243.6,'push',0,7),(249.8,'pull',0,8),(254.8,'blade',1,7),
 (260.2,'push',0,7),(264.2,'pull',0,7),(271.6,'iris',0,9),(274,'blade',-1,11),
 (281.6,'pull',0,10),(289.6,'blade',1,11)]
def ease(x):
    return x*x*(3-2*x)
def warp(im,t,angle=0,scale=.14):
    if t<=.001:return im
    s=1+t*(scale+.017*abs(angle))
    M=cv.getRotationMatrix2D((960,540),angle*t,s)
    return cv.warpAffine(im,M,(1920,1080),borderMode=cv.BORDER_REPLICATE)
def cross(seq,kind,angle):
    n=len(seq)//2
    frames=[f.to_ndarray(format='bgr24',src_colorspace='ITU709') for f in seq]
    if kind=='blade':
        # A narrow diagonal light seam follows the reveal.
        y,x=np.mgrid[:1080,:1920].astype('f')
        ramp=(x+375*y/1080) if angle>0 else (1919-x+375*y/1080)
    if kind=='iris':
        y,x=np.mgrid[:1080,:1920].astype('f')
        ramp=cv.magnitude(x-960,y-540)
    for j in range(2*n):
        u=ease(j/(2*n-1))
        before=frames[min(j,n-1)]
        after=frames[max(j,n)]
        if kind in ['blade','iris']:
            r=u*(2400 if kind=='blade' else 1180)-35
            mask=cv.convertScaleAbs(np.clip(r-ramp+22,0,44),alpha=255/44)
            a=warp(before,u,0,.052)
            b=warp(after,1-u,0,.072)
            m3=cv.cvtColor(mask,cv.COLOR_GRAY2BGR)
            p=cv.add(cv.multiply(a,cv.bitwise_not(m3),scale=1/255),cv.multiply(b,m3,scale=1/255))
            if 0<j<2*n-1:
                line=cv.inRange(ramp,r-3,r+3)
                p=cv.add(p,(28,152,117),mask=line,dst=p)
                if kind=='blade':
                    tail=cv.inRange(ramp,r+18,r+34)
                    p=cv.add(p,(93,24,54),mask=tail,dst=p)
        else:
            v=ease(np.clip((u-.29)/.42,0,1))
            a=warp(before,u if kind!='pull' else 0,angle,.22)
            b=warp(after,1-u if kind!='push' else 0,-angle,.24)
            p=cv.addWeighted(a,1-v,b,v,9*np.sin(np.pi*v))
        yield p

def source(names):
    for name in names:
        with av.open(str(CACHE/(name+'.mp4'))) as f:
            v=f.streams.video[0];v.thread_type='AUTO';v.thread_count=5
            yield from f.decode(video=0)
def process(names,offset):
    stream=iter(source(names))
    i=offset
    for t,k,a,n in moves:
        cut=round(t*60)
        if cut<offset or (offset==0 and cut>=14232):continue
        while i<cut-n:
            f=next(stream)
            if i==13391:last=f
            if 13392<=i<13404:
                # Prevent a 12-frame flash of the result table during fade-out.
                f=cv.convertScaleAbs(last.to_ndarray(format='bgr24'),alpha=(13403-i)/12)
            yield f
            i+=1
        group=[next(stream) for _ in range(2*n)]
        if t==204.05:
            # Remove the six frames of a separate angle in the original montage.
            group[n:n+6]=[group[n+6]]*6
        yield from cross(group,k,a)
        i+=2*n
        print(t,k,flush=True)
    yield from stream
if __name__=='__main__':
    m.WORK=CACHE
    if 'first' in sys.argv:
        import shutil
        shutil.copyfile(WORK/'showcase.mp4',CACHE/'showcase.mp4')
        sp.run([FF,'-v','error','-y','-t','36','-i',WORK/'return.mp4','-c','copy',CACHE/'battle.mp4'],check=True)
        sp.run([FF,'-v','error','-y','-ss','22','-i',WORK/'open.mp4','-c','copy',CACHE/'body.mp4'],check=True)
        m.encode('first_fx',process(['intro','body','showcase','battle','bridge'],0),14232)
    if 'last' in sys.argv:
        m.encode('last_fx',process(['online','platforms'],14232),3768)
