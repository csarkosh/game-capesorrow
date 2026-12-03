#!/usr/bin/env python3
"""Cut a recording of the drive-in's lines into one mp3 per sentence, and write their manifest.

    python3 -I tools/audio/cutLines.py --recording <file> --times <json> --out client/assets/audio
    python3 -I tools/audio/cutLines.py --check [--out client/assets/audio]

The times file is a list of {"sentence": str, "start": s, "end": s, "paragraph_ends": bool}, in order, in seconds of
the recording. Each cut falls at the quietest 20 ms between two sentences (before the first and after the last, in the
recording's lead and tail), so a file begins and ends in quiet; both ends fade over 5 ms, so there is no click.
The files are mono mp3 at 128 kbit/s, and carry no tags: no ID3v2 at the start, no ID3v1 at the end, no metadata, so a file is
mp3 frames from its first byte to its last (the repository allows no audio metadata). The manifest, drivein.lines.json, is
[{"file", "seconds", "lead", "tail", "sha256", "paragraphEnds"}, ...]: `seconds` is the file's real decoded length; `lead` and
`tail` are the quiet inside it before the first word and after the last (the times file's start and end against the cuts). `--check` says whether
the files on disk are the manifest's. Needs ffmpeg.
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
from array import array
from itertools import accumulate

RATE = 44100
WINDOW_S = 0.020
FADE_S = 0.005
BITRATE = "128k"
MANIFEST = "drivein.lines.json"


def fail(message):
    print(message, file=sys.stderr)
    sys.exit(2)


def decode(path):
    """The file's samples as mono 16-bit at RATE, and nothing else."""
    cmd = ["ffmpeg", "-v", "error", "-i", path, "-f", "s16le", "-ac", "1", "-ar", str(RATE), "-"]
    result = subprocess.run(cmd, capture_output=True)
    if result.returncode != 0:
        fail("ffmpeg could not read %s: %s" % (path, result.stderr.decode(errors="replace")))
    samples = array("h")
    samples.frombytes(result.stdout[: len(result.stdout) // 2 * 2])
    if sys.byteorder == "big":
        samples.byteswap()
    return samples


def decoded_seconds(path):
    return len(decode(path)) / RATE


def quietest_cut(energy, lo_s, hi_s, total):
    """The centre (in samples) of the quietest 20 ms window that lies within [lo_s, hi_s]."""
    window = int(round(WINDOW_S * RATE))
    lo = max(0, int(round(lo_s * RATE)))
    hi = min(total, int(round(hi_s * RATE)))
    if hi - lo <= window:
        return (lo + hi) // 2
    hop = max(1, RATE // 1000)
    best, best_at = None, lo
    for start in range(lo, hi - window + 1, hop):
        e = energy[start + window] - energy[start]
        if best is None or e < best:
            best, best_at = e, start
    return best_at + window // 2


def load_times(path, duration):
    with open(path, encoding="utf-8") as f:
        times = json.load(f)
    if not isinstance(times, list) or not times:
        fail("the times file must be a non-empty list")
    last_end = 0.0
    for i, t in enumerate(times):
        for key in ("sentence", "start", "end", "paragraph_ends"):
            if key not in t:
                fail("times[%d] has no %s" % (i, key))
        if not (0 <= t["start"] < t["end"]):
            fail("times[%d]: start must be before end" % i)
        if t["start"] < last_end:
            fail("times[%d] starts before the sentence before it ends" % i)
        if t["end"] > duration:
            fail("times[%d] ends at %.3f s, past the recording's %.3f s" % (i, t["end"], duration))
        last_end = t["end"]
    return times


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        h.update(f.read())
    return h.hexdigest()


def cut(args):
    samples = decode(args.recording)
    total = len(samples)
    duration = total / RATE
    times = load_times(args.times, duration)
    energy = [0] + list(accumulate(s * s for s in samples))
    n = len(times)
    cuts = [quietest_cut(energy, 0.0, times[0]["start"], total)]
    for i in range(n - 1):
        cuts.append(quietest_cut(energy, times[i]["end"], times[i + 1]["start"], total))
    cuts.append(quietest_cut(energy, times[-1]["end"], duration, total))

    os.makedirs(args.out, exist_ok=True)
    for name in os.listdir(args.out):
        if name.startswith("drivein.") and (name.endswith(".mp3") or name == MANIFEST):
            os.remove(os.path.join(args.out, name))
    manifest = []
    for i in range(n):
        a, b = cuts[i] / RATE, cuts[i + 1] / RATE
        length = b - a
        fade_out_at = max(0.0, length - FADE_S)
        name = "drivein.%02d.mp3" % (i + 1)
        path = os.path.join(args.out, name)
        cmd = [
            # -ss and -t before -i: the fades are timed from the cut, not from the recording's start.
            "ffmpeg", "-v", "error", "-y", "-ss", "%.6f" % a, "-t", "%.6f" % length, "-i", args.recording,
            "-af", "afade=t=in:d=%.4f,afade=t=out:st=%.6f:d=%.4f" % (FADE_S, fade_out_at, FADE_S),
            "-ac", "1", "-ar", str(RATE), "-c:a", "libmp3lame", "-b:a", BITRATE,
            # no tags at all: no metadata copied, no ID3v2 header, no ID3v1 block
            "-map_metadata", "-1", "-id3v2_version", "0", "-write_id3v1", "0", path,
        ]
        result = subprocess.run(cmd, capture_output=True)
        if result.returncode != 0:
            fail("ffmpeg failed on sentence %d: %s" % (i + 1, result.stderr.decode(errors="replace")))
        manifest.append({
            "file": name,
            "seconds": round(decoded_seconds(path), 4),
            # the quiet inside the file before the first word and after the last, from the times file against the cuts
            "lead": round(max(0.0, times[i]["start"] - a), 4),
            "tail": round(max(0.0, b - times[i]["end"]), 4),
            "sha256": sha256_of(path),
            "paragraphEnds": bool(times[i]["paragraph_ends"]),
        })
    with open(os.path.join(args.out, MANIFEST), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    print("wrote %d files and %s in %s" % (n, MANIFEST, args.out))


def check(args):
    manifest_path = os.path.join(args.out, MANIFEST)
    if not os.path.exists(manifest_path):
        print("no manifest: %s does not exist" % manifest_path)
        return 1
    with open(manifest_path, encoding="utf-8") as f:
        manifest = json.load(f)
    problems = []
    for m in manifest:
        path = os.path.join(args.out, m["file"])
        if not os.path.exists(path):
            problems.append("%s is missing" % m["file"])
            continue
        with open(path, "rb") as fh:
            data = fh.read()
        if data[:3] == b"ID3" or (len(data) >= 128 and data[-128:-125] == b"TAG"):
            problems.append("%s carries a tag (ID3 at its start or a TAG block at its end)" % m["file"])
            continue
        if sha256_of(path) != m["sha256"]:
            problems.append("%s does not match its sha256" % m["file"])
            continue
        if abs(decoded_seconds(path) - m["seconds"]) > 0.0015:
            problems.append("%s is not %s s long" % (m["file"], m["seconds"]))
    named = {m["file"] for m in manifest}
    for name in sorted(os.listdir(args.out)):
        if name.startswith("drivein.") and name.endswith(".mp3") and name not in named:
            problems.append("%s is not in the manifest" % name)
    if problems:
        print("\n".join(problems))
        return 1
    print("ok: %d files match %s" % (len(manifest), MANIFEST))
    return 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--recording")
    p.add_argument("--times")
    p.add_argument("--out", default="client/assets/audio")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if args.check:
        sys.exit(check(args))
    if not args.recording or not args.times:
        fail("--recording and --times are required (or --check)")
    cut(args)


if __name__ == "__main__":
    main()
