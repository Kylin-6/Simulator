from pathlib import Path
import zipfile,json,shutil,av
root=Path(__file__).resolve().parents[2]
scripts=Path(__file__).resolve().parent
out=root/'build/tunnel-trio'
shutil.copyfile(scripts/'README.md',out/'README.md')
files=[out/n for n in ('README.md','index.html','ecust.glb','tdt.glb','njust.glb','motion.mp4','comparison.jpg','motions.jpg','evidence.jpg','evidence.html','checks.json')]
for key in ('ecust','tdt','njust'):
    src=out/'source'/f'{key}.json'
    files.append(src)
    for f in json.loads(src.read_text(encoding='utf8'))['frames']:
        files.append(src.parent/f['file'])
files.extend(sorted(f for f in (out/'views').glob('*.jpg') if not f.name.endswith('-small.jpg')))
files.extend(sorted(f for f in (out/'details').iterdir() if f.is_file() and not f.name.endswith('-small.jpg')))
files.extend(out/(name+'.jpg') for name in ['revision','fold-path','closeups'])
files.extend(out/(name+'.html') for name in ['revision','fold-path','closeups'])
files.append(out/'baseline/index.html')
target=out/'ARTINX-Tunnel-Trio.zip'
with zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
    for p in files:
        z.write(p,p.relative_to(out))
    for p in scripts.iterdir():
        if p.is_file():z.write(p,p.relative_to(root))
with zipfile.ZipFile(target) as z:
    assert z.testzip() is None
    print('checked',len(z.namelist()),'files',target.stat().st_size,'bytes')
with av.open(str(out/'motion.mp4')) as video:
    stream=video.streams.video[0]
    frames=sum(1 for _ in video.decode(video=0))
    print(frames,'frames',stream.width,stream.height,float(stream.average_rate),frames/float(stream.average_rate),'seconds')
    assert frames==stream.frames and not video.streams.audio
