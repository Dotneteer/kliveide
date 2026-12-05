# A C64 KERNAL variant that inherits 901227-03's sidecar (plan dev/plans/commodore/ROM_ANNOTATIONS.md, Phase 4):
# which of the base's label spans fail to bind on the variant's bytes (binding is per label span: one changed
# byte drops the label, its synopsis and every comment in its span), and a starting draft that gives them back.
#
# Usage: python3 dev/ai/rom-annotations/tools/c64-variant.py <variant sidecar.dis> <workdir>
#   (the variant sidecar names its ROM in source.fileName and inherits commodore/c64-kernal-901227-03.rom.dis)
# Writes <workdir>/carry.json, a merge-drafts.py draft: each dropped label with its base name and synopsis and
# the comments of the instructions whose bytes did not change ("derived" lists them all, for the provenance),
# and <workdir>/review.md: per dropped span, the base and variant listings with every changed row marked "!",
# the base synopsis, and the comments not carried (their row changed). The author then reads each span:
# confirms or rewrites the synopsis, comments the changed rows, labels any new target.
import json, os, re, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../.."))
BASE = "commodore/c64-kernal-901227-03.rom.dis"
variant_path, work = sys.argv[1], sys.argv[2]
os.makedirs(work, exist_ok=True)
roms = os.path.join(ROOT, "src/public/roms")
base = json.load(open(os.path.join(roms, BASE)))
var = json.load(open(variant_path))
bb = open(os.path.join(roms, base["source"]["fileName"]), "rb").read()
vb = open(os.path.join(roms, var["source"]["fileName"]), "rb").read()
bank = base["banks"]["0"]
labels = sorted((l["value"], l["name"]) for l in bank["localLabels"])
A = bank["lineAnnotations"]


def listing(sidecar_path, rom=None):
    env = dict(os.environ, NONAMES="1")
    out = subprocess.run(["node", os.path.join(ROOT, "dev/ai/rom-annotations/tools/c64-dis.cjs"), "0000", "1FFF", sidecar_path],
                         capture_output=True, text=True, env=env, cwd=ROOT).stdout
    rows = {}
    for line in out.splitlines():
        # --- The coverage mark ("x ", "r ", "  ") is there only for a ROM the coverage run covered
        m = re.match(r"^([0-9A-F]{4}) @[0-9A-F]{4} (?:[xr ] )?((?:[0-9A-F]{2} ?){0,3})\s+(.*)$", line)
        if m:
            rows[int(m.group(1), 16)] = (m.group(2).strip(), m.group(3).strip())
    return rows


# --- Base rows from the shipped base; variant rows from the variant's own regions (labels dropped: bare)
brows = listing(os.path.join(roms, BASE))
tmp = os.path.join(work, "variant-bare.dis")
v2 = json.loads(json.dumps(var)); v2["banks"]["0"]["localLabels"] = []; v2.pop("inherits", None)
json.dump(v2, open(tmp, "w"))
vrows = listing(tmp)

ends = [v for v, _ in labels[1:]] + [len(bb)]
draft = {"labels": {}, "synopses": {}, "comments": {}, "derived": []}
review = []
for (start, name), end in zip(labels, ends):
    if all(bb[i] == vb[i] for i in range(start, end)):
        continue
    key = f"${start:04X}"
    draft["labels"][key] = name
    syn = A.get(str(start), {}).get("synopsis")
    if syn:
        draft["synopses"][key] = syn
        draft["derived"].append(f"{key}:line")
    review.append(f"## {name} ${start:04X}-${end - 1:04X} (@{start + 0xE000:04X})\n")
    review.append("Base synopsis:\n```\n" + (syn or "(none)") + "\n```\n")
    dropped = []
    rows = []
    offs = sorted(o for o in set(brows) | set(vrows) if start <= o < end)
    for o in offs:
        b = brows.get(o); v = vrows.get(o)
        same = b is not None and v is not None and b[0] == v[0]
        com = A.get(str(o), {}).get("comment")
        if same and com:
            draft["comments"][f"${o:04X}"] = com
            draft["derived"].append(f"${o:04X}:line")
        elif com:
            dropped.append(f"- ${o:04X} {com}")
        mark = " " if same else "!"
        rows.append(f"{mark} {o:04X}  base: {(b[0] + ' ' + b[1]) if b else '':34} variant: {(v[0] + ' ' + v[1]) if v else ''}")
    review.append("```\n" + "\n".join(rows) + "\n```\n")
    if dropped:
        review.append("Base comments not carried (their row changed):\n" + "\n".join(dropped) + "\n")
draft["derived"] = sorted(set(draft["derived"]))
json.dump(draft, open(os.path.join(work, "carry.json"), "w"), indent=1)
open(os.path.join(work, "review.md"), "w").write("\n".join(review))
print(f"{len(draft['labels'])} dropped labels, {len(draft['comments'])} comments carried -> {work}/carry.json, review.md")
