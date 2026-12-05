#!/usr/bin/env node
/* Builds one decrypted PS5 save set with a different test in each of the nine manual slots, so a single Garlic
   round trip tests nine things. Uses a decrypted 9-slot set as the container template (each slot keeps its own
   chives.dat, chives.json, param.sfo, keystone and icon) and writes each test's save into it.
   Each slot is labelled so the load menu tells them apart:
     - chives.dat: the save header Garlic copies into the re-encrypted save (NotHGM encsave.py:229-233). The title at
       0x28 (UTF-16LE) and the completion percentage at 0x158 (f32) are set, and the header checksum at 0x160
       (Jenkins one-at-a-time over signed bytes, seed 0x4BF672ED, NotHGM xboxsave.py:46, 104-121) is worked out again.
     - param.sfo: SUBTITLE (what the PS5's own menu shows, Noamb15 victory_to_ps5.rs:535).
   Read-only on every input. Writes only under --out.
   Usage: node tools/make-slot-pack.cjs [--template <9-slot dec folder>] [--out <dir>] */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const G6 = require("../src/engine.js");
const { check } = require("../src/checks.js");
const T = require("./make-test-saves.cjs");

const ROOT = path.resolve(__dirname, "..");
const SAVES = path.join(ROOT, "..", "ps5-test-saves");
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const TEMPLATE = path.resolve(flag("--template", path.join(SAVES, "ORIGINAL-stock-9slots_dec")));
const OUT = path.resolve(flag("--out", path.join(ROOT, "test-builds", "slot-pack-full")));
const EXTRAS = flag("--extras", "old-v2/GTA6_ps5_MAIN-edited-v4_CONFIRMED_dec.zip"); // source of Player, settings, autosave
const K = G6.K, enc = new TextEncoder();
G6.setNames(require("../data/names.json")); G6.setCars(require("../data/cars.json"));

/* ---------- inputs ---------- */
async function sarcOf(rel, slot = "SARC0008") {
  const p = path.join(SAVES, rel);
  if (fs.statSync(p).isDirectory()) return new Uint8Array(fs.readFileSync(path.join(p, `sdimg_SAVEDATA${slot}`, slot)));
  const e = (await G6.readZip(new Uint8Array(fs.readFileSync(p)))).find((x) => x.name.split("/").pop() === slot);
  if (!e) throw new Error(`${slot} not in ${rel}`);
  return e.data;
}

/* ---------- header (chives.dat) ---------- */
const HDR = 0x170, OFF_TITLE = 0x28, OFF_PERCENT = 0x158, OFF_CHECKSUM = 0x160;
function joaatSigned(u8, seed = 0x4bf672ed) {
  let x = seed >>> 0;
  for (const c of u8) { x = (x + (c > 127 ? c - 256 : c)) >>> 0; x = (x + (x << 10)) >>> 0; x = (x ^ (x >>> 6)) >>> 0; }
  x = (x + (x << 3)) >>> 0; x = (x ^ (x >>> 11)) >>> 0; return (x + (x << 15)) >>> 0;
}
function headerChecksum(h) { const c = Uint8Array.from(h.subarray(0, HDR)); c.fill(0, OFF_CHECKSUM, OFF_CHECKSUM + 4); return joaatSigned(c); }
function asavStart(chives) { // NotHGM xboxsave.unwrap_slayer
  if (Buffer.from(chives.subarray(0, 8)).toString("latin1") !== "SLAYER1\0") throw new Error("chives.dat is not SLAYER1");
  const dv = new DataView(chives.buffer, chives.byteOffset, chives.byteLength); let at = 12;
  while (at + 4 <= chives.length) {
    const n = dv.getUint32(at, true); at += 4 + n; const size = Number(dv.getBigUint64(at, true)); at += 8;
    if (Buffer.from(chives.subarray(at, at + 4)).toString("latin1") === "ASAV") return at;
    at += size;
  }
  throw new Error("no ASAV header in chives.dat");
}
function relabelChives(chives, title, percent) {
  const out = Uint8Array.from(chives), s = asavStart(out), h = out.subarray(s, s + HDR), dv = new DataView(out.buffer, s, HDR);
  if (dv.getUint32(OFF_CHECKSUM, true) !== headerChecksum(h)) throw new Error("template header checksum is already wrong");
  const t = Buffer.from(title.slice(0, 127), "utf16le"); h.fill(0, OFF_TITLE, OFF_TITLE + 256); h.set(t, OFF_TITLE);
  dv.setFloat32(OFF_PERCENT, percent, true);
  dv.setUint32(OFF_CHECKSUM, headerChecksum(h), true);
  if (dv.getUint32(OFF_CHECKSUM, true) !== headerChecksum(h)) throw new Error("new header does not check out");
  return out;
}
function readHeader(chives) {
  const s = asavStart(chives), h = chives.subarray(s, s + HDR), dv = new DataView(chives.buffer, chives.byteOffset + s, HDR);
  const t = Buffer.from(h.subarray(OFF_TITLE, OFF_TITLE + 256)).toString("utf16le").replace(/\0.*$/s, "");
  return { title: t, percent: dv.getFloat32(OFF_PERCENT, true), slot: Buffer.from(h.subarray(0x128, 0x150)).toString("latin1").replace(/\0.*$/s, ""),
    index: dv.getUint32(0x15c, true), checksumOk: dv.getUint32(OFF_CHECKSUM, true) === headerChecksum(h) };
}

