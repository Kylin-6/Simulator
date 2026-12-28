"""Windows 0.8.8 and mobile.33 LAN captures. Use original recording timestamps."""
import os,sys
from pathlib import Path
import numpy as np,cv2 as cv
import promo_master as master
from promo_story import CACHE,OUT
from motion import bg,tx,white,lime,purp,grey,curve,ease,photo,device,lines,lead
os.chdir(master.BUILD/'soul-crossplay')
from duet import banner,duo15,red,blue
from promo_players import Recording
master.WORK=CACHE
LAN=CACHE/'lan'

def still(name):
    return photo(str(LAN/name))

def back(t):
    p=bg.copy()
    for j in range(3):
        x=int((t*140+j*875)%2610)-240
        cv.line(p,(x,0),(x-460,1080),(93,45,59),2,cv.LINE_AA)
    return p

def finish():
    for i in range(936):
        t=i/60
        p=back(t)
        if t<7.6:
            lines(p,t,'MULTIPLAYER   /   ANDROID')
            a=t>=3.8
            d=t-3.8 if a else t
            lead(p,d,'02   /   同一网络' if a else '01   /   异地组队','局域网直连' if a else '加入云房间',
                 '输入电脑房主的地址' if a else '用房间号加入队伍',x=82,y=479,size=75)
            tx(p,'安卓端仍在优化中',34,102,701,lime,'mid')
            im=still('mobileAddress.png' if t>5.3 else 'mobileStart.png').copy()
            x1,y1,x2,y2=(205,491,1068,611) if a else (205,200,1068,304)
            u=ease((d-.37)/.54)
            if u:
                cv.rectangle(im,(x1,y1),(x1+round((x2-x1)*u),y2),lime[::-1],3,cv.LINE_AA)
            device(p,im,1236,532,1100+round(42*curve(d/3.8)),True)
        else:
            lines(p,t,'ARTINX-Soul   /   0.8.8')
            d=t-7.6
            tx(p,'选你的平台',67,92,241,white)
            for j,(name,note) in enumerate([('Windows','电脑端'),('macOS','电脑端'),('Android','仍在优化中'),('Web','网页试玩')]):
                y=395+115*j
                b=ease((d-.14*j)/.37)
                cv.line(p,(112,y+55),(676,y+55),(103,60,86),2)
                tx(p,name,49,90+round(36*b),y,lime if j==2 else white,'fat',alpha=b)
                tx(p,note,29,683,y,lime if j==2 else grey,'mid',1,b)
            device(p,still('bothPC.jpg'),1299,440,918+round(41*curve(d/8)),False)
            device(p,still('bothMobile.png'),1166,744,716+round(51*curve(d/8)),True)
        yield p
    yield from master.master_frames([(17376,18000,17376)])

if __name__=='__main__' and 'finish' in sys.argv:
    master.encode('platforms',finish(),1560)

VIEWS=[
 (237.2,'ready',0,'红 3 和红 7 已准备'),
 (240.6,'check',-10,'双端赛前自检'),
 (243.6,'pair',-3,'开赛倒计时'),
 (246.6,'pair',0,'3 号先行，7 号跟进'),
 (249.8,'mobile',3.5,'触控自瞄'),
 (251.6,'pc',4.95,'哨兵掩护步兵'),
 (253.1,'mobile',6.32,'侧移'),
 (254.8,'pair',8,'步兵锁定前哨，哨兵开火'),
 (256.3,'pc',9.6,'前哨争夺'),
 (260.2,'pc',14.6,'前哨争夺'),
 (264.2,'pc',19.6,'哨兵近身还击'),
 (269.8,'pc',25.2,'等待复活'),
 (271.6,'pc',37.35,'重返赛场')]

def players():
    race=Recording(LAN/'D')
    pre=Recording(LAN)
    anchors=np.array([[-3.189,-3.62],[-2.155,-2.624],[-1.127,-1.572],[-.064,-.553]]
                     +[z[:2] for z in master.read(LAN/'D/sync.json')['anchors']]+[[9.95,10.04]])
    for i in range(14232,16440):
        t=i/60
        start,mode,u,title=next(v for v in reversed(VIEWS) if t>=v[0])
        d=t-start
        s=u+d
        p=back(t)
        if mode in ['ready','check','pair']:
            lines(p,t,'LAN   /   WINDOWS   +   ANDROID')
            if mode=='ready':
                imgs=[still('D/'+name) for name in ['bothPC.jpg','bothMobile.png']]
            elif mode=='check':
                imgs=[pre.get(j,s) for j in [0,1]]
            else:
                imgs=[race.get(j,np.interp(s,np.arange(-3,11),anchors[:,j])+.0006) for j in [0,1]]
            duo15(p,t,title,*imgs)
        else:
            idx=int(mode=='mobile')
            banner(p,83,90,idx)
            banner(p,1270,90,1-idx,False)
            tx(p,title,32,960,92,lime,'mid',.5)
            w=round((1370 if idx else 1310)+28*curve(d/3.5))
            device(p,race.get(idx,s),960,549 if idx else 520,w,bool(idx))
        tx(p,'红方 AI    01 重装    04 步兵    06 指挥手',26,101,1025,red,'mid')
        tx(p,'蓝方 AI    01 重装    03 / 04 步兵    06 指挥手    07 哨兵',26,1820,1025,blue,'mid',1)
        yield p

if __name__=='__main__' and 'players' in sys.argv:
    master.encode('online',players(),2208)
