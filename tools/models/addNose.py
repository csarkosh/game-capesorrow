#!/usr/bin/env python3
"""
Adds the clip of a person holding their nose to the people's models (`client/assets/models/person.*.glb`), after `addCover.py`'s two, and writes the
files' new sizes and hashes and the clip's name into `people.json`.

    python3 -I tools/models/addNose.py            (numpy)
    python3 -I tools/models/addNose.py --check    (says whether the files are what this would write)

  * `nose`: the right hand raised, its palm flat over the nose and the mouth, the fingers up, the elbow down and out; the head turned a little
    away to the left and tipped back, the shoulders drawn in. For the townspeople who smell a detective who has not washed (`peopleNeeds.ts`).

Like `addCover.py`, nothing is made by hand: the nose is found on each body's own heads (the farthest forward place on the middle line at an ear's
height) and the arm is bent to put the palm there (`addCover.reach`). The rest of the body is a pose the file already has: `idle`. The clip is KEYS
poses over SECONDS, the first and the last the same, stored two and a half times too fast as the other standing clips are, so that at the thirty
rows a second the game bakes it at it takes 13 rows of the table (`test/people.test.mjs`).

This script builds the file as `addCover.build` does and then adds its clip, so run it after `addCover.py` and not before: run again, it begins
from the same place, and `addCover.py` run alone takes the nose off (run this one after it).
"""
import hashlib
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import addCover as C  # noqa: E402

SECONDS, KEYS = 0.4, 13
RIGHT = C.RIGHT
X, Y, Z = C.X, C.Y, C.Z


def nose_of(body):
    """The nose's tip in the head joint's own frame: on each head, the farthest forward place of the middle line an ear's height under the crown; the middle of the heads."""
    rest = body.world(body.clip("idle", 0))[C.HEAD]
    size = np.linalg.norm(rest[:3, 0])
    up = body.up
    front = np.cross(X, up)
    found = []
    for head in [m["name"] for m in body.doc["materials"] if m["name"].startswith("head.")]:
        at = body.held(head, C.HEAD)
        high = at @ up * size
        mid = np.median(at[:, 0])
        band = at[(high > high.max() - 0.17) & (high < high.max() - 0.09) & (np.abs(at[:, 0] - mid) * size < 0.02)]
        # A head faces its own +front or -front: the nose is the farther of the two ends of the band from the head's middle.
        toward = band @ front
        tip = band[np.argmax(toward)] if abs(toward.max()) >= abs(toward.min()) else band[np.argmin(toward)]
        found.append(tip)
    return np.median(np.array(found), axis=0)


def pose_of(body, nose, hand, phase):
    sway = np.sin(phase)
    pose = body.clip("idle", 0)
    body.turn(pose, C.SPINE, C.about(X, -0.03 + 0.008 * sway))
    body.turn(pose, C.CHEST, C.about(X, -0.02))
    body.turn(pose, C.NECK, C.about(Y, 0.12) @ C.about(X, -0.03))
    body.turn(pose, C.HEAD, C.about(Y, 0.3 + 0.02 * sway) @ C.about(X, -0.07))
    joints = RIGHT
    body.turn(pose, joints[0], C.about(Z, -0.14))
    w = body.world(pose)[C.HEAD]
    plain = w[:3, :3] / np.linalg.norm(w[:3, :3], axis=0)
    at = (w @ np.append(nose, 1))[:3]
    up, front = plain @ body.up, plain @ np.cross(X, body.up)
    # Which way the face looks is the way the nose lies from the head's middle (the head's own front may be either end of its axis).
    centre = (w @ np.append(body.held(next(m["name"] for m in body.doc["materials"] if m["name"].startswith("head.")), C.HEAD).mean(axis=0), 1))[:3]
    if np.dot(front, at - centre) < 0:
        front = -front
    press = 0.012 + 0.003 * np.cos(2 * phase)
    # The palm lies over the nose and the mouth, a little under the nose's tip, its fingers up.
    point = at + front * press - up * 0.03
    miss, twist = C.reach(body, pose, joints, hand[joints], point, -front, C.unit(up * 0.95 + plain @ X * 0.1), C.unit(X * -0.6 + Z * 0.75 - Y * 0.95))
    body.worst = max(body.worst, miss)
    body.twists.append(twist)
    return pose


def build(path):
    doc, blob, body = C.build(path)
    body = C.Body(doc, blob)
    body.worst, body.twists = 0.0, []
    body.up = C.body_up(body)
    blob += b"\0" * (-len(blob) % 4)
    mine = dict(accessors=len(doc["accessors"]), bufferViews=len(doc["bufferViews"]), bytes=len(blob))
    hand = C.hands(body, os.path.basename(path))
    nose = nose_of(body)
    times = np.linspace(0, SECONDS, KEYS).astype("<f4")
    poses = [pose_of(body, nose, hand, 2 * np.pi * k / (KEYS - 1)) for k in range(KEYS)]
    start, view = len(blob), len(doc["bufferViews"])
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
    doc["animations"].append(dict(name="nose", channels=channels, samplers=samplers))
    blob += bytes(chunk)
    doc["extras"]["nose"] = mine
    return doc, blob, body


def main():
    check = "--check" in sys.argv
    to = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else C.OUT
    text = open(os.path.join(C.OUT, "people.json"), encoding="utf8").read()
    manifest = json.loads(text)
    same = True
    for p in manifest["people"]:
        doc, blob, body = build(os.path.join(C.OUT, p["file"]))
        data = C.write(None if check else os.path.join(to, p["file"]), doc, blob)
        digest = hashlib.sha256(data).hexdigest()
        same = same and digest == p["sha256"]
        text = text.replace('"bytes": %d,' % p["bytes"], '"bytes": %d,' % len(data), 1).replace(p["sha256"], digest)
        p["bytes"] = len(data)
        print(p["id"], len(data), "bytes; the hand is off its mark by at most %.1f mm; forearm turned %.0f to %.0f degrees" % (body.worst * 1000, min(body.twists), max(body.twists)))
    if check:
        print("the files are what this writes" if same else "the files are NOT what this writes")
        sys.exit(0 if same else 1)
    total = sum(p["bytes"] for p in manifest["people"])
    text = text.replace('"total_bytes": %d' % manifest["total_bytes"], '"total_bytes": %d' % total)
    if "nose" not in manifest["clips"]:
        last = manifest["clips"][-1]
        head, tail = text.rsplit('"%s"' % last, 1)
        text = head + ",\n  ".join('"%s"' % c for c in (last, "nose")) + tail
    print("total", total)
    if to == C.OUT:
        open(os.path.join(C.OUT, "people.json"), "w", encoding="utf8").write(text)


if __name__ == "__main__":
    main()
