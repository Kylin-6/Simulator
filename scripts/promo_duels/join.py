import av, sys, subprocess, imageio_ffmpeg, json
from pathlib import Path
from PIL import Image, ImageDraw
import os
os.chdir(Path(__file__).resolve().parents[2]/'build'/'duels')
for id in sys.argv[1:] or ['s781','s782','s783','s784','s785','s786']:
 root=Path("out")
 target=root/(id+'.mkv')
 if not target.exists():
  subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-f','concat','-safe','0','-i',str(root/(id+'.txt')),'-c','copy',str(target)],check=True)
 im=Image.new('RGB',(300*5,190*7))
 cuts=[q for q in json.loads(Path('rune.json' if id=='rune' else 'duels.json').read_text()) if q['run'].split('to')[0]==id]
 start=0
 picks=[]
 for q in cuts:
  picks.extend(round(start+i*(q['n']-1)/7) for i in range(8))
  start+=q['n']
 with av.open(str(target)) as f:
  stream=f.streams.video[0]
  assert stream.average_rate==60 and (stream.width,stream.height)==(1920,1080)
  stream.thread_type='AUTO'
  for i,frame in enumerate(f.decode(video=0)):
   assert abs(frame.time-i/60)<.0011,(id,i,frame.time)
   if i in picks:
    j=picks.index(i)
    x,y=j%5*300,j//5*190
    im.paste(frame.reformat(width=300,height=168,format='rgb24').to_image(),(x,y))
    ImageDraw.Draw(im).text((x,y+168),id+' '+str(i))
  assert i==479
  print(id,i+1,stream.average_rate,frame.time,stream.format)
  im.save(root/(id+'.jpg'),quality=91)
