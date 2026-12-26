"""Version 1 presentation deltas on an ordered, per-seat WebSocket.

Only walk the already projected view. No wire representation enters physics,
input, replay or a referee decision. Full snapshots are ordinary JSON.
"""
from base64 import b64encode
from math import floor


# Opcodes 0, 1 and 2 are end, literal and subtree. Remaining opcodes select
# fixed point units, for either a scalar or a fixed-length vector. A delta
# is the difference of two *absolute* lattice points, so error cannot drift.
_SCALES = (0, 0, 0, 10000, 1000, 100)
_UNITS = {
    3: ("x", "y", "z", "heading", "aim", "pitch", "quaternion", "arm_tip",
        "arm2_tip", "arm_joints", "arm2_joints", "suspension", "steering_angles",
        "center", "normal", "point", "angle", "legs"),
    4: ("vx", "vy", "vz", "angular_velocity", "wheel_angular_velocity"),
    5: ("motor_power_w", "power_w", "wheel_loads_n", "battery_remaining_wh",
        "supercap_energy_j"),
}
_CODE = {key: code for code, fields in _UNITS.items() for key in fields}
_TREES = frozenset(("robots", "outposts", "runes", "radar", "projectiles"))


def _uint(out, n):
    while n >= 128:
        out.append((n & 127) | 128)
        n >>= 7
    out.append(n)


def _number(out, old, new, scale):
    delta = floor(new * scale + .5) - floor(old * scale + .5)
    _uint(out, delta * 2 if delta >= 0 else -delta * 2 - 1)


def _walk(old, new, out, literals):
    # Both sides sort ASCII keys. JSON's order for numeric property names
    # differs between Python and JS. Non-ASCII maps use exact replacements.
    keys = sorted(old) if isinstance(old, dict) else range(len(old))
    start = 0
    for index, key in enumerate(keys):
        a, b = old[key], new[key]
        if a == b:
            continue
        code = _CODE.get(key)
        skip = (index - start) << 3
        start = index + 1
        if code and type(a) is float and type(b) is float:
            _uint(out, skip | code)
            _number(out, a, b, _SCALES[code])
        elif (code and isinstance(a, list) and isinstance(b, list) and len(a) == len(b)
              and all(type(v) is float for v in a) and all(type(v) is float for v in b)):
            _uint(out, skip | code)
            for x, y in zip(a, b):
                _number(out, x, y, _SCALES[code])
        elif _same_shape(a, b):
            _uint(out, skip | 2)
            _walk(a, b, out, literals)
        else:
            _uint(out, skip | 1)
            literals.append(b)
    out.append(0)


def _same_shape(a, b):
    if isinstance(a, list):
        return isinstance(b, list) and len(a) == len(b)
    return (isinstance(a, dict) and isinstance(b, dict) and a.keys() == b.keys()
            and all(type(k) is str and k.isascii() for k in a))


def packed_delta(base, frame):
    # New top-level fields (for example the first live tick) merge exactly.
    # Deletions still require a fresh baseline.
    if not base.keys() <= frame.keys() or len(base["robots"]) != len(frame["robots"]):
        return None
    if any(a["id"] != b["id"] for a, b in zip(base["robots"], frame["robots"])):
        return None
    patch, trees = {}, {}
    for key, value in frame.items():
        if key not in base:
            patch[key] = value
            continue
        old = base[key]
        if value == old:
            continue
        if key not in _TREES or not _same_shape(old, value):
            patch[key] = value
            continue
        out, literals = bytearray(), []
        _walk(old, value, out, literals)
        trees[key] = [b64encode(out).decode("ascii"), *literals]
    return patch, trees
