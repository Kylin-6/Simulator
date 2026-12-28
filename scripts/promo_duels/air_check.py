"""Decode the two air sequences, validate cadence, and export cut-by-cut proof sheets."""
from pathlib import Path
import sys
import av
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]/'build'/'duels'
for name in sys.argv[1:] or ['drone', 'dart']:
    cuts = {'drone':[0,90,231,480], 'dart':[0,108,204,312,366,480]}[name]
    picks = [round(i+(j-i-1)*n/8) for i,j in zip(cuts,cuts[1:]) for n in range(9)]
    board = Image.new('RGB', (320*3,200*len(picks)//3))
    labels = ImageDraw.Draw(board)
    with av.open(str(ROOT/'out'/f'{name}.mkv')) as container:
        stream = container.streams.video[0]
        assert (stream.width,stream.height,stream.average_rate)==(1920,1080,60)
        stream.thread_type='AUTO'
        count=0
        for frame in container.decode(video=0):
            assert abs(frame.time-count/60)<.001
            if count in picks:
                j=picks.index(count)
                x,y=320*(j%3),200*(j//3)
                board.paste(frame.reformat(width=320,height=180,format='rgb24').to_image(), (x,y))
                labels.text((x,y+180),f'{name} {count}  {frame.time:.3f}s')
            count+=1
        assert count==480
        print(name, count, stream.average_rate, stream.format)
        board.save(ROOT/'air'/(name+'_check.jpg'),quality=94)
