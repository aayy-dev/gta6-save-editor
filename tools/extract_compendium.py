import ast, json, sys
t = ast.parse(open(sys.argv[1]).read())
want = ('GAME_NAMES', 'PAGES', 'NOT_OFFERED', 'EXTRA_PAGES', 'UNCOUNTED_PAGES', 'UNCOUNTED_KEYS', 'CAPS', 'LIKELY')
d = {}
for n in t.body:
    if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name) and n.targets[0].id in want:
        try: d[n.targets[0].id] = ast.literal_eval(n.value)
        except Exception: pass
# NOT_OFFERED is built with dict(); rebuild it from its parts
src = open(sys.argv[1]).read()
no = {}
for m in ('216cstreamer', 'calder', 'swift'): no[m] = 'key not confirmed'
for m in ('deviant', 'riataclassic', 'transgressor', 'wymankitcar'): no[m] = 'Ultimate Edition vehicle'
no['stanier55'] = 'pack vehicle (Vintage Vice City)'
assert all(m in src for m in no)
pages = [[c, '%08x' % q, None, list(ms)] for c, q, ms in d['PAGES']] + [[c, '%08x' % q, cap, list(ms)] for c, q, cap, ms in d['EXTRA_PAGES']]
caps = {('%08x' % q): v for q, v in d['CAPS'].items()}
for p in pages: p[2] = caps.get(p[1])
out = dict(gameNames=d['GAME_NAMES'], pages=pages, held=no, likely=['aleutian', 'azure', 'esskey', 'shamal', 'taco', 'woodland'],
           uncountedPages={k: list(v) for k, v in d['UNCOUNTED_PAGES'].items()}, uncountedKeys=['%08x' % k for k in d['UNCOUNTED_KEYS']])
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
print(len(pages), 'pages', sum(len(p[3]) for p in pages), 'models', len(no), 'held')
