"""Rebuild only the changed GOP ranges. Use the official PDF matching config/rules.json."""
import os,sys,hashlib,json,subprocess as sp
from pathlib import Path
import numpy as np, cv2 as cv, av, pymupdf
import promo_gameplay as film
import promo_master as master
from motion import tx,white,lime,purp,grey,curve,ease,bg
CACHE=Path(os.environ.get('PROMO_STORY','D:/ARTINXSoul-story'))
OUT=Path(os.environ.get('STORY_OUTPUT','D:/ARTINXSoul-Online-088'))
OUT.mkdir(exist_ok=True)
WORK=master.WORK
CUTS={0:'rules',96:'manual',150:'arena-plan',210:'rune-plan',270:'lanes',362:'question',
      531:'desktop',826:'launch',861:'loading',969:'ready',1032:'arena',1128:'showroom',1272:'uav3',13404:'online-question',13467:'android-question',13538:'both'}
FF=film.old.FF

def cursor(p,x,y,click):
    points=np.array([(0,0),(1,44),(12,33),(20,51),(28,47),(20,30),(35,30)],np.int32)+[x,y]
    cv.fillPoly(p,[points.astype('int32')],(12,12,12),cv.LINE_AA)
    cv.polylines(p,[points.astype('int32')],True,(255,255,255),2,cv.LINE_AA)
    if 0<click<1:cv.circle(p,(x,y),int(9+39*click),(229,137,31),3,cv.LINE_AA)

def intro():
    site=cv.imread(str(CACHE/'clean.png'))
    assert site.shape==(1080,1920,3)
    source=master.read(master.ROOT/'config/rules.json')['rulebook_2027']['source']
    path=CACHE/'manual.pdf'
    assert hashlib.sha256(path.read_bytes()).hexdigest()==source['sha256']
    for i in range(96):
        zoom=1+.31*curve(i/100)
        x=1060*(1-zoom)
        y=105*(1-zoom)
        p=cv.warpAffine(site,np.float32([[zoom,0,x],[0,zoom,y]]),(1920,1080))
        v=curve((i-12)/63)
        cursor(p,round((492+625*v)*zoom+x),round((173+340*v-64*np.sin(v*np.pi))*zoom+y),(i-81)/14)
        yield p
    with pymupdf.open(path) as pdf:
        assert len(pdf)==144
        last=None
        for start,stop,num,y1,y2 in [(96,150,1,940,1120),(150,210,31,138,390),
                                     (210,270,55,360,676),(270,531,59,138,297)]:
            doc=pdf[num-1]
            pix=doc.get_pixmap(matrix=pymupdf.Matrix(1560/doc.rect.width,1560/doc.rect.width))
            page=cv.cvtColor(np.frombuffer(pix.samples,'uint8').reshape(pix.height,pix.width,3),cv.COLOR_RGB2BGR)
            for i in range(start,stop):
                t=i-start
                a=curve(t/12)
                y=round(y1+(y2-y1)*curve(t/62))
                p=np.full((1080,1920,3),39,'uint8')
                p[76:,180:1740]=page[y:y+1004,:1560]
                if last is not None and t<12:
                    h=round((1-a)*1004)
                    if h:p[76:76+h]=last[-h:]
                    p[76+h:,180:1740]=page[y:y+1004-h,:1560]
                tx(p,source['title'],28,36,38,white,'mid')
                tx(p,f'{num}   /   144',29,1810,38,white,'mono',1)
                if i==stop-1:last=p.copy()
                if i>=350:
                    k=curve((i-350)/36)
                    p=cv.addWeighted(p,1-.92*k,bg,.78*k,0)
                    tx(p,'看完规则，好想现在就打一场。',44,960,425,purp,'mid',.5,k)
                    u=ease((i-379)/36)
                    tx(p,'有没有好玩的 RMUC 2027 模拟器？',86,960,555+round(35*(1-u)),white,'fat',.5,u)
                    cv.line(p,(916,677),(916+round(88*u),677),lime[::-1],6,cv.LINE_AA)
                yield p
    for desk in desktop(p):
        yield desk
    yield from launch(desk)
    yield from master.master_frames([(1272,1320,1272)])

