#!/usr/bin/env node
/* Builds PS5 test saves from one decrypted Garlic zip (default: v4 CONFIRMED). Read-only on the input.
     null-control-raw.zip       every entry byte-for-byte, re-zipped by our writer (tests the zip writer only)
     null-control-rebuilt.zip   SARC slot parsed and rebuilt by the engine with no edits (tests Jsav.toBytes)
     pending-A-<n>x1M.zip       every existing pending entry set to $1,000,000 (no new entries)
     pending-<N>x1M.zip         the queue extended to N entries of $1,000,000 (new entries cloned from a game one)
   Every pending variant keeps three things in step: the ledger queue ($0x92a8e532), the single pending cash row
   (currency_cash at slotid_currency, which holds the queue's total), and the bank stats moneyownednowbank (262) and
   moneyownednow (274), which the game computes as checking + pending (verified on the unedited save).
   Usage: node tools/make-test-saves.cjs [--base <dec.zip>] [--out <dir>] [--counts 300,1000] [--slot SARC0008] */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const G6 = require("../src/engine.js");
const { check } = require("../src/checks.js");

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const BASE = path.resolve(flag("--base", path.join(ROOT, "..", "ps5-test-saves", "old-v2", "GTA6_ps5_MAIN-edited-v4_CONFIRMED_dec.zip")));
const OUT = path.resolve(flag("--out", path.join(ROOT, "test-builds")));
const COUNTS = flag("--counts", "300,1000").split(",").map(Number).filter(Boolean);
const SLOT = flag("--slot", "SARC0008");
const AMOUNT = 1000000;
const TOTAL_LIMIT = 2147483647;        // stay under in case scripts sum pending as a signed 32-bit int (inference)

const K = G6.K, enc = new TextEncoder(), dec = new TextDecoder();
const LEDGER_KEYS = { pending: "$0x92a8e532", checking: "$0x1e1e8a08", savings: "$0xf4a14422" };
const E_ID = "$0x9d8e7980", E_AMT = "$0xa662d8be", E_BAL = "$0x818f6f6d", E_UUID = "$0x1d8ea5ae";
const PENDING_SLOT = G6.joaat("slotid_currency"), CASH = G6.joaat("currency_cash");

/* ---------- helpers on raw JSON text ---------- */
function splitArray(text) { // top-level elements of a JSON array literal, as raw strings
  const out = []; let depth = 0, inStr = false, start = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (c === "[" || c === "{") { if (depth === 1 && c === "{" && start < 0) start = i; depth++; if (depth === 1) continue; }
    else if (c === "]" || c === "}") { depth--; if (depth === 1 && c === "}") { out.push(text.slice(start, i + 1)); start = -1; } }
  }
  return out;
}
const setNum = (raw, key, v) => { const re = new RegExp(`"\\${key}":-?\\d+`); if (!re.test(raw)) throw new Error(`${key} not in entry`); return raw.replace(re, `"${key}":${v}`); };
const getNum = (raw, key) => Number((raw.match(new RegExp(`"\\${key}":(-?\\d+)`)) || [])[1]);

function findLedgerPath(js) {
  const doc = js.doc(); let found = null;
  (function walk(o, p) { if (found || !o || typeof o !== "object") return;
    if (!Array.isArray(o) && o[LEDGER_KEYS.pending]) { found = p; return; }
    for (const [k, v] of Object.entries(o)) walk(v, [...p, Array.isArray(o) ? Number(k) : k]); })(doc, []);
  if (!found || found[0] !== "ScriptSaveBlocks") throw new Error("bank ledger not found");
  return found;
}

function pendingRow(js) { // { rec, row } of the single currency_cash row at slotid_currency
  const hits = [];
  for (let rec = 0; rec < G6.playerRecords(js); rec++) {
    const v = G6.invRaw(js, rec);
    for (let r = 0; r < v.n(); r++) if (v.item(r) === CASH && (v.slot ? v.slot(r) : null) === PENDING_SLOT) hits.push({ rec, row: r });
    if (!v.slot) { // fall back to raw columns
      const P = (...x) => ["CodeSaveBlocks", js.codeIndex(K.PED_BLOCK), K.WRAP, `$${G6.hex8(K.PED_BLOCK)}`, K.PEDS, rec, ...x];
      const items = js.tokens(P(K.INV, K.ITEM, "$data")), slots = js.tokens(P(K.INV, K.OWNER, "$data"));
      items.forEach((it, r) => { if ((Number(it) >>> 0) === CASH && (Number(slots[r]) >>> 0) === PENDING_SLOT) hits.push({ rec, row: r }); });
    }
  }
  if (hits.length !== 1) throw new Error(`expected one pending cash row, found ${hits.length}`);
  return hits[0];
}
const qtyPath = (js, rec) => ["CodeSaveBlocks", js.codeIndex(K.PED_BLOCK), K.WRAP, `$${G6.hex8(K.PED_BLOCK)}`, K.PEDS, rec, K.INV, K.QTY, "$data"];

