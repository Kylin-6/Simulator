"""Render the tutorial with Python 3.13, bpy 5.1.2 and Pillow.

Run from the repo root with ARTINX_NPR_B22_Face.blend as the first argument.
The default is the large briefing. Add --hud to rebuild the compact clips.
Install FFmpeg with libvpx-vp9 on PATH for the transparent HD animations.
Only the WebM and WebP assets are shipped. Never save over the supplied character.
"""
import sys
import subprocess
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import bpy
from mathutils import Quaternion
from PIL import Image
from math import radians, sin, pi
bpy.ops.wm.open_mainfile(filepath=str(Path(sys.argv[1]).resolve()), use_scripts=False, load_ui=False)
s = bpy.context.scene
a = s.objects['Armature']
a.animation_data_clear()
keys = bpy.data.shape_keys['Key']
keys.animation_data_clear()
s.camera.location = (3.73, 0, 0.79)
s.render.resolution_percentage = 100
hud = '--hud' in sys.argv[2:]
s.render.resolution_y = 640 if hud else 1280
s.render.film_transparent = True
s.render.image_settings.file_format = 'PNG'
s.render.image_settings.color_mode = 'RGBA'
s.render.image_settings.compression = 0
s.eevee.taa_render_samples = 5 if hud else 7
if not hud:
    s.render.filter_size = 1.05
s.render.use_compositing = False

# Offsets are in armature space. Convert to each bone’s rest axes.
def rotate(b, q):
    p = a.pose.bones['mixamorig:' + b]
    r = p.bone.matrix_local.to_quaternion()
    p.rotation_mode = 'QUATERNION'
    p.rotation_quaternion = r.inverted() @ q @ r

def X(v):
    return Quaternion((1, 0, 0), radians(v))

def Y(v):
    return Quaternion((0, 1, 0), radians(v))

def Z(v):
    return Quaternion((0, 0, 1), radians(v))
s.render.use_persistent_data = True

def ease(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)

def pose(wave=0, swing=0, hand=0, nod=0, blink=0, smile=0, breathe=0, say=0):
    rotate('Spine1', Y(breathe * 0.65 + nod * 0.8))
    rotate('Spine2', Z(7 + hand * 5 - wave * 4) @ X(1.8 * wave - 2 * hand))
    rotate('Head', Z(-6 + hand * 5 + wave * 3) @ X(-3 - wave * 4 + hand * 5 + smile * 4) @ Y(-1 + nod * 8 - smile * 3 - breathe * 0.45))
    for side, d in [('Right', -1), ('Left', 1)]:
        right = side == 'Right'
        k = wave if right else hand
        rotate(side + 'Shoulder', X(d * (k * 3 + breathe * 0.4)))
        arm = Z(-d * 6) @ X(-d * 74)
        fore = Z(-d * 16)
        if right:
            rotate(side + 'Arm', arm.slerp(Z(17) @ X(55 + swing * 3), k))
            rotate(side + 'ForeArm', fore.slerp(X(-133 + swing * 6) @ Y(-85), k).slerp(Y(-21) @ Z(80) @ Y(-65), 2.7 * k * (1 - k)))
            rotate(side + 'Hand', X(-k * 6 + swing * 11) @ Y(8 * k))
        else:
            # Flex towards the thumb side of the rest hand (+X). Keep
            # axial rotation separate so the wrist never sweeps behind
            # the elbow while the palm turns up.
            lift = ease(k)
            roll = ease((k - .16) / .84)
            rotate(side + 'Arm', Z(-6 - 15*k) @ X(-74 + 9*k) @ Y(-45*lift))
            rotate(side + 'ForeArm', Z(-16 - 62*k) @ Y(-78*roll))
            rotate(side + 'Hand', X(-4*roll) @ Z(3*roll))
        for j, f in enumerate(['Index', 'Middle', 'Ring', 'Pinky']):
            for i in '123':
                rotate(side + 'Hand' + f + i, X(-d * (14 + j * 2) * (1 - 0.94 * k)) @ Z((j - 1) * 2 * k if i == '1' else 0))
    for suffix in ['.L', '.R']:
        keys.key_blocks['MouthSmile' + suffix].value = 0.7 + smile * 0.27
        keys.key_blocks['EyeSmile' + suffix].value = 0.12 + smile * 0.35
        keys.key_blocks['EyeBlink' + suffix].value = blink
    keys.key_blocks['Aa'].value = 0.04 + say * 0.42 + smile * 0.17

def save(f):
    for p in a.pose.bones:
        if p.name.startswith('mixamorig:'):
            p.keyframe_insert('rotation_quaternion', frame=f)
    for key in keys.key_blocks[1:]:
        key.keyframe_insert('value', frame=f)