/* ---------- param.sfo (Noamb15 set_sfo_string) ---------- */
function setSfoString(sfo, key, value) {
  const out = Uint8Array.from(sfo), dv = new DataView(out.buffer);
  const keyTab = dv.getUint32(8, true), dataTab = dv.getUint32(12, true), n = dv.getUint32(16, true);
  for (let i = 0; i < n; i++) {
    const e = 20 + 16 * i, kOff = dv.getUint16(e, true), fmt = dv.getUint16(e + 2, true), max = dv.getUint32(e + 8, true), dOff = dv.getUint32(e + 12, true);
    let ke = keyTab + kOff; while (out[ke]) ke++;
    if (Buffer.from(out.subarray(keyTab + kOff, ke)).toString("latin1") !== key) continue;
    if (fmt !== 0x0204) throw new Error(`${key} is not a text field`);
    let raw = Buffer.from(value, "utf8"); while (raw.length + 1 > max) raw = raw.subarray(0, raw.length - 1);
    out.fill(0, dataTab + dOff, dataTab + dOff + max); out.set(raw, dataTab + dOff); dv.setUint32(e + 4, raw.length + 1, true);
    return out;
  }
  throw new Error(`${key} not in param.sfo`);
}

/* ---------- edits ---------- */
const pedP = (js, rec) => (...r) => ["CodeSaveBlocks", js.codeIndex(K.PED_BLOCK), K.WRAP, `$${G6.hex8(K.PED_BLOCK)}`, K.PEDS, rec, ...r];
const LISTS = [K.INV].concat(G6.MONEY.SUBLISTS);
function listIds(js, rec) {
  const ped = js.block(K.PED_BLOCK)[K.PEDS][rec], P = pedP(js, rec), out = [];
  for (const L of LISTS) { const o = ped[L]; if (o && o[K.ID] && G6.arr(o[K.ID]).length) out.push({ L, path: P(L, K.ID, "$data"), ids: js.tokens(P(L, K.ID, "$data")) }); }
  return out;
}
/* Gives Jason's rows that reuse one of Lucia's row IDs a fresh ID (max + 1, as the engine's guidPool does), and
   updates Jason's parent list. Keeps the IDs that the base save already shared (the game shares one itself). */
