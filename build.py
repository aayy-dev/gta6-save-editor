"""Build GTA6-Save-Editor.html: inline src/engine.js, data/names.json and data/cars.json into src/template.html.

    python3 build.py
"""
import json
import os

root = os.path.dirname(os.path.abspath(__file__))
names = json.load(open(os.path.join(root, "data", "names.json"), encoding="utf-8"))
cars = json.load(open(os.path.join(root, "data", "cars.json"), encoding="utf-8"))
tpl = open(os.path.join(root, "src", "template.html"), encoding="utf-8").read()
engine = open(os.path.join(root, "src", "engine.js"), encoding="utf-8").read()
checks = open(os.path.join(root, "src", "checks.js"), encoding="utf-8").read()
assert "</script" not in engine.lower() and "</script" not in checks.lower()
blob = json.dumps(names, separators=(",", ":")).replace("<", "\\u003c")
carblob = json.dumps(cars, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
def plain_templates():
    """Templates are records copied from players' cars. Many carry that player's mods, and 28 are standouts (the 'stock'
    Elegy is Yago's Elegy). data/template_check.json (tools/extract-standouts.cjs) scores each against the game's own
    configurations of its spec; under 80% it gives the closest one, and the record's part list (section 1) is swapped
    for that configuration's, so the car is still copied the PS5-tested way but with a look the game defines. The
    Ganado keeps its record (its restore copies the player's car)."""
    import base64, struct, zlib
    t = json.load(open(os.path.join(root, "data", "car_templates.json")))
    ck = os.path.join(root, "data", "template_check.json")
    if not os.path.exists(ck): return t
    sc = json.load(open(ck)); sc.pop("_about", None); n = 0
    for m, v in sc.items():
        if m == "ganado" or not isinstance(v, list) or m not in t or not t[m].get("b"): continue
        b = base64.b64decode(t[m]["b"]); sid, ln = struct.unpack_from("<II", b, 26)
        if sid != 1 or struct.unpack_from("<I", b, 38)[0] * 4 + 4 != ln: continue
        parts = v[2]; sec = struct.pack("<III", 1, 4 * (len(parts) + 1), struct.unpack_from("<I", b, 34)[0]) + struct.pack("<I", len(parts)) + struct.pack("<%dI" % len(parts), *parts)
        nb = bytearray(b[:26] + sec + b[38 + ln:]); struct.pack_into("<I", nb, 0, len(nb))
        t[m] = dict(t[m], b=base64.b64encode(bytes(nb)).decode(), u=zlib.crc32(bytes(nb)) & 0xffffffff, gameConfig=v[1]); n += 1
    print("player-copied records given a game configuration's parts:", n)
    return t
tpls = json.dumps(plain_templates(), separators=(",", ":"))
cheats = json.dumps(json.load(open(os.path.join(root, "data", "cheats.json"), encoding="utf-8")), ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
def joaat(t):
    h = 0
    for c in t.lower().encode():
        h = (h + c) & 0xffffffff; h = (h + (h << 10)) & 0xffffffff; h ^= h >> 6
    h = (h + (h << 3)) & 0xffffffff; h ^= h >> 11; return (h + (h << 15)) & 0xffffffff
def standouts_from_game(b, captured):
    """data/standout_configs.json (tools/extract-standouts.cjs, from the game's vehicle packs): every standout's spec and
    part list. Each becomes a "special" version with its own parts and spec, replacing parts copied from players' cars
    (several of those were modded). Standouts captured clean from a game-written car (learned_standouts.json with mod
    rows) keep their tested parts. A model with no base build gets one from the game data: its item is
    joaat("vehiclespec_<model>_base_spec_item"), the rule 197 of the 205 existing builds follow. Land vehicles only:
    boats and aircraft are left as they were (untested)."""
    f = os.path.join(root, "data", "standout_configs.json")
    if not os.path.exists(f): return
    cfg = json.load(open(f)); cfg.pop("_about", None)
    cars = json.load(open(os.path.join(root, "data", "cars.json"), encoding="utf-8"))
    car_of = {v[0]: (int(h, 16), v) for h, v in cars.items()}
    by_spec = {}
    for mid, x in b["builds"].items(): by_spec.setdefault(x["spec"] & 0xffffffff, mid)
    known = {x["preset"] & 0xffffffff: i for i, x in enumerate(b["specials"])}
    for ph, (model, spec, item, parts) in cfg.items():
        preset = int(ph, 16)
        mid = by_spec.get(spec, model)
        if mid not in car_of: continue
        h, car = car_of[mid]
        if car[3] in ("Aircraft", "Watercraft") or mid in ("mallard", "volatus"): continue
        if mid not in b["builds"]:
            b["builds"][mid] = dict(hash=h, name=car[1], cls=car[3], spec=spec, config=0, item=joaat("vehiclespec_%s_base_spec_item" % mid), air=False,
                                    sure=False, preset=0, donor=False, parts=parts, fromGame=True)
        if preset in captured: continue
        name = b["presets"].get(ph, [None, None])[1]
        entry = dict(model=mid, preset=preset, name=name, parts=parts, spec=spec, fromGame=True)
        if preset in known: b["specials"][known[preset]] = entry
        else: b["specials"].append(entry); known[preset] = len(b["specials"]) - 1
def wardrobe_blob():
    """data/wardrobe.json (Save Garage's garments) plus data/wardrobe_game.json: clothing items from the game's item
    catalog that list lacks, named and given a slot from the game files (untested in game)."""
    w = json.load(open(os.path.join(root, "data", "wardrobe.json"), encoding="utf-8"))
    f = os.path.join(root, "data", "wardrobe_game.json")
    if os.path.exists(f):
        g = json.load(open(f, encoding="utf-8")); have = {x[0] for x in w["garments"]}
        w["garments"] += [x + [1] for x in g["garments"] if x[0] not in have]  # 4th value 1: from the game files
        w["types"].update(g.get("types", {}))
    return json.dumps(w, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
def builds_blob():
    b = json.load(open(os.path.join(root, "data", "vehicle_builds.json")))
    l = json.load(open(os.path.join(root, "data", "learned_standouts.json")))
    b["specials"] = [x for x in b["specials"] if x["preset"] not in {y["preset"] for y in l["specials"]}] + [{k: v for k, v in y.items() if k not in ("source", "about", "rows", "build")} for y in l["specials"]]
    for y in l["specials"]:  # captured from a game-written car: its mod-shop rows, and a base build when the model has none
        if "rows" in y: b.setdefault("lookRows", {})["%s:special:%d" % (y["model"], y["preset"] & 0xffffffff)] = y["rows"]
        if "build" in y and y["model"] not in b["builds"]: b["builds"][y["model"]] = y["build"]
    standouts_from_game(b, {y["preset"] & 0xffffffff for y in l["specials"] if "rows" in y})
    bc = os.path.join(root, "data", "build_configs.json")
    if os.path.exists(bc):  # base builds copied from modded cars: use the closest game configuration (tools/extract-standouts.cjs)
        fx = json.load(open(bc)); fx.pop("_about", None)
        for mid, (score, cfg, parts) in fx.items():
            if mid in b["builds"] and not b["builds"][mid].get("fromGame") and not b["builds"][mid].get("captured"):
                b["builds"][mid]["parts"] = parts; b["builds"][mid]["gameConfig"] = cfg
    sids = {int(h, 16) for h in b["presets"]}
    for mid, x in b["builds"].items():  # 12 base builds were read from standouts (the "stock" Furia was Dragon Gate Furia): a stock car names no standout
        if x.get("preset") and x["preset"] & 0xffffffff in sids: x["preset"] = 0
    ts = os.path.join(root, "data", "trunk_sizes.json")
    if os.path.exists(ts):  # bags each model's trunk holds, from the game's default vehicle inventories (tools/extract-trunks.py)
        b["trunks"] = {k: v for k, v in json.load(open(ts)).items() if k != "_about"}
    for y in l["specials"]:  # versions learned from players' saves that aren't among the game's named standouts
        if "about" in y: b["presets"]["%08x" % (y["preset"] & 0xffffffff)] = [y["model"], y["name"], y["about"]]
    return json.dumps(b, separators=(",", ":"))
def weapons_blob():
    """weapon_builds.json, with game default parts (tools/extract-default-inventory.py) for guns no save has shown."""
    w = json.load(open(os.path.join(root, "data", "weapon_builds.json")))
    p = os.path.join(root, "data", "weapon_defaults.json")
    if os.path.exists(p):
        for spec, parts in json.load(open(p)).items():
            if spec in w["stock"] and not w["stock"][spec].get("seen"): w["stock"][spec]["parts"] = parts; w["stock"][spec]["gameDefaults"] = True
    return json.dumps(w, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
def blob_of(name):
    return json.dumps(json.load(open(os.path.join(root, "data", name), encoding="utf-8")), ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
def tile_icons():  # the game's Progress-menu tile pictures, data/tile_icons/<name>.jpg, inlined as data URLs
    import base64
    d = os.path.join(root, "data", "tile_icons")
    return json.dumps({f[:-4]: "data:image/jpeg;base64," + base64.b64encode(open(os.path.join(d, f), "rb").read()).decode() for f in sorted(os.listdir(d)) if f.endswith(".jpg")}, separators=(",", ":"))
def vehicle_icons():  # data/vehicle_icons/models/<model id>.jpg and standouts/<standout name>.jpg
    import base64
    d = os.path.join(root, "data", "vehicle_icons")
    one = lambda k: {f[:-4]: "data:image/jpeg;base64," + base64.b64encode(open(os.path.join(d, k, f), "rb").read()).decode() for f in sorted(os.listdir(os.path.join(d, k))) if f.endswith(".jpg")}
    return json.dumps({"m": one("models"), "s": one("standouts")}, ensure_ascii=False, separators=(",", ":"))
def vehicle_names_blob():
    """data/vehicle_names.json: phone names per model and standout. Regenerated when its inputs are newer (the game-text
    lookup needs sixng and the game files; without them only words already in data/text_label_cache.json are used)."""
    import subprocess, shutil
    d = os.path.join(root, "data")
    out = os.path.join(d, "vehicle_names.json")
    ins = [os.path.join(d, f) for f in ("cars.json", "vehicle_builds.json", "learned_standouts.json", "vehicle_names_overrides.json")] + [os.path.join(root, "tools", "make-vehicle-names.cjs")]
    if not os.path.exists(out) or max(os.path.getmtime(f) for f in ins) > os.path.getmtime(out):
        if shutil.which("node"):
            sixng = os.environ.get("SIXNG", "C:/bin/sixng.exe")
            cmd = ["node", os.path.join(root, "tools", "make-vehicle-names.cjs")] + ([] if os.path.exists(sixng) else ["--offline"])
            r = subprocess.run(cmd, cwd=root, capture_output=True, text=True, encoding="utf-8")
            print((r.stdout or "").strip() or (r.stderr or "").strip())
            if r.returncode: raise SystemExit("vehicle names: generator failed")
        else:
            print("vehicle names: node not found, using the existing data/vehicle_names.json")
    return blob_of("vehicle_names.json")
extra = {"/*VNAMES*/": vehicle_names_blob(), "/*HASHLABELS*/": blob_of("hashdb_labels.json"), "/*STORYG*/": blob_of("story_garments.json"), "/*PAINTJOBS*/": blob_of("paint_jobs.json"), "/*POLICEV*/": blob_of("police_variants.json"), "/*VEHICONS*/": vehicle_icons(), "/*TILEICONS*/": tile_icons(), "/*BUILDS*/": builds_blob(), "/*WEAPONS*/": weapons_blob(), "/*WARDROBE*/": wardrobe_blob(), "/*VMODS*/": blob_of("vehicle_mods.json"), "/*ITEMS*/": blob_of("item_data.json"), "/*GVAR*/": blob_of("weapon_variants.json"), "/*COMPENDIUM*/": blob_of("vehicle_compendium.json")}
for k, v in extra.items():
    tpl = tpl.replace(k, v, 1)
out = tpl.replace("/*NAMES*/", blob, 1).replace("/*CARS*/", carblob, 1).replace("/*TEMPLATES*/", tpls, 1).replace("/*CHEATS*/", cheats, 1).replace("/*ENGINE*/", engine, 1).replace("/*CHECKS*/", checks, 1)
open(os.path.join(root, "GTA6-Save-Editor.html"), "w", encoding="utf-8").write(out)
print(f"GTA6-Save-Editor.html: {len(out.encode('utf-8')):,} bytes, {len(names)} names, {len(cars)} car models")
