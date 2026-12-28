"""Game event mix, intercut labels, chapters and local deliverables."""
import sys, shutil, subprocess as sp
import av, numpy as np, cv2 as cv, imageio_ffmpeg
from scipy.io.wavfile import read as wavread, write
from scipy import signal
from promo_master import (edits, encode, WORK, BUILD, DUELS, BATTLE, OLD,
                          MASTER, TITLE, OUT, read, beat, frame)
from promo_cues import c
sys.path.insert(0,str(BUILD/'soul-crossplay'))
from motion import tx, lime, white

FF=imageio_ffmpeg.get_ffmpeg_exe()
MONTAGE=[(781,'前哨夹击'),(783,'侧翼交火'),(786,'哨兵接战'),
         (784,'高地拦截'),(785,'围攻重装'),(782,'近身反击')]
PARTS=['open','duels','finish','players','end']
SIZES=[7269,2880,4083,2208,1560]
def montage():
    cv.setNumThreads(1)
    for index,(seed,label) in enumerate(MONTAGE):
        with av.open(str(DUELS/f's{seed}.mkv')) as src:
            stream=src.streams.video[0]
            stream.thread_count=4
            stream.thread_type='AUTO'
            for i,f in enumerate(src.decode(video=0)):
                assert abs(f.time-i/60)<.0011
                if i<101:
                    p=f.to_ndarray(format='bgr24',src_colorspace='ITU709')
                    a=min(1,(i+1)/6,(101-i)/9)
                    x=68-round(24*(1-a))
                    y=229
                    box=p[y:y+122,x:x+310]
                    cv.addWeighted(box,1-.84*a,np.full_like(box,(43,12,19)),.84*a,0,box)
                    cv.rectangle(p,(x,y),(x+5,y+121),lime[::-1],-1)
                    tx(p,f'实战集锦   /   0{index+1} / 06',24,x+16,y+30,lime,'mid',alpha=a)
                    tx(p,label,47,x+14,y+81,white,'fat',alpha=a)
                    yield p
                else: yield f
            assert i==479

