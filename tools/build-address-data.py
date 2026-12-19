"""Builds assets/addr/<AREA>.json for the address lookup on camera-capture.html
and letter-writer.html.

Input: data/uk-address.json.gz from the npm package uk-address-lookup 0.1.0
(MIT code; data derived from the ONS Postcode Directory, February 2026, and
OS Open Names, April 2026, both Open Government Licence v3.0). Kept out of the
repository because of its size.

Each output file covers one postcode area (the letters at the start, such as
SW or B), so the page asks this site for the area's file and never for a full
postcode. Format:
  {"v":1, "src":..., "t":[town, ...], "s":[[street, town index], ...],
   "d":{"SW20":"8BB0.1;8BD2;8BE;..."}}
"d" holds every live postcode in each district: the 3-character inward code,
then the nearest named streets as base-36 indices into "s", separated by dots.
Numbered roads (A302, B4128, M25) are left out: they repeat a named road.
Northern Ireland (BT) is left out.

Usage: python3 build-address-data.py <uk-address.json.gz> <site dir>
"""
import gzip, json, os, re, sys
from collections import defaultdict

src, site = sys.argv[1], sys.argv[2]
B36 = "0123456789abcdefghijklmnopqrstuvwxyz"


def b36(n):
    s = ""
    while True:
        s = B36[n % 36] + s
        n //= 36
        if not n:
            return s


ROAD_NO = re.compile(r"^[ABM]\d+(\(M\))?$")
raw = json.load(gzip.open(src))
towns, streets = raw["towns"], raw["streets"]

by_area = defaultdict(lambda: defaultdict(list))
for pc, _lat, _lng, sids in raw["postcodes"]:
    out, inward = pc.split(" ")
    area = re.match(r"[A-Z]+", out).group(0)
    if area == "BT":
        continue
    named = [s for s in sids if not ROAD_NO.match(streets[s][0])]
    by_area[area][out].append((inward, named))

dest = os.path.join(site, "assets", "addr")
os.makedirs(dest, exist_ok=True)
total = 0
for area in sorted(by_area):
    s_ix, t_ix, s_list, t_list = {}, {}, [], []

    def town(t):
        if t < 0:
            return -1
        if t not in t_ix:
            t_ix[t] = len(t_list)
            t_list.append(towns[t])
        return t_ix[t]

    def street(s):
        # the same street name in the same town is one entry, however many
        # segments OS Open Names holds for it
        key = (streets[s][0], streets[s][1])
        if key not in s_ix:
            s_ix[key] = len(s_list)
            s_list.append([streets[s][0], town(streets[s][1])])
        return s_ix[key]

    d = {}
    for out in sorted(by_area[area], key=lambda o: (len(o), o)):
        units = sorted(by_area[area][out])
        parts = []
        for u, sids in units:
            ix = []
            for s in sids:
                i = street(s)
                if i not in ix:
                    ix.append(i)
            parts.append(u + ".".join(b36(i) for i in ix))
        d[out] = ";".join(parts)
    doc = {
        "v": 1,
        "src": "ONS Postcode Directory Feb 2026; OS Open Names Apr 2026; OGL v3.0",
        "t": t_list,
        "s": s_list,
        "d": d,
    }
    path = os.path.join(dest, area + ".json")
    with open(path, "w") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    total += os.path.getsize(path)
print(len(by_area), "areas,", round(total / 1e6, 1), "MB")