def launch(desk):
    loads=[cv.imread(str(CACHE/f'load{i}.png')) for i in range(5)]
    angles=np.arange(6)*np.pi/3+np.pi/6
    origin=np.array([1337,450])
    def hexagon(radius):
        return np.int32(origin+radius*np.stack([np.cos(angles),np.sin(angles)],axis=1))
    for i in range(840,1032):
        n=sum(i>=s for s in [869,898,931,969])
        p=loads[n].copy()
        if i<875:
            u=(i-840)/35
            rad=95+1780*u**2
            mask=np.zeros((1080,1920),'uint8')
            cv.fillConvexPoly(mask,hexagon(rad),255,cv.LINE_AA)
            p=cv.add(cv.bitwise_and(desk,desk,mask=cv.bitwise_not(mask)),cv.bitwise_and(p,p,mask=mask))
            for delta,col,width in [(98,purp,3),(47,white,5),(0,lime,16),(-24,lime,2)]:
                cv.polylines(p,[hexagon(rad+delta)],True,col[::-1],width,cv.LINE_AA)
            for a in np.linspace(0,2*np.pi,36,endpoint=False):
                d=np.array([np.sin(a),np.cos(a)])
                cv.line(p,tuple(np.int32(origin+d*(rad+108))),tuple(np.int32(origin+d*(rad+108+98*np.sin(9*a)**2))),white,2,cv.LINE_AA)
        if i>870:
            v=curve((i-871)/99)
            x=round(129+572*v)
            cv.line(p,(129,796),(x,796),lime[::-1],7,cv.LINE_AA)
            if i<984:
                cv.circle(p,(x,796),9,white,-1,cv.LINE_AA)
                cv.line(p,(x,777),(x,815),white,2,cv.LINE_AA)
        if i>=993:
            u=curve((i-993)/39)
            q=int(700+1700*u)
            cv.line(p,(700,796),(q,796),lime[::-1],7,cv.LINE_AA)
            for j in range(4):
                x=round(705+u*2220-330*j)
                cv.line(p,(x+320,0),(x-112,1080),[lime,purp,white,lime][j][::-1],(4,38,9,3)[j],cv.LINE_AA)
            if i>=1014:
                wipe=round(2650*curve((i-1014)/18))-420
                cv.fillConvexPoly(p,np.int32([[0,0],[wipe+360,0],[wipe-80,1080],[0,1080]]),(23,8,19),cv.LINE_AA)
                cv.line(p,(wipe+360,0),(wipe-80,1080),lime[::-1],27,cv.LINE_AA)
        yield p
    yield from master.master_frames([(1032,1272,288)])

