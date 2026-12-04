#!/usr/bin/env python3
"""
Adds the two clips of a person covering their ears to the people's models (`client/assets/models/person.*.glb`), and writes the files' new
sizes and hashes and the clips' names into `people.json`.

    python3 -I tools/models/addCover.py            (numpy)
    python3 -I tools/models/addCover.py --check    (says whether the files are what this would write)

  * `cover`: both palms held flat over the ears, the elbows out, the shoulders up, the head down.
  * `cover_left`: the left palm over the left ear and the head bent into it, the right hand left low as `shield` leaves it, for one who holds a
    cup or a phone in it.

Nothing is made by hand: each pose is worked out on each body from its own files. The ears are found on its heads (the widest places at an ear's
height), the palm and the way it faces from the hand's own vertices and the phone that lies in it, and the arms are bent to put the one on the
other. The rest of the body is a pose the file already has: `idle` for the first, `shield` for the second. A clip is KEYS poses over SECONDS,
the first and the last the same, stored two and a half times too fast as the other standing clips are: with the thirty rows a second the game bakes them
at, the two take 26 rows of the 2,222 its table holds, baked as `peopleClips.ts` says (`test/people.test.mjs`).

`addNose.py` adds a third clip after these and runs this script's `build` first: after it, check the files with `addNose.py --check`.

Run again, the script takes its own clips off first: they are the last of a file's buffer.
"""
import hashlib
import json
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(os.path.dirname(HERE)), "client", "assets", "models")
CLIPS = ("cover", "cover_left")
SECONDS, KEYS = 0.4, 13

# The joints, the same 22 in every file (they have no names): the left arm is the collar, the upper arm, the forearm and the hand.
SPINE, CHEST, NECK, HEAD = 11, 10, 1, 0
LEFT, RIGHT = (5, 4, 3, 2), (9, 8, 7, 6)

TYPES = {5126: ("<f4", 4), 5123: ("<u2", 2), 5121: ("u1", 1), 5125: ("<u4", 4)}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


# ---- glTF -------------------------------------------------------------------------------------------------------------------------

def read(path):
    data = open(path, "rb").read()
    size = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20:20 + size]), data[20 + size + 8:]


def accessor(doc, blob, index):
    a = doc["accessors"][index]
    view = doc["bufferViews"][a["bufferView"]]
    kind, size = TYPES[a["componentType"]]
    n = WIDTH[a["type"]]
    at = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = view.get("byteStride", size * n)
    if stride == size * n:
        out = np.frombuffer(blob, kind, a["count"] * n, at).reshape(a["count"], n)
    else:
        out = np.array([np.frombuffer(blob, kind, n, at + k * stride) for k in range(a["count"])])
    if a.get("normalized"):
        out = out / float(np.iinfo(np.dtype(kind)).max)
    return out.astype(np.float64) if a["componentType"] == 5126 or a.get("normalized") else out


def write(path, doc, blob):
    doc["buffers"][0]["byteLength"] = len(blob)
    text = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    blob += b"\0" * (-len(blob) % 4)
    body = struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(blob), 0x004E4942) + blob
    data = struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body
    if path is not None:
        open(path, "wb").write(data)
    return data


def without(doc, blob):
    """The file with this script's own clips taken off."""
    if not any(a["name"] in CLIPS for a in doc["animations"]):
        return doc, blob
    mine = doc["extras"]["cover"]
    # (`addNose.py` puts its clip after these: it goes with them, and is put back by that script.)
    doc["animations"] = [a for a in doc["animations"] if a["name"] not in CLIPS and a["name"] != "nose"]
    doc["extras"].pop("nose", None)
    doc["accessors"] = doc["accessors"][:mine["accessors"]]
    doc["bufferViews"] = doc["bufferViews"][:mine["bufferViews"]]
    blob = blob[:mine["bytes"]]
    del doc["extras"]["cover"]
    if not doc["extras"]:
        del doc["extras"]
    return doc, blob


