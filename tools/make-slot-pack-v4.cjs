#!/usr/bin/env node
/* Slot pack v4: tests whether the extra money rows under the $1.5M checking box break phone deliveries (the fee
   payment). Each slot is marked by Lucia's cash and bank (see the README it writes). Template folder files
   (chives.dat, param.sfo, keystone...) are copied untouched this time. Read-only on inputs; writes only under --out.
   Usage: node tools/make-slot-pack-v4.cjs [--out test-builds/slot-pack-v4] */
const fs = require("fs");
const path = require("path");
const G6 = require("../src/engine.js");
const { check } = require("../src/checks.js");
const T = require("./make-test-saves.cjs");
const P = require("./make-slot-pack.cjs");

const ROOT = path.resolve(__dirname, "..");
const SAVES = path.join(ROOT, "..", "ps5-test-saves");
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const TEMPLATE = path.join(SAVES, "ORIGINAL-stock-9slots_dec");
const OUT = path.resolve(flag("--out", path.join(ROOT, "test-builds", "slot-pack-v4")));
const EXTRAS = "old-v2/GTA6_ps5_MAIN-edited-v4_CONFIRMED_dec.zip";
const K = G6.K, enc = new TextEncoder();

// Checking's own boxes and their game limits (NotHGM money.py CHECKING_BOXES; v4's third box holds $345,064, so its
// limit is $400,000, not the $123,844 StarOcean assumes). item hash -> [limit, money slot]
const BOXES = new Map([[0x26457c8e, [15000, 0x006854cf]], [0x33894998, [85000, 0x81cc2559]], [0x00fc0216, [400000, 0x9e5f7b71]], [0xdb44180c, [1500000, 0x33aff5cf]]]);
const LEDGER_CHECKING = "$0x1e1e8a08", OWNER0 = 0xc0000002;

/* Removes every money row after the first under each checking box (NotHGM: the game never spends them). */
function removeExtraRows(js, rec = 0) {
  const acct = G6.money(js, rec).accounts.checking, extra = acct.boxes.flatMap((b) => b.rows.slice(1));
  if (!extra.length) return ["no extra money rows"];
  const before = acct.total, v = G6.invRaw(js, rec), n = v.removeRows(extra); v.save();
  return [`removed ${n} extra money rows under checking (bank $${before.toLocaleString("en-US")} -> $${G6.money(js, rec).accounts.checking.total.toLocaleString("en-US")} before the marker)`];
}

/* Sets checking to target by filling the boxes in order up to the game's limits; keeps the checking ledger's last
   entry for this character and the hidden bank stats (262/274 = checking + pending) in step. */
function setChecking(js, target, rec = 0) {
  const log = [], acct = G6.money(js, rec).accounts.checking, old = acct.total;
  const pending = (() => { const pr = T.pendingRow(js); return Number(js.tokens(T.qtyPath(js, pr.rec))[pr.row]); })();
  const S = T.statsInfo(js), V0 = js.tokens(S.path), b262 = S.base("moneyownednowbank"), b274 = S.base("moneyownednow");
  const r262 = S.A.map((a, i) => i).filter((i) => S.A[i] === b262 && Number(V0[i]) >= pending && Number(V0[i]) - pending <= 2000000);
  const v = G6.invRaw(js, rec); let left = target;
  const boxes = [...acct.boxes].filter((b) => BOXES.has(b.item >>> 0)).sort((a, b) => BOXES.get(a.item >>> 0)[0] - BOXES.get(b.item >>> 0)[0]);
  if (boxes.length !== 4) throw new Error(`expected 4 checking boxes, found ${boxes.length}`);
  for (const b of boxes) {
    const [cap, slot] = BOXES.get(b.item >>> 0), amt = Math.min(cap, left); left -= amt;
    if (b.rows.length) { v.setQty(b.rows[0], amt); b.rows.slice(1).forEach((r) => v.setQty(r, 0)); }
    else if (amt) v.addRow(v.parentIndex(v.guid(b.row)), G6.MONEY.CASH, slot, amt);
  }
  if (left) throw new Error(`target over the four boxes' limits by ${left}`);
  v.save();
  const now = G6.money(js, rec).accounts.checking.total;
  if (now !== target) throw new Error(`checking ended at ${now}, wanted ${target}`);
  log.push(`bank $${old.toLocaleString("en-US")} -> $${target.toLocaleString("en-US")} (boxes filled to the game's limits)`);
  // hidden stats
  if (r262.length === 1) {
    const V = js.tokens(S.path), i = r262[0], owner = S.C[i], delta = target - (Number(V0[i]) - pending);
    for (const j of [i, ...S.A.map((x, k) => k).filter((k) => S.A[k] === b274 && S.C[k] === owner)]) { const was = V[j]; V[j] = String(Number(V[j]) + delta); log.push(`stat ${S.A[j]} (owner ${owner}) ${was} -> ${V[j]}`); }
    js.setTokens(S.path, V);
  } else log.push(`hidden bank stat not adjusted (${r262.length} candidates)`);
  // ledger: last checking entry of this character gets the new balance (delta adjusted to match)
  const lp = T.findLedgerPath(js), path = [...lp, LEDGER_CHECKING], els = T.splitArray(js.text(path));
  let i = els.length - 1; while (i >= 0 && (T.getNum(els[i], "$0x6d0bd92f") >>> 0) !== (OWNER0 + rec) >>> 0) i--;
  if (i >= 0) {
    const bal = T.getNum(els[i], T.E_BAL), d = T.getNum(els[i], T.E_AMT);
    els[i] = T.setNum(T.setNum(els[i], T.E_AMT, d + target - bal), T.E_BAL, target);
    const [k, s, e] = js.span(path); js.replaceSpan(k, s, e, enc.encode(`[${els.join(",")}]`));
    log.push(`checking ledger: last entry balance ${bal} -> ${target}`);
  } else log.push("checking ledger: no entry for this character");
  return log;
}

