#!/usr/bin/env node
/* savecheck-expect: writes the expectation file that the Kerosene save check reads (format "kerosene-expect 1").
   Usage: node tools/savecheck-expect.cjs --edited <save> [--base <save>] [--label TEXT] --out <file.txt> [--active]
     <save> is a decrypted JSAV, a zip or SARC holding one, an encrypted ASAV, or a slot folder holding the encrypted "0".
     --base is the save the edits started from (the edits are the difference). Without it every row is "base".
     --active also writes the output's file name into ACTIVE.txt next to it.
   Reads only: the only file written is --out (and ACTIVE.txt with --active). The format is described in savecheck-expect.md.

   Inventory layout (checked against src/engine.js): one ped record holds five row tables that share one parent list
   ($0xd558e4da): the main list ($0xfc8f2620, tag 1 in the item index), the owned-vehicle list ($0x6ebbccb1, tag 2),
   the weapons list ($0xc500ddf4, tag 3), the clothing list ($0x9098d12e, tag 4, garments and armour locker) and the
   character root ($0x1085013f, tag 5). Every table has the same six columns: GUID, parent index, item, slot, quantity, flags. */
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");

const REPO = path.resolve(__dirname, "..");
const G6 = require(path.join(REPO, "src", "engine.js"));
const HTML = fs.readFileSync(path.join(REPO, "GTA6-Save-Editor.html"), "utf8");
const blob = (id) => {
  const a = HTML.indexOf(`id="${id}">`); if (a < 0) return null;
  const s = HTML.indexOf(">", a) + 1, e = HTML.indexOf("</script>", s);
  return JSON.parse(HTML.slice(s, e));
};
// Same data feed as the editor's page (the order matches tools' g6load.cjs).
G6.setNames(blob("names")); G6.setCars(blob("cars")); G6.setTemplates(blob("cartpl")); G6.setCheats(blob("cheatdata")); G6.setBuilds(blob("builddata"));
G6.setWeapons(blob("weapondata")); G6.setWardrobe(blob("wardrobedata")); G6.setVehicleMods(blob("vmoddata")); G6.setItemData(blob("itemdata"));
G6.setGunVariants(blob("gvardata"));
for (const [id, f] of [["storygarments", "setStoryGarments"], ["paintjobs", "setPaintJobs"], ["policevariants", "setPoliceVariants"]]) { const d = blob(id); if (d && G6[f]) G6[f](d); }
G6.setCompendium(blob("compdata")); G6.setHashLabels(blob("hashlabels")); if (G6.setVehicleNames && blob("vnames")) G6.setVehicleNames(blob("vnames"));

const K = G6.K, MONEY = G6.MONEY, ACCOUNTS = G6.ACCOUNTS, PED = K.PED_BLOCK;
const J = (s) => G6.joaat(s) >>> 0;
const hx = (n) => (Number(n) >>> 0).toString(16).padStart(8, "0");          // 8 lower-case hex digits, no prefix
const hx0 = (n) => "0x" + hx(n);                                             // the editor's "$0x" key form
const clean = (s) => String(s).replace(/[\t\r\n]+/g, " ");
const COLS = [K.ID, K.CAT, K.ITEM, K.OWNER, K.QTY, K.FLAGS];
// [tag, key in the ped record, table name]
const TABLES = [[1, K.INV, "main"], [2, "$0x6ebbccb1", "owned"], [3, "$0xc500ddf4", "weapons"], [4, "$0x9098d12e", "clothing"], [5, "$0x1085013f", "root"]];
const TABLE_KEYS = TABLES.map((t) => t[1]);

