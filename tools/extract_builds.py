import re, json, sys
src = sys.argv[1]; out = sys.argv[2]
V = open(src + '/vehicles.rs').read(); B = open(src + '/builds.rs').read()
models = {}
for m in re.finditer(r'Model \{ hash: 0x([0-9a-f]+), id: "([^"]+)", name: "((?:[^"\\]|\\.)*)", class: "([^"]+)", road: (\w+) \}', V):
    models[int(m[1], 16)] = dict(id=m[2], name=m[3].replace('\\"', '"'), cls=m[4], road=m[5] == 'true')
def hexes(s): return [int(x, 16) for x in re.findall(r'0x([0-9a-f_]+)', s.replace('_', ''))]
builds = {}
body = B[B.index('pub const BUILDS'):B.index('pub fn find')]
for m in re.finditer(r'Build \{ model: 0x([0-9a-f]+)[^,]*, spec: 0x([0-9a-f]+), config: 0x([0-9a-f]+), item: 0x([0-9a-f]+), air: (\w+), sure: (\w+), preset: (0x[0-9a-f]+|0), donor: (\w+), parts: &\[([^\]]*)\] \}', body):
    h = int(m[1], 16); md = models.get(h)
    if not md: print('no model', hex(h)); continue
    builds[md['id']] = dict(hash=h, name=md['name'], cls=md['cls'], spec=int(m[2], 16), config=int(m[3], 16), item=int(m[4], 16),
        air=m[5] == 'true', sure=m[6] == 'true', preset=int(m[7], 16), donor=m[8] == 'true', parts=hexes(m[9]))
pol = B[B.index('pub const POLICE:'):B.index('pub fn police(')]
police = {}
for m in re.finditer(r'\(0x([0-9a-f]+), &\[([^\]]*)\]\)', pol):
    police[models[int(m[1], 16)]['id']] = hexes(m[2])
mr = B[B.index('pub const MOD_ROWS'):B.index('pub fn mod_rows')]
modrows = {}
for m in re.finditer(r'\(0x([0-9a-f]+), &\[((?:\(0x[0-9a-f]+, 0x[0-9a-f]+, \w+\),? ?)*)\]\)', mr):
    modrows[models[int(m[1], 16)]['id']] = [[int(a, 16), int(b, 16), c == 'true'] for a, b, c in re.findall(r'\(0x([0-9a-f]+), 0x([0-9a-f]+), (\w+)\)', m[2])]
nick = [[w, int(h.replace('_', ''))] for w, h in re.findall(r'\("(\w+)", ([0-9_]+)\)', B[B.index('NICK_WORDS'):B.index('pub struct Special')])]
json.dump(dict(builds=builds, police=police, modrows=modrows, nickFlying=85553288, nick=nick, omit=0xbcd8a25f), open(out, 'w'), separators=(',', ':'))
print(len(models), 'models', len(builds), 'builds', sum(b['air'] for b in builds.values()), 'air', list(police), list(modrows), len(nick))

# special versions, police markings and preset names
P = open(src + '/presets.rs').read()
def joaat(s):
    h = 0
    for c in s.lower().encode():
        h = (h + c) & 0xffffffff; h = (h + (h << 10)) & 0xffffffff; h ^= h >> 6
    h = (h + (h << 3)) & 0xffffffff; h ^= h >> 11; h = (h + (h << 15)) & 0xffffffff
    return h
presets = {}
for m in re.finditer(r'\("([a-z0-9_]+)", "([a-z0-9_]+)", "((?:[^"\\]|\\.)*)", "((?:[^"\\]|\\.)*)"\)', P[P.index('pub const PRESETS'):]):
    presets['%08x' % joaat(m[2])] = [m[1], m[3].replace('\\"', '"'), m[4].replace('\\"', '"')]
# Save Garage spells one internal name "mobilityscooter_unique_patriotic_reset1"; the game's own id (vehicle packs, item
# catalog VEHICLEPRESET_MOBILITYSCOOTER_UNIQUE_PATRIOTIC_RESET1) is joaat of "..._preset1" = f7f4b8ee.
if 'd46930c2' in presets: presets['f7f4b8ee'] = presets.pop('d46930c2')
# Standouts the presets table lacks. Purple Drank Emerus: vehicle configuration c40c688d in the vehicle packs (struct
# 51019114, item 6ee4bce0, spec fc517acc like the other Emerus standouts); the car found on Waxman Island carries 147 of
# its 148 parts (checked in game, 21 Dec 2026).
EXTRA_PRESETS = {
    'c40c688d': ['emerus', 'Purple Drank Emerus', 'Progen Emerus stashed on Waxman Island by some car thieves. Comes with custom mods and a pearlescent finish.'],
}
for k, v in EXTRA_PRESETS.items(): presets.setdefault(k, v)
sp = B[B.index('pub const SPECIALS'):B.index('pub fn specials')]
specials = []
for m in re.finditer(r'Special \{ model: 0x([0-9a-f]+), preset: 0x([0-9a-f]+), parts: &\[([^\]]*)\] \}', sp):
    mid = models[int(m[1], 16)]['id']
    nm = presets.get(m[2], [None, None])[1]
    specials.append(dict(model=mid, preset=int(m[2], 16), name=nm, parts=hexes(m[3])))
mk = B[B.index('pub const POLICE_MARKINGS'):B.index('pub fn markings')]
markings = {}
for blk in re.finditer(r'\(\s*0x([0-9a-f_]+),\s*&\[(.*?)\],\s*\)', mk, re.S):
    mid = models[int(blk[1].replace('_', ''), 16)]['id']
    markings[mid] = [dict(paint=int(a.replace('_', ''), 16), name=b, about=c, bareRoof=d == 'true') for a, b, c, d in
                     re.findall(r'Markings \{\s*paint: 0x([0-9a-f_]+),\s*name: "([^"]*)",\s*about: "([^"]*)",\s*bare_roof: (\w+),?\s*\}', blk[2], re.S)]
roof = 0xb7ec0dd7
D = json.load(open(out))
D.update(presets=presets, specials=specials, markings=markings, roofBar=roof)
json.dump(D, open(out, 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(presets), 'preset names', len(specials), 'specials', {k: len(v) for k, v in markings.items()}, [s['name'] for s in specials])