# ---- turns: a quaternion is (x, y, z, w) -------------------------------------------------------------------------------------------

def unit(v):
    return v / np.linalg.norm(v)


def mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def quat(m):
    k = np.array([[m[0, 0] - m[1, 1] - m[2, 2], 0, 0, 0],
                  [m[0, 1] + m[1, 0], m[1, 1] - m[0, 0] - m[2, 2], 0, 0],
                  [m[0, 2] + m[2, 0], m[1, 2] + m[2, 1], m[2, 2] - m[0, 0] - m[1, 1], 0],
                  [m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], m[0, 0] + m[1, 1] + m[2, 2]]]) / 3
    values, vectors = np.linalg.eigh(k, UPLO="L")
    q = vectors[:, np.argmax(values)]
    return q if q[3] >= 0 else -q


def about(axis, angle):
    axis = unit(np.asarray(axis, float))
    return mat(np.append(axis * np.sin(angle / 2), np.cos(angle / 2)))


def between(a, b):
    """The least turn that takes the unit way `a` to `b`."""
    axis = np.cross(a, b)
    s, c = np.linalg.norm(axis), float(np.dot(a, b))
    return np.eye(3) if s < 1e-9 else about(axis, np.arctan2(s, c))


def frame(along, normal):
    """Three square unit ways from a hand's: along its fingers, out of its palm (made square to them), and across."""
    a = unit(along)
    n = unit(normal - a * np.dot(a, normal))
    return np.stack([a, n, np.cross(a, n)], axis=1)


# ---- a body in a pose --------------------------------------------------------------------------------------------------------------

class Body:
    def __init__(self, doc, blob):
        self.doc, self.blob = doc, blob
        self.nodes = doc["nodes"]
        self.parent = {c: i for i, n in enumerate(self.nodes) for c in n.get("children", [])}
        skin = doc["skins"][0]
        self.joints = skin["joints"]
        self.inverse = {j: m.reshape(4, 4).T for j, m in zip(self.joints, accessor(doc, blob, skin["inverseBindMatrices"]))}
        self.local = {}

    def clip(self, name, share):
        """The pose of one of the file's clips at a share of it."""
        a = next(a for a in self.doc["animations"] if a["name"] == name)
        pose = {}
        for c in a["channels"]:
            values = accessor(self.doc, self.blob, a["samplers"][c["sampler"]]["output"])
            pose[(c["target"]["node"], c["target"]["path"])] = values[int(round(share * (len(values) - 1)))].copy()
        return pose

    def world(self, pose):
        """Each node's place and turn in the world (metres, +z the way the body faces), and its scale."""
        out = {}

        def of(i):
            if i in out:
                return out[i]
            n = self.nodes[i]
            m = np.eye(4)
            m[:3, :3] = mat(pose.get((i, "rotation"), n.get("rotation", [0, 0, 0, 1]))) * np.array(n.get("scale", [1, 1, 1]))
            m[:3, 3] = pose.get((i, "translation"), n.get("translation", [0, 0, 0]))
            out[i] = of(self.parent[i]) @ m if i in self.parent else m
            return out[i]

        for i in range(len(self.nodes)):
            of(i)
        return out

    def turn(self, pose, joint, rotation):
        """Turns a joint (and what hangs from it) by a turn given in the world."""
        w = self.world(pose)
        scale = lambda m: m / np.linalg.norm(m, axis=0)
        above = scale(w[self.parent[joint]][:3, :3])
        pose[(joint, "rotation")] = quat(above.T @ rotation @ scale(w[joint][:3, :3]))

    def primitive(self, material):
        """A primitive's vertices at rest in each joint's own frame, by the joint that holds each most."""
        names = [m["name"] for m in self.doc["materials"]]
        p = next(p for p in self.doc["meshes"][0]["primitives"] if names[p["material"]] == material)["attributes"]
        at = accessor(self.doc, self.blob, p["POSITION"])
        which = accessor(self.doc, self.blob, p["JOINTS_0"])
        weight = accessor(self.doc, self.blob, p["WEIGHTS_0"])
        most = np.argmax(weight, axis=1)
        joint = np.array([self.joints[int(w[k])] for w, k in zip(which, most)])
        return at, joint

    def held(self, material, joint):
        at, by = self.primitive(material)
        at = at[by == joint]
        return (self.inverse[joint] @ np.c_[at, np.ones(len(at))].T).T[:, :3]