// Item and slot hashes. Each one is a joaat of the editor's own names (engine.js), except where the engine gives the number.
const ITEM = {
  checking: J("bank_checking"), savings: J("bank_savings"), pending: 0x72151ac3, wallet: 0xed7f9a66, walletHolder: 0x7b78a969,
  character: J("character"), spPlayer: J("sp_player"), weaponContainer: J("weapon_container"), wardrobe: J("wardrobe"),
  propertyList: 0xbad2e902, propertyStorage: J("property_storage"), propertyImpound: J("property_storage_impound"),
  regItem: 0x1b0f3a0e, stack: 0xdb44180c, bigBoxes: [0xa61b8949, 0x6ab81283, 0x88e64edf],
};
const SLOT = { currency: J("slotid_currency"), ammo: J("slotid_ammo"), property: J("slotid_property"), parking: 0x48c26615,
  reg: 0x7c8b37cc, stack: 0x33aff5cf, wear: [0x7521f812, 0xf976a238, 0xd43ad209, 0x9b13bceb, 0x7e417c7c] };
const MONEY_ITEMS = new Set([MONEY.CASH, ITEM.checking, ITEM.savings, ITEM.pending, ITEM.wallet, ITEM.walletHolder, ITEM.stack, ...ITEM.bigBoxes,
  ...ACCOUNTS.checking.boxes.map((b) => b[0] >>> 0), ...ACCOUNTS.savings.boxes.map((b) => b[0] >>> 0)]);
const MONEY_SLOTS = new Set([MONEY.BOX_SLOT, MONEY.WALLET_SLOT, SLOT.currency, SLOT.stack]);
const PROPERTY_ITEMS = new Set([ITEM.propertyList, ITEM.propertyStorage, ITEM.propertyImpound]);
const ARMOUR_SLOTS = new Set([J("slotid_locker_armor")]);
for (let n = 0; n <= 40; n++) { ARMOUR_SLOTS.add(J(`slotid_locker_armor_${String(n).padStart(2, "0")}`)); ARMOUR_SLOTS.add(J(`slotid_locker_armor_${n}`)); }
const CATEGORIES = ["money", "weapon", "ammo", "attachment", "garment", "armour", "vehicle", "property", "character", "other"];
const WHO_RECORD = { lucia: 0, jason: 1 }; // as invRaw's WHO_INV

// ---------- opening saves ----------
async function decryptAsav(bytes) {
  const kbPath = path.join(process.env.LOCALAPPDATA || "", "gta6-ps5-to-victory", "gta6_save_tool.py");
  const kb = fs.readFileSync(kbPath);
  if (crypto.createHash("sha256").update(kb).digest("hex") !== G6.SAVE_TOOL.sha256) throw new Error("the save key file does not match the checksum the editor expects");
  return new Uint8Array(await G6.openAsav(G6.saveKeys(kb.toString("utf8")), bytes));
}
async function openSave(p) {
  const bytes = new Uint8Array(fs.readFileSync(fs.statSync(p).isDirectory() ? path.join(p, "0") : p));
  const m = String.fromCharCode(...bytes.subarray(0, 4));
  if (m === "JSAV") return new G6.Jsav(bytes);
  if (m === "ASAV") return new G6.Jsav(await decryptAsav(bytes));
  if (m.startsWith("PK")) {
    const jsavs = (await G6.readZip(bytes)).filter((e) => String.fromCharCode(...e.data.subarray(0, 4)) === "JSAV");
    if (jsavs.length !== 1) throw new Error(`${p}: the zip holds ${jsavs.length} JSAV entries, expected one`);
    return new G6.Jsav(jsavs[0].data);
  }
  const at = Buffer.from(bytes).indexOf("JSAV");   // decrypted SARC: the JSAV starts at its own magic
  if (at < 0) throw new Error(`${p}: not a JSAV, ASAV, zip or SARC save`);
  return new G6.Jsav(bytes.subarray(at));
}