def desktop(previous):
    # Same SVG as scripts/desktop/pack.py. Stage the desktop without private shortcuts.
    wallpaper=cv.imread(str(Path(os.environ['WINDIR'])/'Web/Wallpaper/Windows/img19.jpg'))
    base=cv.resize(wallpaper,(1920,1080))
    with pymupdf.open(master.ROOT/'frontend/public/favicon.svg') as doc:
        page=doc[0]
        a=256/page.rect.width
        img=page.get_pixmap(matrix=pymupdf.Matrix(a,a),alpha=True)
        icon=np.frombuffer(img.samples,'uint8').reshape(256,256,4)
    cv.rectangle(base,(0,1012),(1919,1079),(35,24,19),-1)
    for a in [0,18]:
        for b in [0,18]:
            cv.rectangle(base,(811+a,1030+b),(825+a,1044+b),(248,160,24),-1)
    cv.rectangle(base,(884,1026),(1071,1066),(75,60,55),-1)
    for x in [884,1071]:cv.circle(base,(x,1046),20,(75,60,55),-1,cv.LINE_AA)
    cv.circle(base,(890,1044),8,(228,228,228),2,cv.LINE_AA)
    cv.line(base,(896,1050),(902,1056),(228,228,228),2,cv.LINE_AA)
    tx(base,'搜索',19,900,1046,white,'mid')
    for i in range(309):
        t=i/60
        z=curve((t-.82)/1.64)
        zoom=1+1.52*z
        cx=round(1412-75*z)
        cy=round(401+49*z)
        p=cv.warpAffine(base,np.float32([[zoom,0,cx-1412*zoom],[0,zoom,cy-401*zoom]]),(1920,1080))
        k=curve((t-1.61)/.24)
        if k:
            w=round(88*zoom)
            box=p[cy-round(62*zoom):cy+round(94*zoom),cx-w:cx+w]
            cv.addWeighted(box,1-.22*k,np.full_like(box,(255,210,156)),.22*k,0,box)
        press=sum(np.exp(-((t-u)/.048)**2) for u in [4.69,4.86])
        r=round(49*zoom*(1-.094*press))
        tile=cv.resize(icon,(2*r,2*r),interpolation=cv.INTER_AREA)
        roi=p[cy-r:cy+r,cx-r:cx+r]
        roi[:]=np.clip(roi*(1-tile[:,:,3:]/255)+tile[:,:,2::-1],0,255)
        size=round(23*zoom)
        tx(p,'ARTINXSoul',size,cx+2,cy+round(70*zoom)+2,(8,8,12),'mid',.5)
        tx(p,'ARTINXSoul',size,cx,cy+round(70*zoom),white,'mid',.5)
        m=ease((t-.28)/.45)
        tx(p,'诶，怎么多了个程序图标？',48,130,403,white,'mid',alpha=m)
        m=ease((t-1.47)/.42)
        tx(p,'ARTINXSoul？',99,106+round(25*m),517,lime,'fat',alpha=m)
        tx(p,'点开看看。',54,130,645,white,'mid',alpha=ease((t-3.07)/.41))
        v=curve((t-.53)/1.34)
        x=round(463+(cx+zoom*21-463)*v)
        y=round(761+(cy+zoom*19-761)*v-103*np.sin(v*np.pi))
        cursor(p,x,y,((t-4.69)%.17)/.17 if 4.69<t<5.03 else 0)
        if t<.27:p=cv.addWeighted(previous,1-curve(t/.27),p,curve(t/.27),0)
        if i>=292:
            rad=round(12+83*curve((i-292)/17))
            a=np.arange(6)*np.pi/3+np.pi/6
            pts=np.int32([1337,450]+rad*np.stack([np.cos(a),np.sin(a)],axis=1))
            cv.polylines(p,[pts],True,lime[::-1],4,cv.LINE_AA)
        yield p

