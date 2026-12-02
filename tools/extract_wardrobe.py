import re, json, sys
G = open(sys.argv[1] + '/garments.rs').read(); P = open(sys.argv[1] + '/outfit_presets.rs').read()
sec = lambda s, a, b: s[s.index(a):s.index(b) if b else len(s)]
garments = [[int(a, 16), int(b, 16), c] for a, b, c in re.findall(r'\(0x([0-9a-f]+), 0x([0-9a-f]+), "([a-z0-9_]+)"\)', sec(G, 'pub const GARMENTS', 'pub const DETAILS'))]
details = dict(re.findall(r'\("([a-z0-9_]+)", "([^"]*)"\)', sec(G, 'pub const DETAILS', 'pub const TYPES')))
types = dict(re.findall(r'\("([a-z0-9_]+)", "([^"]*)"\)', sec(G, 'pub const TYPES', 'pub const SLOTS')))
slots = {('%08x' % int(a, 16)): b for a, b in re.findall(r'\(0x([0-9a-f]+), "([^"]*)"\)', sec(G, 'pub const SLOTS', None))}
presets = []
for m in re.finditer(r'OutfitPreset \{ character: (\d), name: "([^"]*)", detail: "([^"]*)", kits: &\[([^\]]*)\] \}', P):
    presets.append(dict(who='lucia' if m[1] == '0' else 'jason', name=m[2], detail=m[3], kits=[[int(a, 16), int(b, 16)] for a, b in re.findall(r'\(0x([0-9a-f]+), 0x([0-9a-f]+)\)', m[4])]))
pslots = [[int(a, 16), int(b, 16)] for a, b in re.findall(r'\(0x([0-9a-f]+), 0x([0-9a-f]+)\)', sec(P, 'pub const PRESET_SLOTS', None))]
json.dump(dict(garments=garments, details=details, types=types, slots=slots, presets=presets, presetSlots=pslots), open(sys.argv[2], 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(garments), 'garments', len(types), 'types', len(slots), 'slots', len(presets), 'presets', sum(1 for p in presets if p['name']), 'named', sum('_fr1_' in g[2] for g in garments), 'lucia')