// ---------- reading one ped record: every row of every table, with its parent ----------
function readRecord(js, rec) {
  const k = js.codeIndex(PED), ped = js.block(PED)[K.PEDS][rec];
  const P = ["CodeSaveBlocks", k, K.WRAP, `$${hx0(PED)}`, K.PEDS, rec];
  // A column is a bare array, an object with $data, or (when the list is empty) an object with no $data at all.
  const colTokens = (path_, v) => (Array.isArray(v) ? js.tokens(path_) : v && v.$data !== undefined ? js.tokens(path_.concat("$data")) : []);
  const parents = ped[MONEY.PARENTS] ? colTokens(P.concat(MONEY.PARENTS), ped[MONEY.PARENTS]) : [];
  const nodes = [];
  for (const [tag, key, tname] of TABLES) {
    const T = ped[key]; if (!T) continue;
    if (!COLS.every((c) => c in T)) throw new Error(`record ${rec}: the ${tname} table has an unexpected layout`);
    const col = {};
    for (const c of COLS) col[c] = colTokens(P.concat(key, c), T[c]);
    const n = col[K.ID].length;
    if (COLS.some((c) => col[c].length !== n)) throw new Error(`record ${rec}: the ${tname} table's columns disagree in length`);
    for (let r = 0; r < n; r++) nodes.push({ rec, tag, tname, row: r, guid: col[K.ID][r], catIdx: Number(col[K.CAT][r]),
      item: Number(col[K.ITEM][r]) >>> 0, slot: Number(col[K.OWNER][r]) >>> 0, qty: Number(col[K.QTY][r]), worn: col[K.FLAGS][r] === "true" });
  }
  const byGuid = new Map();
  nodes.forEach((n, i) => { n.i = i; if (!byGuid.has(n.guid)) byGuid.set(n.guid, i); });
  nodes.forEach((n) => { const pg = parents[n.catIdx]; n.parentGuid = pg; n.parent = pg !== undefined && byGuid.has(pg) ? byGuid.get(pg) : -1; });
  // A row can name itself, or a loop of rows, as its parent. Cut each loop where it is first entered: that row becomes a top row.
  for (const n of nodes) {
    const seen = new Set(); let t = n.i;
    while (t >= 0 && !seen.has(t)) { seen.add(t); t = nodes[t].parent; }
    if (t >= 0) nodes[t].parent = -1;
  }
  nodes.forEach((n) => { let d = 0, t = n.i; while (nodes[t].parent >= 0 && d <= nodes.length) { t = nodes[t].parent; d++; } if (d > nodes.length) throw new Error(`record ${rec}: parent links loop`); n.depth = d; n.top = t; });
  nodes.forEach((n) => { n.key = hx(n.item) + ":" + hx(n.slot); n.path = pathOf(nodes, n.i); });
  categorize(nodes);
  return nodes;
}
function pathOf(nodes, i) {
  const steps = []; let t = i;
  while (t >= 0 && steps.length < 1000) { steps.push(hx(nodes[t].item) + ":" + hx(nodes[t].slot)); t = nodes[t].parent; }
  return steps.reverse().join("/");
}

// ---------- categories: direct rules first, then the parent's category ----------
function categorize(nodes) {
  const memo = new Array(nodes.length);
  const cat = (i, guard = 0) => {
    if (memo[i] !== undefined) return memo[i];
    if (guard > 200) return "other";
    const n = nodes[i], p = n.parent >= 0 ? nodes[n.parent] : null;
    let c;
    if (MONEY_ITEMS.has(n.item) || MONEY_SLOTS.has(n.slot)) c = "money";
    else if (n.tag === 2 || n.item === ITEM.regItem || n.slot === SLOT.reg || SLOT.wear.includes(n.slot)) c = "vehicle";
    else if (n.slot === SLOT.property || n.slot === SLOT.parking || PROPERTY_ITEMS.has(n.item)) c = "property";
    else if (ARMOUR_SLOTS.has(n.slot)) c = "armour";
    else if (n.slot === SLOT.ammo) c = "ammo";
    else if (n.item === ITEM.weaponContainer || (p && p.item === ITEM.weaponContainer)) c = "weapon";
    else if (p && cat(n.parent, guard + 1) === "weapon") c = "attachment";
    else if (n.tag === 4 || n.item === ITEM.wardrobe || (p && p.item === ITEM.wardrobe)) c = "garment";
    else if (n.item === ITEM.character || n.item === ITEM.spPlayer) c = "character";
    else if (p) c = cat(n.parent, guard + 1);
    else c = "other";
    return (memo[i] = c);
  };
  nodes.forEach((n, i) => { n.category = cat(i); });
}

