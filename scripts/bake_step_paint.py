"""Colour the raised RMUC 2027 print directly on the measured terrain.

Offline only. Requires numpy, scipy, shapely >= 2.1. From the repository root run
    python scripts/bake_step_paint.py path/to/RMUC2027_V1.0.0.stp
    bun scripts/bake_field.ts

Set the terrain entry in frontend/src/heavyConcept.ts to the printed cache
revision. The saved map path in the rules and replays stays unchanged.

Use the original, unmodified terrain as the template. Other geometry, node
transforms, collision data and material definitions are not generated here.
"""

import argparse
import collections
import hashlib
import json
import re
import struct
import subprocess
from math import atan2, ceil, pi
from pathlib import Path

import numpy as np
import shapely as sh
from scipy.interpolate import BSpline

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("step", type=Path)
parser.add_argument("--template", type=Path, help="Unmodified map from 9c463e98 (defaults to the Git object)")
parser.add_argument("--out", type=Path, default=Path("frontend/public/assets/map-rmuc2027-terrain.glb"))
args = parser.parse_args()
b = (
    args.template.read_bytes()
    if args.template
    else subprocess.check_output(["git", "cat-file", "blob", "64ca0881f17396db410e7de14d69cd0b850b1cb8"])
)
data = args.step.read_bytes()
if hashlib.sha256(b).hexdigest() != "eff6e4b619bfe1710a5216b09f8e193e66eb5f2e9b917f2718f7f3ef5f8bcfd8":
    raise ValueError("Expected original 9c463e98 map-rmuc2027-terrain.glb")
if hashlib.sha256(data).hexdigest() != "a5ad3ede3b7674fc98f2e73b71717216383cb2b4b5dcdbe900c2038918bea8e0":
    raise ValueError("Expected RMUC2027_V1.0.0.stp")
json_size = struct.unpack("<I", b[12:16])[0]
g = json.loads(b[20 : 20 + json_size])


def get(i):
    a = g["accessors"][i]
    v = g["bufferViews"][a["bufferView"]]
    return np.frombuffer(
        b,
        dtype={5126: "<f4", 5123: "<u2", 5125: "<u4"}[a["componentType"]],
        count=a["count"] * {"SCALAR": 1, "VEC3": 3, "VEC2": 2}[a["type"]],
        offset=28 + json_size + v["byteOffset"] + a.get("byteOffset", 0),
    ).reshape(a["count"], -1)


def nodes():
    for n in g["nodes"]:
        if "mesh" not in n:
            continue
        p = g["meshes"][n["mesh"]]["primitives"][0]
        if g["materials"][p["material"]]["name"] == "MeasuredField":
            attrs = p["attributes"]
            yield (
                n["name"],
                n["extras"]["stepInstance"],
                get(attrs["POSITION"]).astype(float),
                get(attrs["NORMAL"]),
                get(p["indices"]).reshape(-1, 3),
            )


# The file is ordered by entity type. Index the Part 21 record offsets
# once, decoding only the solids, faces and placement chains used below.
offsets = np.zeros(4774319, dtype="uint32")
for m in re.finditer(rb"^#(\d+)=", data, re.MULTILINE):
    offsets[int(m[1])] = m.end()


def s(i):
    k = int(offsets[i])
    assert k, i
    return data[k : data.index(b";", k)].decode("ascii").replace("\r", "").replace("\n", "")


def typ(i):
    return s(i).split("(")[0]


def refs(i):
    return list(map(int, re.findall(r"#(\d+)", s(i))))


def xyz(i):
    return np.array(list(map(float, s(i).split("(")[-1].split(")")[0].split(","))))


def place(i):
    p, z, x = map(xyz, refs(i))
    mat = np.eye(4)
    mat[:3, :3] = np.stack((x, np.cross(z, x), z), 1)
    mat[:3, 3] = p
    return mat


def transform(n):
    link = [
        i
        for i in range(n, n + 28)
        if offsets[i] and typ(i) == "CONTEXT_DEPENDENT_SHAPE_REPRESENTATION" and n in refs(refs(i)[1])
    ]
    assert len(link) == 1, (n, link)
    rep, up, t = refs(refs(link[0])[0])
    a, b = map(place, refs(t))
    return rep, up, b @ np.linalg.inv(a)