function fixSharedGuids(js, keep) {
  const a = new Set(listIds(js, 0).flatMap((l) => l.ids)), B = listIds(js, 1), all = new Set([...a, ...B.flatMap((l) => l.ids)]);
  const P = pedP(js, 1), ped = js.block(K.PED_BLOCK)[K.PEDS][1];
  let max = -(2n ** 63n); for (const g of all) { const b = BigInt(g); if (b > max) max = b; }
  const parPath = ped[G6.MONEY.PARENTS] && ped[G6.MONEY.PARENTS].$data ? P(G6.MONEY.PARENTS, "$data") : null;
  let par = parPath ? js.tokens(parPath) : null, fixed = 0, parFixed = 0;
  for (const l of B) {
    let changed = false;
    l.ids = l.ids.map((g) => { if (!a.has(g) || keep.has(g)) return g; max++; const n = max.toString(); fixed++; changed = true;
      if (par) par = par.map((p) => { if (p === g) { parFixed++; return n; } return p; }); return n; });
    if (changed) js.setTokens(l.path, l.ids);
  }
  if (par && parFixed) js.setTokens(parPath, par);
  return `${fixed} of Jason's row IDs given new ones (${parFixed} parent references updated)`;
}
function sharedGuids(js) { const a = new Set(listIds(js, 0).flatMap((l) => l.ids)); return new Set(listIds(js, 1).flatMap((l) => l.ids).filter((g) => a.has(g))); }
function copyBlock(dst, src, hash) { // replace one code block's content with another save's
  const p = (js) => ["CodeSaveBlocks", js.codeIndex(hash), K.WRAP, `$${G6.hex8(hash)}`];
  const text = src.text(p(src)); const [k, s, e] = dst.span(p(dst)); dst.replaceSpan(k, s, e, enc.encode(text));
}
/* Every active pending entry gets $1,000,000 + its position (1 = oldest), so the bank app's rows show how many
   entries there are and, if the game trims the queue, which end it cut. All amounts stay under $2,000,000. */
const coded = (k) => T.AMOUNT + k;
function pendingN(js, N) {
  return T.setPending(js, (els, maxId) => {
    let k = 0;
    const base = els.map((e) => (T.getNum(e, T.E_BAL) === -1 ? T.setNum(e, T.E_AMT, coded(++k)) : e));
    if (!N) return base;
    const tpl = base.filter((e) => T.getNum(e, T.E_BAL) === -1 && /"\$0x706a1287":0[,}]/.test(e)).pop();
    const add = [];
    for (let i = base.length; i < N; i++) {
      let e = T.setNum(T.setNum(tpl, T.E_ID, maxId + 1 + add.length), T.E_AMT, coded(++k));
      add.push(e.replace(new RegExp(`"\\${T.E_UUID}":\\{"\\$data":"[^"]*"\\}`), `"${T.E_UUID}":{"$data":"${T.uuidFrom(`slot-pack:${N}:${i}`)}"}`));
    }
    return base.concat(add);
  });
}

/* Visible slot markers (--mark): Lucia's wallet = $10,000 + 1,111 x slot, her checking = $1,999,900 + 11 x slot.
   Checking stays above $2,000,000 minus the smallest pending payment ($200 in MOD saves), so nothing clears and the
   number stays readable. The game's hidden bank stats moneyownednowbank (262) / moneyownednow (274) add pending to
   checking (measured on the unedited save), so they are moved by the same change; the engine's own mirror only
   updates them when they equal the old balance, which they don't here. */
