from pathlib import Path
import av,json,hashlib,sys
d=Path(__file__).resolve().parents[2]/'build/tunnel-trio'
src=json.loads((d/'source/tdt.json').read_text(encoding='utf8'))
p=Path(sys.argv[1])
assert src['sha256']==hashlib.sha256(p.read_bytes()).hexdigest()
extra={}
with av.open(str(p)) as stream:
 stream.streams.video[0].thread_type='AUTO'
 for i,f in enumerate(stream.decode(video=0)):
  if i in [0,14,22,30,235,250,437,513,540,555,566,573,583,601,780,793,801,824,831,837,1487,1490,1498,1503,1508,1512,1518,1523,1528,1533,1537,1541,1546,1551]:
   f.to_image().save(d/f'details/ref-{i}.jpg',quality=97)
   extra[i]=dict(pts=f.pts,time=f.time)
  if i>1551:break
(d/'details/tdt-extra.json').write_text(json.dumps(extra))