def mix():
    r,score=wavread(WORK/'full_score.wav')
    assert r==48000 and score.shape==(14400000,2)
    x=score.astype('f')/32768
    assert not np.any(x[1209600:1536000])
    r,foley=wavread(BATTLE/'flux/foley.wav',mmap=True)
    assert r==48000
    fx=np.zeros_like(x)
    for a,b,s in edits():
        if s is not None:
            z=foley[s*800:(s+b-a)*800].astype('f')/32768
            z[:240]*=np.linspace(0,1,240)[:,None]
            z[-240:]*=np.linspace(1,0,240)[:,None]
            fx[a*800:b*800]=z
    levels={'shot':-20,'hit':-16,'destroy':-9,'robot':-22,'team':-20}
    bank={}
    for k,db in levels.items():
        z=np.fromfile(BUILD/f'soul-matchcut/foley/{k}.f32','<f4').reshape(-1,2)
        z=signal.sosfilt(signal.butter(2,[54,7000],'bandpass',fs=r,output='sos'),z,axis=0)
        z*=10**(db/20)/np.max(abs(z))
        z[:60]*=np.linspace(0,1,60)[:,None]
        n=min(len(z)//2,2880)
        z[-n:]*=np.linspace(1,0,n)[:,None]
        bank[k]=z
    def play(t,k,pan=0):
        j=round(t*r)
        v=bank[k]
        fx[j:j+len(v)] += v*np.sqrt([1-pan,1+pan])
    impacts=[]
    for j,(seed,label) in enumerate(MONTAGE):
        start=beat(208)/60+j*8
        play(start-.24,'team')
        last={}
        for t,k,_ in read(DUELS/f's{seed}.cues.json'):
            if t-last.get(k,-1)<(.17 if k=='shot' else .195): continue
            last[k]=t
            play(start+t,k,.21*np.sin(t*4))
            if k=='destroy':impacts.append(start+t)
    for t,k,_ in read(BATTLE/'cues.json'):
        if k not in ['destroy','explosion','assembly_success']:continue
        for a,b,s in edits():
            if s is not None and s<=t*60<s+b-a: impacts.append(t+(a-s)/60)
    for t in [237.2,240.6,243.6,246.6,249.8,252.6,255,258.3,261.6,268.65,271]:
        play(t-.055,'robot')
    # Input logs on the two clients record the fire commands.
    for t in [253.22,253.47,253.72,254.02,254.28,258.7,259,259.3,259.6,260,266.6,266.93,267.26,267.59,267.92,268.25]:
        play(t,'shot')
    for t in impacts:
        i=round(r*(t-.1))
        x[i:i+24000]*=np.interp(np.arange(24000),[0,4300,10500,23999],[1,.7,.7,1])[:,None]
    x+=fx
    y=c.limit(x,10**(-1.95/20))
    write(WORK/'mix300.wav',r,np.int16(np.clip(y,-1,1)*32767))
    print('mix',len(y)/r,len(impacts),np.max(abs(y)),flush=True)

CHAPTERS=[
 (0,'单臂重装出场'),(6.4,'明星车库与可选阵容'),(22.8,'红蓝首发与裁判口令'),
 (32,'步兵穿洞，哨兵接战'),(60.283,'AI 回撤补给'),(66.283,'单臂与双臂装配'),
 (75.717,'无人机空袭与前哨争夺'),(90.867,'三级装配与重装火力'),(105.15,'堡垒专项 · 驻守十秒开甲'),
 (121.15,'六场实战 · 交叉火力'),(169.15,'回到主赛 · 蓝方回防'),(199.567,'基地攻防与贴身拦截'),
 (220.8,'主赛结算'),(227.6,'Windows 房主与 Android 队友'),(237.2,'双端就绪与赛前自检'),
 (246.6,'步兵先行，哨兵跟进'),(258.3,'双端协同开火'),(268.65,'另一局 · 哨兵接战'),
 (274,'云房间与观众席'),(281.6,'Windows、macOS、Android 与 Web'),(289.6,'单臂重装与官网试玩')]

def deliver():
    for name,count in zip(PARTS,SIZES):
        with av.open(str(WORK/(name+'.mp4'))) as f:
            v=f.streams.video[0]
            assert v.frames==count and v.average_rate==60 and v.width==1920 and v.height==1080
    (WORK/'video300.txt').write_text(''.join(f"file '{p}.mp4'\nduration {size/60:.9f}\n" for p,size in zip(PARTS,SIZES)))
    meta=';FFMETADATA1\ntitle='+TITLE+'\n'
    for (a,text),(b,_) in zip(CHAPTERS,CHAPTERS[1:]+[(300,'')]):
        meta+=f'[CHAPTER]\nTIMEBASE=1/1000\nSTART={round(a*1000)}\nEND={round(b*1000)}\ntitle={text}\n'
    (WORK/'info300.txt').write_text(meta,'utf8')
    sp.run([FF,'-y','-v','error','-xerror','-f','concat','-safe','0','-i',WORK/'video300.txt',
            '-i',WORK/'mix300.wav','-i',WORK/'info300.txt','-map','0:v','-map','1:a','-map_metadata','2',
            '-map_chapters','2','-c:v','copy','-c:a','aac','-b:a','320k','-movflags','+faststart',OUT/(TITLE+'.mp4')],check=True)
    shutil.copyfile(OLD/'B站封面.jpg',OUT/'B站封面.jpg')
    for ext in ['mp3','wav']:
        shutil.copyfile(WORK/('full_score.'+ext),OUT/('对战主题-电子变奏-完整版.'+ext))
    (OUT/'B站标题.txt').write_text(TITLE+'\n','utf8')
    old=(OLD/'B站视频简介.txt').read_text('utf8')
    intro="""红 3 冲进堡垒，蓝方的回防已经到了。只要在圈内守满十秒，蓝方基地的装甲就会打开。01:45 开始，可以跟着局内计时看这十秒。

这是我们做的 ARTINX-Soul，一款按 RMUC 2027 模拟规则运行的 5v5 机器人对抗模拟器。

02:01 开始，六场对局各取连续八秒。先看红蓝双方从哪条路进场，再切到驾驶位，看队友在瞄谁、对手从哪边压上来。

03:47 换到联机。电脑端开房，红 7 哨兵跟在安卓队友的红 3 步兵后面，另外八个位置交给 AI。04:28 切到另一局，步兵等待复活，哨兵继续接战。

"""
    links=old[old.index('网页试玩'):old.index('00:00')]
    credit=old[old.index('机型与设计来源'):old.index('主赛来自')]
    notes='主赛、堡垒专项和六场实战集锦均来自模拟器对局。两场局域网演示由脚本操作 Windows 客户端和安卓模拟器中的 APK，双屏镜头按可见局钟对齐。配乐根据项目收录的对战音轨重新编曲，开赛口令沿用原声。'
    (OUT/'B站视频简介.txt').write_text(intro+links+'\n'.join(f'{int(t)//60:02}:{int(t)%60:02}  {s}' for t,s in CHAPTERS)+'\n\n'+credit+notes+'\n','utf8')

if __name__=='__main__':
    if 'duels' in sys.argv: encode('duels',montage(),2880)
    if 'mix' in sys.argv: mix()
    if 'deliver' in sys.argv: deliver()
