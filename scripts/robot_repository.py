"""Create local, immutable robot snapshots from the current player catalogue.
Run after the private rig export tests. Network publication is separate.
"""
import hashlib
import json
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
repo = root / 'ARTINX-Soul-Robots'


def git(*args, data=None):
    result = subprocess.run(['git', *args], cwd=repo, input=data, capture_output=True, check=True)
    return result.stdout.decode().strip()


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def snapshot(model, skins, name, variant=None):
    slot = model['slot']
    branch = variant['id'] if variant else ('2734-urdf' if slot == 2734 else str(slot))
    if variant:
        model = {**model, 'asset': variant['asset']}
        skins = [variant]
        name = variant['name'] if variant['name'].startswith(name) else name + ' · ' + variant['name']
    files = {}
    assets = [model['asset'], *(s['asset'] for s in skins)]
    if slot in (2761, 2764):
        assets.append(f'/assets/drone-{slot}-spec2027.glb')
    for asset in dict.fromkeys(assets):
        source = root / 'frontend/public' / asset.lstrip('/')
        assert source.name not in files
        files[source.name] = source.read_bytes()
    files['hardware.json'] = encode(dict(model=model, skins=skins))
    if not variant and slot in (305, 2733, 2734, 2771, 2773, 2774):
        package = root / 'build' / f'private-{slot}'
        prefix = f'ARTINX-{slot}'
        inputs = sorted(package.glob(prefix+'*'))
        if slot == 2734:
            inputs = [package/(prefix+'.zip'), package/(prefix+'.soulrig'),
                      root/'build/TDT-2774-Drive/NJUST-2734-Optics-K.soulrig']
        for file in inputs:
            if file.suffix == '.soulrig':
                data = json.loads(file.read_bytes())
                assert len(data['armor']) == 4 and all(data['armor'])
                if slot == 2734:
                    assert set(data['mounts']) == {'aim', 'vt03', 'speed'}
                    assert sum(v.get('light') == 'armor' for l in data['links'] for v in l['visuals']) == 4
                data['baseModel'] = slot
                files[file.name] = json.dumps(data, separators=(',', ':'), ensure_ascii=False).encode()
            elif file.suffix == '.zip':
                files[file.name] = file.read_bytes()
        assert prefix+'.soulrig' in files and prefix+'.zip' in files
    assert all(0 < len(blob) <= 32000000 for blob in files.values())
    manifest = dict(version=1, name=name, baseModel=slot, asset=Path(model['asset']).name,
                    files=[dict(file=f, size=len(data), sha256=hashlib.sha256(data).hexdigest())
                           for f, data in files.items()])
    if variant:
        manifest['skin'] = variant['id']
    files['robot.json'] = encode(manifest)
    files['README.md'] = (f'# {name}\n\n机型 {slot} · {model["focus"]}\n\n'
                          'GLB 为游戏资产，hardware.json 为原装配置。可编辑机体使用 .soulrig 或 URDF 压缩包。'
                          '带 -fit 的包为独立的装甲调整版，-V 表示预设低姿通行动作。\n\n'
                          '[来源与第三方声明](https://github.com/SnowStain/Simulator/blob/main/THIRD_PARTY_NOTICES.md)\n').encode()
    if slot == 2734 and not variant:
        files['README.md'] += '国赛版 · URDF 包含自瞄、VT03、测速出口和灯条。NJUST-2734-Optics-K.soulrig 预设 K 键转向抬头，再按复位。\n'.encode()
    tree = git('mktree', data=''.join(f'100644 blob {git("hash-object", "-w", "--stdin", data=data)}\t{file}\n'
                                      for file, data in sorted(files.items())).encode())
    ref = 'refs/heads/' + branch
    if git('branch', '--list', branch):
        assert git('rev-parse', ref+'^{tree}') == tree, 'Publish changed models on a new branch'
    else:
        commit = git('commit-tree', tree, '-m', f'Archive ARTINX-Soul robot {slot}')
        git('update-ref', ref, commit, '')
    manifest.update(branch=branch, commit=git('rev-parse', ref))
    return manifest


if __name__ == '__main__':
    assert git('remote', 'get-url', 'origin') == 'https://github.com/SnowStain/ARTINX-Soul-Robots.git'
    data = json.loads((root / 'player/catalog.json').read_bytes())
    identities = json.loads((root / 'config/player_models_2027.json').read_bytes())
    catalog = data['drive/models']
    robots = []
    for slot in data['health']['seasons']['2027']['legal_models']:
        model = catalog['models'][str(slot)]
        assert model['slot'] == slot
        robots.append(snapshot(model, [s for s in catalog['builtin_skins'] if s['base_model'] == slot],
                               identities[str(slot)]['name']))
    for variant in catalog['builtin_skins']:
        k = str(variant['base_model'])
        model = catalog['models'][k]
        if variant['asset'] != model['asset']:
            robots.append(snapshot(model, [], identities[k]['name'], variant))
    (repo / 'robots.json').write_bytes(encode(robots))
    (root / 'config/robot_repository.json').write_bytes(encode(robots))
    print(len(robots), 'robots,', sum(len(r['files']) for r in robots), 'assets')
