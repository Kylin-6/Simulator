"""Build the five-minute master from the Crossfire, duel and film32 local rushes.
Run from repository root. The master remains at 60 fps throughout, without retiming.
"""
from pathlib import Path
import av, json, sys
from fractions import Fraction
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
BUILD=ROOT/'build'
OLD=BUILD/'ARTINXSoul-Crossfire'
MASTER=OLD/'ARTINXSoul-交叉火力.mp4'
BATTLE=BUILD/'soul-crossplay/battles'
DUELS=BUILD/'duels/out'
WORK=BUILD/'recut'
OUT=BUILD/'ARTINXSoul-OpenTest'
TITLE='ARTINX战队｜ARTINX-Soul模拟器公开测试'
OUT.mkdir(exist_ok=True)
WORK.mkdir(exist_ok=True)
FPS=60
def frame(t): return round(t*FPS)
def beat(i): return frame(32+i*3/7)
def read(path): return json.loads(path.read_text('utf8'))
# End frame, permissible source window, trim from head (True) or tail (False).
def edits():
    cuts=[]
    def cut(end,a,b,head=True):
        start=cuts[-1][1] if cuts else 0
        skip=frame(b)-frame(a)-(end-start)
        assert 0<=skip and end>start,(a,b,end,start,skip)
        src=frame(a)+(skip if head else 0)
        cuts.append((start,end,src))
    cut(1920,0,32)
    cut(frame(34.7),32,34.7)
    cut(beat(16)-78,34.7,37.6,False)
    cut(beat(16),37.95,39.25)
    cut(beat(45),39.25,51.7,False)
    cut(beat(66),57.6,66.85)
    cut(frame(62.733),66.85,69.3,False)
    cut(beat(75),69.3,71.65,False)
    cut(beat(80),72.2,74.35)
    cut(beat(90),74.35,78.8)
    cut(beat(102),84.25,89.65)
    cut(beat(113),96,100.8,False)
    cut(beat(131)+9,102.6,110.7)
    cut(beat(137)+9,114.2,116.8)
    cut(beat(144)+20,120,123.2)
    cut(beat(144)+110,123.2,125.1,False)
    cut(beat(144)+218,127.1,129.6)
    cut(beat(208)-960,134.4,142.4,False)
    cut(beat(208),157.2,173.2)
    # Separate matches with self-contained 480-frame clips.
    cuts.append((beat(208),beat(208)+2880,None))
    cut(beat(352),173.2,187,False)
    cut(beat(364),188.4,193.95)
    cut(beat(391),198.8,210.7)
    cut(frame(219.25),212.4,232.3)
    cut(frame(220.8),237.25,238.8)
    cut(frame(237.2),238.8,255.2)
    cuts.append((frame(237.2),frame(274),None))
    cut(frame(300),274,300)
    return cuts

def encode(name,frames,expected):
    path=WORK/(name+'.mp4')
    with av.open(str(path),'w') as out:
        v=out.add_stream('h264_nvenc',rate=60)
        v.width=1920
        v.height=1080
        v.pix_fmt='yuv420p'
        v.codec_context.colorspace=1
        v.codec_context.color_primaries=1
        v.codec_context.color_trc=1
        v.codec_context.color_range=1
        v.codec_context.gop_size=120
        v.options={'preset':'p5','rc':'vbr','cq':'15','b':'0','bf':'0'}
        n=0
        for f in frames:
            if isinstance(f,np.ndarray):
                f=av.VideoFrame.from_ndarray(f,format='bgr24').reformat(format='yuv420p',dst_colorspace='ITU709')
            elif f.format.name!='yuv420p':
                f=f.reformat(format='yuv420p')
            assert (f.width,f.height)==(1920,1080)
            f.pts=n
            f.time_base=Fraction(1,60)
            f.pict_type=0
            for packet in v.encode(f): out.mux(packet)
            n+=1
        for packet in v.encode():out.mux(packet)
        assert n==expected,(name,n,expected)
    print(name,n,path.stat().st_size,flush=True)

def master_frames(cuts):
    with av.open(str(MASTER)) as source:
        v=source.streams.video[0]
        assert (v.average_rate,v.frames)==(60,18000)
        v.thread_type='AUTO'
        v.thread_count=6
        source.seek(int(cuts[0][2]/60/v.time_base),stream=v)
        frames=source.decode(video=0)
        for a,b,s in cuts:
            for i in range(s,s+b-a):
                f=next(frames)
                while round(f.time*60)<i:f=next(frames)
                assert round(f.time*60)==i
                yield f

if __name__=='__main__':
    cuts=edits()
    print(cuts,flush=True)
    for name,part in [('open',cuts[:19]),('finish',cuts[20:26]),('end',cuts[-1:])]:
        if name in sys.argv:
            encode(name,master_frames(part),part[-1][1]-part[0][0])