function markSlot(js, slot) {
  const log = [], cash = 10000 + 1111 * slot, bank = 1999900 + 11 * slot;
  const c = G6.setCash(js, 0, cash); log.push(`marker: Lucia's cash $${c.before} -> $${cash} (mirrors: ${c.mirrors.join(",") || "none"})`);
  const pending = (() => { const pr = T.pendingRow(js); return Number(js.tokens(T.qtyPath(js, pr.rec))[pr.row]); })();
  const S = T.statsInfo(js), V0 = js.tokens(S.path), b262 = S.base("moneyownednowbank"), b274 = S.base("moneyownednow");
  const r262 = S.A.map((a, i) => i).filter((i) => S.A[i] === b262 && Number(V0[i]) >= pending && Number(V0[i]) - pending <= 2000000);
  try {
    const a = G6.setAccount(js, 0, "checking", bank); log.push(`marker: Lucia's checking $${a.before} -> $${bank} (engine mirrors: ${a.mirrors.join(",") || "none"})`);
  } catch (e) {
    // The engine plans a fresh box layout and may want to add rows, which it refuses past its item budget. Lowering
    // needs no new rows: take the difference off the existing money rows, newest box and extra rows first.
    const acct = G6.money(js, 0).accounts.checking, v = G6.invRaw(js, 0);
    let cut = acct.total - bank; if (cut < 0) throw e;
    const rows = acct.boxes.flatMap((b) => b.rows).reverse();
    for (const r of rows) { if (!cut) break; const q = v.qty(r), take = Math.min(q, cut); if (take) { v.setQty(r, q - take); cut -= take; } }
    v.save();
    const after = G6.money(js, 0).accounts.checking.total;
    if (after !== bank) throw new Error(`fallback bank edit ended at ${after}`);
    log.push(`marker: Lucia's checking $${acct.total} -> $${bank} (existing rows reduced, none added; engine refused: ${e.message}; checking ledger not mirrored)`);
  }
  if (r262.length === 1) {
    const V = js.tokens(S.path), i = r262[0], owner = S.C[i], delta = bank - (Number(V0[i]) - pending);
    if (Number(V[i]) === Number(V0[i])) { // the engine left it alone
      for (const j of [i, ...S.A.map((x, k) => k).filter((k) => S.A[k] === b274 && S.C[k] === owner)]) { const was = V[j]; V[j] = String(Number(V[j]) + delta); log.push(`marker: stat ${S.A[j]} (owner ${owner}) ${was} -> ${V[j]}`); }
      js.setTokens(S.path, V);
    }
  } else log.push(`marker: bank stat not adjusted (${r262.length} candidates)`);
  return log;
}
const MARK = args.includes("--mark");

/* ---------- the nine tests ---------- */
const V4 = "old-v2/GTA6_ps5_MAIN-edited-v4_CONFIRMED_dec.zip", V6 = "old-v2/GTA6_ps5_MAIN-edited-v6_dec.zip";
const MOD4 = "old-v1/GTA6_ps5_MAIN_MOD-v4_dec.zip", FAIL = "old-v1/GTA6_ps5_MAIN_MOD-v5_dec-FAIL.zip";
const TESTS = [
  { title: "T0 CONTROL v4 unchanged", src: V4, edit: () => ["no changes"] },
  { title: "T1 PENDING 224x1M", src: V4, edit: (js) => pendingN(js, 0) },
  { title: "T2 PENDING 300x1M", src: V4, edit: (js) => pendingN(js, 300) },
  { title: "T3 PENDING 1000x1M", src: V4, edit: (js) => pendingN(js, 1000) },
  { title: "T4 v6 as-is", src: V6, edit: () => ["v6 unchanged (delayed-crash control)"] },
  { title: "T5 v6 ID clash fixed", src: V6, edit: async (js) => [fixSharedGuids(js, sharedGuids(new G6.Jsav(await sarcOf(V4)))), "aircraft and Rhino kept"] },
  { title: "T6 MOD-v4 FAIL cars", src: MOD4, edit: () => ["MOD-v4 unchanged: same 26 vehicles as MOD-v5-FAIL, intact stats"] },
  { title: "T7 v4 + FAIL stats", src: V4, edit: async (js) => { copyBlock(js, new G6.Jsav(await sarcOf(FAIL)), K.STATS_BLOCK); return ["v4 with MOD-v5-FAIL's shortened stats block"]; } },
  { title: "T8 MOD-v5-FAIL no autosave", src: FAIL, edit: () => ["MOD-v5-FAIL's manual save alone (its oversized autosave left out)"] },
];