def bridge():
    # Start at a keyframe 36 s into the return sequence.
    os.chdir(master.BUILD/'soul-crossplay')
    base=11109+2160
    with av.open(str(WORK/'return.mp4')) as s:
        v=s.streams.video[0]
        v.thread_type='AUTO'
        s.seek(int(36/v.time_base),stream=v)
        for f in s.decode(video=0):
            i=11109+round(f.time*60)
            if i<base:continue
            t=i/60
            if t<222.76:
                yield f
                continue
            if t<223.4:
                p=cv.convertScaleAbs(f.to_ndarray(format='bgr24',src_colorspace='ITU709'),
                                     alpha=1-curve((t-222.76)/.64))
            elif t<227.6:
                p=np.zeros_like(bg)
                d=t-223.4
                a=ease(d/.37)
                b=ease((d-1.05)/.37)
                k=ease((d-2.23)/.38)
                shift=round(92*b+100*k)
                for text,y,v in [('What about online?',540-shift,a),('What about Android?',710-shift,b)]:
                    if v:tx(p,text,99,960,y+round(52*(1-v)),white,'fat',.5,v*(1-.28*k))
                if k:
                    tx(p,"We've got both~",124,960,714+round(62*(1-k)),lime,'fat',.5,k)
                if 2.21<d<3.68:
                    k=curve((d-2.21)/.48)
                    for sign in [-1,1]:
                        x=960+sign*round(470*k)
                        cv.line(p,(960,822),(x,822),lime[::-1],3,cv.LINE_AA)
                        cv.circle(p,(x,822),7,lime[::-1],-1,cv.LINE_AA)
                if d>3.71:p=cv.convertScaleAbs(p,alpha=1-curve((d-3.71)/.4))
            else:
                from duet import lines,route,photo,roster
                p=bg.copy()
                if t<232.8:
                    mobile=t>=230.2
                    d=t-(230.2 if mobile else 227.6)
                    name=('mobileLobby.png' if d<.86 else 'mobileSeat.png' if d<1.77 else 'bothMobile.png') if mobile else ('pcOne.jpg' if d<1.72 else 'pcReady.jpg')
                    route(p,d,'02   /   ANDROID APK' if mobile else '01   /   WINDOWS',
                          '队友加入' if mobile else '电脑开房','红 3 步兵   ·   安卓模拟器' if mobile else '红 7 哨兵   ·   房主',
                          photo(str(CACHE/'lan'/name)),mobile)
                    a=min(ease((t-227.94)/.41),curve((232.8-t)/.32))
                    tx(p,'安卓端仍在优化中',43,100,722,lime,'mid',alpha=a)
                else:
                    lines(p,t,'LAN   /   5 V 5')
                    tx(p,'两名玩家，八个 AI',68,960,180,white,'fat',.5)
                    roster(p,t-232.8)
                if t<228.68:p=cv.convertScaleAbs(p,alpha=curve((t-227.6)/1.08))
            yield p

if __name__=='__main__' and 'bridge' in sys.argv:
    master.WORK=CACHE
    master.encode('bridge',bridge(),963)

if __name__=='__main__' and 'render' in sys.argv:
    master.WORK=CACHE
    master.encode('intro',intro(),1320)
    if 'intro-only' not in sys.argv:master.encode('bridge',bridge(),963)

def assemble():
    film.OUT=OUT
    film.WORK=CACHE
    import shutil
    # Keep the native page scroll, cursor and typography crisp up to the title.
    for name,source,opts in [('start','intro',['-t','18']),('middle','first_fx',['-ss','18'])]:
        sp.run([FF,'-v','error','-y',*opts,'-i',CACHE/(source+'.mp4'),'-c','copy',CACHE/(name+'.mp4')],check=True)
    film.PARTS=['start','middle','last_fx']
    film.SIZES=[1080,13152,3768]
    film.CHAPTERS=[(0,'翻开 RMUC 2027 比赛规则'),(8.85,'桌面上的 ARTINXSoul'),(14,'加载赛场'),(17.2,'ARTINX-Soul'),(18.8,'明星车库与可选阵容')]+film.CHAPTERS[2:]
    film.CHAPTERS.insert(film.CHAPTERS.index((220.8,'主赛结算'))+1,(223.4,'What about online?  What about Android?'))
    film.CHAPTERS=[(t,s) for t,s in film.CHAPTERS if t<258 or t>=289.6]+[
        (254.8,'双端配合，步兵锁定前哨'),(264.2,'哨兵还击'),(269.8,'等待复活与重返赛场'),
        (274,'安卓端加入云房间'),(277.8,'局域网直连'),(281.6,'Windows、macOS、Android 与 Web')]
    film.CHAPTERS.sort()
    shutil.copyfile(WORK/'voice_only.wav',CACHE/'voice_only.wav')
    film.render_mix(story=True)
    film.deliver(story=True)

if __name__=='__main__' and 'assemble' in sys.argv:assemble()
