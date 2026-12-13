# savecheck-expect

Writes the expectation file that the Kerosene save check reads. Given an edited save (and, optionally, the save the edits started from), it lists every inventory row of the two protagonist records, marks which rows the editor added or changed, and records the values and areas the menu can or cannot check. It only reads the saves. The one file it writes is the `--out` file (plus `ACTIVE.txt` with `--active`).

## Usage

    node tools/savecheck-expect.cjs --edited <save> [--base <save>] [--label TEXT] --out <file.txt> [--active] [--all-records]

- `<save>` can be a decrypted `.jsav`, a zip or SARC holding one, an encrypted ASAV file, or a slot folder holding the encrypted `0` file. Encrypted inputs use the same key file and check as `make_pending.cjs` (`%LOCALAPPDATA%\gta6-ps5-to-victory\gta6_save_tool.py`, checked by sha256).
- Without `--base` every row is `base`.
- `--active` also writes the output file's name into `ACTIVE.txt` beside it.
- `--all-records` adds the other ped records (2 to 20). By default only the two protagonist records are written, because the live game exposes only those two inventories and the other records hold four-row character stubs that the menu could never match.

## Format (kerosene-expect 1)

UTF-8, LF line ends, one record per line, fields separated by a single TAB. `#` lines are comments.

| Line | Fields |
|---|---|
| `kerosene-expect` | `1` |
| `label` | free text |
| `source` | path of the edited save |
| `base` | path of the base save, or `-` |
| `created` | ISO-8601 UTC |
| `record` | `R anchorItem anchorSlot rowCount`. The anchor is an item and slot that appear once in the record (8 lower-case hex digits each). |
| `row` | `R kind category path qty worn`. `kind` is `edit` or `base`. `path` is `ITEM:SLOT` steps from the top row down, joined by `/`. |
| `gone` | `R category path qty`. A base row missing from the edited save. |
| `value` | `name expected tolerance note`. Names written: `relationship_level`, `position` (`X Y Z`, tolerance 5 m), `buckme_total`, `savings_total`, `wallet_cash`. |
| `uncheckable` | `what why`. One line per changed area outside the rows. |

A row is `edit` when it is new, or its quantity, worn flag, item, or path changed. The item and path tests go beyond the spec's quantity and worn tests: the armour locker edit changes the item in place (same GUID), so a quantity-only test would call it `base` and the menu would look for the old path.

## What counts as a row

Each protagonist record has five tables that share one parent list (`$0xd558e4da`), with the same six columns: GUID, parent index, item, slot, quantity, flags.

| Table | Key | What it holds |
|---|---|---|
| main | `$0xfc8f2620` | items, vehicle parts, money, property, wardrobe container |
| owned | `$0x6ebbccb1` | the phone's owned-vehicle list |
| weapons | `$0xc500ddf4` | guns and their kits and mods, thrown-weapon ammo |
| clothing | `$0x9098d12e` | garments and the armour locker |
| root | `$0x1085013f` | the character root (`character`) |

The rows of all five form one tree per record, so the paths cross tables.

## Categories

Checked in this order; a row with no direct match takes its parent's category.

| Category | Rule (item and slot hashes; the engine's own names) |
|---|---|
| money | `currency_cash`, `bank_checking`, `bank_savings`, pending account `0x72151ac3`, wallet container `0xed7f9a66` / `0x7b78a969`, the money boxes; slot `slotid_currency`, the cash-box and wallet slots |
| vehicle | any row of the owned list; registration item `0x1b0f3a0e` / slot `0x7c8b37cc`; wear slots (bodywork, engine, interior, wheels, tires) |
| property | slot `slotid_property` or the parking slot `0x48c26615`; `property_storage`, `property_storage_impound`, the property list `0xbad2e902` |
| armour | slots `slotid_locker_armor_NN` (the engine's clothing-table locker rows) |
| ammo | slot `slotid_ammo` |
| weapon | a child of `weapon_container` (`7a2bba25`) |
| attachment | a child of a weapon |
| garment | clothing-table rows; `wardrobe` (`350bcc77`) and its children |
| character | `character` (`4f31c2d3`), `sp_player` |
| other | nothing matched |

## Values

- `relationship_level`: `relationshipLevel()` (block `22a87829`, key `650b110b`).
- `position`: `location()` (the editor's Location, block `e528fe31`), three decimals.
- `buckme_total`, `savings_total`: the money reader's account totals, summed over the two records that have one.
- `wallet_cash`: the wallet of the character being played (the one `location()` names).

A value is written only when the editor computes it. Nothing is written for a missing account.

## Uncheckable areas (with `--base`)

The base and edited saves are compared block by block, outside the rows. Each changed block gets one line. Known blocks are named (vehicle records, map fog, discovered places, stats, looks, story values, player state, bank ledger). Within a character record, changed fields the menu does not read, and changed detail columns of the owned, weapons and clothing lists (the menu reads only GUID, parent, item, slot, quantity and flags) each get a line. Script blocks that changed each get a line.

## Output check

`--base` on `pending_2219.jsav` against the 22:19 original gives 4,815 rows (3,364 edit, 1,451 base) and one gone row (a tracker removed by `make_pending`). Each anchor appears once in its record, and every path starts at a top row.
