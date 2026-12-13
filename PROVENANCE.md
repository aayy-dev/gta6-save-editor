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
| tools/make-slot-pack.cjs: chives.dat header layout, checksum, SLAYER1 unwrap | NotHGM save-garage engine/xboxsave.py (MIT part ported from Noamb15), encsave.py | re-implemented | layout/checksum facts |
| tools/make-slot-pack.cjs: param.sfo SUBTITLE writer | Noamb15 gta6-ps5-to-victory victory_to_ps5.rs set_sfo_string (MIT) | re-implemented | |
| src/engine.js: PC slot layout (pcFolder FNV-1a 64, pcManifest, pcHeaderFile), retargetAsav (version swap, checksum, trailer), pcExport layouts (VIctory import, Mandy restore, data-folder copy with version = now and LarpCity blobs), ps5FromTemplate (slot files, chives.dat, param.sfo SUBTITLE / SAVEDATA_LIST_PARAM), sfoSet | Noamb15 gta6-save-to-anything (MIT): victory.rs, asav.rs convert, ps5_to_victory.rs, victory_to_ps5.rs, web.rs copy_zip (at 3165240) | re-implemented in JS | format facts; no code copied |
