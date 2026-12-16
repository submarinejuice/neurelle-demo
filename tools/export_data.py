"""Build data/ for the static demo from PUBLIC inputs only.

  ds000228 (CC0): participants.tsv, MSDL connectivity, one T1w scan
  dHCP volumetric atlas, Schuh et al. 2018 (CC BY 4.0): region volumes by week

Usage: python tools/export_data.py <demo_data_dir> <atlas_build_dir>
"""
import csv, json, sys
from pathlib import Path
import numpy as np, nibabel as nib
from scipy import ndimage
from sklearn.model_selection import KFold

SRC, ATLAS = Path(sys.argv[1]), Path(sys.argv[2])
OUT = Path(__file__).resolve().parents[1] / "data"
OUT.mkdir(exist_ok=True)
d = np.load(SRC / "derived/msdl_connectivity.npz", allow_pickle=False)
parts = {r["participant_id"]: r for r in csv.DictReader(open(SRC / "participants.tsv"), delimiter="\t")}
iu = np.triu_indices(39, 1)
Z = np.arctanh(np.clip(d["matrices"][:, iu[0], iu[1]], -.999, .999)).astype("<f4")
Z.tofile(OUT / "fisher_z.f32")                       # 155 people x 741 region pairs

COLS = {"age": "Age", "tom": "ToM Booklet-Matched", "false_belief": "FB_Composite",
        "wppsi": "WPPSI BD raw", "kbit": "KBIT_raw", "dccs": "DCCS Summary"}
def num(v):
    try: return float(v)
    except (TypeError, ValueError): return None
people = []
for s, g, a in zip(d["subjects"], d["groups"], d["ages"]):
    r = parts[str(s)]
    p = {"id": str(s), "group": str(g), "sex": r["Gender"], "hand": r["Handedness"], "years": float(a)}
    p.update({k: num(r[c]) for k, c in COLS.items()})
    people.append(p)
# The same shuffled 5-fold split scikit-learn makes, so the browser's numbers
# can be compared with Python's one for one.
folds = {}
for k in COLS:
    idx = [i for i, p in enumerate(people) if p[k] is not None and (k == "age" or p["group"] == "child")]
    f = np.empty(len(idx), int)
    for j, (_, te) in enumerate(KFold(5, shuffle=True, random_state=0).split(idx)): f[te] = j
    folds[k] = {"rows": idx, "fold": f.tolist()}
json.dump({"people": people, "folds": folds, "labels": [str(x) for x in d["labels"]],
           "networks": [str(x) for x in d["networks"]], "coords": np.round(d["coords"], 1).tolist()}, open(OUT / "ds000228.json", "w"), separators=(",", ":"))

names = {str(r["id"]): r for r in json.load(open(ATLAS / "manifest.json"))["regions"]}
weeks = list(range(36, 45))
vol = [json.load(open(ATLAS / f"ga_{w}.json"))["regions"] for w in weeks]
total = {}                                            # left + right, summed into structures, in mm3
for k in vol[4]:
    g = names[k]["group"]
    if g == "Hippocampus & amygdala": g = names[k]["name"].split()[0]
    total.setdefault(g, np.zeros(9))
    total[g] += [v.get(k, {}).get("volume_mm3", 0) for v in vol]
json.dump({"weeks": weeks, "structures": [{"name": g, "mm3": [round(x, 1) for x in t]} for g, t in sorted(total.items())]},
          open(OUT / "atlas.json", "w"), separators=(",", ":"))

# One public, defaced T1w at 2 mm, 8-bit, for the slice viewer.
img = nib.as_closest_canonical(nib.load(SRC / "openneuro/sub-pixar092/anat/sub-pixar092_T1w.nii.gz"))
v = ndimage.zoom(ndimage.gaussian_filter(np.asarray(img.dataobj, "f4"), .6), .5, order=1)
hi = np.percentile(v[v > v.mean()], 99.5)
fg = v > hi * .12
box = ndimage.find_objects(fg.astype(int))[0]
v = np.clip(v[box] / hi * 255, 0, 255).astype("u1")
v.ravel(order="F").tofile(OUT / "t1w.u8")
json.dump({"shape": v.shape, "mm": 2, "subject": "sub-pixar092", "axes": "RAS"}, open(OUT / "t1w.json", "w"))
print(Z.shape, v.shape, {k: len(x["rows"]) for k, x in folds.items()})
