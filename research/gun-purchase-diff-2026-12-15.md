# What buying a gun at the gun store writes to a PC save (15 Dec 2026)

Three game-written PC saves (Vodka 0.7.5, slots SARC0005 16:43:02, SARC0006 16:43:40, SARC0007 16:45:14). The only thing
done between them was buying guns as Jason at the in-game gun store: 4 handguns (+ the Hawk & Little .38 he already
carried) between 5 and 6, 28 more guns between 6 and 7. Diff scripts: `gundiff.cjs` (inventory rows), `statdiff.cjs`
(stats, named through the stats block's own lookup tables), `blockpeek.cjs` (other blocks), `gunrows.cjs` (one gun's
rows, unlock state and history entry), kept with the run in the session scratchpad.

## 1. Inventory rows (Jason's record, rec 1)

Per gun bought:

- weapons table (`$0xc500ddf4`): one row `[guid, parent 1, weaponspec_<gun>, slotid_owned_weapons_0 (7a78c04d), qty 1,
  false, 0, 0xFFFFFFFF, 0, 0, 0xC0000003 (Jason's inventory), true, true, false]`, under `weapon_container` /
  `slotid_weapon_container`.
- main table: `weaponkit_<gun>_001` in `slotid_weaponkit_<gun>` under the weapon (qty 1; worn for the new guns), then each
  default part `weaponmod_<gun>_<slot>_regular_01` in its `slotid_weaponmod_<gun>_<slot>`, worn.

This is exactly the layout and the column values the editor's `addGuns` already writes (engine.js).

## 2. Stats (stats block 0x0635cbd9, owner story000)

| Stat (base / qualifier) | Type | Change |
|---|---|---|
| `ownednow` / weaponspec_<gun> | bool | false -> true |
| `numownedpurchased` / weaponspec_<gun> | u8 | +1 (0 -> 1; a gun bought again went 1 -> 2) |
| `purchased` / weaponslot_shortarm or weaponslot_longarm | u8 | + number bought in that class (5 -> 10 -> 13; longarm 5 -> 32) |
| `spendweapons` / weaponspec_<gun> | int64 | the price paid ($600 to $6,450 here) |
| `spendweaponmods`, `nummods` / weaponspec_<gun> | int64, u32 | when parts were bought too |
| `lifetimemoneyspent` / weapons, weaponsmods; two unnamed counters / weaponsshop | int64, u32 | totals |

The Hawk & Little .38 Jason already carried before the first purchase had `ownednow` false; buying it set it true. Lucia's
record already held the Klose K17, .50 pistol and Combat MG in the first save (rows the editor wrote earlier), and
`ownednow` was still false for those: the editor's rows alone don't make the game count a gun as owned.

## 3. Store unlock lists (blocks 0x6df5d2cf and 0x7f587594, UnlockItemHashArray / PackedDataArray)

The first purchase added 13 entries (state 15): the next tier of the store (Combat MG, compact SMG short, compact grenade
launcher, heavy sniper, .50 pistol, assault SMG and their kits / ammo). After the second purchase the guns bought were at
state 14: buying clears bit 0 (the "new" mark). Guns owned from the start sit at 14.

## 4. Weapon history (`$0x62edb0ef` per record)

Every gun bought is listed (the editor's `addGuns` already adds it).

## What is not known yet

- What `ownednow` / `numownedpurchased` change in game (kept after death or arrest, shown as owned at the store, given
  back after a mission strips the loadout...). Needs a test: a gun added by the editor with and without these stats.
- How the game sets these stats itself (store code, not in the decoded story script module 08d17348). The game has
  `STAT_ID_SET_BOOL` / `STAT_ID_SET_INT` natives; how a stat id is built from base, qualifier and owner isn't found yet.

## 5. The gun store's own transaction (recording trace_20261215_174124, purchase of 5875b5dc)

Recorded with Afterburner's recorder copying the memory behind each pointer argument. Sequence (store script, all from
the shared module 08d17348, purchase function at 0x63af7e):

1. `_0x516AB3462C14431D(inv, pathset, currency_cash, buf)` x2 and `_0x816B3FF0E9A2B799(inv, buf, 1)` -> 0x4E20: wallet checks.
2. `_0x3804B0766C7C3C45(inv, 96f2de61 (wallet pathset), 3CF 7c407083 (975 x currency_cash), element)` x2: the payment.
3. `_0x1CBF7518D855D957(inv, 1, out)`: a new GUID (`80000000 00000000 26744e1b e143051f`).
4. `_0xDB7F6CAE1493F80E(inv | flags, element)` x4: adds the elements to the transaction.
5. `_0x63DA4F4BDF9233AA(inv, 05a6c39d "purchased", -1)`: the transaction's reason.
6. `_0x3478D513180FEE2F(0, element)` with the gun element:
   `05a6c39d (purchased) | 95ee6bbb | c3203b87 | 5875b5dc (the gun) | GUID 80000000 00000000 26744e1b e143051f |
   7a78c04d (slotid_owned_weapons_0) | count 1 | c96fec6b | ffffffff`
7. `_0xDBEAF62AAB3C57DD(0, tx)` submit, `_0x3F096D50335764C0(0)`, `_0x0F6ED769F4BE5742(0)` -> transaction id (0x1E0000),
   then `_0x370F26D5ED02CF31(inv, id)` / `_0xCF585BE8C3E5AD49(inv, id, out)` polled until done.

The elements are script-engine objects: each starts with a header pointer (one into the game image, RVA 0xABC4750 under
Vodka 0.7.5 / build 1.0.2.1, others into the script heap), so replaying them from native code means building those
objects. VI_GIVE_ITEM_TO_PED_ASYNC (the menu's give) always produces an unowned carried copy (slot 2ae8f328, no owner),
whatever slot or reason it is given, and whether or not the gun is unlocked (17:26 and 17:33 saves).