def faces(rep):
    for solid in refs(rep):
        if typ(solid) not in ("MANIFOLD_SOLID_BREP", "BREP_WITH_VOIDS"):
            continue
        yield from refs(refs(solid)[0])


# Child occurrence -> parent occurrences up to representation #24851.
paths = {
    24852: [],
    1782087: [2624875],
    1800066: [2624875],
    1791076: [2624875],
    54269: [1754839, 2624875],
    2643660: [2643692, 3757434],
    3776096: [3776129, 3782132],
    3797446: [3797501],
    3813268: [3813323],
    4059151: [4059180],
    4059193: [4059223],
}


def edges(bd):
    """Walk a STEP edge loop in order. Limit chord error on the rounded arrows to 0.1 mm."""
    for o in refs(refs(bd)[0]):
        e = refs(o)[0]
        a, b, c = refs(e)
        a, b = xyz(refs(a)[0]), xyz(refs(b)[0])
        if s(o).endswith(".F.)"):
            a, b = b, a
        yield a
        if typ(c) == "LINE":
            continue
        if typ(c) == "CIRCLE":
            pl = place(refs(c)[0])
            u = a - pl[:3, 3]
            v = np.cross(pl[:3, 2], u)
            angle = atan2((b - pl[:3, 3]) @ v, (b - pl[:3, 3]) @ u)
            sign = 1 if s(o).endswith(".T.)") == s(e).endswith(".T.)") else -1
            if angle * sign < 0:
                angle += sign * 2 * pi
            for t in np.linspace(0, angle, 1 + ceil(abs(angle) * np.sqrt(np.linalg.norm(u) / 0.8)))[1:-1]:
                yield pl[:3, 3] + u * np.cos(t) + v * np.sin(t)
        else:
            assert typ(c) == "B_SPLINE_CURVE_WITH_KNOTS"
            k = int(s(c).split(",")[1])
            cp = np.array([xyz(i) for i in refs(c)])
            m, w = re.findall(r"\(([^()]+)\)", s(c))[-2:]
            knots = np.repeat(np.fromstring(w, sep=","), np.fromstring(m, sep=",", dtype=int))
            p = BSpline(knots, cp, k)(np.linspace(knots[0], knots[-1], max(13, len(cp) * 3)))
            if np.linalg.norm(a - p[-1]) < np.linalg.norm(a - p[0]):
                p = p[::-1]
            assert np.linalg.norm(p[0] - a) + np.linalg.norm(p[-1] - b) < 0.01, c
            yield from p[1:-1]


def paint(n):
    """Return upward paint faces with their original colours, height and cutouts."""
    rep, up, t = transform(n)
    # The two roads reference both surface models and solid representations.
    if n in (3797446, 3813268):
        relation = {3797446: 3797434, 3813268: 3813256}[n]
        assert refs(relation)[0] == rep
        rep = refs(relation)[1]
    for p in paths[n]:
        r, u, m = transform(p)
        assert r == up
        t = m @ t
        up = u
    assert up == 24851
    # Output [x,z,y] in mm
    m = np.array([[-1, 0, 0, 0.0072], [0, 1, 0, -1624.343676], [0, 0, 1, 1837.738086]]) @ t
    fs = set(faces(rep))
    for j in range(min(fs), rep):
        if not offsets[j] or typ(j) not in ("STYLED_ITEM", "OVER_RIDING_STYLED_ITEM"):
            continue
        st, f, *_ = refs(j)
        if f not in fs:
            continue
        col = refs(st)[0]
        while typ(col) not in ("COLOUR_RGB", "DRAUGHTING_PRE_DEFINED_COLOUR"):
            col = refs(col)[0]
        if col not in (8, 48, 50, 324, 264, 269):
            continue
        surface = refs(f)[-1]
        if typ(surface) != "PLANE":
            continue
        pl = place(refs(surface)[0])
        normal = m[:, :3] @ pl[:3, 2] * (1 if s(f).endswith(".T.)") else -1)
        if normal[2] < 0.5:
            continue
        rings = [np.array(list(edges(bd))) @ m[:, :3].T + m[:, 3] for bd in refs(f)[:-1]]
        pg = sh.Polygon(rings[0][:, :2], [p[:, :2] for p in rings[1:]])
        assert pg.is_valid, (f, sh.is_valid_reason(pg))
        color = {8: "B", 48: "B", 50: "B", 324: "W", 264: "R", 269: "R"}[col]
        if n == 4059193 and color == "R":
            color = "B"
        yield f, color, normal, rings[0][0] @ normal, pg