function statsInfo(js) {
  const k = js.codeIndex(K.STATS_BLOCK), st = js.block(K.STATS_BLOCK), t = st["$0x97232209"];
  const names = G6.arr(st["$0x50983a95"]).map((x) => x >>> 0);
  const path = ["CodeSaveBlocks", k, K.WRAP, `$${G6.hex8(K.STATS_BLOCK)}`, "$0x97232209", "$0x450ce2f0", ...(Array.isArray(t["$0x450ce2f0"]) ? [] : ["$data"])];
  return { path, A: G6.arr(t["$0x92f37a48"]), C: G6.arr(t["$0x46be9d78"]), base: (n) => names.indexOf(G6.joaat(n)) };
}

/* Applies a pending edit: new queue text, new pending total; shifts stats 262/274 by the change. Returns a log. */
function setPending(js, makeQueue) {
  const log = [];
  const lp = findLedgerPath(js), qpath = [...lp, LEDGER_KEYS.pending];
  const oldEls = splitArray(js.text(qpath));
  const ids = [];
  for (const key of Object.values(LEDGER_KEYS)) { try { splitArray(js.text([...lp, key])).forEach((e) => ids.push(getNum(e, E_ID))); } catch (e) { /* absent list */ } }
  const els = makeQueue(oldEls, Math.max(...ids));
  const total = els.reduce((a, e) => a + getNum(e, E_AMT), 0);
  if (total > TOTAL_LIMIT) throw new Error(`total ${total} over ${TOTAL_LIMIT}`);
  for (const e of els) if (getNum(e, E_AMT) >= 2000000) throw new Error("entry of $2,000,000 or more would never clear");
  const [k, s, e] = js.span(qpath); js.replaceSpan(k, s, e, enc.encode(`[${els.join(",")}]`));
  log.push(`queue: ${oldEls.length} -> ${els.length} entries, total $${total.toLocaleString("en-US")}`);

  const pr = pendingRow(js), qp = qtyPath(js, pr.rec), q = js.tokens(qp), old = Number(q[pr.row]);
  q[pr.row] = String(total); js.setTokens(qp, q);
  log.push(`pending cash row (record ${pr.rec}, row ${pr.row}): $${old.toLocaleString("en-US")} -> $${total.toLocaleString("en-US")}`);

  const S = statsInfo(js), V = js.tokens(S.path), delta = total - old;
  const b262 = S.base("moneyownednowbank"), b274 = S.base("moneyownednow");
  let r262 = S.A.map((a, i) => i).filter((i) => S.A[i] === b262 && Number(V[i]) >= old && Number(V[i]) - old <= 2000000);
  if (r262.length > 1) { const chk = G6.money(js, pr.rec).accounts.checking.total; r262 = r262.filter((i) => Number(V[i]) - old === chk); } // both characters matched: take the owner's
  if (r262.length !== 1) throw new Error(`expected one moneyownednowbank stat matching checking + pending, found ${r262.length}`);
  const owner = S.C[r262[0]], r274 = S.A.map((a, i) => i).filter((i) => S.A[i] === b274 && S.C[i] === owner);
  for (const i of [r262[0], ...r274]) { const was = Number(V[i]); V[i] = String(was + delta); log.push(`stat ${S.A[i]} (owner ${owner}): ${was} -> ${V[i]}`); }
  js.setTokens(S.path, V);
  return log;
}

function uuidFrom(seed) { const h = crypto.createHash("sha1").update(seed).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; }