function pendingCoded(js, N, base) { // N entries (0 = keep the count), amounts base + position
  return T.setPending(js, (els, maxId) => {
    let k = 0;
    const out = els.map((e) => (T.getNum(e, T.E_BAL) === -1 ? T.setNum(e, T.E_AMT, base + ++k) : e));
    const tpl = out.filter((e) => T.getNum(e, T.E_BAL) === -1 && /"\$0x706a1287":0[,}]/.test(e)).pop();
    for (let i = out.length; i < N; i++) {
      const e = T.setNum(T.setNum(tpl, T.E_ID, maxId + 1 + (i - els.length)), T.E_AMT, base + ++k);
      out.push(e.replace(new RegExp(`"\\${T.E_UUID}":\\{"\\$data":"[^"]*"\\}`), `"${T.E_UUID}":{"$data":"${T.uuidFrom(`pack4:${N}:${base}:${i}`)}"}`));
    }
    return out;
  });
}

const V4 = "old-v2/GTA6_ps5_MAIN-edited-v4_CONFIRMED_dec.zip", V6 = "old-v2/GTA6_ps5_MAIN-edited-v6_dec.zip";
const FAIL = "old-v1/GTA6_ps5_MAIN_MOD-v5_dec-FAIL.zip";
const cashOf = (slot) => 10000 + 1111 * slot, bankOf = (slot) => 1999900 + 11 * slot;
const marks = (js, slot, bank = true) => { const c = G6.setCash(js, 0, cashOf(slot)); const l = [`Lucia's cash $${c.before} -> $${cashOf(slot)}`]; return bank ? l.concat(setChecking(js, bankOf(slot))) : l; };
const TESTS = [
  { id: "A", what: "v4, extra money rows REMOVED", src: V4, edit: (js, s) => [...removeExtraRows(js), ...marks(js, s)] },
  { id: "B", what: "v4, extra money rows KEPT at $0 (same as pack v3)", src: V4, edit: (js, s) => P.markSlot(js, s) },
  { id: "C", what: "v4 exactly as played: 100 full rows, bank $150,500,000 (cash marker only)", src: V4, edit: (js, s) => marks(js, s, false) },
  { id: "D", what: "MOD-v5-FAIL content, extra money rows REMOVED", src: FAIL, edit: (js, s) => [...removeExtraRows(js), ...marks(js, s)] },
  { id: "E", what: "v6, extra rows REMOVED + Jason/Lucia ID clashes fixed", src: V6, edit: async (js, s) => [...removeExtraRows(js), P.fixSharedGuids(js, P.sharedGuids(new G6.Jsav(await P.sarcOf(V4)))), ...marks(js, s)] },
  { id: "F", what: "v6, extra rows REMOVED, ID clashes kept", src: V6, edit: (js, s) => [...removeExtraRows(js), ...marks(js, s)] },
  { id: "G", what: "v4, rows REMOVED + 1,000 pending at $1,000,000 + position", src: V4, edit: (js, s) => [...removeExtraRows(js), ...pendingCoded(js, 1000, 1000000), ...marks(js, s)] },
  { id: "H", what: "v4, rows REMOVED + 224 pending at $200,000 + position (game-like amounts)", src: V4, edit: (js, s) => [...removeExtraRows(js), ...pendingCoded(js, 0, 200000), ...marks(js, s)] },
  { id: "I", what: "v4, rows REMOVED + MOD-v5-FAIL's short stats block", src: V4, edit: async (js, s) => { const l = removeExtraRows(js); P.copyBlock(js, new G6.Jsav(await P.sarcOf(FAIL)), K.STATS_BLOCK); return [...l, "stats block from MOD-v5-FAIL", ...marks(js, s)]; } },
];

