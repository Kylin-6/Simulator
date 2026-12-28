"""Five-minute gameplay cut with event-driven features and a new continuous score."""
import os, sys, shutil, subprocess as sp
import numpy as np, av, cv2 as cv
from scipy.io.wavfile import read as wav, write
from promo_master import (edits as previous,frame,beat,encode,master_frames,WORK,
                          OUT as LAST,DUELS,BUILD,read,TITLE,BATTLE)
import promo_release as old
from motion import tx,white,lime
from promo_cues import c

from pathlib import Path
OUT=Path(os.getenv('PROMO_OUTPUT',BUILD/'ARTINXSoul-OpenTest-Moments'))
OUT.mkdir(exist_ok=True)
SPECIAL=['dual','drone','dart','rune']
FIGHTS=[781,786,785,782]
START=beat(208)
PARTS=['open','showcase','return','players','end']
SIZES=[START,3840,frame(237.2)-START-3840,2208,1560]

def edits():
    cuts=previous()[:19]
    cuts.append((START,START+3840,None))
    for start,end in [(173.2,186.9),(188.4,190.8),(198.8,201.7),(215.4,218.8),(220.6,232.3),
                      (237.25,238.8),(238.8,255.2)]:
        a=cuts[-1][1]
        cuts.append((a,a+frame(end)-frame(start),frame(start)))
    assert cuts[-1][1]==frame(237.2),cuts[-1]
    return cuts+previous()[-2:]

if __name__=='__main__' and 'return' in sys.argv:
    encode('return',master_frames(edits()[20:-2]),SIZES[2])

def soundtrack():
    path=Path(os.getenv('PROMO_MUSIC',Path.home()/'Desktop/闪电音频格式转换器/Rynn - Good Times.mp3'))
    r=48000
    src=np.frombuffer(sp.check_output([old.FF,'-v','error','-i',path,'-ar','48000',
        '-ac','2','-f','f32le','-']),'<f4').reshape(-1,2)
    assert abs(len(src)/r-158.668)<.01
    out=np.zeros((300*r,2),'f')
    opening=Path(os.getenv('PROMO_OPENING','E:/ARTINX/RM27/免费的视频剪一剪/国庆游/Timecop1983 - Moments in Time.mp3'))
    cut=round(227.6*r)
    first=np.frombuffer(sp.check_output([old.FF,'-v','error','-i',opening,'-t','227.6',
        '-ar','48000','-ac','2','-f','f32le','-']),'<f4').reshape(-1,2)
    assert len(first)==cut
    # Original playhead runs through the isolated call. Leave the call unobscured.
    out[:cut]=first*10**((-15.8-c.loudness(first))/20)
    out[24*r:33*r]*=np.interp(np.arange(9*r)/r,[0,1.18,7.75,8.12,9],[1,0,0,.76,1])[:,None]
    out[cut-2*r:cut]*=np.cos(np.linspace(0,np.pi/2,2*r))[:,None]**2
    # The second verse enters on the host screen and plays through the original ending.
    last=src[cut-len(out):]
    out[cut:]=last*10**((-15.8-c.loudness(last))/20)
    out[cut:cut+9600]*=np.linspace(0,1,9600)[:,None]
    return c.limit(out,.76)