/* ---------- build ---------- */
async function main() {
  const entries = await G6.readZip(new Uint8Array(fs.readFileSync(BASE)));
  const slotEntry = entries.find((e) => e.name.split("/").pop() === SLOT);
  if (!slotEntry) throw new Error(`${SLOT} not in ${BASE}`);
  fs.mkdirSync(OUT, { recursive: true });
  const report = [`# Test saves built ${new Date().toISOString()}`, "", `Base: ${path.relative(path.join(ROOT, ".."), BASE)} (${SLOT})`, ""];
  const sha = (u8) => crypto.createHash("sha256").update(u8).digest("hex").slice(0, 16);

  async function emit(name, newSlot, notes) {
    const out = entries.map((e) => (e === slotEntry ? { ...e, data: newSlot } : e));
    const zip = await G6.writeZip(out);
    // read back and verify every entry
    const back = await G6.readZip(zip);
    const same = back.every((b, i) => Buffer.compare(Buffer.from(b.data), Buffer.from(out[i].data)) === 0);
    const js = new G6.Jsav(back.find((e) => e.name.split("/").pop() === SLOT).data);
    G6.verify(js.toBytes());
    const F = check(js, { name: SLOT, bytes: newSlot.length }).filter((f) => f.level !== "info");
    fs.writeFileSync(path.join(OUT, name), zip);
    report.push(`## ${name}`, `- ${SLOT}: ${newSlot.length.toLocaleString("en-US")} bytes, sha256 ${sha(newSlot)}…; zip read-back identical: ${same}`,
      ...notes.map((n) => `- ${n}`), `- checker: ${F.length ? F.map((f) => `${f.level} ${f.code}`).join("; ") : "no errors or warnings"}`, "");
    console.log(`${name}: ${newSlot.length} bytes, read-back ${same}, checker ${F.length ? F.map((f) => f.code).join(",") : "clean"}`);
  }

  // null controls
  await emit("null-control-raw.zip", slotEntry.data, ["no changes: every entry copied byte-for-byte"]);
  const rebuilt = new G6.Jsav(slotEntry.data).toBytes();
  const identical = Buffer.compare(Buffer.from(rebuilt), Buffer.from(slotEntry.data)) === 0;
  await emit("null-control-rebuilt.zip", rebuilt, [`parsed and rebuilt with no edits; identical to the original: ${identical}${identical ? "" : ` (original ${slotEntry.data.length} bytes, rebuilt ${rebuilt.length})`}`]);

  // pending A: existing entries to $1M
  {
    const js = new G6.Jsav(slotEntry.data);
    const log = setPending(js, (els) => els.map((e) => (getNum(e, E_BAL) === -1 ? setNum(e, E_AMT, AMOUNT) : e)));
    const n = splitArray(js.text([...findLedgerPath(js), LEDGER_KEYS.pending])).length;
    await emit(`pending-A-${n}x1M.zip`, js.toBytes(), log);
  }
  // pending N: extend the queue to N entries of $1M
  for (const N of COUNTS) {
    const js = new G6.Jsav(slotEntry.data);
    const log = setPending(js, (els, maxId) => {
      const base = els.map((e) => (getNum(e, E_BAL) === -1 ? setNum(e, E_AMT, AMOUNT) : e));
      // template: a game-written active entry without the rare 64-bit field
      const tpl = base.filter((e) => getNum(e, E_BAL) === -1 && /"\$0x706a1287":0[,}]/.test(e)).pop();
      if (!tpl) throw new Error("no game-written template entry");
      const add = [];
      for (let i = base.length; i < N; i++) {
        let e = setNum(setNum(tpl, E_ID, maxId + 1 + add.length), E_AMT, AMOUNT);
        e = e.replace(new RegExp(`"\\${E_UUID}":\\{"\\$data":"[^"]*"\\}`), `"${E_UUID}":{"$data":"${uuidFrom(`pending-test:${N}:${i}`)}"}`);
        add.push(e);
      }
      return base.concat(add);
    });
    await emit(`pending-${N}x1M.zip`, js.toBytes(), log);
  }
  fs.writeFileSync(path.join(OUT, "README.md"), report.join("\n"));
  console.log(`\nwrote ${OUT}`);
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { pendingRow, qtyPath, statsInfo, splitArray, setNum, getNum, findLedgerPath, setPending, uuidFrom, LEDGER_KEYS, E_BAL, E_AMT, E_ID, E_UUID, AMOUNT };