# ---- what the poses need of a body --------------------------------------------------------------------------------------------------

def ears(body, name):
    """The left and right ears in the head joint's own frame: on each head, the widest places an ear's height under its crown; the middle of the heads."""
    rest = body.world(body.clip("idle", 0))[HEAD]
    size = np.linalg.norm(rest[:3, 0])
    up = unit(rest[:3, :3].T @ np.array([0, 1.0, 0]))
    found = {1: [], -1: []}
    heads = [m["name"] for m in body.doc["materials"] if m["name"].startswith("head.")]
    for head in heads:
        at = body.held(head, HEAD)
        high = at @ up * size
        band = at[(high > high.max() - 0.165) & (high < high.max() - 0.105)]
        mid = np.median(at[:, 0])
        for side in (1, -1):
            out = (band[:, 0] - mid) * side
            found[side].append(band[out > np.quantile(out, 0.97)].mean(axis=0))
    # The joint's own +x is the body's left (the bind turns it about x alone): said so, or stopped.
    assert (rest[:3, :3] @ np.array([1.0, 0, 0]))[0] > 0, name
    return {s: np.median(np.array(v), axis=0) for s, v in found.items()}


def hands(body, name):
    """Each hand in its joint's own frame: the palm's middle, the way its fingers go, the way its palm faces, and half its thickness (m)."""
    body_name = next(m["name"] for m in body.doc["materials"] if m["name"].startswith("person."))
    out = {}
    right = body.held(body_name, RIGHT[3])
    phone = body.held("prop.phone", RIGHT[3]).mean(axis=0)
    for joints in (RIGHT, LEFT):
        at = body.held(body_name, joints[3])
        mid = at.mean(axis=0)
        _, _, axes = np.linalg.svd(at - mid, full_matrices=False)
        along = axes[0] if np.dot(axes[0], mid) > 0 else -axes[0]
        # The palm is the half by the wrist: the fingers are half curled, and stand off what it lies on.
        palm = at[(at - mid) @ along < 0.15 * np.ptp(at @ along)]
        out[joints] = [palm.mean(axis=0) + along * 0.12 * np.ptp(at @ along), along, axes[2], palm]
    # The phone lies in the right palm: that is the way it faces. The left is its mirror, which the bind pose shows: both palms face the same way up or down there.
    r = out[RIGHT]
    if np.dot(r[2], phone - r[0]) < 0:
        r[2] = -r[2]
    bind = lambda j, v: unit(np.linalg.inv(body.inverse[j])[:3, :3] @ v)
    want = bind(RIGHT[3], r[2]) * np.array([-1, 1, 1])
    left = out[LEFT]
    if np.dot(bind(LEFT[3], left[2]), want) < 0:
        left[2] = -left[2]
    scale = np.linalg.norm(body.world({})[RIGHT[3]][:3, 0])
    for h in out.values():
        h[3] = float(np.quantile(np.abs((h[3] - h[0]) @ h[2]), 0.6)) * scale
    return out


