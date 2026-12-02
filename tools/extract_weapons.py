import re, json, sys
W = open(sys.argv[1] + '/weapons.rs').read()
names = dict(re.findall(r'\("(weaponspec_[a-z0-9_]+)", "((?:[^"\\]|\\.)*)"\)', W[:W.index('pub const AMMO')]))
st = W[W.index('pub const STOCK'):W.index('pub const MODS')]
stock = {}
for m in re.finditer(r'\("(weaponspec_[a-z0-9_]+)", 0x([0-9a-f]+), 0x([0-9a-f]+), &\[([^\]]*)\], (\w+)\)', st):
    parts = [[int(a, 16), int(b, 16)] for a, b in re.findall(r'\(0x([0-9a-f]+), 0x([0-9a-f]+)\)', m[4])]
    stock[m[1]] = dict(name=names.get(m[1], m[1]), kit=int(m[2], 16), slot=int(m[3], 16), parts=parts, seen=m[5] == 'true')
mo = W[W.index('pub const MODS'):W.index('pub const SLOTS')]
mods = {}
for m in re.finditer(r'\("(weaponspec_[a-z0-9_]+)", 0x([0-9a-f]+), "([^"]*)", 0x([0-9a-f]+), "([^"]*)", (\w+)\)', mo):
    mods.setdefault(m[1], []).append([int(m[2], 16), m[3], int(m[4], 16), m[5], m[6] == 'true'])
sl = W[W.index('pub const SLOTS'):W.index('pub const KITS')]
slots = {('%08x' % int(a, 16)): b for a, b in re.findall(r'\(0x([0-9a-f]+), "([^"]*)"\)', sl)}
print(sum(len(v) for v in mods.values()), 'mods for', len(mods), 'weapons', len(slots), 'slot names')
json.dump(dict(stock=stock, mods=mods, slots=slots), open(sys.argv[2], 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(names), 'names', len(stock), 'stock', sum(v['seen'] for v in stock.values()), 'seen')
