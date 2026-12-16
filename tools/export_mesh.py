"""Shrink the 40-week dHCP atlas surface (Schuh et al. 2018, CC BY 4.0) for the web.

Vertices are merged on a grid inside each region, keeping surfaces that face
different ways apart (so the thin cortex does not collapse), then stored as int16
positions, int8 normals and uint32 triangles.
Usage: python tools/export_mesh.py <atlas_build_dir>
"""
import json, sys
from pathlib import Path
import numpy as np
A = Path(sys.argv[1]); OUT = Path(__file__).resolve().parents[1] / "data"
meta = json.load(open(A / "ga_40.json")); names = {str(r["id"]): r for r in json.load(open(A / "manifest.json"))["regions"]}
raw = open(A / "ga_40.mesh.bin", "rb").read()
P = np.frombuffer(raw[:meta["positions_bytes"]], "<f4").reshape(-1, 3)
I = np.frombuffer(raw[meta["positions_bytes"]:], "<u4")
GRID, SCALE = 2.6, 200
pos, nrm, idx, regions, base = [], [], [], [], 0
for k, r in meta["regions"].items():
    if names[k]["group"] in ("White matter", "Ventricles"): continue        # hidden under the cortex
    v = P[r["v0"]:r["v0"] + r["vn"]]; t = I[r["i0"]:r["i0"] + r["in"]].reshape(-1, 3).astype(int)
    if t.min() >= r["v0"] and r["v0"]: t = t - r["v0"]
    assert t.min() >= 0 and t.max() < len(v), k
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); vn = np.zeros_like(v, dtype=float)
    for a in range(3): np.add.at(vn, t[:, a], fn)
    vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12
    ax = np.abs(vn).argmax(1); face = ax * 2 + (vn[np.arange(len(v)), ax] > 0)
    _, inv = np.unique(np.c_[np.floor(v / GRID).astype(int), face], axis=0, return_inverse=True); inv = inv.ravel()
    n = inv.max() + 1; c = np.stack([np.bincount(inv, v[:, a], n) for a in range(3)], 1) / np.bincount(inv, minlength=n)[:, None]
    m = np.stack([np.bincount(inv, vn[:, a], n) for a in range(3)], 1); m /= np.linalg.norm(m, axis=1, keepdims=True) + 1e-12
    t = inv[t]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    _, u = np.unique(np.sort(t, 1), axis=0, return_index=True); t = t[np.sort(u)]
    pos.append(c); nrm.append(m); idx.append(t + base)
    regions.append({"name": names[k]["name"], "group": names[k]["group"], "v0": base, "vn": int(n), "mm3": r["volume_mm3"]}); base += int(n)
pos, nrm, idx = np.concatenate(pos), np.concatenate(nrm), np.concatenate(idx)
assert np.abs(pos).max() * SCALE < 32767
open(OUT / "atlas40.bin", "wb").write(idx.astype("<u4").tobytes() + np.round(pos * SCALE).astype("<i2").tobytes() + np.round(nrm * 127).astype("i1").tobytes())
json.dump({"week": 40, "vertices": base, "triangles": len(idx), "scale": SCALE, "regions": regions}, open(OUT / "atlas40.json", "w"), separators=(",", ":"))
print(base, len(idx), pos.min(0), pos.max(0), len(regions))