async function main() {
  if (fs.existsSync(OUT)) throw new Error(`${OUT} exists; move it away first (this tool never deletes)`);
  const report = ["# Slot pack: nine tests in one Garlic round trip", "", `Template: ${path.relative(path.join(ROOT, ".."), TEMPLATE)}`, ""];
  const zipEntries = [];
  for (let i = 0; i < TESTS.length; i++) {
    const t = TESTS[i], slot = `SARC000${i}`, dir = `sdimg_SAVEDATA${slot}`, src = path.join(TEMPLATE, dir), dst = path.join(OUT, dir);
    const js = new G6.Jsav(await sarcOf(t.src));
    const notes = await t.edit(js);
    if (MARK) notes.push(...markSlot(js, i));
    const data = js.toBytes(); G6.verify(data);
    const chives = relabelChives(new Uint8Array(fs.readFileSync(path.join(src, "chives.dat"))), t.title, i);
    const sfo = setSfoString(new Uint8Array(fs.readFileSync(path.join(src, "sce_sys", "param.sfo"))), "SUBTITLE", t.title);
    const files = { [slot]: data, "chives.dat": chives, "chives.json": fs.readFileSync(path.join(src, "chives.json")),
      "sce_sys/param.sfo": sfo, "sce_sys/keystone": fs.readFileSync(path.join(src, "sce_sys", "keystone")) };
    if (fs.existsSync(path.join(src, "sce_sys", "icon0.png"))) files["sce_sys/icon0.png"] = fs.readFileSync(path.join(src, "sce_sys", "icon0.png"));
    for (const [rel, bytes] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dst, rel)), { recursive: true }); fs.writeFileSync(path.join(dst, rel), bytes);
      zipEntries.push({ name: `${dir}/${rel}`, data: new Uint8Array(bytes) });
    }
    const hdr = readHeader(chives), F = check(new G6.Jsav(data), { name: slot, bytes: data.length }).filter((f) => f.level !== "info");
    report.push(`## Slot ${i} (${slot}): ${t.title}`, `- source: ${t.src}`, ...notes.map((n) => `- ${n}`),
      `- save: ${data.length.toLocaleString("en-US")} bytes; header title "${hdr.title}", percent ${hdr.percent}, slot ${hdr.slot}/${hdr.index}, checksum ok ${hdr.checksumOk}`,
      `- checker: ${F.length ? F.map((f) => `${f.level} ${f.code}`).join("; ") : "no errors or warnings"}`, "");
    console.log(`${slot}: ${t.title} | ${data.length} B | ${F.map((f) => f.code).join(",") || "clean"}`);
  }
  // Complete the set: Garlic's transfer steps have you delete the game's save data on the console first, so every
  // non-slot folder (Player, SettingsProfileSettings, the autosave sdimg_sce_sdmemory) comes along, unchanged, from
  // the known-good v4 CONFIRMED set.
  const extras = (await G6.readZip(new Uint8Array(fs.readFileSync(path.join(SAVES, EXTRAS))))).filter((e) => !/^sdimg_SAVEDATASARC\d+\//.test(e.name));
  for (const e of extras) {
    fs.mkdirSync(path.dirname(path.join(OUT, e.name)), { recursive: true }); fs.writeFileSync(path.join(OUT, e.name), e.data);
    zipEntries.push({ name: e.name, data: e.data });
  }
  report.push(`## Other folders (unchanged, from ${EXTRAS})`, ...[...new Set(extras.map((e) => e.name.split("/")[0]))].map((d) => `- ${d}`), "");
  console.log(`added ${extras.length} files from ${EXTRAS}: ${[...new Set(extras.map((e) => e.name.split("/")[0]))].join(", ")}`);
  const zip = await G6.writeZip(zipEntries);
  fs.writeFileSync(`${OUT}.zip`, zip);
  fs.writeFileSync(`${OUT}-README.md`, report.join("\n"));
  console.log(`\nwrote ${OUT} and ${OUT}.zip`);
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { sarcOf, relabelChives, setSfoString, fixSharedGuids, sharedGuids, copyBlock, pendingN, markSlot, listIds, readHeader };