async function main() {
  if (fs.existsSync(OUT)) throw new Error(`${OUT} exists; move it away first (this tool never deletes)`);
  const rep = ["# Slot pack v4: do the extra money rows break deliveries?", "", "Template files copied untouched; only each SARC slot is replaced.", ""];
  const tbl = ["| Slot | Test | Lucia's cash | Bank | What |", "|---|---|---|---|---|"];
  const zipEntries = [];
  for (let s = 0; s < TESTS.length; s++) {
    const t = TESTS[s], slot = `SARC000${s}`, dir = `sdimg_SAVEDATA${slot}`, src = path.join(TEMPLATE, dir);
    const js = new G6.Jsav(await P.sarcOf(t.src)); const notes = await t.edit(js, s);
    const data = js.toBytes(); G6.verify(data);
    const walk = (d, rel) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) return walk(path.join(d, e.name), r);
      const bytes = e.name === slot ? data : new Uint8Array(fs.readFileSync(path.join(d, e.name)));
      fs.mkdirSync(path.join(OUT, dir, path.dirname(r)), { recursive: true }); fs.writeFileSync(path.join(OUT, dir, r), bytes); zipEntries.push({ name: `${dir}/${r}`, data: bytes }); });
    walk(src, "");
    const m = G6.money(js, 0), F = check(new G6.Jsav(data), { name: slot, bytes: data.length }).filter((f) => f.level !== "info");
    tbl.push(`| ${s} | ${t.id} | $${m.wallet.amount.toLocaleString("en-US")} | $${m.accounts.checking.total.toLocaleString("en-US")} | ${t.what} |`);
    rep.push(`## Slot ${s}: ${t.id}, ${t.what}`, `- source: ${t.src}`, ...notes.map((n) => `- ${n}`),
      `- money rows under checking: ${m.accounts.checking.boxes.reduce((a, b) => a + b.rows.length, 0)}; save ${data.length.toLocaleString("en-US")} bytes`,
      `- checker: ${F.length ? F.map((f) => `${f.level} ${f.code}`).join("; ") : "no errors or warnings"}`, "");
    console.log(`${slot} ${t.id}: cash ${m.wallet.amount} bank ${m.accounts.checking.total} | ${F.map((f) => f.code).join(",") || "clean"}`);
  }
  const extras = (await G6.readZip(new Uint8Array(fs.readFileSync(path.join(SAVES, EXTRAS))))).filter((e) => !/^sdimg_SAVEDATASARC\d+\//.test(e.name));
  for (const e of extras) { fs.mkdirSync(path.dirname(path.join(OUT, e.name)), { recursive: true }); fs.writeFileSync(path.join(OUT, e.name), e.data); zipEntries.push(e); }
  fs.writeFileSync(`${OUT}.zip`, await G6.writeZip(zipEntries));
  fs.writeFileSync(`${OUT}-README.md`, [rep[0], "", ...tbl, "", ...rep.slice(2)].join("\n"));
  console.log(`\nwrote ${OUT}(.zip) with ${zipEntries.length} files`);
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { removeExtraRows, setChecking, pendingCoded, marks, cashOf, bankOf, TEMPLATE, SAVES, EXTRAS, V4 };
