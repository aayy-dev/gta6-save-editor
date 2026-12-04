#!/usr/bin/env node
/* Test harness: loads every decrypted save set under ps5-test-saves through src/engine.js and writes one
   comparable summary per JSAV slot. Read-only on the inputs.
   Usage: node tests/harness.cjs [savesDir] [--out tests/out] [--only substring]
   Output: <out>/summary.json (all inputs), <out>/summary.md (table), one <out>/inputs/<name>.json per input. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const G6 = require("../src/engine.js");

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SAVES = path.resolve(args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--"))) || path.join(ROOT, "..", "ps5-test-saves"));
const OUT = path.resolve(flag("--out", path.join(ROOT, "tests", "out")));
const ONLY = flag("--only", "");

const K = G6.K;
const STAT_KEYS = ["$0x085ee24c", "$0x0d49085d", "$0x77096582", "$0x456ae73c", "$0xa17a2c2b", "$0x40ee3695", "$0x97232209"];
const CASH_ITEM = G6.MONEY && G6.MONEY.CASH;

function loadData() {
  const d = (f) => { const p = path.join(ROOT, "data", f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null; };
  const names = d("names.json"); if (names) G6.setNames(names);
  const cars = d("cars.json"); if (cars && G6.setCars) G6.setCars(cars);
}

const sha = (u8) => crypto.createHash("sha256").update(u8).digest("hex");

/* ---------- input discovery ---------- */
function discover(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        const kids = fs.readdirSync(p);
        if (kids.some((k) => k.startsWith("sdimg_"))) out.push({ kind: "folder", path: p });
        else walk(p);
      } else if (/\.zip$/i.test(e.name)) out.push({ kind: "zip", path: p });
    }
  };
  walk(dir);
  return out.filter((x) => !ONLY || x.path.includes(ONLY)).sort((a, b) => a.path.localeCompare(b.path));
}

async function readInput(inp) {
  if (inp.kind === "zip") return G6.readZip(new Uint8Array(fs.readFileSync(inp.path)));
  const entries = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p, r); else entries.push({ name: r, data: new Uint8Array(fs.readFileSync(p)) });
    }
  };
  walk(inp.path, "");
  return entries;
}

/* ---------- per-slot summary ---------- */
function* objects(o) { // every plain object in a parsed tree
  if (!o || typeof o !== "object") return;
  if (Array.isArray(o)) { for (const x of o) yield* objects(x); return; }
  yield o;
  for (const v of Object.values(o)) yield* objects(v);
}
const dataOf = (x) => (Array.isArray(x) ? x : x && Array.isArray(x.$data) ? x.$data : null);

const LISTS = [K.INV].concat(G6.MONEY.SUBLISTS); // main, vehicles, weapons, wardrobe, character (NotHGM garage.LISTS)
function guidLists(js, rec) {
  // The five inventory lists of one character record. GUIDs are 64-bit, so they are read as raw text tokens:
  // JSON.parse rounds them to doubles and invents duplicates.
  const k = js.codeIndex(K.PED_BLOCK), ped = ((js.block(K.PED_BLOCK) || {})[K.PEDS] || [])[rec], out = [];
  const P = (...r) => ["CodeSaveBlocks", k, K.WRAP, `$${G6.hex8(K.PED_BLOCK)}`, K.PEDS, rec, ...r];
  const tail = (x) => (Array.isArray(x) ? [] : ["$data"]);
  for (const L of LISTS) {
    const o = ped && ped[L];
    if (!o || !o[K.ID] || !o[K.ITEM] || !G6.arr(o[K.ID]).length) continue; // empty lists have no $data key
    try { out.push({ list: L, ids: js.tokens(P(L, K.ID, ...tail(o[K.ID]))), items: js.tokens(P(L, K.ITEM, ...tail(o[K.ITEM]))) }); }
    catch (e) { out.push({ list: L, ids: [], items: [], error: e.message }); }
  }
  return out;
}

