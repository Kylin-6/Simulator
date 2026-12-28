"""Dual-client intercut using the two local APK / Windows recording sessions."""
from bisect import bisect_right
from functools import lru_cache
import sys, os
from pathlib import Path
import cv2 as cv
import numpy as np
from promo_master import BUILD, WORK, frame, read, encode

STAGE=BUILD/'soul-crossplay'
sys.path.insert(0,str(STAGE))
os.chdir(STAGE)
from duet import background, lines, tx, white, lime, grey, duo15, banner, device, red, blue, photo
cv.setNumThreads(1)
class Recording:
    def __init__(self, base):
        self.base=base
        log=(base/'pc.log').read_text('utf8').splitlines()
        def timestamp(prefix):
            return next(int(s.split()[-1])/1000 for s in log if s.startswith(prefix+' '))
        go=timestamp('go')
        delay=go-timestamp('record command')
        self.frames=[[(row[2]-go,row[0]) for row in read(base/'time.json')],
                     [(row[0]-delay,row[1]) for row in read(base/'android.json')]]
        self.t=[[t for t,_ in seq] for seq in self.frames]
    def get(self,idx,t):
        i=bisect_right(self.t[idx],t+1e-7)-1
        assert 0<=i and t<=self.t[idx][-1]+.05,(idx,t)
        path=self.base/('mobile' if idx else 'desk')/('%d.jpg'%self.frames[idx][i][1])
        return photo(str(path))

first=Recording(BUILD/'mobile-pace/film32')
second=Recording(STAGE/'take15')
# The numbers drawn by each client change on different captured frames.
anchors=np.array(read(Path(__file__).with_name('promo_sync.json'))['anchors'])[2:,:2]
def sync(index):
    return [first.get(j,np.interp(index,np.arange(-3,15),anchors[:,j])) for j in [0,1]]

# Absolute edit time, view, source time, caption.
LAN=[
 (237.2,'ready',0,'红 3 和红 7 已准备'),
 (240.6,'self',-8.05,'双端赛前自检'),
 (243.6,'pair',-3,'开赛倒计时'),
 (246.6,'pair',0,'3 号先行，7 号跟进'),
 (249.8,'mobile',3.26,''),
 (252.6,'pc',5.65,''),
 (255,'mobile',8.68,''),
 (258.3,'pair',12,'步兵与哨兵协同开火'),
 (259.65,'mobile',13.79,''),
 (261.6,'pc',16.1,''),
 (263.85,'mobile',18.95,''),
 (266.25,'mobile',29.65,''),
 (268.65,'cover',24.85,'另一局   /   哨兵接战'),
 (271,'revive',27.2,'步兵等待复活，哨兵继续接战')]
def layout(i):
    st,mode,u,label=next(q for q in LAN[::-1] if i>=frame(q[0]))
    dt=(i-frame(st))/60
    t=u+dt
    p=cv.convertScaleAbs(background(i/60,2),alpha=.72)
    if mode in ['ready','pair','self','revive']:
        lines(p,i/60,'LAN    /    WINDOWS   +   ANDROID')
        if mode=='ready':
            imgs=[photo(str(first.base/file)) for file in ('bothPC.jpg','bothMobile.png')]
        elif mode=='pair': imgs=sync(t)
        elif mode=='self': imgs=[first.get(j,t) for j in [0,1]]
        else:
            times=np.array([[27.044220,27.346],[28.010003,28.191],[29.026747,29.340],[30.026735,30.414],[31.026781,31.412]])
            imgs=[second.get(0,t),second.get(1,np.interp(t,times[:,0],times[:,1]))]
        duo15(p,t,label,*imgs)
    else:
        k=int(mode=='mobile')
        if mode=='cover':
            tx(p,label,45,100,91,lime)
            banner(p,1215,91,0)
            im=second.get(0,t)
        else:
            banner(p,83,90,k)
            banner(p,1270,90,1-k,False)
            im=first.get(k,t)
        device(p,im,960,555 if k else 523,1380 if k else 1320,bool(k))
    tx(p,'红方 AI    01 重装    04 步兵    06 指挥手',26,101,1025,red,'mid')
    tx(p,'蓝方 AI    01 重装    03 / 04 步兵    06 指挥手    07 哨兵',26,1820,1025,blue,'mid',1)
    return p

if __name__=='__main__':
    if 'proof' in sys.argv:
        images=[cv.resize(layout(frame(t)),(480,270),interpolation=cv.INTER_AREA)
                for t in [238,240.61,241.9,243.55,244,245.1,246.5,248,249.7,251,253.2,256,
                          258.5,259.6,260,262,264.8,267.5,269,271.5,273.9]]
        for j in range(3):
            q=images[7*j:7*j+7]+[np.zeros_like(images[0])]
            cv.imwrite(str(WORK/f'pairproof{j}.jpg'),np.vstack([np.hstack(q[i:i+2]) for i in range(0,8,2)]))
    else:
        encode('players',(layout(i) for i in range(frame(237.2),frame(274))),2208)
