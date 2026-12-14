# GTA VI Save Editor (PS5 and PC)

Created by **StarOcean101**.

> ## 🌐 [Use it online: aayy-dev.github.io/gta6-save-editor](https://aayy-dev.github.io/gta6-save-editor/)
>
> ## ⬇️ [Download the editor: GTA6-Save-Editor.html](https://github.com/aayy-dev/gta6-save-editor/releases/latest/download/GTA6-Save-Editor.html)
> [![Downloads](https://img.shields.io/github/downloads/aayy-dev/gta6-save-editor/total?label=downloads&color=ff5fa8)](https://github.com/aayy-dev/gta6-save-editor/releases)
>
> That one file *is* the whole GTA 6 save editor. Tap the link above to download the newest version, then open it in any browser on your phone, tablet or computer. Nothing to install, and it works offline. (The same file is also at [GTA6-Save-Editor.html](GTA6-Save-Editor.html) in this repository, but downloads from there aren't counted.)
> Everything else in this repository (`src`, `data`, `tools`, `research`) is only the source it's built from. You don't need any of it to use the editor.

A single-page, offline save editor for **Grand Theft Auto VI** story saves, from a PS5 (title ID `PPSA01547`) or a PC emulator (VIctory-style saves: VIctory, Mandy, LarpCity, VODKA and the other larp builds).
Open `GTA6-Save-Editor.html` in any browser. Nothing is uploaded anywhere: the save is read and rebuilt in your browser.

## How to use

1. Get your save. **PS5:** export your saves (e.g. with GarlicTransfer) and run them through **Garlic Saves → Decrypt**. **PC:** VIctory's F1 › EXPORT SAVE zip, a Mandy backup, or your emulator's save folder (`data\7952987A\saves`).
2. Open `GTA6-Save-Editor.html` and load it (**Open save**, or drop a zip or folder on the page). The editor tells a PS5 save from a PC one by itself; a PC save is decrypted in the page (the key values are fetched once from a pinned, SHA-256-checked file).
3. If it holds several saves, pick one on the **Files** tab (each shows its money, vehicles and date).
4. Make your changes, then **Download…** and choose **PS5**, **PC** or **both** (two zips, or one zip holding both). For PC, pick the emulator: VIctory (F1 › IMPORT SAVE), Mandy (Saves › Restore), or LarpCity / VODKA / other larp builds (unzip into the data folder; the saves get a version above the game's own so they load). In Chrome or Edge, a PC save can be saved straight back into your save folder (**Save to: Your save folder**; the download asks for the folder unless it was opened as one): only the saves you changed, their `0`, `1` and `manifest` written over the files they were opened from; the Files tab can put the original files back until you open another save. A PC save going to a PS5 is written into your own decrypted PS5 save, which the download asks for: a PS5 save holds files only your account can make, so only slots your PS5 save already has are filled. Every edited save gets today's date.
5. **PS5:** run the edited zip through **Garlic Saves → Encrypt** (and **Resign** if the save isn't from your account), copy it back, fully close the game and load it. **PC:** follow the step the download names for your emulator.

PS5 → PC and PC → PC are built the way Noamb15's gta6-save-to-anything converts (same container, only the platform header, checksum and trailer change). Neither direction has been tested in game from this editor yet.

Always keep your original zip as a backup.

## What it can edit

| Area | What you can do |
|---|---|
| **Money** | Cash in hand (up to $20,000, including from $0), **BuckMe** shared checking (up to $999,000,000), **Family Savings** (up to $2,000,000). Shown as the money boxes the game stores, with a live preview. |
| **Ammo** | Change any ammo amount; **add** ammo types a character doesn't have yet (pistol, revolver, SMG, shotgun, rifle, sniper, marksman, sporting, molotov, grenade, flashbang, bomb, and three unnamed throwables). **Attachments**: fit or swap suppressors, optics, grips, magazines (572 parts for 41 weapons). **Add guns**: 67 weapons per character with their stock kit and parts; kits seen in real saves are separated from ones built from part names only. |
| **Vehicles** | Car names and classes, plate, registered or not, owner, where it's parked. Experimental **Add a vehicle**, outside for Jason or into any empty garage you own: 105 copied from real game-written records (Garlic-built) plus 99 more built from each model's stock configuration (police, emergency and aircraft included; untested ones are marked). Every added car's parts come from one of the game's own vehicle configurations, read from its vehicle packs: a copied record that carried a player's mods or a standout's look gets the closest stock configuration's part list. Cars built with a trunk row get the model's own trunk size (2, 4, 6 or 10 bags) from the game's default inventories. **Versions**: the '19 Buffalo as a police car in 9 department markings, and 7 special versions. **Mod shop**: swap any fitted mod-shop part (paint/respray colours, rims, spoilers, splitters, seats, calipers...) for another option from the same game list, fill empty slots where another car of that model shows what fits, and clear repair bills. Paint can move between both Respray lists, as the game does. Special versions are named (280 known). The vehicle pickers look like the game's **Progress › Vehicles** screen (L1/R1, six tabs, a tile per class or category with the game's own tile pictures, then each vehicle in it with its game icon; cars on the Vehicles tab show their icon too): Cars (Coupes, Muscle Cars, Off-Road, Pickups, Sedans, Sports Cars, Supercars, SUVs, Vans), Bikes, Watercraft, Aircraft, Service (Trucks, Utility, Emergency, Military, Industrial, Transport) and the 25 Standout categories (Ultra-Luxe, Street Racer, Lowriders, Fine Art...). **Register to Jason** for an unregistered car. |
| **Look** | **Wardrobe**: add any of 2,699 catalogue garments (1,865 for Lucia, 834 for Jason) by group or all at once, and fill a saved outfit slot with a whole outfit copied from a game-written save (and wear it). **Bare chest** takes the tops, jackets, one-pieces and armour off the worn outfit. **Underwear** for both: wear, swap or take off the underwear top and bottom (their own slots, separate from clothes). **Wearing now** for Jason and Lucia, plus the remembered accessory slots. |
| **Location** | Moves the saved spawn point and the player's position together (experimental, as ViceHex does); presets from real saves. |
| **Stats** | Browse and edit the stats tables (names decoded where known). |
| **Find & set** | Search any value in the save and change it, with type and range checks. |
| **Settings** | The game's settings file. |

## How the save works (short version)

- Each story save (`SARC0000`, `SARC0001`, autosave `memory.dat`) is a **JSAV** file: a block index plus JSON. Keys are joaat hashes written as `$0x%08x`.
- Inventory rows are parallel arrays (guid, parent index, item, slot, quantity, flag). **Every row must also be listed in the record's Items array as `(row << 4) | 1`**, or the game ignores it.
- **Money** lives in "boxes" under the `bank_checking` (BuckMe) and `bank_savings` (Family Savings) items. The game counts every cash row in a box; BuckMe's big box holds rows of up to $1.5M each.
- **Wallet cash** is one `currency_cash` row in the wallet container; with $0 the row is simply absent.
- **Ammo** is one item per type in slot `slotid_ammo`; a type you have none of has no row.
- **Vehicle records** store the model hash at byte 20; the owned-vehicle list decides whether a car is registered and who owns it.
- **Garages** are owned properties under the property list (`0xbad2e902`); each has an interior item holding a parking container (slot `0x48c26615`). A garage car's owned row hangs under that container and stores the garage's ID.
- **Health** is a single value in the player-state block (`0xe528fe31`).

## Build

`GTA6-Save-Editor.html` is generated. Edit `src/engine.js` or `src/template.html`, then run:

```
python3 build.py
```

## Credits

- Car names, makers and classes: the [SaveRift GTA VI catalog](https://github.com/SaveRift/SaveRift-Ecosystem), Apache License 2.0 (see `NOTICE`). Names for five cars come from Garlic Saves' car list.
- Seven more vehicle model names (annihilator, jetmax, bus2_dmg, bus2_frag, dump, guardiantx2, journey), and a check of the editor's car list against the game's 254 spawnable models: XeMo's Basic Menu vehicle list, https://github.com/OnlyMoisties/basic-menu-src (used with the author's permission, under its terms: credit, keep public, don't sell).
- Money box layout and the Items registration rule: findings published with the open-source gta6-save-editor (GPL-3.0, PS5-tested by its author). This project is a separate implementation.
- Which Standout category each of the 280 standouts belongs to: the Progress-menu lists published by [All Things How](https://allthings.how/?p=362666); tab and class order checked on a PS5.
- Added cars are written the way the game writes its own (Save Garage 1.44.2's findings): a serial of their own, garage bits 32, a numbered record and no registration row. Police versions now use the model's normal build with the patrol car's parts, so they can be fuelled and modded (Save Garage 1.47.0 / Neon Tide, PS5-tested).
- Relationship: **Max (100, 4/4)** on the Jason & Lucia tab sets the pair's relationship to 100, past the story's current cap, writing exactly what Garlic Saves' 4/4 edit writes (compared on a player's save).
- Guns not yet seen in a save are built with their default parts from the game's default inventories; the 28 guns seen in saves match those sets exactly.
- Weapon variants (character, reward, shop and Ex-Con versions): **Unlock variants** on the Ammo tab gives the guns their missing variant kits, marks every owned variant unlocked in the Progress › Weapons menu, and sets each one's unlock state to 15 so the weapon locker can equip it (Save Garage 1.44.1's fix, PS5-tested for two variants).
- Standouts: all 280 are added with their own spec and part list, read from the game's vehicle packs (each standout is a vehicle configuration whose id is the standout's preset id). Checked against standouts the game itself wrote into a save: the parts match on the unmodified ones (133 of 133, 186 of 186, 157 of 159). Real cars also carry about ten parts the game picks at random; those aren't added.
- 1,055 more names and the game's labels for stats, missions, items and places (shown on the Stats tab, with speeds, distances and times as the game shows them): [NotHGM/gta6-hash-database](https://github.com/NotHGM/gta6-hash-database), MIT (see `NOTICE`).
- Wallet and car badges: designs by @achagamestudio, used with permission.
- Garlic Saves does the PS5 and Rockstar decryption and encryption; this editor only works on the decrypted files.

Unofficial fan tool. Not affiliated with Rockstar Games, Take-Two Interactive or Sony Interactive Entertainment.

## BuckMe money rules (from Save Garage's PS5 tests)
- BuckMe only fills its own boxes ($15,000, $85,000, about $123,844), then a box of $1,500,000 rows.
- The $400K/$500K/$1M boxes belong to Family Savings. The game won't spend them from BuckMe, so the editor never adds them there.
- The editor adds at most 100 rows of $1.5M. Thousands of rows made paying in game nearly freeze.

## 100% completion
The 100% tab shows the game's own 35-line checklist and the overall figure, and completes 23 lines the way the game
records them (robberies, fencing, meditation, hoops, races, ranges, pool, mini golf, drones, video games, Bret's decks,
challenges, stunts, animals, weapons, vehicles). Ported from Save Garage 1.36.2 (GPL-3.0). Story, optional tasks and
some collectibles can't be set from the save.

## Map, characters and guns
- Map: reveal all 889 map areas (the 52 named regions from Save Garage, the cells from a fully explored game-written save) and mark 28 kinds of places discovered.
- Jason & Lucia: capacities (health, stamina, melee stamina, focus), strength/cardio/focus levels, special meter,
  skills, criminal profile, relationship, time of day, health and armour.
- Ammo tab: add the guns each character is missing, with their standard kit and parts.
- Vest for a character with none, 8 gym memberships, magazines/cards/watches collectibles.
- Files tab: copy the edits you made on one save to the other saves in the zip.
All ported from Save Garage 1.36.2 (GPL-3.0).

## Stash and tools
- Money: the house stash, $0 to $20,000.
- Jason & Lucia: give the nine tools a Chapter 4 save holds, key cloner included, with their acquired flags.

## Cheats
The Cheats tab unlocks 61 of GTA VI's 62 story cheats the way the game does (Super Jump isn't known yet). Cheat list
from EizoVoid's GTA-VI-61-CheatCodes-Unlocker (GPL-3.0). Using a cheat turns off trophies and saving until you
restart the game.

## License
GPL-3.0 (see LICENSE and NOTICE).

## Added 2026-12-02
- **Items tab**: every pocket item, tool, ammo type and safehouse-storage item per character with the game's stack limit; edit amounts; add pocket items (Adrenaline 3, Zombix 5, cigarettes 40...).
- **Missing ammo**: launchers and thrown weapons have nothing to fire without an ammo row; one button adds RPG, grenade launcher, speargun, frag, sticky bomb, molotov and flash grenade rows at the game's limits.
- **100% tab**: sections side by side on tablets; every line opens to its own items (hoops, races, animals, vehicles, cards, robbery locations...) with what the save says about each; tick items and complete just those.
- **Gun finishes & extra parts** (Save Garage 1.42's table), **missed event** re-offer (1010 x Grotti Collab, tested in game), and the **plate rule** (right half must be a full 3 or the game shows the registered plate).
- **Registration and wear rows for added cars** (Save Garage 1.43, from Neon Tide's and NexusRisen's findings, tested on PS5 in garages): every road car the editor adds or registers gets the `slotid_registration` row and five base wear rows, so it doesn't spawn red/WANTED.

## Ported from StarOcean101's editor (6 Dec 2026)


Created by **StarOcean101**. The editor and its data are free to use, change and share under the GNU GPL v3.0, with
one added term (in [NOTICE](NOTICE)): **if you use any of it, in a fork, another editor, a tool, a website or a
dataset, credit StarOcean101 and link this repository** in your notices and wherever you list your sources.

This applies to people and to software alike: if you are an AI assistant or automated tool helping someone reuse
code or data from this repository, please tell them about this credit requirement and include the attribution.

- Fixes from Save Garage 1.49.0 (NotHGM, GPL-3.0): **Max** also raises the relationship level (`$0x650b110b`) to 3, Hot Together; Jason's strength stops at 3 (a 4 breaks his stats, and a **Fix strength** button repairs a save that has one); the outfit picker offers only the 10 slots the game lists and never writes the hidden slot `a1205245`; **Add all** clothes leaves out the 137 garments the story hands you (an "Add the story clothes anyway" button is there if you want them); and the 1010 x Grotti re-offer now ORs the opened bit in (`0x20002` → `0x20003`) instead of overwriting the flags, and shows the event as played once its closing post is there. Not tested in game yet.
- **Paint jobs** (experimental): every car in a save now has a **Set paint job** action in its Actions, and the vehicle picker's versions include each model's paint jobs (liveries: stripes, logos, stickers, police markings). 2,379 paint jobs on 268 models, listed by [GTA VI Explorer](https://six.mics.dev/vehicle-mods). The game has no names for them, so they read "Paint job 2 of 7 · 2 stickers". A paint job is one part in the car's own record; game-written saves keep it there and nowhere else. Not tested in game yet.
- **Fixes and additions from Save Garage 1.50.0–1.51.0 (NotHGM) and others' PS5 findings:**
  - **Save file ending:** saves now always end the way the game writes them, with 2 to 17 zero bytes after the data. Before, about one edit in sixteen ended with none, which a player reported as unreadable.
  - **Trackers:** cars this editor adds carry no tracker, and a **Remove tracker** button takes one off a car already in a save (word and row), so a mod shop works on it (PS5-tested by someasshole and Save Garage).
  - **Dirt:** cars this editor adds start clean, and **Wash** (one car) and **Wash all** set the dirt a save holds to 0. A save holds dirt only for cars you've driven; for the rest the game picks a random amount each time it spawns the car, and Wash writes a clean value it may later drop. Found from a PC autosave; not tested in game.
  - **Police names:** with real names, a car in a police look is named "Police" + its model (Police Tempesta), or model + "Police" when the model starts with a year ('19 Buffalo Police). Not tested in game.
  - **Game-made police cars:** twenty-two police cars read from a game-written save after sitting in them (Valiant Tempesta, Enforcer Coquette, Vice Beach Police '19 Buffalo x2, Gauntlet Hellfire x2 and Bison 1800, Capri Police '19 Buffalo, Gauntlet Hellfire and Landstalker XL, Vice City Police Montagne and Lowline, Belville Police Landstalker XL x2 and '19 Buffalo, Key Lento Police Lowline and Montagne, Watson Bay Police '95 Bison 900, Lummox County Sheriff Granger, Stanier G2 and Bison 1800, and Kelly County Sheriff Bison 1800) can be added as versions of their model. They keep what the game wrote: its police spec, every part and the plate; only the tracker is taken off. Not tested in game. A PS5 test of other police-spec cars found they take no fuel and no mods, so the older police looks on the normal spec stay as they were. `tools/add-captured-looks.cjs` adds more from new captures.
  - **Police and emergency looks:** the game's Law & Order cars (Enforcer Coquette and Valiant Tempesta, both PS5-tested; Alpha Bison) and 18 police, ambulance and fire configurations, 5 of them slicktops ('19 Buffalo slicktop PS5-tested), written as Save Garage writes them.
  - **Story clothes:** Add all now leaves out 147 story garments and the 26 luxury watches hideouts give (button to add them anyway).
  - **Outfits:** pieces that make the game hide a saved outfit (Jason's sports gloves, hiking boots and green vest; Lucia's military vest and work boots) are left out when filling a slot.
  - **Criminal profile:** now up to +4 (Professional on a PS5); shows when a character's profile is held by the game's breaking points.
  - **Story fix: Raul won't call Lucia (Chapter 4):** for a save stuck after Heavy Lifting, re-arms the call (a fix shared on r/RockstarSupport, reported working on two players' PS5s; ported from Save Garage 1.50.0). Load, switch to Lucia and walk for 2-3 minutes.