function summarizeSlot(name, u8) {
  const s = { name, bytes: u8.length, sha256: sha(u8), kind: G6.kind(u8) };
  if (s.kind !== "jsav") return s;
  let js;
  try { js = new G6.Jsav(u8); } catch (e) { s.error = `parse: ${e.message}`; return s; }
  s.version = js.version; s.blocks = js.ncode + js.nscript; s.badEntries = js.badEntries().length;
  try { G6.verify(js.toBytes()); s.verify = "ok"; } catch (e) { s.verify = `error: ${e.message}`; }
  let doc;
  try { doc = js.doc(); } catch (e) { s.error = `json: ${e.message}`; return s; }

  // characters
  const peds = (js.block(K.PED_BLOCK) || {})[K.PEDS] || [];
  s.records = [];
  const nrec = G6.playerRecords(js);
  for (let rec = 0; rec < nrec; rec++) {
    const r = { rec };
    try { const v = G6.invRaw(js, rec); r.rows = v.n(); let cash = 0; for (let i = 0; i < v.n(); i++) if (v.item(i) === CASH_ITEM) cash++; r.cashRows = cash; }
    catch (e) { r.error = e.message; }
    try { const m = G6.money(js, rec); r.moneyTotal = m.total; r.wallet = m.wallet && m.wallet.value !== undefined ? m.wallet.value : m.wallet;
      r.accounts = Object.fromEntries(Object.entries(m.accounts).map(([k, a]) => [k, a ? (a.total !== undefined ? a.total : a.value) : null])); }
    catch (e) { r.moneyError = e.message; }
    const lists = peds[rec] ? guidLists(js, rec) : [];
    r.lists = lists.length; r.listRows = lists.reduce((a, l) => a + l.ids.length, 0);
    s.records.push(r);
  }
  // duplicate GUIDs: StarOcean's main-list rule and an all-lists count (same GUID, different item, anywhere in the save)
  try { s.dupGuidsMain = G6.duplicateGuids(js).length; } catch (e) { s.dupGuidsMain = `error: ${e.message}`; }
  // NotHGM's rule (garage._view): within one character, every GUID is unique across all five lists
  s.dupGuidsPerRecord = peds.map((ped, rec) => { const c = new Map(); for (const l of guidLists(js, rec)) for (const g of l.ids) c.set(g, (c.get(g) || 0) + 1);
    return [...c.values()].filter((n) => n > 1).length; });
  s.dupGuidsAll = s.dupGuidsPerRecord.reduce((x, y) => x + y, 0);
  // GUIDs that appear in both characters' records (reported separately; game behaviour unknown)
  if (peds.length > 1) { const a0 = new Set(guidLists(js, 0).flatMap((l) => l.ids));
    s.guidsSharedAcrossRecords = guidLists(js, 1).flatMap((l) => l.ids).filter((g) => a0.has(g)).length; }

  // stats tables: entries per stat type in the stats block (values array and its three key arrays)
  const st = js.block(K.STATS_BLOCK) || {};
  s.statLengths = {};
  for (const k of STAT_KEYS) { const c = st[k]; if (!c) continue;
    const L = ["$0x92f37a48", "$0x4d20ff5b", "$0x46be9d78", "$0x450ce2f0"].map((x) => (dataOf(c[x]) || []).length);
    s.statLengths[k] = L[3]; if (new Set(L).size > 1) (s.statMismatch = s.statMismatch || {})[k] = L; }

  // vehicles
  try {
    const V = G6.vehicles(js);
    s.vehicles = V.map((v) => ({ n: v.n, model: v.car ? (v.car.name || v.car.id || G6.hex8(v.modelHash)) : G6.hex8(v.modelHash), modelHash: G6.hex8(v.modelHash),
      item: v.item ? G6.hex8(v.item) : null, owned: v.owned, where: v.where, plate: v.plate.trim(), bytes: v.bytes }));
  } catch (e) { s.vehiclesError = e.message; }
  return s;
}

async function main() {
  loadData();
  if (!fs.existsSync(SAVES)) { console.error(`no saves folder: ${SAVES}`); process.exit(2); }
  fs.mkdirSync(path.join(OUT, "inputs"), { recursive: true });
  const inputs = discover(SAVES), all = [];
  for (const inp of inputs) {
    const rel = path.relative(SAVES, inp.path).replace(/\\/g, "/");
    const res = { input: rel, kind: inp.kind, slots: [] };
    try {
      const entries = await readInput(inp);
      res.files = entries.length;
      for (const e of entries) {
        const base = e.name.split("/").pop();
        if (!/^(SARC\d+|memory\.dat)$/i.test(base)) continue;
        res.slots.push(summarizeSlot(e.name, e.data));
      }
    } catch (e) { res.error = e.message; }
    all.push(res);
    fs.writeFileSync(path.join(OUT, "inputs", rel.replace(/[\/\\]/g, "__") + ".json"), JSON.stringify(res, null, 1));
    const j = res.slots.filter((x) => x.kind === "jsav").length;
    console.log(`${rel}: ${res.slots.length} slots, ${j} JSAV${res.error ? `, ERROR ${res.error}` : ""}`);
  }
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(all, null, 1));
  fs.writeFileSync(path.join(OUT, "summary.md"), table(all));
  console.log(`\nwrote ${path.join(OUT, "summary.md")}`);
}

function table(all) {
  const L = ["| Input | Slot | Kind | Bytes | Bad blocks | Rows (rec0 / rec1) | Cash rows (rec0 / rec1) | Dup GUIDs main / per-record all / shared across records | int stats | u32 stats | Vehicles |", "|---|---|---|---|---|---|---|---|---|---|---|"];
  for (const r of all) for (const s of r.slots) {
    const rc = s.records || [], f = (k) => rc.map((x) => x[k] ?? "?").join(" / ");
    L.push(`| ${r.input} | ${s.name.split("/").pop()} | ${s.kind}${s.error ? " ERR" : ""} | ${s.bytes} | ${s.badEntries ?? ""} | ${f("rows")} | ${f("cashRows")} | ${s.dupGuidsMain ?? ""} / ${s.dupGuidsAll ?? ""} / ${s.guidsSharedAcrossRecords ?? ""} | ${s.statLengths ? s.statLengths["$0x085ee24c"] ?? "" : ""} | ${s.statLengths ? s.statLengths["$0x40ee3695"] ?? "" : ""} | ${s.vehicles ? s.vehicles.length : ""} |`);
  }
  return L.join("\n") + "\n";
}

main().catch((e) => { console.error(e); process.exit(1); });
