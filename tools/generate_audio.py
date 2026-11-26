#!/usr/bin/env python3
"""Generate MP3 audio for every Urdu item in content/ and write audio/manifest.json.

Primary engine: edge-tts (free Microsoft Edge voices, ur-PK).
Fallback: Azure Neural TTS (free F0 tier), used only if edge-tts fails for an item
and the AZURE_SPEECH_KEY / AZURE_SPEECH_REGION environment variables are set.

Files are named by a hash of (voice, text), so unchanged items are never regenerated
and edited items are regenerated automatically.

Usage:  python tools/generate_audio.py            (generate missing audio)
        python tools/generate_audio.py --dry-run  (list what would be generated)
"""
import asyncio
import hashlib
import json
import os
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
AUDIO = ROOT / "audio"
VOICES = {"m": "ur-PK-AsadNeural", "f": "ur-PK-UzmaNeural"}
RATE = "-5%"          # very slightly slower than default for learners
CONCURRENCY = 4
RETRIES = 3


def collect_items():
    """Return a list of dicts: id, text (Urdu script), gender ('m'/'f')."""
    course = json.loads((CONTENT / "course.json").read_text("utf-8"))
    out, alt = [], 0

    def add(item, gender=None):
        nonlocal alt
        if gender is None:
            gender = item.get("v")
        if gender not in ("m", "f"):
            gender = "f" if alt % 2 == 0 else "m"   # alternate voices
            alt += 1
        out.append({"id": item["id"], "text": item["u"], "g": gender})

    for fname in course["units"]:
        unit = json.loads((CONTENT / fname).read_text("utf-8"))
        for lesson in unit["lessons"]:
            for it in lesson["items"]:
                add(it)
        for dlg in unit.get("dialogues", []):
            people = dlg.get("people", {})
            for line in dlg["lines"]:
                g = people.get(line["s"], {}).get("g", "f")
                add(line, g)
        for tip in unit.get("guidebook", []):
            for ex in tip.get("ex", []):
                if isinstance(ex, dict):
                    add(ex)
    pb = json.loads((CONTENT / course["phrasebook"]).read_text("utf-8"))
    for cat in pb["categories"]:
        for it in cat["items"]:
            if isinstance(it, dict):
                add(it)
    return out


def filename_for(text, voice):
    h = hashlib.sha1(f"{voice}|{RATE}|{text}".encode("utf-8")).hexdigest()[:16]
    return f"{h}.mp3"


async def edge_generate(text, voice, path):
    import edge_tts  # imported lazily so --dry-run works without it
    comm = edge_tts.Communicate(text, voice, rate=RATE)
    await comm.save(str(path))
    if not path.exists() or path.stat().st_size < 500:
        raise RuntimeError("edge-tts produced an empty file")


def azure_generate(text, voice, path):
    key = os.environ.get("AZURE_SPEECH_KEY")
    region = os.environ.get("AZURE_SPEECH_REGION")
    if not key or not region:
        raise RuntimeError("Azure fallback not configured")
    ssml = (
        '<speak version="1.0" xml:lang="ur-PK"><voice name="%s">'
        '<prosody rate="%s">%s</prosody></voice></speak>'
        % (voice, RATE, text.replace("&", "&amp;").replace("<", "&lt;"))
    )
    req = urllib.request.Request(
        f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1",
        data=ssml.encode("utf-8"),
        headers={
            "Ocp-Apim-Subscription-Key": key,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
            "User-Agent": "bolo-audio-generator",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        path.write_bytes(resp.read())
    if path.stat().st_size < 500:
        raise RuntimeError("Azure produced an empty file")


async def generate_one(job, sem, stats):
    async with sem:
        path = AUDIO / job["file"]
        last_err = None
        for attempt in range(RETRIES):
            try:
                await edge_generate(job["text"], job["voice"], path)
                stats["edge"] += 1
                return
            except Exception as e:  # noqa: BLE001
                last_err = e
                await asyncio.sleep(1.5 * (attempt + 1))
        try:
            await asyncio.to_thread(azure_generate, job["text"], job["voice"], path)
            stats["azure"] += 1
            return
        except Exception as e:  # noqa: BLE001
            if path.exists():
                path.unlink()
            stats["failed"].append((job["id"], f"edge: {last_err}; azure: {e}"))


async def main():
    dry = "--dry-run" in sys.argv
    AUDIO.mkdir(exist_ok=True)
    items = collect_items()
    manifest, jobs, seen_files = {}, [], set()
    for it in items:
        voice = VOICES[it["g"]]
        fname = filename_for(it["text"], voice)
        manifest[it["id"]] = fname
        if fname in seen_files:
            continue
        seen_files.add(fname)
        if not (AUDIO / fname).exists():
            jobs.append({"id": it["id"], "text": it["text"], "voice": voice, "file": fname})

    print(f"{len(items)} items, {len(seen_files)} unique clips, {len(jobs)} to generate")
    if dry:
        for j in jobs[:20]:
            print("  ", j["id"], j["voice"], j["text"])
        return 0

    stats = {"edge": 0, "azure": 0, "failed": []}
    sem = asyncio.Semaphore(CONCURRENCY)
    await asyncio.gather(*(generate_one(j, sem, stats) for j in jobs))

    # Drop manifest entries whose audio failed, delete orphaned clips
    for fid, _ in stats["failed"]:
        manifest.pop(fid, None)
    present = {p.name for p in AUDIO.glob("*.mp3")}
    manifest = {k: v for k, v in manifest.items() if v in present}
    for orphan in present - set(manifest.values()):
        (AUDIO / orphan).unlink()

    (AUDIO / "manifest.json").write_text(
        json.dumps({"voices": VOICES, "items": manifest}, ensure_ascii=False, indent=0, sort_keys=True),
        "utf-8",
    )
    print(f"edge-tts: {stats['edge']}, azure: {stats['azure']}, failed: {len(stats['failed'])}")
    for fid, err in stats["failed"][:10]:
        print("  FAILED", fid, err[:200])
    if jobs and stats["edge"] + stats["azure"] == 0:
        print("::error::All audio generation failed. See README section 'Audio fallback (Azure)'.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
