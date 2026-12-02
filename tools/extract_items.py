import ast, json, sys
t = ast.parse(open(sys.argv[1] + '/item_data.py').read())
d = {n.targets[0].id: ast.literal_eval(n.value) for n in t.body if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name) and n.targets[0].id in ('LIMITS', 'POCKET', 'TOOLS', 'STORAGE', 'AMMO')}
names = {}
for k in ('POCKET', 'TOOLS', 'STORAGE', 'AMMO'):
    for h, n, _ in d[k]:
        if not n.startswith('Ammo item'): names['%08x' % h] = n
limits = {('%08x' % h): {('%08x' % s): l for s, l in v} for h, v in d['LIMITS'].items()}
out = dict(names=names, limits=limits, pocket=[['%08x' % h, n, l] for h, n, l in d['POCKET']], storage=[['%08x' % h, n] for h, n, _ in d['STORAGE']],
           ammo=[['%08x' % h, n, l] for h, n, l in d['AMMO'] if not n.startswith('Ammo item')])
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(names), 'names', len(limits), 'limits', len(out['pocket']), 'pocket', len(out['storage']), 'storage', len(out['ammo']), 'ammo')
