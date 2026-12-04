# Provenance of ported code and data

Private fork of StarOcean101's editor (GPL-3.0). Kept private until the merged editor is tested on PS5.
Every piece taken from another project is listed here so it can be rewritten or credited before any public release.

| File / function | Taken from | How (copied / adapted / re-implemented) | Notes |
|---|---|---|---|
| everything at fork point (45a4020) | StarOcean101 Grand-theft-auto-6-game-save-editor- | fork | see NOTICE |
| tests/harness.cjs: five-list GUID rule | NotHGM save-garage engine/garage.py `_view` | re-implemented | rule only |
| src/checks.js: GUID-per-character rule, 40-vehicle cap, autosave 2,080,000 margin, 5,328 items | NotHGM save-garage (garage.py `_view`, :343; savedit.py:27-32; money.py:96-105) | re-implemented (thresholds only) | |
| src/checks.js: findings-vocabulary design | Twiggy4K checker | idea only | |
| tools/make-test-saves.cjs: pending queue + stat 262/274 handling | NotHGM save-garage money.py (`_ledger_set_pending`, stat_pending) | re-implemented; entries cloned from game-written ones instead of NotHGM's template | |
