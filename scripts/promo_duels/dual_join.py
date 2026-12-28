"""Run after node scripts/promo_duels/dual.cjs take all out."""
from pathlib import Path
import json, av, subprocess, imageio_ffmpeg
from PIL import Image,ImageDraw
root=Path(__file__).resolve().parents[2]/'build'/'duels'/'out'
metadata=json.loads((root/'dual.events.json').read_text())
offset=0
for shot in metadata['shots']:
    assert abs(shot['at']-metadata['origin']-offset/60)<.00001
    assert shot['speed']==1
    offset+=shot['n']
assert offset==480
success=metadata['events'][1][1]
assert success['type']=='assembly_success' and success['difficulty']==4
assert round(60*(success['time']-metadata['origin']))==354
dest=root/'dual.mkv'
partial=root/'dual.assembling.mkv'
if not dest.exists():
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-f','concat','-safe','0','-i',str(root/'dual.txt'),'-c','copy',str(partial)],check=True)
picks=[0,20,40,60,80,100,120,137,138,152,174,184,215,245,269,287,288,300,320,335,349,353,354,355,356,357,360,365,370,376,381,390,400,419,440,479]
sheet=Image.new('RGB',(384*4,236*9))
with av.open(str(dest if dest.exists() else partial)) as video:
    stream=video.streams.video[0]
    assert (stream.width,stream.height,stream.average_rate)==(1920,1080,60)
    stream.thread_type='AUTO'
    for i,f in enumerate(video.decode(video=0)):
        assert abs(f.time-i/60)<.0011,(f.time,i)
        if i in picks:
            j=picks.index(i)
            x,y=j%4*384,j//4*236
            sheet.paste(f.reformat(width=384,height=216,format='rgb24').to_image(),(x,y))
            ImageDraw.Draw(sheet).text((x,y+217),f"{i} | {metadata['origin']+i/60:.3f}")
    assert i==479
sheet.save(root/'dual.jpg',quality=94)
if not dest.exists():
    partial.rename(dest)
print(dest,480,success)
