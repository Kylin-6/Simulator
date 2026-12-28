"""Decode the delivered MP4, map each source shot, check blank frames, audio and QR."""
import sys,json,subprocess as sp
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import cv2 as cv
import av
from promo_release import FF, OUT, TITLE, WORK, MONTAGE, PARTS, SIZES
from promo_master import BATTLE, BUILD, frame, read, edits, beat
from promo_players import LAN
story='story' in sys.argv
gameplay=story or 'gameplay' in sys.argv
if gameplay:
    from promo_gameplay import OUT,edits,SPECIAL,FIGHTS,START,ANGLES
if story:
    from promo_story import OUT, CUTS, CACHE
movie=OUT/(TITLE+'.mp4')
review=CACHE/'proof' if story else WORK/('gameplay_proof' if gameplay else 'proof300')
review.mkdir(exist_ok=True)
cv.setNumThreads(1)

def shots():
    old=[(frame(q['start']),q['name']) for q in read(BATTLE/'edit.json') if q['start']<245.6]
    old.extend([(frame(t),n) for t,n in [(245.6,'host'),(248.2,'join'),(250.8,'roster'),
        (274,'online'),(278.4,'watch'),(281.6,'Windows'),(283.6,'macOS'),(285.6,'Android'),
        (287.6,'Web'),(289.6,'brand'),(294.4,'QR')]])
    cuts={}
    for a,b,s in edits():
        if s is None:continue
        cuts[a]=next(n for t,n in reversed(old) if t<=s)
        for t,n in old:
            if s<=t<s+b-a:cuts[a+t-s]=n
    if gameplay:
        for k,name in enumerate(SPECIAL):
            for j,offset in enumerate(ANGLES[name]):
                cuts[START+480*k+offset]=name+str(j)
    fights=enumerate([(s,'') for s in FIGHTS],start=len(SPECIAL)) if gameplay else enumerate(MONTAGE)
    for k,(seed,_) in fights:
        i=beat(208)+480*k
        for shot in read(BUILD/'duels/duels.json'):
            if shot['run'].split('to')[0]==f's{seed}':
                cuts[i]=shot['name']
                i+=shot['n']
        assert i==beat(208)+480*(k+1)
    for t,n,_,_ in LAN:cuts[frame(t)]=n
    if story:
        cuts={t:n for t,n in cuts.items() if t>=1320}
        from promo_online import VIEWS
        cuts={t:n for t,n in cuts.items() if (t<14232 or t>=17376) and t not in (13392,12249)}
        cuts.update(CUTS)
        cuts.update({frame(t):mode for t,mode,_,_ in VIEWS})
        cuts.update({frame(t):n for t,n in [(274,'cloud'),(277.8,'lan'),(281.6,'platforms')]})
    return sorted(cuts.items())

def audio():
    run=sp.run([FF,'-nostats','-v','info','-xerror','-i',movie,'-map','0:a:0',
                '-af','ebur128=peak=true','-f','null','-'],capture_output=True,check=True)
    report=run.stderr.decode(errors='replace').split('Summary:')[-1]
    (review/'audio.txt').write_text(report,'utf8')
    print(report,flush=True)

def check_report(report):
    # Six-frame tail of the diagonal wipe, and black fades around the two questions.
    ranges=[(1026,1031),(13389,13412),(13639,13672)] if story else []
    unexpected=[i for i in report['blank'] if not any(a<=i<=b for a,b in ranges)]
    assert not unexpected,unexpected
    assert report['frames']==18000
    assert len(report['qr'])==3 and set(report['qr'].values())=={'https://snowstain.github.io/Simulator/'}

def video():
    cuts=shots()
    pts={}
    for k,((a,name),(b,_)) in enumerate(zip(cuts,cuts[1:]+[(18000,'')])):
        for r in [.05,.48,.94]:
            pts[a+round((b-a-1)*r)]=name
    print('shots',len(cuts),'samples',len(pts),flush=True)
    (review/'shots.json').write_text(json.dumps(cuts,indent=1))
    with av.open(str(movie)) as s:
        v=s.streams.video[0]
        aud=s.streams.audio[0]
        print(v.frames,v.average_rate,v.duration*v.time_base,v.width,v.height,aud.rate,aud.duration*aud.time_base,flush=True)
        assert (v.frames,v.average_rate,v.duration*v.time_base,v.width,v.height)==(18000,60,300,1920,1080)
        assert aud.rate==48000 and abs(aud.duration*aud.time_base-300)<.025
        v.thread_type='AUTO'
        v.thread_count=7
        blank=[]; frozen=[]; qr={}; page=[]; index=0; prev=None; run=0
        for i,f in enumerate(s.decode(video=0)):
            assert abs(f.time*60-i)<.001,(i,f.time)
            tiny=np.frombuffer(f.planes[0],dtype='uint8',count=1080*f.planes[0].line_size).reshape(1080,-1)[::15,:1920:15].astype('int16')
            if tiny.std()<1.5 or tiny.mean()<17:blank.append(i)
            if prev is not None and np.abs(tiny-prev).mean()<.18: run+=1
            else:
                if run>=36:frozen.append([i-run-1,i])
                run=0
            prev=tiny
            if i in pts:
                im=f.reformat(width=304,height=171,format='bgr24').to_ndarray()
                cv.putText(im,str(i)+' '+pts[i],(4,164),0,.43,(0,0,0),3,cv.LINE_AA)
                cv.putText(im,str(i)+' '+pts[i],(4,164),0,.43,(80,255,255),1,cv.LINE_AA)
                page.append(im)
                if len(page)==24 or i==max(pts):
                    while len(page)<24:page.append(np.zeros_like(im))
                    img=np.vstack([np.hstack(page[k:k+4]) for k in range(0,24,4)])
                    cv.imwrite(str(review/f'page{index:02}.jpg'),img)
                    index+=1;page=[]
            if i in (17760,17880,17999):
                im=f.to_ndarray(format='bgr24')
                qr[i]=cv.QRCodeDetector().detectAndDecode(im)[0] or cv.QRCodeDetector().detectAndDecode(im[550:1030,410:945])[0]
        assert i==17999
        report=dict(frames=i+1,shots=len(cuts),sampled=len(pts),blank=blank,still=frozen,qr=qr)
        print(report,flush=True)
        (review/'result.json').write_text(json.dumps(report,indent=1))
        check_report(report)

if __name__=='__main__':
    with ThreadPoolExecutor(2) as pool:
        jobs=[pool.submit(f) for f in (audio,video)]
        for job in jobs: job.result()
