"""After rendering promo_score.py and promo_cues.py, export and verify the MP3s."""
import subprocess as sp
from concurrent.futures import ThreadPoolExecutor
from scipy.io.wavfile import read
import imageio_ffmpeg
from promo_cues import OUT, c

def export(pair):
    src, title = pair
    rate, pcm = read(OUT / (src+'.wav'))
    assert rate == c.SR and pcm.shape[1] == 2
    y, stats = c.master(pcm / 32768., target=-15, peak=-1.8)
    dest = OUT / (title+'.mp3')
    ff = [imageio_ffmpeg.get_ffmpeg_exe(), '-hide_banner', '-xerror']
    sp.run([*ff, '-loglevel', 'error', '-y', '-f','f32le','-ar','48000','-ac','2',
            '-i','-', '-c:a','libmp3lame','-b:a','320k','-metadata','title='+title,
            '-metadata','album=ARTINXSoul', dest],input=y.astype('<f4').tobytes(),check=True)
    result = sp.run([*ff,'-i',dest,'-af','ebur128=peak=true','-f','f32le','-'],
                    capture_output=True,check=True)
    assert len(result.stdout) == len(y)*8
    print(title, len(y)/rate, stats, result.stderr.decode(errors='replace').split('Summary:')[-1],flush=True)

if __name__ == '__main__':
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(export, [('score','01-临界'), ('apex','02-抢线'), ('fortress','03-十秒开甲')]))
