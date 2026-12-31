"""Export selected ARTINX models' local frames and complete triangle set for the URDF importer."""
from pathlib import Path
import json
import sys
import math
import struct
import warnings
import xml.etree.ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

import numpy as np
from scipy.spatial.transform import Rotation

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root/'player/catalog.json').read_text(encoding='utf8'))
code = sys.argv[1] if len(sys.argv)>1 else '2733'
assert code in ('2733','305','2771','2773','2774','2734')
model = catalog['drive/models']['models'][code]
source = root/'frontend/public'/model['asset'].lstrip('/')
with source.open('rb') as f:
    magic, version, length = struct.unpack('<4sII', f.read(12))
    assert magic == b'glTF' and version == 2
    size, kind = struct.unpack('<I4s', f.read(8))
    gltf = json.loads(f.read(size))
    size, kind = struct.unpack('<I4s', f.read(8))
    binary = f.read(size)


def read(i):
    a = gltf['accessors'][i]
    v = gltf['bufferViews'][a['bufferView']]
    dtype = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']]
    cols = {'VEC3': 3, 'VEC4': 4, 'SCALAR': 1}[a['type']]
    width = np.dtype(dtype).itemsize
    offset = a.get('byteOffset', 0) + v.get('byteOffset', 0)
    return np.ndarray((a['count'], cols), dtype, binary, offset, (v.get('byteStride', width*cols), width))


def xyz(arr):
    return ' '.join(format(x, '.14g') for x in arr)


nodes = gltf['nodes']
parents = {j: i for i, n in enumerate(nodes) for j in n.get('children', [])}
names = [n.get('name', 'unnamed_'+str(i)) for i, n in enumerate(nodes)]
assert len(set(names)) == len(nodes) and names[0] == {'2774':'TDT','2734':'NJUST'}.get(code,'Robot')
vertical = {'Turret', 'OmniYawInput', 'LeftRoller', 'RightRoller', 'OmniFeedRotor'}
lateral = {'FoldArm', 'GunPitch', 'GunPitch_CAD', 'PitchCrank', 'PitchCoupler',
           'AntennaCarrier', 'AntennaLink', 'Wheel_0', 'Wheel_1', 'Wheel_2', 'Wheel_3'}
slides = set()
if code in ('305','2771'):
    vertical = {'Turret', 'BalanceYawInput'}
    lateral = {'GunPitch','BalanceCrank','BalanceCoupler','Wheel_0','Wheel_1'}
    if code == '305':
        for side in ('LegR_', 'LegL_'):
            lateral.update(side+s for s in ('Thigh','Shank','Thigh_Rocker','Thigh_Parallel','Thigh_Crank','Thigh_Tie','Thigh_Strut','Thigh_Piston'))
    else:
        lateral.update(('Wheel_2','Wheel_3'))
        for i in ('0','1'):
            lateral.update(s+i for s in ('Thigh_', 'Shank_', 'DriveLink_', 'Cylinder_', 'Piston_'))
            slides.add('Slider_'+i)
if code == '2773':
    vertical = {'Turret','SmallYaw'}
    lateral = {'GunPitch','FoldArm','Wheel_0','Wheel_1','Wheel_2','Wheel_3'}
if code=='2734':
    vertical={'Turret'}
    lateral={'GunPitch','PitchCrank','PitchCoupler','UpperSlide','LowerSlide'}
    for i in range(4):
        lateral.update([f'Wheel_{i}',f'Fork{i}',f'Bar{i}Top',f'Bar{i}Bottom'])
longitudinal=set()
mirrored=set()
if code=='2774':
    vertical={'Turret','TrimYaw','TdtSightYaw'}
    longitudinal={'Roll','TdtRollInput'}
    lateral={'GunPitch','TdtPitchDrive','TdtPitchOutput','TdtPitchLink','TdtSightPitch',
             'TdtFriction0','TdtFriction1','TdtFriction2','Wheel_0','Wheel_1','Wheel_2','Wheel_3'}
    # The neck's reflected local Z commutes with each pitch joint.
    for i,n in enumerate(nodes):
        if names[i]=='TdtNeck':
            assert n['scale']==[1,1,-1]
            mirrored.add(i)
        if parents.get(i) in mirrored:
            mirrored.add(i)
