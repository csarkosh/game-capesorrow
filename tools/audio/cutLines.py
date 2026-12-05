#!/usr/bin/env python3
"""Cut a recording of the drive-in's lines into one mp3 per sentence, and write their manifest.

    python3 -I tools/audio/cutLines.py --recording <file> --times <json> --out client/assets/audio
    python3 -I tools/audio/cutLines.py --files <a.mp3> <b.mp3> ... --prefix coldline --out client/assets/audio
    python3 -I tools/audio/cutLines.py --check [--prefix coldline] [--out client/assets/audio]
    python3 -I tools/audio/cutLines.py --gaps <file>

The times file is a list of {"sentence": str, "start": s, "end": s, "paragraph_ends": bool}, in order, in seconds of
the recording. Each cut falls at the quietest 20 ms between two sentences (before the first and after the last, in the
recording's lead and tail), so a file begins and ends in quiet; both ends fade over 5 ms, so there is no click.
The files are mono mp3 at 128 kbit/s, and carry no tags: no ID3v2 at the start, no ID3v1 at the end, no metadata, so a file is
mp3 frames from its first byte to its last (the repository allows no audio metadata). The manifest, drivein.lines.json, is
[{"file", "seconds", "lead", "tail", "sha256", "paragraphEnds"}, ...]: `seconds` is the file's real decoded length; `lead` and
`tail` are the quiet inside it before the first word and after the last (the times file's start and end against the cuts). `--check` says whether
the files on disk are the manifest's. Needs ffmpeg.

`--prefix` names the set (default drivein): its files are <prefix>.NN.mp3 and its manifest <prefix>.lines.json, and the other set's
files in the folder are left alone. Every entry also carries a stable `id` (detective.NN for drivein, her.NN for coldline,
monster.NN for coldvoice, and the set's own name for any other, as arrival.NN).

`--files` takes ready-made files, one a line and in order, in place of a recording and times: each is re-encoded as it stands (mono,
44.1 kHz, 128 kbit/s, no tags, 5 ms fade at each end), and its `lead` and `tail` are measured as the quiet before its first sound
and after its last (a 10 ms window louder than 2% of the file's peak is sound); and `voiced`, where its clear voice ends (the end of
its last 10 ms window louder than an eighth of its peak), before any ring of a room under it.

`--gaps` prints, as JSON, the quiet gaps of one file (0.15 s or longer, below that same 2% of the peak), each with `from`, `to`,
`quietest` (the quietest 20 ms inside it, by the same finder the cuts use) and `onset` (where the clear sound after it begins: 8% of the peak).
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
DEFAULT_PREFIX = "drivein"
ID_PREFIXES = {"drivein": "detective", "coldline": "her", "coldvoice": "monster"}
SOUND_WINDOW_S = 0.010
SOUND_REL = 0.02
ONSET_REL = 0.08
VOICED_REL = 0.125
GAP_MIN_S = 0.15


def manifest_name(prefix):
    return "%s.lines.json" % prefix


def id_prefix(prefix):
    return ID_PREFIXES.get(prefix, prefix)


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
        if name.startswith(args.prefix + ".") and (name.endswith(".mp3") or name == manifest_name(args.prefix)):
            os.remove(os.path.join(args.out, name))
    manifest = []
    for i in range(n):
        a, b = cuts[i] / RATE, cuts[i + 1] / RATE
        length = b - a
        fade_out_at = max(0.0, length - FADE_S)
        name = "%s.%02d.mp3" % (args.prefix, i + 1)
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
            "id": "%s.%02d" % (id_prefix(args.prefix), i + 1),
            "seconds": round(decoded_seconds(path), 4),
            # the quiet inside the file before the first word and after the last, from the times file against the cuts
            "lead": round(max(0.0, times[i]["start"] - a), 4),
            "tail": round(max(0.0, b - times[i]["end"]), 4),
            "sha256": sha256_of(path),
            "paragraphEnds": bool(times[i]["paragraph_ends"]),
        })
    write_manifest(args, manifest)
    print("wrote %d files and %s in %s" % (n, manifest_name(args.prefix), args.out))


def write_manifest(args, manifest):
    with open(os.path.join(args.out, manifest_name(args.prefix)), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")


def sound_runs(samples):
    """The file's 10 ms RMS, its peak, and the threshold under which a window is quiet."""
    window = int(round(SOUND_WINDOW_S * RATE))
    rms = [
        (sum(s * s for s in samples[i:i + window]) / window) ** 0.5
        for i in range(0, len(samples) - window + 1, window)
    ]
    peak = max((abs(s) for s in samples), default=0)
    return rms, peak


def measure_ends(samples):
    """(lead, tail) in seconds: the quiet before the first sound and after the last."""
    rms, peak = sound_runs(samples)
    loud = [i for i, v in enumerate(rms) if v > peak * SOUND_REL]
    if not loud:
        return len(samples) / RATE, 0.0
    total = len(samples) / RATE
    return loud[0] * SOUND_WINDOW_S, max(0.0, total - (loud[-1] + 1) * SOUND_WINDOW_S)


