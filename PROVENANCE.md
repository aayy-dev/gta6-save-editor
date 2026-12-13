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
| src/engine.js: body value (bodyState, writeBody, repairBody, setWeight; weight 0 at the top strength; sessions counters 9e5680ec / 62d12a89; look slots 29 / 14) | StarOcean101 d72ae39 (GPL-3.0); Save Garage 1.52.1-1.57.0 engine/levels.py THE BODY, THE LOOK, TOP OF THE SCALE (NotHGM, GPL-3.0 with its NOTICE terms) | re-implemented | rules only |
| src/engine.js, src/checks.js: item cap 5,492 seen + 300 | Save Garage 1.55.0 engine/money.py ITEM_SEEN / ITEM_HEADROOM | re-implemented (numbers only) | |
| src/engine.js: toFullRecord, isStandoutId / freshSerial / standoutSerials / fixStandoutSerials, own slotid_vehicle_<n> for outside cars, parkingClashes | StarOcean101 a143530, 1c5d9a9, 5d1e92f (GPL-3.0) | adapted (our records keep their own dirt section 6) | |
| src/engine.js: uniqueNumber (record bytes 24-25) | Save Garage 1.57.1 engine/garage.py (96e2c4bf) | re-implemented | rule only |
| src/engine.js: PLATE_TEXT_WORDS (923 hashes) and dropping them when a plate is written | Save Garage 1.60.1 engine/garageplates.py, garage.py PLATE WORD (1d42e347) | data copied, rule re-implemented | data from the game's item database |
| src/engine.js: PC slot layout (pcFolder FNV-1a 64, pcManifest, pcHeaderFile), retargetAsav (version swap, checksum, trailer), pcExport layouts (VIctory import, Mandy restore, data-folder copy with version = now and LarpCity blobs), ps5FromTemplate (slot files, chives.dat, param.sfo SUBTITLE / SAVEDATA_LIST_PARAM), sfoSet | Noamb15 gta6-save-to-anything (MIT): victory.rs, asav.rs convert, ps5_to_victory.rs, victory_to_ps5.rs, web.rs copy_zip (at 3165240) | re-implemented in JS | format facts; no code copied |