// ---------- values the editor computes exactly ----------
function valueLines(js, unchecked) {
  const out = [];
  // The menu reads relationship levels 0 to 3 (the native's range). A stored 4 (the editor's maximum) is not a value it can match.
  const rel = js.codeIndex(0x22a87829) >= 0 ? G6.relationshipLevel(js) : null;
  if (typeof rel === "number" && rel >= 0 && rel <= 3) out.push(["relationship_level", String(rel), "-", "block 22a87829, key 650b110b"]);
  else if (typeof rel === "number") unchecked.push([`relationship level ${rel}`, "the menu reads relationship levels 0 to 3 only"]);
  const L = G6.location(js);
  if (L) out.push(["position", `${L.x.toFixed(3)} ${L.y.toFixed(3)} ${L.z.toFixed(3)}`, "5", `player ${L.character}; the editor's Location (block e528fe31)`]);
  let chk = null, sav = null; const wallet = {};
  for (let r = 0; r < Math.min(2, js.block(PED)[K.PEDS].length); r++) {
    try { const m = G6.money(js, r);
      if (m.accounts.checking) chk = (chk || 0) + m.accounts.checking.total;
      if (m.accounts.savings) sav = (sav || 0) + m.accounts.savings.total;
      wallet[r] = m.wallet ? m.wallet.amount : null;
    } catch (e) { /* a record the money reader can't read contributes nothing */ }
  }
  if (chk !== null) out.push(["buckme_total", String(chk), "-", "checking account total, summed over the records that have one"]);
  if (sav !== null) out.push(["savings_total", String(sav), "-", "savings account total, summed over the records that have one"]);
  if (L && WHO_RECORD[L.character] !== undefined && wallet[WHO_RECORD[L.character]] != null)
    out.push(["wallet_cash", String(wallet[WHO_RECORD[L.character]]), "-", `${L.character}'s wallet (the character being played)`]);
  return out;
}