# One reference top per inclined section. The NAUO of each surface is
# retained in the GLB. The perimeter of each fortress is on the main mat.
references = {
    24852: [14111, 15082],
    1782087: [1762499, 1763911, 1765949, 1766334],
    1800066: [1796625],
    1791076: [1787556],
    54269: [42481],
    2643660: [2637105],
    3776096: [3769573],
    3797446: [3783181, 3786813, 3789643],
    3813268: [3800947, 3808628, 3807489],
    4059151: [4057428],
    4059193: [4057428],
}
colors = {
    key: next(mat for mat in g["materials"] if mat["name"] == name + "FieldPaint")["pbrMetallicRoughness"][
        "baseColorFactor"
    ][:3]
    for key, name in [("W", "White"), ("R", "Red"), ("B", "Blue")]
}
colors.update(dark=(0.037, 0.036, 0.031), light=(0.125, 0.122, 0.113))
inks = {n: list(paint(n)) for n in paths}
for n in [4059151, 4059193]:
    inks[24852].extend(item for item in inks[n] if item[1] == "W")


def surface(n, x, norm, ix):
    """Cut the cap out of its mat so depth precision cannot produce stacked paint."""
    base = "dark" if n == 24852 else "light"
    a = x[ix][:, :, [0, 2, 1]] * 1000
    parts = []

    def add(points, normal, color):
        pts = points.reshape(-1, 3)
        parts.append(
            np.c_[
                pts[:, [0, 2, 1]] / 1000,
                np.broadcast_to(normal, pts.shape)[:, [0, 2, 1]],
                np.broadcast_to(colors[color], pts.shape),
            ]
        )

    def plane(shape, nn, h, color, base_height=None):
        # Separate vertices at colour seams. All positions are in [X,Z,Y] mm.
        def lift(xz, dist):
            return np.column_stack([xz, (dist - xz @ nn[:2]) / nn[2]])

        for poly in sh.get_parts(shape):
            if poly.geom_type != "Polygon" or poly.area < 0.0001:
                continue
            triangles = sh.get_parts(sh.constrained_delaunay_triangles(poly))
            assert abs(sh.area(triangles).sum() - poly.area) < 0.01
            coords = sh.get_coordinates(sh.orient_polygons(triangles, exterior_cw=True)).reshape(-1, 4, 2)[
                :, :3
            ]
            add(lift(coords.reshape(-1, 2), h), nn, color)
            if base_height is None:
                continue
            for ring in sh.get_rings(sh.orient_polygons(poly, exterior_cw=True)):
                xz = sh.get_coordinates(ring)
                high, low = lift(xz, h), lift(xz, base_height)
                # Close every edge, including holes in the lettering.
                tangent = np.diff(xz, axis=0)
                lengths = np.linalg.norm(tangent, axis=1)
                outward = (
                    np.column_stack([-tangent[:, 1], tangent[:, 0], np.zeros(len(tangent))])
                    / lengths[:, None]
                )
                wall = np.stack([high[:-1], low[:-1], high[1:], high[1:], low[:-1], low[1:]], 1)
                add(wall, np.repeat(outward, 6, axis=0), color)

    used = np.zeros(len(ix), bool)
    count = 0
    for ref in references[n]:
        _, _, nn, h, _ = next(i for i in inks[n] if i[0] == ref)
        # STEP ink is up to 1 mm above the mat. Include the original
        # export's triangles between the two levels, never a neighbouring deck.
        d = a @ nn - h
        select = (d.min(1) > -1.1) & (d.max(1) < 0.03) & ~used
        if n in (24852, 1782087):
            select &= a[:, :, 1].mean(1) * nn[1] > 0
        pg = sh.polygons(a[select, :, :2])
        # The largest triangle on each printed section belongs to the mat.
        support = a[select][sh.area(pg).argmax()]
        bottom = np.median(support @ nn)
        assert 0.95 < h - bottom < 1.03, (n, ref, bottom, h)
        used |= select
        # The GLB omitted the narrow returns and its simplified triangulation
        # bridged some caps to the mat. Retain the section perimeter, repairing
        # only sub-mm slits and holes left by those disconnected inner edges.
        patch = sh.union_all(pg, grid_size=0.01)
        polygons = [p for p in sh.get_parts(patch) if p.geom_type == "Polygon"]
        assert all(sh.Polygon(r).area < 200 for p in polygons for r in p.interiors)
        patch = sh.union_all([sh.Polygon(p.exterior) for p in polygons])
        areas = collections.defaultdict(list)
        for f, col, normal, level, poly in inks[n]:
            if np.linalg.norm(normal - nn) > 0.0001 or not 0.05 < level - bottom < 1.5:
                continue
            areas[(col, round(level, 3))].append(poly)
            count += 1
        for (color, level), polys in areas.items():
            outline = sh.set_precision(sh.union_all(polys, grid_size=0.01).simplify(0.18), 0.01)
            cap = sh.intersection(patch, outline, grid_size=0.01)
            # A white edge on #1782087 meets the clipped boundary of the GLB.
            assert abs(cap.area - outline.area) < (220 if ref == 1763911 else 100), (n, ref, color)
            plane(cap, nn, level, color, bottom)
            patch = sh.difference(patch, outline, grid_size=0.01)
        plane(patch, nn, bottom, base)
    # Leave all other surfaces, transitions and raised details unchanged.
    if (~used).any():
        add(a[~used], norm[ix[~used]].reshape(-1, 3)[:, [0, 2, 1]], base)
    vertices, idx = np.unique(np.concatenate(parts).astype("<f4"), axis=0, return_inverse=True)
    assert len(vertices) < 65536
    pts = vertices[:, :3]
    print(n, "STEP faces", count, "tri", len(ix), "->", len(idx) // 3, "vertices", len(vertices))
    return (
        pts,
        vertices[:, 3:6],
        (pts[:, [0, 2]] / [28, 15] + 0.5).astype("<f4"),
        idx.astype("<u2"),
        vertices[:, 6:],
    )


def write_asset(target):
    assert g["images"] == [{"bufferView": len(g["bufferViews"]) - 1, "mimeType": "image/jpeg"}]
    del g["textures"], g["images"]
    g["bufferViews"].pop()
    payload = [
        b[28 + json_size + v["byteOffset"] : 28 + json_size + v["byteOffset"] + v["byteLength"]]
        for v in g["bufferViews"]
    ]

    def replace(i, arr):
        acc = g["accessors"][i]
        v = acc["bufferView"]
        payload[v] = arr.tobytes()
        acc["count"] = len(arr)
        if "min" in acc:
            acc["min"] = np.atleast_1d(arr.min(axis=0)).tolist()
            acc["max"] = np.atleast_1d(arr.max(axis=0)).tolist()

    for name, n, x, norm, ix in nodes():
        mesh = next(m for m in g["nodes"] if m["name"] == name)
        p = g["meshes"][mesh["mesh"]]["primitives"][0]
        attr = p["attributes"]
        xyz, normals, uvs, indices, pigment = surface(n, x, norm, ix)
        for key, arr in [("POSITION", xyz), ("NORMAL", normals), ("TEXCOORD_0", uvs)]:
            replace(attr[key], arr)
        replace(p["indices"], indices)
        attr["COLOR_0"] = len(g["accessors"])
        g["accessors"].append(
            {"bufferView": len(payload), "componentType": 5126, "type": "VEC3", "count": len(pigment)}
        )
        g["bufferViews"].append({"buffer": 0})
        payload.append(pigment.tobytes())
    mat = next(m for m in g["materials"] if m["name"] == "MeasuredField")
    del mat["pbrMetallicRoughness"]["baseColorTexture"]
    blob = bytearray()
    for v, raw in zip(g["bufferViews"], payload, strict=True):
        v.update(byteOffset=len(blob), byteLength=len(raw))
        blob.extend(raw)
        blob.extend(bytes(-len(blob) % 4))
    g["buffers"][0]["byteLength"] = len(blob)
    head = json.dumps(g, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    target.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(head) + len(blob), len(head), b"JSON")
        + head
        + struct.pack("<I4s", len(blob), b"BIN\0")
        + blob
    )


write_asset(args.out)
print("Terrain cache revision", hashlib.sha256(args.out.read_bytes()).hexdigest()[:12])