def render_mix():
    score=soundtrack()
    r=48000
    assert score.shape==(r*300,2)
    fx=np.zeros_like(score)
    raw=wav(BATTLE/'flux/foley.wav',mmap=True)[1]
    for a,b,s in edits():
        if s is None:continue
        y=raw[s*800:(s+b-a)*800].astype('f')/32768
        y[:240]*=np.linspace(0,1,240)[:,None]
        y[-240:]*=np.linspace(1,0,240)[:,None]
        fx[a*800:b*800]=y
    v=wav(WORK/'voice_only.wav')[1].astype('f')/32768
    start=round(25.2*r)
    fx[start:32*r]=0
    fx[start:start+len(v)]=v[:,None]
    bank={}
    def effect(t,k,db,pan=0):
        if k not in bank:
            a=np.fromfile(BUILD/f'soul-matchcut/foley/{k}.f32','<f4').reshape(-1,2)
            a=c.filt(c.filt(a,'high',54),'low',7000)
            a[:64]*=np.linspace(0,1,64)[:,None]
            n=min(2500,len(a)//2)
            a[-n:]*=np.linspace(1,0,n)[:,None]
            bank[k]=a/max(abs(a).max(),.001)
        i=round(t*r)
        a=bank[k]
        fx[i:i+len(a)]+=a*10**(db/20)*np.sqrt([1-pan,1+pan])
    def duck(t):
        j=round((t-.11)*r)
        score[j:j+28800]*=np.interp(np.arange(28800),[0,4400,13300,28799],[1,.62,.62,1])[:,None]
    for t,k,_ in read(BATTLE/'cues.json'):
        if k in ['destroy','assembly_success','explosion']:
            for a,b,s in edits():
                if s is not None and 0<=t*60-s<b-a:duck((a-s)/60+t)
    for i in range(8):
        t=START/60+i*8
        effect(t-.23,'team',-22)
        if i==0:
            effect(t+.2,'robot',-19)
            effect(t+5.9,'assembly_success',-11)
            duck(t+5.9)
        elif i==1:
            for j in [0,2,4,6]:effect(t+j,'rotor',-24)
            effect(t+5.758,'base_hit',-13)
            duck(t+5.758)
        elif i==2:
            for j in [3.2,5.99]:effect(t+j,'heavy',-16)
        else:
            key='rune' if i==3 else 's'+str(FIGHTS[i-4])
            for dt,k,_ in read(DUELS/(key+'.cues.json')):
                effect(t+dt,k,{'shot':-20,'hit':-17,'destroy':-10,'rune_activated':-11,'heavy':-15}[k],.18*np.sin(dt*3))
                if k in ['destroy','rune_activated']:duck(t+dt)
    for t in [237.2,240.6,243.6,246.6,249.8,252.6,255,258.3,261.6,268.65,271]:
        effect(t-.055,'robot',-22)
    for t in [253.22,253.47,253.72,254.02,254.28,258.7,259,259.3,259.6,260,266.6,266.93,267.26,267.59,267.92,268.25]:
        effect(t,'shot',-20)
    z=c.limit(score+fx,.765)
    write(WORK/'gameplay_mix.wav',r,np.int16(z*32767))
    sp.run([old.FF,'-y','-v','error','-ss','22','-i',WORK/'gameplay_mix.wav','-t','26',
            '-b:a','320k',OUT/'开赛衔接.mp3'],check=True)

if __name__=='__main__' and 'mix' in sys.argv:render_mix()

ANGLES={'dual':[0,138,288],'drone':[0,90,231],'dart':[0,108,204,312,366],'rune':[0,150,309]}

def showcase():
    cv.setNumThreads(1)
    captions=[
        [(0,130,'双臂重装','装配四级矿'),(354,480,'每 10 秒 +120 金币','四级装配成功')],
        [(90,231,'无人机  /  02','机载视角')],
        [(0,101,'飞镖发射站','双镖连发'),(366,480,'飞镖  /  02','弹上视角')],
        [(0,119,'红方哨兵  /  07','小能量机关')]]
    for j,seed in enumerate(FIGHTS):
        captions.append([(0,101,f'实战集锦   /   0{j+1} / 04',dict(old.MONTAGE)[seed])])
    for name,labels in zip(SPECIAL+[f's{s}' for s in FIGHTS],captions):
        with av.open(str(DUELS/f'{name}.mkv')) as src:
            stream=src.streams.video[0]
            stream.thread_count=4
            stream.thread_type='AUTO'
            for i,f in enumerate(src.decode(video=0)):
                assert abs(f.time-i/60)<.0011
                for start,stop,top,bottom in labels:
                    if start<=i<stop:
                        p=f.to_ndarray(format='bgr24',src_colorspace='ITU709')
                        a=min(1,(i-start+1)/6,(stop-i)/9)
                        x,y=68-round(24*(1-a)),229
                        box=p[y:y+122,x:x+344]
                        cv.addWeighted(box,1-.84*a,np.full_like(box,(43,12,19)),.84*a,0,box)
                        cv.rectangle(p,(x,y),(x+5,y+121),lime[::-1],-1)
                        tx(p,top,24,x+16,y+30,lime,'mid',alpha=a)
                        tx(p,bottom,45,x+14,y+81,white,'fat',alpha=a)
                        yield p
                        break
                else:yield f
            assert i==479

if __name__=='__main__' and 'showcase' in sys.argv:
    encode('showcase',showcase(),3840)

CHAPTERS=old.CHAPTERS[:9]+[
    (121.15,'双臂重装装配四级矿'),(129.15,'无人机图传与基地打击'),
    (137.15,'飞镖出架与弹上视角'),(145.15,'五臂点亮，小能量机关激活'),
    (153.15,'四场实战 · 交叉火力'),(185.15,'回到主赛 · 蓝方回防'),
    (204.15,'基地攻防与贴身拦截')]+old.CHAPTERS[12:]

def deliver():
    for name,count in zip(PARTS,SIZES):
        with av.open(str(WORK/(name+'.mp4'))) as f:
            v=f.streams.video[0]
            assert v.frames==count and v.average_rate==60 and v.width==1920 and v.height==1080
    (WORK/'gameplay.txt').write_text(''.join(f"file '{p}.mp4'\nduration {size/60:.9f}\n" for p,size in zip(PARTS,SIZES)))
    meta=';FFMETADATA1\ntitle='+TITLE+'\n'
    for (a,text),(b,_) in zip(CHAPTERS,CHAPTERS[1:]+[(300,'')]):
        meta+=f'[CHAPTER]\nTIMEBASE=1/1000\nSTART={round(a*1000)}\nEND={round(b*1000)}\ntitle={text}\n'
    (WORK/'gameplay_info.txt').write_text(meta,'utf8')
    sp.run([old.FF,'-y','-v','error','-xerror','-f','concat','-safe','0','-i',WORK/'gameplay.txt',
            '-i',WORK/'gameplay_mix.wav','-i',WORK/'gameplay_info.txt','-map','0:v','-map','1:a','-map_metadata','2',
            '-map_chapters','2','-c:v','copy','-c:a','aac','-b:a','320k','-movflags','+faststart',OUT/(TITLE+'.mp4')],check=True)

    sp.run([old.FF,'-y','-v','error','-ss','218','-i',OUT/(TITLE+'.mp4'),'-t','30',
            '-c:v','libx264','-preset','veryfast','-vf','scale=1280:720','-crf','20','-c:a','copy',
            '-movflags','+faststart',OUT/'联机换歌预览.mp4'],check=True)
    for name in ['B站封面.jpg','B站标题.txt']:
        shutil.copyfile(LAST/name,OUT/name)
    shutil.copyfile(WORK/'voice_only.wav',OUT/'开赛口令.wav')
    source=(LAST/'B站视频简介.txt').read_text('utf8')
    intro=source[:source.index('02:01')]+'''02:01 看双臂重装把四级矿装到位，再跟着无人机和飞镖飞向蓝方。02:25 红方哨兵连中五次，点亮小能量机关。接下来四场交火，各留连续八秒。

'''+source[source.index('03:47 换到联机'):source.index('00:00')]
    credit=source[source.index('机型与设计来源'):source.index('主赛、堡垒专项')]
    notes='画面取自模拟器对局与专项演示。无人机和飞镖视角按回放离线渲染。两场局域网演示由脚本操作 Windows 客户端和安卓模拟器中的 APK，双屏按可见局钟对齐。音乐选用 Timecop1983《Moments in Time》和 Rynn《Good Times》，开赛口令从对战音轨单独提取。'
    (OUT/'B站视频简介.txt').write_text(intro+'\n'.join(f'{int(t)//60:02}:{int(t)%60:02}  {s}' for t,s in CHAPTERS)+'\n\n'+credit+notes+'\n','utf8')

if __name__=='__main__' and 'deliver' in sys.argv:deliver()