def reach(body, pose, joints, hand, point, inward, fingers, pole):
    """Bends an arm so that its palm lies at `point`, facing `inward`, its fingers going `fingers`, the elbow toward `pole`."""
    _, upper, fore, wrist = joints
    mid, along, facing, thick = hand
    w = body.world(pose)
    size = np.linalg.norm(w[wrist][:3, 0])
    goal = frame(fingers, inward) @ frame(along, facing).T
    target = point - unit(inward) * (thick - 0.002) - goal @ mid * size
    a, b, c = (w[i][:3, 3] for i in (upper, fore, wrist))
    l1, l2 = np.linalg.norm(b - a), np.linalg.norm(c - b)
    d = target - a
    far = min(np.linalg.norm(d), (l1 + l2) * 0.998)
    d = unit(d)
    lean = np.arccos(np.clip((l1 * l1 + far * far - l2 * l2) / (2 * l1 * far), -1, 1))
    side = unit(pole - d * np.dot(pole, d))
    elbow = a + (d * np.cos(lean) + side * np.sin(lean)) * l1
    body.turn(pose, upper, between(unit(b - a), unit(elbow - a)))
    w = body.world(pose)
    b, c = w[fore][:3, 3], w[wrist][:3, 3]
    body.turn(pose, fore, between(unit(c - b), unit(target - b)))
    # The hand's turn about the forearm is shared: the forearm takes most of it, as a real one does, and the upper arm a little.
    w = body.world(pose)
    plain = lambda m: m / np.linalg.norm(m, axis=0)
    axis = unit(w[wrist][:3, 3] - w[fore][:3, 3])
    local = pose.get((wrist, "rotation"))
    rest = plain(w[fore][:3, :3]) @ mat(body.nodes[wrist].get("rotation", [0, 0, 0, 1]) if local is None else local)
    q = quat(goal @ rest.T)
    twist = 2 * np.arctan2(np.dot(q[:3], axis), q[3])
    twist = (twist + np.pi) % (2 * np.pi) - np.pi
    body.turn(pose, fore, about(axis, twist * 0.7))
    above = plain(body.world(pose)[fore][:3, :3])
    pose[(wrist, "rotation")] = quat(above.T @ goal)
    return float(np.linalg.norm(body.world(pose)[wrist][:3, 3] - target)), float(np.degrees(twist))


X, Y, Z = np.eye(3)


def cover(body, ear, hand, both, phase):
    """One pose: `phase` (radians) is how far round the loop it is."""
    sway = np.sin(phase)
    if both:
        pose = body.clip("idle", 0)
        body.turn(pose, SPINE, about(X, 0.07 + 0.008 * sway))
        body.turn(pose, CHEST, about(X, 0.1))
        body.turn(pose, NECK, about(X, 0.12))
        body.turn(pose, HEAD, about(X, 0.14 + 0.02 * sway) @ about(Z, 0.02 * np.cos(phase)))
    else:
        pose = body.clip("shield", 0)
        body.turn(pose, SPINE, about(X, 0.05 + 0.008 * sway))
        body.turn(pose, NECK, about(Z, -0.07))
        body.turn(pose, HEAD, about(Z, -0.12 - 0.015 * sway) @ about(X, 0.05))
    for side, joints in ((1, LEFT), (-1, RIGHT)) if both else ((1, LEFT),):
        # The shoulder comes up with the arm.
        body.turn(pose, joints[0], about(Z, side * 0.14))
        w = body.world(pose)[HEAD]
        plain = w[:3, :3] / np.linalg.norm(w[:3, :3], axis=0)
        at = (w @ np.append(ear[side], 1))[:3]
        out, up, front = plain @ np.array([side, 0.0, 0]), plain @ body.up, plain @ np.cross(X, body.up)
        press = 0.003 * (1 + np.cos(2 * phase))
        miss, twist = reach(body, pose, joints, hand[joints], at + out * press, -out, unit(up * 0.94 - front * 0.34), unit(X * side * 0.6 + Z * 0.75 - Y * 0.95))
        body.worst = max(body.worst, miss)
        body.twists.append(twist)
    return pose