assert (vertical | lateral | slides | longitudinal) <= set(names)
robot = ET.Element('robot', name='ARTINX '+code)
dst = Path(sys.argv[sys.argv.index('--output-dir')+1]) if '--output-dir' in sys.argv else root/('build/private-'+code)
dst.mkdir(parents=True, exist_ok=True)
total = 0
fit_armor = '--fit-armor' in sys.argv
suffix = '-fit' if fit_armor else ''
with ZipFile(dst/f'ARTINX-{code}{suffix}.zip', 'w', ZIP_DEFLATED) as z:
    if code in ('2773','2774','2734'):
        ET.SubElement(robot,'link',name='urdf_base')
        adapter=ET.SubElement(robot,'joint',name='axis_adapter',type='fixed')
        ET.SubElement(adapter,'parent',link='urdf_base')
        ET.SubElement(adapter,'child',link=names[0])
        ET.SubElement(adapter,'origin',rpy=xyz([math.pi/2,0,0]))
    links={}
    for i, n in enumerate(nodes):
        assert 'matrix' not in n
        name = names[i]
        if code in ('2774','2734') and 'mesh' in n:
            # Material batches are leaf visuals. Preserve every triangle without
            # manufacturing one URDF link per material.
            assert not n.get('children')
            link=links[parents[i]]
        else:
            links[i]=link=ET.SubElement(robot, 'link', name=name)
        if code=='2774' and name in ('GunPitch','OpticalCenter'):
            aim = name=='GunPitch'
            ET.SubElement(link, 'artinx_camera', role='aim' if aim else 'vt03',
                          xyz='0.155 -0.029 0' if aim else '0 0 0', normal='1 0 0', up='0 1 0')
        if (code=='2773' and name=='OpticalCenter') or (code in ('2733','305','2771') and name=='GunPitch_CAD'):
            # Ground optics shares one view on A234, balance and dogleg.
            shared = '0 0 0' if code=='2773' else '0.123662 0.0475504 0'
            for role in ('aim','vt03'):
                datum = ('0.1397 0.033 -0.065' if role=='aim' else '0.1495245 0.0411004 -0.008325') if code=='2733' else shared
                ET.SubElement(link, 'artinx_camera', role=role, xyz=datum, normal='1 0 0', up='0 1 0')
        if code=='2734' and name in ('PlateFace2','PlateFace3','PlateFace0','PlateFace1'):
            face={'PlateFace2':'front','PlateFace3':'right','PlateFace0':'rear','PlateFace1':'left'}[name]
            ET.SubElement(link,'artinx_armor',face=face,xyz='0 0 0.009',normal='0 0 1',up='0 1 0')
        if code=='2734' and name in ('OpticFrame','OpticalCenter'):
            aim=name=='OpticFrame'
            ET.SubElement(link,'artinx_camera',role='aim' if aim else 'vt03',
                          xyz='0.031 -0.001 0' if aim else '0 0 0',normal='1 0 0',up='0 1 0')
        if name=='MuzzleSpeedModule':
            ET.SubElement(link, 'artinx_speed', xyz='0 0 0', normal='1 0 0', up='0 1 0',
                          exit_offset='0.009' if code=='2774' else '0')
        if code=='2774' and name=='Chassis':
            # scripts/tunnel_trio/models.mjs::tdt and parts.mjs::armor bake all
            # four modules into the chassis, with a 9 mm front skin offset.
            assert n['translation']==[0,.078,0]
            for f,(face,h) in enumerate(zip(['front','right','rear','left'],[105,108,106,108])):
                rot=Rotation.from_euler('y',-math.pi*f/2)*Rotation.from_euler('z',math.pi/12)
                normal=rot.apply([1,0,0])
                location=np.array([[277,0,0],[0,0,251],[-277,0,0],[0,0,-251]])[f]
                ET.SubElement(link,'artinx_armor',face=face,xyz=xyz((location+[0,h-78,0]+9*normal)/1000),
                              normal=xyz(normal),up=xyz(rot.apply([0,1,0])))
        # Explicit face mapping for the four chassis exports with separate mounts.
        armor = {'ArmorMount_0':'front', 'ArmorMount_3':'right', 'ArmorMount_2':'rear', 'ArmorMount_1':'left'}
        if name in armor:
            ET.SubElement(link, 'artinx_armor', face=armor[name], xyz='0 0 0', normal='1 0 0', up='0 1 0')
        if i in links and i:
            moving = name in vertical | lateral | slides | longitudinal
            kind = 'continuous' if moving else 'fixed'
            if name in slides:
                kind = 'prismatic'
            if name == 'FoldArm':
                kind = 'revolute'
            joint = ET.SubElement(robot, 'joint', name=name, type=kind)
            parent=names[parents[i]]
            if i in mirrored and name=='TdtPitchLink':
                # Preserve the driven frame's original local translation
                # for template playback, reflecting its Z once in a fixed spacer.
                parent='pitch_reflection'
                ET.SubElement(robot,'link',name=parent)
                spacer=ET.SubElement(robot,'joint',name=parent,type='fixed')
                ET.SubElement(spacer,'parent',link=names[parents[i]])
                ET.SubElement(spacer,'child',link=parent)
                ET.SubElement(spacer,'origin',xyz=xyz([0,0,-2*n['translation'][2]]))
            ET.SubElement(joint, 'parent', link=parent)
            ET.SubElement(joint, 'child', link=name)
            rot = Rotation.from_quat(n.get('rotation', [0, 0, 0, 1]))
            location = n.get('translation', [0]*3)
            if fit_armor and name in armor:
                # Move the *whole* mount subtree on the separate URDF test fixture.
                # Retain the original design GLB and the unadjusted export.
                face = ['front','right','rear','left'].index(armor[name])
                setback_mm = {'2733':[0,3,6,3], '305':[0,1,0,1], '2771':[0]*4, '2773':[4,9,4,0]}
                axis = np.array([[1,0,0],[0,0,1],[-1,0,0],[0,0,-1]])[face]
                location = np.array(location) - axis*setback_mm[code][face]/1000
                if face%2==0:
                    location[2]=0
                else:
                    location[0]=0.01 if code=='2771' else 0
                rot=Rotation.from_euler('y',-math.pi*face/2)*Rotation.from_euler('z',math.pi/12)
            if i in mirrored and name!='TdtPitchLink':
                location=np.array(location)*[1,1,-1]
            if parents[i] == 0 and code not in ('2773','2774','2734'):
                assert name == 'Chassis' and n['translation'] == [0, 0, 0]
                rot = Rotation.from_euler('x', math.pi/2) * rot
            with warnings.catch_warnings():
                warnings.filterwarnings('ignore', message='Gimbal lock detected.*')
                rpy = rot.as_euler('xyz')
            assert np.allclose(rot.as_matrix(), Rotation.from_euler('xyz', rpy).as_matrix(), atol=1e-12)
            ET.SubElement(joint, 'origin', xyz=xyz(location), rpy=xyz(rpy))
            if moving:
                ET.SubElement(joint, 'axis', xyz='1 0 0' if name in longitudinal else '0 1 0' if name in vertical | slides else '0 0 1')
            if kind == 'revolute':
                travel = math.radians(78) if code == '2773' else n['extras']['travel']
                ET.SubElement(joint, 'limit', lower=str(-travel), upper='0', effort='0', velocity='0')
            if kind == 'prismatic':
                neutral = 76.9871472225 / 1000 + model['suspension_rest_m'] - n['translation'][1]
                ET.SubElement(joint,'limit',lower=str(neutral-model['suspension_travel_m']),upper=str(neutral),effort='0',velocity='0')
        if 'mesh' not in n:
            continue
        for k, p in enumerate(gltf['meshes'][n['mesh']]['primitives']):
            assert p.get('mode', 4) == 4
            tri = (read(p['indices']) if 'indices' in p else np.arange(gltf['accessors'][p['attributes']['POSITION']]['count'])).reshape(-1, 3)
            coords = read(p['attributes']['POSITION'])[tri]
            if code in ('2774','2734'):
                coords=coords*n.get('scale',[1,1,1])
                coords=Rotation.from_quat(n.get('rotation',[0,0,0,1])).apply(coords.reshape(-1,3)).reshape(-1,3,3)
                coords+=n.get('translation',[0,0,0])
                if i in mirrored:
                    coords=coords[:,::-1,:]*[1,1,-1]
            total += len(tri)
            mat = gltf['materials'][p['material']]
            base = np.array(mat.get('pbrMetallicRoughness', {}).get('baseColorFactor', [1.]*4)[:3])
            # Preserve the major colour regions as separate URDF materials.
            if 'COLOR_0' in p['attributes']:
                colors = read(p['attributes']['COLOR_0'])[:, :3][tri[:, 0]] / 65535 * base
            else:
                colors = np.tile(base, (len(tri), 1))
            groups, ids, counts = np.unique(colors, axis=0, return_inverse=True, return_counts=True)
            palette = groups[np.argsort(-counts)[:4]]
            ids = ((colors[:, None]-palette)**2).sum(axis=2).argmin(axis=1)
            for sub, rgb in enumerate(palette):
                faces = coords[ids == sub]
                if not len(faces):
                    continue
                rows = np.zeros(len(faces), dtype=[('normal','<3f4'),('points','<9f4'),('attr','<u2')])
                normals = np.cross(faces[:, 1]-faces[:, 0], faces[:, 2]-faces[:, 0])
                rows['normal'] = normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-20)
                rows['points'] = faces.reshape(-1, 9)
                path = f'meshes/{i}_{k}_{sub}.stl'
                z.writestr(path, bytes(80)+struct.pack('<I', len(rows))+rows.tobytes())
                visual = ET.SubElement(link, 'visual')
                ET.SubElement(ET.SubElement(visual, 'geometry'), 'mesh', filename=path)
                if code=='2734' and mat.get('name')=='TeamGlow':
                    parent=names[parents[i]]
                    role='li01' if parent=='LI01' else 'armor' if parent in ('PlateFace0','PlateFace1','PlateFace2','PlateFace3') else 'team'
                    ET.SubElement(visual,'artinx_light',role=role)
                material = ET.SubElement(visual, 'material', name=f'mat_{i}_{k}_{sub}')
                ET.SubElement(material, 'color', rgba=xyz(rgb)+' 1')
    ET.indent(robot)
    z.writestr(f'ARTINX-{code}.urdf', ET.tostring(robot, encoding='utf-8', xml_declaration=True))
print(dst, len(robot.findall('link')), len(robot.findall('link/visual')), total, 'triangles')
