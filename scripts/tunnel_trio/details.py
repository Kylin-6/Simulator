"""Decode original frames for the revision sheet. Preserve the original presentation time."""
from pathlib import Path
import json,sys,hashlib,av
out=Path(__file__).resolve().parents[2]/'build'/'tunnel-trio'
details=out/'details'
details.mkdir(exist_ok=True)
frames={}
for key,path,selection in zip(('ecust','tdt','njust'),sys.argv[1:],[
 [125,531,612,696,711,1119],[9,815,885,979,981,983,985,987,989,991,993,995,1029],[0,195,226,945,961,1244,1320,1324,1332,1340]],strict=True):
    orig=json.loads((out/'source'/(key+'.json')).read_text(encoding='utf8'))
    assert hashlib.sha256(Path(path).read_bytes()).hexdigest()==orig['sha256']
    with av.open(path) as src:
        src.streams.video[0].thread_type='AUTO'
        for j,frame in enumerate(src.decode(video=0)):
            if j in selection:
                stem=key+'-'+str(j)
                frame.to_image().save(details/(stem+'.jpg'),quality=96)
                frames[stem]=dict(source=orig['file'],index=j,pts=frame.pts,seconds=frame.time)
            if j==selection[-1]:break
(details/'index.json').write_text(json.dumps(frames,ensure_ascii=False,indent=2),encoding='utf8')
