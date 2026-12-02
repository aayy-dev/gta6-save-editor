import ast, json, sys
t = ast.parse(open(sys.argv[1]).read())
d = {n.targets[0].id: ast.literal_eval(n.value) for n in t.body if isinstance(n, ast.Assign) and n.targets[0].id in ('KIT_SLOT', 'VARIANTS', 'NAMED_VARIANTS', 'EXTRA_MODS')}
H = lambda x: x if isinstance(x, str) else '%08x' % x
out = {'kitSlot': {H(k): H(v) for k, v in d['KIT_SLOT'].items()},
       'variants': {H(k): [H(v[0]), [H(x) for x in v[1]]] for k, v in d['VARIANTS'].items()},
       'named': {H(k): [H(x) for x in v] for k, v in d['NAMED_VARIANTS'].items()},
       'extra': {H(k): [H(v[0]), [[H(a), H(b)] for a, b in v[1]]] for k, v in d['EXTRA_MODS'].items()}}
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
print({k: len(v) for k, v in out.items()}, sum(len(v[1]) for v in out['variants'].values()), 'finishes', sum(len(v) for v in out['named'].values()), 'named', sum(len(v[1]) for v in out['extra'].values()), 'extra parts')