def voiced_end(samples):
    """Where the clear voice ends, in seconds: the end of its last 10 ms window louder than an eighth of the file's peak (18 dB under
    it), so a room's ring after the words, quieter than that, is not counted."""
    rms, peak = sound_runs(samples)
    loud = [i for i, v in enumerate(rms) if v > peak * VOICED_REL]
    return 0.0 if not loud else (loud[-1] + 1) * SOUND_WINDOW_S


def cut_files(args):
    if args.recording or args.times:
        fail("--files takes ready-made files: not with --recording or --times")
    for path in args.files:
        if not os.path.isfile(path):
            fail("%s is not a file" % path)
    os.makedirs(args.out, exist_ok=True)
    for name in os.listdir(args.out):
        if name.startswith(args.prefix + ".") and (name.endswith(".mp3") or name == manifest_name(args.prefix)):
            os.remove(os.path.join(args.out, name))
    manifest = []
    for i, source in enumerate(args.files):
        samples = decode(source)
        length = len(samples) / RATE
        name = "%s.%02d.mp3" % (args.prefix, i + 1)
        path = os.path.join(args.out, name)
        cmd = [
            "ffmpeg", "-v", "error", "-y", "-i", source,
            "-af", "afade=t=in:d=%.4f,afade=t=out:st=%.6f:d=%.4f" % (FADE_S, max(0.0, length - FADE_S), FADE_S),
            "-ac", "1", "-ar", str(RATE), "-c:a", "libmp3lame", "-b:a", BITRATE,
            "-map_metadata", "-1", "-id3v2_version", "0", "-write_id3v1", "0", path,
        ]
        result = subprocess.run(cmd, capture_output=True)
        if result.returncode != 0:
            fail("ffmpeg failed on %s: %s" % (source, result.stderr.decode(errors="replace")))
        lead, tail = measure_ends(samples)
        manifest.append({
            "file": name,
            "id": "%s.%02d" % (id_prefix(args.prefix), i + 1),
            "seconds": round(decoded_seconds(path), 4),
            "lead": round(lead, 4),
            "tail": round(tail, 4),
            "sha256": sha256_of(path),
            "paragraphEnds": False,
            "voiced": round(voiced_end(samples), 4),
        })
    write_manifest(args, manifest)
    print("wrote %d files and %s in %s" % (len(manifest), manifest_name(args.prefix), args.out))


def gaps(args):
    samples = decode(args.gaps)
    rms, peak = sound_runs(samples)
    energy = [0] + list(accumulate(s * s for s in samples))
    quiet, clear = peak * SOUND_REL, peak * ONSET_REL
    rows, i = [], 0
    while i < len(rms):
        if rms[i] > quiet:
            i += 1
            continue
        j = i
        while j < len(rms) and rms[j] <= quiet:
            j += 1
        a, b = i * SOUND_WINDOW_S, j * SOUND_WINDOW_S
        if b - a >= GAP_MIN_S and i > 0 and j < len(rms):
            k = j
            while k < len(rms) and rms[k] <= clear:
                k += 1
            rows.append({
                "from": round(a, 3), "to": round(b, 3),
                "quietest": round(quietest_cut(energy, a, b, len(samples)) / RATE, 3),
                "onset": round(k * SOUND_WINDOW_S, 3),
            })
        i = j
    print(json.dumps(rows, indent=1))


def check(args):
    manifest_path = os.path.join(args.out, manifest_name(args.prefix))
    if not os.path.exists(manifest_path):
        print("no manifest: %s does not exist" % manifest_path)
        return 1
    with open(manifest_path, encoding="utf-8") as f:
        manifest = json.load(f)
    problems = []
    for i, m in enumerate(manifest):
        path = os.path.join(args.out, m["file"])
        want_id = "%s.%02d" % (id_prefix(args.prefix), i + 1)
        if m.get("id") != want_id:
            problems.append("%s has id %r, not %s" % (m["file"], m.get("id"), want_id))
            continue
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
        if name.startswith(args.prefix + ".") and name.endswith(".mp3") and name not in named:
            problems.append("%s is not in the manifest" % name)
    if problems:
        print("\n".join(problems))
        return 1
    print("ok: %d files match %s" % (len(manifest), manifest_name(args.prefix)))
    return 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--recording")
    p.add_argument("--times")
    p.add_argument("--out", default="client/assets/audio")
    p.add_argument("--prefix", default=DEFAULT_PREFIX)
    p.add_argument("--files", nargs="+")
    p.add_argument("--gaps")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if args.gaps:
        gaps(args)
        return
    if args.check:
        sys.exit(check(args))
    if args.files:
        cut_files(args)
        return
    if not args.recording or not args.times:
        fail("--recording and --times are required (or --files, or --check)")
    cut(args)


if __name__ == "__main__":
    main()