def bell(t, c, w):
    return ease(1 - abs(t - c) / w)

def talk(t):
    return sum((bell(t, c, 0.13) * v for c, v in [(0.24, 0.64), (0.48, 0.42), (0.87, 0.82), (1.06, 0.38), (1.3, 0.61), (1.69, 0.6), (1.92, 0.32)]))

# Return to rest before each clip ends so the player can turn pages at any time.
def step(i):
    if i <= 50:
        t = (i - 1) / 22
        wave = ease(t / 0.59) * ease((2.22 - t) / 0.57)
        pose(wave, sin((t - 0.48) * pi * 3.4) * ease((t - 0.4) / 0.25) * ease((1.74 - t) / 0.34), 0, bell(t, 0.27, 0.3) * 0.47, bell(t, 0.18, 0.12), 0.84 * wave, sin(t * pi / 1.12), talk(t))
    elif i <= 98:
        t = (i - 51) / 22
        hand = ease(t / 0.66) * ease((47 / 22 - t) / 0.72)
        pose(hand=hand, nod=bell(t, 0.55, 0.35) * 0.5, blink=bell(t, 1.69, 0.11), smile=0.2 * hand, breathe=sin(t * pi * 2 * 22 / 47), say=talk(t))
    elif i <= 131:
        t = (i - 99) / 33
        pose(nod=bell(t, 0.34, 0.26) * 0.94, blink=bell(t, 0.3, 0.107), smile=0.9 * sin(t * pi) ** 2, breathe=sin(t * pi * 2), say=bell(t, 0.62, 0.14) * 0.4)
    else:
        t = (i - 132) / 33
        pose(breathe=sin(t * 2 * pi), nod=sin(t * pi) ** 2 * 0.17, blink=bell(t, 0.64, 0.069), smile=0.2 * sin(t * pi) ** 2)
    save(i)
for frame in range(1, 166):
    step(frame)
output = Path(__file__).resolve().parents[1] / 'frontend/src/player/guide'
output.mkdir(exist_ok=True)

def export_clip(name, start, end, ms, prefix):
    if not hud:
        if name == 'wave':
            for i, path in [(1, 'rest-hd.webp'), (14, 'still-hd.webp')]:
                with Image.open(f'{prefix}{i:04}.png') as frame:
                    frame.save(output / path, quality=95, method=5)
        # Keep the alpha channel and original gesture timing. A streamed
        # clip avoids retaining every decoded 1280p WebP frame in the GPU.
        subprocess.run([
            os.environ.get('FFMPEG','ffmpeg'), '-loglevel', 'error', '-y', '-framerate', f'1000/{ms}',
            '-start_number', str(start), '-i', f'{prefix}%04d.png',
            '-frames:v', str(end - start + 1), '-an', '-pix_fmt', 'yuva420p',
            '-codec:v', 'libvpx-vp9', '-crf', '14', '-b:v', '0', '-deadline', 'good',
            '-cpu-used', '3', '-threads', '4', '-row-mt', '1', '-tile-columns', '1',
            '-auto-alt-ref', '0', str(output / (name + '-hd.webm')),
        ], check=True)
        return
    frames = []
    for i in range(start, end + 1):
        with Image.open(f'{prefix}{i:04}.png') as frame:
            frames.append(frame.resize((frame.width//2,640),Image.Resampling.LANCZOS) if frame.height==1280 else frame.copy())
    if name == 'wave':
        frames[13].save(output / 'still.webp', quality=92)
    frames[0].save(output / (name + '.webp'), save_all=True, append_images=frames[1:],
                   duration=ms, loop=0 if name == 'idle' else 1, quality=86, method=5, allow_mixed=True)

# Centered, transparent margins just wide enough for each hand movement.
for name, start, end, ms, width in [('wave', 1, 50, 45, 1280), ('present', 51, 98, 45, 1472),
                                   ('nod', 99, 131, 46, 720), ('idle', 132, 165, 91, 720)]:
    if '--present-only' in sys.argv and name!='present':
        continue
    with TemporaryDirectory() as folder:
        s.render.resolution_x = (800 if name in ('wave', 'present') else 600) if hud else width
        s.camera.data.ortho_scale = 0.54 * max(1, s.render.resolution_x / s.render.resolution_y)
        s.frame_start = start
        s.frame_end = end
        s.frame_step = 1
        s.render.filepath = str(Path(folder) / 'frame_')
        bpy.ops.render.render(animation=True)
        export_clip(name, start, end, ms, s.render.filepath)
        if not hud and '--present-only' in sys.argv:
            hud=True
            export_clip(name, start, end, ms, s.render.filepath)