// ---------- what changed outside the rows ----------
const BLOCK_NOTES = {
  0x7e56d644: ["vehicle records", "the menu cannot read vehicle files (plates, names, dirt, trackers, car bytes)"],
  0x6ac593ca: ["map fog", "the menu does not read map fog"],
  0x940e954d: ["discovered places", "the menu does not read discovered places"],
  0x0635cbd9: ["stats tables", "the menu does not read stats"],
  0x9653b39d: ["looks and outfits", "the menu does not read looks or outfits"],
  0x22a87829: ["story values block", "only relationship_level is read from this block"],
  0xe528fe31: ["player state block", "only the position is read from this block; health and other fields are not"],
  0x6296c122: ["bank ledger block", "the menu does not read the BuckMe ledger"],
};
// Bytes of one save entry (a code block, or a script block by its entry index; -1 means absent). Raw bytes keep 64-bit
// integers exact, which parsed JSON does not (it rounds them above 2^53).
const entryBytes = (J, k) => { if (k < 0) return null; const [, , , off, ln] = J.entries[k]; return Buffer.from(J.buf.subarray(off, off + ln)); };
const rawAt = (J, path) => { try { return Buffer.from(J.text(path)); } catch (e) { return null; } };
const bytesEqual = (a, b) => (a === null || b === null ? a === b : a.equals(b));
// readLimit: the ped records the menu reads rows for (2 by default, all with --all-records). Later records get one line if they differ.
function diffAreas(A, B, readLimit) {
  const out = [], seen = new Set();
  const add = (what, why) => { if (!seen.has(what)) { seen.add(what); out.push([what, why]); } };
  const pedPath = (J, ...p) => ["CodeSaveBlocks", J.codeIndex(PED), K.WRAP, `$${hx0(PED)}`, ...p];
  const sameAt = (...p) => bytesEqual(rawAt(A, pedPath(A, ...p)), rawAt(B, pedPath(B, ...p)));
  const hashes = new Set();
  for (let k = 0; k < A.ncode; k++) hashes.add(A.entries[k][0]);
  for (let k = 0; k < B.ncode; k++) hashes.add(B.entries[k][0]);
  for (const h of hashes) {
    if (h === PED) continue;
    if (!bytesEqual(entryBytes(A, A.codeIndex(h)), entryBytes(B, B.codeIndex(h)))) {
      const [what, why] = BLOCK_NOTES[h] || [`code block 0x${hx(h)}`, "the menu does not read this block"]; add(what, why);
    }
  }
  // The inventory block's own fields besides the record list.
  const pa = A.block(PED), pb = B.block(PED);
  const topDiff = [...new Set([...Object.keys(pa), ...Object.keys(pb)])].filter((k) => k !== K.PEDS && !sameAt(k));
  if (topDiff.length) add(`inventory block fields ${topDiff.join(" ")}`, "fields of the inventory block the menu does not read");
  const ra = pa[K.PEDS] || [], rb = pb[K.PEDS] || [];
  const EXCLUDE = new Set([...TABLE_KEYS, MONEY.ITEMS, MONEY.PARENTS]);
  const ROWS = [...TABLE_KEYS, MONEY.PARENTS, MONEY.ITEMS];
  for (let r = 0; r < Math.max(ra.length, rb.length); r++) {
    const a = ra[r] || {}, b = rb[r] || {};
    const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !EXCLUDE.has(k) && !sameAt(K.PEDS, r, k));
    if (fields.length) add(`character record ${r} fields ${fields.join(" ")}`, "fields of the character record the menu does not read");
    if (r >= readLimit) {
      if (ROWS.some((k) => !sameAt(K.PEDS, r, k))) add(`record ${r} inventory rows`, "not read unless the generator runs with --all-records");
      continue;
    }
    for (const [, key, tname] of TABLES) {
      const ta = a[key] || {}, tb = b[key] || {};
      const detail = [...new Set([...Object.keys(ta), ...Object.keys(tb)])].filter((c) => !COLS.includes(c) && !sameAt(K.PEDS, r, key, c));
      if (detail.length) add(`record ${r} ${tname} list detail columns`, tname === "owned"
        ? "plates, spots, repair and similar fields of the phone's vehicle list are not read (the rows are)"
        : `the menu reads only the GUID, parent, item, slot, quantity and flags of ${tname} rows`);
    }
  }
  const scriptCount = (J) => Math.min((J.doc().ScriptSaveBlocks || []).length, J.nscript);
  const sc = Math.max(scriptCount(A), scriptCount(B));
  for (let i = 0; i < sc; i++) {
    const ka = i < scriptCount(A) ? A.ncode + i : -1, kb = i < scriptCount(B) ? B.ncode + i : -1;
    if (!bytesEqual(entryBytes(A, ka), entryBytes(B, kb)))
      add(`script save block ${i}`, "script data the menu does not read (may hold pending payments, spawn point or story flags)");
  }
  return out;
}

// ---------- anchors: an item and slot unique in the record, close to its top ----------
function chooseAnchor(nodes, allCount) {
  const cnt = new Map(); for (const n of nodes) cnt.set(n.key, (cnt.get(n.key) || 0) + 1);
  // An edited row comes last: the game may drop or revert an edit on load, and then the anchor would not be found.
  const rank = (n) => [n.kind === "edit" ? 1 : 0, (allCount.get(n.key) || 0) > 1 ? 1 : 0, n.depth === 1 ? 0 : n.depth === 0 ? 1 : n.depth, n.i];
  const less = (a, b) => { for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k]; return false; };
  let best = null, warn = null;
  for (const n of nodes) { if (cnt.get(n.key) !== 1) continue; if (!best || less(rank(n), rank(best))) best = n; }
  if (!best) { warn = "no item and slot is unique in this record; anchor is the shallowest row (the check may not find it)";
    best = nodes.reduce((a, b) => (less(rank(b), rank(a)) ? b : a)); }
  return { node: best, warn, unique: cnt.get(best.key) === 1 };
}