def build(path):
    doc, blob = without(*read(path))
    name = os.path.basename(path)
    body = Body(doc, blob)
    body.worst, body.twists = 0.0, []
    blob = blob[:doc["buffers"][0]["byteLength"]] if len(blob) >= doc["buffers"][0]["byteLength"] else blob
    blob += b"\0" * (-len(blob) % 4)
    mine = dict(accessors=len(doc["accessors"]), bufferViews=len(doc["bufferViews"]), bytes=len(blob))
    body.up = body_up(body)
    ear, hand = ears(body, name), hands(body, name)
    times = np.linspace(0, SECONDS, KEYS).astype("<f4")
    for clip in CLIPS:
        poses = [cover(body, ear, hand, clip == "cover", 2 * np.pi * k / (KEYS - 1)) for k in range(KEYS)]
        start = len(blob)
        view = len(doc["bufferViews"])
        chunk = bytearray(times.tobytes())
        doc["accessors"].append(dict(bufferView=view, componentType=5126, count=KEYS, type="SCALAR", min=[0.0], max=[float(times[-1])]))
        clock = len(doc["accessors"]) - 1
        channels, samplers = [], []
        for node, way in sorted(poses[0], key=lambda c: (c[0], c[1])):
            values = np.array([p[(node, way)] for p in poses])
            if way == "rotation":
                for k in range(1, KEYS):
                    if np.dot(values[k], values[k - 1]) < 0:
                        values[k] = -values[k]
            doc["accessors"].append(dict(bufferView=view, byteOffset=len(chunk), componentType=5126, count=KEYS, type="VEC4" if way == "rotation" else "VEC3"))
            chunk += values.astype("<f4").tobytes()
            samplers.append(dict(input=clock, output=len(doc["accessors"]) - 1, interpolation="LINEAR"))
            channels.append(dict(sampler=len(samplers) - 1, target=dict(node=node, path=way)))
        doc["bufferViews"].append(dict(buffer=0, byteOffset=start, byteLength=len(chunk)))
        doc["animations"].append(dict(name=clip, channels=channels, samplers=samplers))
        blob += bytes(chunk)
    doc.setdefault("extras", {})["cover"] = mine
    return doc, blob, body


def body_up(body):
    """The crown's way in the head joint's own frame: the longest of a head's three sides (its neck is of it), away from the joint."""
    top = np.zeros(3)
    at = body.held(next(n["name"] for n in body.doc["materials"] if n["name"].startswith("head.")), HEAD)
    lengths = at.max(axis=0) - at.min(axis=0)
    top[int(np.argmax(lengths))] = 1.0  # (Along an axis of its own: the files' heads are bound square to them.)
    return top if at.mean(axis=0) @ top > 0 else -top


def main():
    check = "--check" in sys.argv
    to = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else OUT
    text = open(os.path.join(OUT, "people.json"), encoding="utf8").read()
    manifest = json.loads(text)
    same = True
    for p in manifest["people"]:
        doc, blob, body = build(os.path.join(OUT, p["file"]))
        data = write(None if check else os.path.join(to, p["file"]), doc, blob)
        digest = hashlib.sha256(data).hexdigest()
        same = same and digest == p["sha256"]
        # The manifest is a hand's: only these numbers of it are changed, in place.
        text = text.replace('"bytes": %d,' % p["bytes"], '"bytes": %d,' % len(data), 1).replace(p["sha256"], digest)
        p["bytes"] = len(data)
        print(p["id"], len(data), "bytes; a wrist is off its mark by at most %.1f mm; forearms turned %.0f to %.0f degrees" % (body.worst * 1000, min(body.twists), max(body.twists)))
    if check:
        print("the files are what this writes" if same else "the files are NOT what this writes")
        sys.exit(0 if same else 1)
    total = sum(p["bytes"] for p in manifest["people"])
    text = text.replace('"total_bytes": %d' % manifest["total_bytes"], '"total_bytes": %d' % total)
    if CLIPS[0] not in manifest["clips"]:
        last = manifest["clips"][-1]
        head, tail = text.rsplit('"%s"' % last, 1)
        text = head + ",\n  ".join('"%s"' % c for c in (last, *CLIPS)) + tail
    print("total", total)
    if to == OUT:
        open(os.path.join(OUT, "people.json"), "w", encoding="utf8").write(text)


if __name__ == "__main__":
    main()
