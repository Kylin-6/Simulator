"""Read the three supplied videos in order and save original, silent frames by PTS."""
from pathlib import Path
import av, sys, json, hashlib
import imageio_ffmpeg as ff
import subprocess

out = Path(__file__).resolve().parents[2] / "build/tunnel-trio/source"
out.mkdir(parents=True,exist_ok=True)
for key,file in zip(('ecust','tdt','njust'),sys.argv[1:],strict=True):
    path=Path(file)
    shots=Path(__file__).with_name("shots.json")
    if not shots.exists():
        subprocess.run([ff.get_ffmpeg_exe(),"-loglevel","error","-y","-i",str(path),"-vf","fps=1:start_time=0,scale=252:-2,tile=5x12","-frames:v","1",str(out/(key+"-survey.jpg"))],check=True)
        continue
    targets=json.loads(shots.read_text(encoding='utf8'))[key]
    items=[]
    with av.open(str(path)) as src:
        video=src.streams.video[0]
        video.thread_type="AUTO"
        for idx,frame in enumerate(src.decode(video=0)):
            at,label=targets[len(items)]
            if frame.time < at-.5/float(video.average_rate):continue
            name=f"{key}-{idx:04d}.jpg"
            frame.to_image().save(out/name,quality=95)
            items.append(dict(file=name,index=idx,pts=frame.pts,time=frame.time,label=label))
            if len(items)==len(targets):break
        assert len(items)==len(targets)
        data=dict(file=path.name,sha256=hashlib.sha256(path.read_bytes()).hexdigest(),time_base=str(video.time_base),frames=items)
        (out/(key+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
        print(key,[(i['file'],round(i['time'],3)) for i in items])