// ---------- main ----------
function parseArgs(argv) {
  const o = { active: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--active") { o.active = true; continue; }
    if (!a.startsWith("--")) throw new Error(`unexpected argument ${a}`);
    const v = argv[++i];
    if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
    o[a.slice(2)] = v;
  }
  return o;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!o.edited || !o.out) throw new Error("usage: node tools/savecheck-expect.cjs --edited <save> [--base <save>] [--label TEXT] --out <file.txt> [--active]");
  const E = await openSave(o.edited), B = o.base ? await openSave(o.base) : null;
  for (const [label, J] of [["edited", E], ["base", B]]) if (J && J.codeIndex(PED) < 0) throw new Error(`the ${label} save has no inventory block (0x${hx(PED)}); nothing to write`);
  // Default: the two protagonist records, the only inventories the live game exposes. --all-records adds the other ped records.
  const recCount = o["all-records"] ? E.block(PED)[K.PEDS].length : Math.min(2, E.block(PED)[K.PEDS].length);
  const warnings = [];

  const editedRecs = new Map(), baseRecs = new Map(), editedOk = new Set();
  for (let r = 0; r < recCount; r++) {
    try { const n = readRecord(E, r); editedOk.add(r); if (n.length) editedRecs.set(r, n); } catch (e) { warnings.push(`record ${r} (edited) skipped: ${e.message}`); }
  }
  const baseCount = o["all-records"] ? B && B.block(PED)[K.PEDS].length : Math.min(2, B ? B.block(PED)[K.PEDS].length : 0);
  if (B) for (let r = 0; r < baseCount; r++) {
    try { const n = readRecord(B, r); if (n.length) baseRecs.set(r, n); } catch (e) { warnings.push(`record ${r} (base) skipped: ${e.message}`); }
  }

  // Edits: matched by GUID across the whole save. New, or qty / worn / item / path changed.
  // GUIDs are matched within a record, as the menu matches rows.
  const baseByGuid = new Map();
  for (const [r, nodes] of baseRecs) for (const n of nodes) if (!baseByGuid.has(r + ":" + n.guid)) baseByGuid.set(r + ":" + n.guid, n);
  for (const [r, nodes] of editedRecs) for (const n of nodes) {
    const b = B ? baseByGuid.get(r + ":" + n.guid) : null;
    n.kind = !B ? "base" : !b ? "edit" : (b.qty !== n.qty || b.worn !== n.worn || b.item !== n.item || b.path !== n.path) ? "edit" : "base";
  }
  // Gone: base rows whose GUID the edited record no longer has. A moved row keeps its GUID, so it is an edit, not gone. Identical
  // rows (same path and qty) are told apart by the menu, which takes one live row per gone line. A record that could not be
  // read gives none, since its rows are unknown.
  const gone = [];
  if (B) for (const [r, nodes] of baseRecs) {
    if (!editedOk.has(r)) continue;
    const present = new Set((editedRecs.get(r) || []).map((n) => n.guid));
    for (const n of nodes) if (!present.has(n.guid)) gone.push({ rec: r, category: n.category, path: n.path, qty: n.qty });
  }

  // Anchors: an item and slot that appear once in the save if possible.
  const allCount = new Map();
  for (const nodes of editedRecs.values()) for (const n of nodes) allCount.set(n.key, (allCount.get(n.key) || 0) + 1);
  const anchors = new Map();
  for (const [r, nodes] of editedRecs) { const a = chooseAnchor(nodes, allCount); anchors.set(r, a); if (a.warn) warnings.push(`record ${r}: ${a.warn}`); }

  const unchecked = [];
  const values = valueLines(E, unchecked);
  const uncheck = B ? diffAreas(B, E, o["all-records"] ? Infinity : 2) : [];
  uncheck.push(...unchecked);

  // Write the file.
  const L = [];
  L.push("kerosene-expect\t1");
  L.push(`label\t${clean(o.label || path.basename(o.edited))}`);
  L.push(`source\t${clean(path.resolve(o.edited))}`);
  L.push(`base\t${o.base ? clean(path.resolve(o.base)) : "-"}`);
  L.push(`created\t${new Date().toISOString()}`);
  for (const [r, nodes] of editedRecs) {
    const a = anchors.get(r).node;
    L.push(`record\t${r}\t${hx(a.item)}\t${hx(a.slot)}\t${nodes.length}`);
    for (const n of nodes) L.push(`row\t${r}\t${n.kind}\t${n.category}\t${n.path}\t${n.qty}\t${n.worn ? 1 : 0}`);
  }
  for (const g of gone) L.push(`gone\t${g.rec}\t${g.category}\t${g.path}\t${g.qty}`);
  for (const [name, exp, tol, note] of values) L.push(`value\t${name}\t${clean(exp)}\t${tol}\t${clean(note)}`);
  for (const [what, why] of uncheck) L.push(`uncheckable\t${clean(what)}\t${clean(why)}`);
  fs.mkdirSync(path.dirname(path.resolve(o.out)), { recursive: true });
  fs.writeFileSync(path.resolve(o.out), L.join("\n") + "\n");
  if (o.active) fs.writeFileSync(path.join(path.dirname(path.resolve(o.out)), "ACTIVE.txt"), path.basename(o.out) + "\n");

  // Summary.
  const tally = (f) => { const t = Object.fromEntries(CATEGORIES.map((c) => [c, 0])); for (const nodes of editedRecs.values()) for (const n of nodes) if (f(n)) t[n.category]++; return t; };
  const rows = [...editedRecs.values()].reduce((s, a) => s + a.length, 0);
  const editsBy = tally((n) => n.kind === "edit"), baseBy = tally((n) => n.kind === "base");
  const goneBy = Object.fromEntries(CATEGORIES.map((c) => [c, 0])); for (const g of gone) goneBy[g.category]++;
  const nEdit = Object.values(editsBy).reduce((a, b) => a + b, 0);
  console.log(`savecheck-expect: ${path.resolve(o.out)}`);
  console.log(`records: ${editedRecs.size} (${[...editedRecs].map(([r, n]) => `${r}:${n.length}`).join(" ")})`);
  console.log(`rows: ${rows} (edit ${nEdit}, base ${rows - nEdit})`);
  console.log(`edits by category: ${CATEGORIES.map((c) => `${c} ${editsBy[c]}`).join(", ")}`);
  console.log(`base rows by category: ${CATEGORIES.map((c) => `${c} ${baseBy[c]}`).join(", ")}`);
  console.log(`gone: ${gone.length}${gone.length ? ` (${CATEGORIES.filter((c) => goneBy[c]).map((c) => `${c} ${goneBy[c]}`).join(", ")})` : ""}`);
  console.log(`anchors: ${[...anchors].map(([r, a]) => `${r}=${hx(a.node.item)}:${hx(a.node.slot)} depth ${a.node.depth}${a.unique ? "" : " (not unique)"}`).join("; ")}`);
  console.log(`values: ${values.map(([n, e]) => `${n}=${e}`).join("; ") || "none"}`);
  console.log(`uncheckable: ${uncheck.length}${uncheck.length ? ` (${uncheck.map((u) => u[0]).join("; ")})` : ""}`);
  for (const w of warnings) console.log(`warning: ${w}`);
}

main().catch((e) => { console.error(`savecheck-expect: ${e.message}`); process.exit(1); });
