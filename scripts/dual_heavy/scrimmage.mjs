// Build rmuc-sim --release first. Run node scripts/dual_heavy/scrimmage.mjs 42 or 7.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Box3, Matrix4, Quaternion, Ray } from 'three';
import { createInterface } from 'node:readline';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V, name, sides, upper, fore } from './motion.mjs';
const bundle = await build({ stdin: { resolveDir: fileURLToPath(new URL('../../frontend/src/', import.meta.url)), contents: [
            "export {bindDualHeavy} from './dualHeavy'",
            "export {finishRobot} from './robotFinish'",
            "export {batchRigidMeshes} from './rigidMeshes'",
            "export {cloneForTeam} from './teamMaterials'",
            "export {createTechCore} from './techCore'",
        ].join('\n') }, external: ['three', 'three/*'], bundle: true, write: false, platform: 'node', format: 'esm' });
const moduleFile = new URL('./.dual-check-' + process.pid + '.mjs', import.meta.url);
writeFileSync(moduleFile, bundle.outputFiles[0].contents);
const api = await import(moduleFile.href).finally(() => unlinkSync(moduleFile));
const { bindDualHeavy, finishRobot, batchRigidMeshes, cloneForTeam } = api;
const asset = '/assets/robot-heavy-dual.glb';
const bytes = readFileSync(new URL('../../frontend/public' + asset, import.meta.url));
const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
const model = finishRobot(scene, asset, batchRigidMeshes);
// Bake rigid parts separately. Test both arms against one another and
// non-adjacent shoulder/wrist and forearm/finger pairs within each arm.
// Adjacent bearing faces share a joint. Cargo and chassis are excluded.
function links(root) {
    root.updateMatrixWorld(true);
    const nodes = sides.flatMap(s => ['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'Pad0', 'Pad1'].map(key => root.getObjectByName(name(s) + key)));
    const parts = nodes.map((n, i) => {
        const geo = [], inv = n.matrixWorld.clone().invert();
        function visit(o) {
            if (o !== n && (nodes.includes(o) || o.name.endsWith('Unit')))
                return;
            if (o.isMesh) {
                const g = o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld));
                for (const key in g.attributes)
                    if (key !== 'position')
                        g.deleteAttribute(key);
                geo.push(g.index ? g.toNonIndexed() : g);
            }
            for (const child of o.children)
                visit(child);
        }
        visit(n);
        const g = mergeGeometries(geo);
        g.boundsTree = new MeshBVH(g);
        g.computeBoundingBox();
        return { g, n, i, box: new Box3() };
    });
    const pairs = [];
    for (const a of parts)
        for (const b of parts)
            if (a.i < b.i && (a.i < 9 && b.i >= 9 || a.i % 9 <= 2 && b.i % 9 >= 4 || a.i % 9 === 3 && b.i % 9 >= 7))
                pairs.push([a, b]);
    const rel = new Matrix4();
    return (team, t) => {
        for (const a of parts) {
            a.n.updateWorldMatrix(true, false);
            a.box.copy(a.g.boundingBox).applyMatrix4(a.n.matrixWorld);
        }
        for (const [a, b] of pairs)
            if (a.box.intersectsBox(b.box) && a.g.boundsTree.intersectsGeometry(b.g, rel.copy(a.n.matrixWorld).invert().multiply(b.n.matrixWorld))) {
                const key = team + ' hit ' + a.n.name + ' ' + b.n.name;
                if (!stats[key])
                    stats[key] = [0, t];
                stats[key][0]++;
            }
    };
}
const bots = {}, cores = {}, seats = {}, stats = {};
for (const team of ['red', 'blue']) {
    const root = cloneForTeam(model, team), rig = bindDualHeavy(root);
    bots[team] = { root, rig, check: links(root), arms: rig.arms.map(a => [1, 4, 5].map(j => root.getObjectByName(name(a.s) + 'J' + j)).concat(a.tcp)) };
    cores[team] = api.createTechCore(team);
    seats[team] = cores[team].unit;
}
let court, old;
function measure(key, n, t, high = false) {
    assert.ok(Number.isFinite(n), key + ' at ' + t);
    if (!stats[key] || (high ? n > stats[key][0] : n < stats[key][0]))
        stats[key] = [+n.toFixed(6), t];
}
function segment(a, b, c, d) {
    const u = b.clone().sub(a), len = u.length(), p = V();
    const dist = new Ray(a, u.normalize()).distanceSqToSegment(c, d, p);
    if (a.distanceTo(p) <= len)
        return Math.sqrt(dist);
    const v = d.clone().sub(c);
    return c.clone().addScaledVector(v, Math.max(0, Math.min(1, b.clone().sub(c).dot(v) / v.lengthSq()))).distanceTo(b);
}
const seed = Number(process.argv[2] ?? 42), teams = ['red', 'blue'], lineups = Object.fromEntries(teams.map(k => [k, [{ slot: 1, model: 2712 }]]));
const child = spawn(fileURLToPath(new URL('../../simulation/target/release/rmuc-sim' + (process.platform === 'win32' ? '.exe' : ''), import.meta.url)), [], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
const input = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
async function call(op, args) {
    if (op) child.stdin.write(JSON.stringify({ op, ...args }) + '\n');
    const x = JSON.parse((await input.next()).value);
    if (x.error) throw Error(x.error);
    return x;
}
const done = {}, paired = { red: 0, blue: 0 };
try {
    let frame = await call('init', { seed, map: 'rmuc2027', player_terrain: true, duration: 420, lineups });
    court = frame.court;
    old = frame;
    await call('builtin_setup', { interval: 2, orders: { red: {}, blue: {} }, seats: teams.map(team => ({ team, slot: 1, kind: 'heavy' })) });
    for (let i = 0; i < 420 / frame.dt && frame.status !== 'finished'; i++) {
        const commands = { red: {}, blue: {}, ...(!i ? { player_drive: true, player_field: true, player_pickup_lift: true, step_base_armor: true } : {}) };
        frame = await call('builtin_step', { commands, manual: { red: {}, blue: {} }, patrols: [] });
        const actions = await call();
        const f = frame;
        f.court = court;
        for (const team of teams) {
            const a = f.assemblies[team];
            if (a.difficulty === 4 && a.stage === 'complete' && !done[team]) {
                const [l, r] = a.cores;
                assert.ok(l.confirmed && r.confirmed);
                assert.equal(l.step_times[4], r.step_times[4]);
                done[team] = [l.step_times, r.step_times];
            }
            // The action is chosen from the previous snapshot, before the moving -> inserting transition.
            if (old.assemblies[team].difficulty === 4 && old.assemblies[team].stage === 'inserting' && actions[team][1]?.assembly_insert) {
                assert.equal(actions[team][1].assembly_core, 2);
                if (a.inserted > 0 && a.second.inserted > 0 && a.cores.every(c => c.operation === 'inserting')) paired[team]++;
            }
        }
        for (const u of [.5, 1]) {
            for (const c of Object.values(cores))
                c.update(f, old, u);
            for (const r of f.robots) {
                const team = r.team, b = bots[team], a = f.assemblies[team], o = old.robots.find(x => x.team === team);
                const { root, rig, arms } = b;
                const pos = r => V(r.x - court.width / 2, r.z, r.y - court.height / 2), q = r => new Quaternion(-r.quaternion[0], -r.quaternion[2], -r.quaternion[1], r.quaternion[3]).normalize();
                root.position.copy(pos(o).lerp(pos(r), u));
                root.quaternion.copy(q(o).slerp(q(r), u));
                rig.live(f, old, r, o, u, r.heading - r.aim, r.pitch, false, seats);
                const t = old.time + (f.time - old.time) * u, pts = arms.map(js => js.map(j => root.worldToLocal(j.getWorldPosition(V()))));
                if (a.stage === 'inserting' && a.difficulty === 4) {
                    for (const arm of rig.arms) {
                        const c = a.cores[arm.k], prog = arm.k ? a.second : a;
                        if (prog.inserted > 0 && !c.confirmed) {
                            const seat = seats[arm.k ? (team === 'red' ? 'blue' : 'red') : team];
                            const gap = arm.tcp.getWorldPosition(V()).distanceTo(seat.localToWorld(V(.075, 0, 0)));
                            measure(team + ' tip ' + c.operation, gap, t, true);
                        }
                    }
                }
                b.check(team, t);
                const stage = r.unit_pickup?.stage ?? (r.launcher === 'installing' ? 'install' : a.stage);
                const qs = arms.flatMap(js => js.map(j => j.getWorldQuaternion(new Quaternion())));
                if (b.prev)
                    measure(stage + ' turn', Math.max(...qs.map((q, i) => q.angleTo(b.prev[i]))), t, true);
                b.prev = qs;
                for (const k of [stage, team, ...(a.difficulty === 4 && ['unloading', 'moving', 'inserting'].includes(a.stage) ? [team + '4'] : [])]) {
                    for (let i = 0; i < 3; i++)
                        for (let j = 0; j < 3; j++)
                            measure(k + ' gap', segment(pts[0][i], pts[0][i + 1], pts[1][j], pts[1][j + 1]), t);
                    for (const [i, [s, e, w, h]] of pts.entries()) {
                        if (!Number.isFinite(s.x + e.x + w.x + h.x))
                            throw Error('nonfinite ' + t);
                        measure(k + ' reach', upper + fore - s.distanceTo(w), t);
                        measure(k + ' fold', s.distanceTo(w) - Math.abs(upper - fore), t);
                        measure(k + ' self', segment(s, e, w, h), t);
                        if (b.last)
                            measure(k + ' jump', Math.max(e.distanceTo(b.last[i][1]), w.distanceTo(b.last[i][2]), h.distanceTo(b.last[i][3])), t, true);
                    }
                }
                b.last = pts;
            }
        }
        old = f;
    }
    console.log(JSON.stringify({ seed, done, paired, stats }, null, 2));
    assert.equal(old.time, 420);
    for (const team of teams) {
        assert.ok(paired[team] > 0, team + ' arms did not insert together');
        assert.ok(stats[team + ' tip inserting'] && stats[team + ' tip verifying']);
        assert.ok(done[team], team + ' did not complete level four');
        assert.ok(stats[team + ' reach'][0] > 0 && stats[team + ' fold'][0] > 0);
        for (const [key, [error]] of Object.entries(stats))
            if (key.startsWith(team + ' tip '))
                assert.ok(error < 1e-6, key);
    }
    assert.ok(!Object.keys(stats).some(key => key.includes(' hit ')), 'arm mesh intersection');
}
finally {
    child.stdin.end();
}
