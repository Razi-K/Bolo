#!/usr/bin/env python3
"""Assemble the deployable site into _site/ and stamp the offline cache list.

- Copies the app files (index.html, css, js, content, audio, icons, manifest).
- Writes _site/precache.json listing every file the service worker must cache.
- Replaces __BUILD_VERSION__ in _site/sw.js with a hash of all files, so phones
  pick up new versions automatically.
"""
import hashlib
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "_site"
INCLUDE = ["index.html", "manifest.webmanifest", "sw.js", "css", "js", "content", "audio", "icons"]

if OUT.exists():
    shutil.rmtree(OUT)
OUT.mkdir()
for name in INCLUDE:
    src = ROOT / name
    if not src.exists():
        continue
    if src.is_dir():
        shutil.copytree(src, OUT / name)
    else:
        shutil.copy2(src, OUT / name)

files, h = [], hashlib.sha1()
for p in sorted(OUT.rglob("*")):
    if p.is_file() and p.name != "sw.js":
        rel = p.relative_to(OUT).as_posix()
        files.append(rel)
        h.update(rel.encode())
        h.update(p.read_bytes())
version = h.hexdigest()[:12]

core = [f for f in files if not f.startswith("audio/") or f == "audio/manifest.json"]
audio = [f for f in files if f.startswith("audio/") and f.endswith(".mp3")]
(OUT / "precache.json").write_text(json.dumps({"version": version, "core": ["./"] + core, "audio": audio}))
sw = (OUT / "sw.js").read_text("utf-8").replace("__BUILD_VERSION__", version)
(OUT / "sw.js").write_text(sw, "utf-8")
(OUT / ".nojekyll").write_text("")
print(f"Built _site: {len(core)} core files, {len(audio)} audio clips, version {version}")
