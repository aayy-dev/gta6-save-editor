#!/usr/bin/env node
/* Pending order pack: which pending payment does the game clear first, and which one is listed on top?
   Each slot keeps exactly 10 pending payments of about $10,000 (the last 10 real entries of the v4 save, amounts
   replaced), so one purchase of $10,010 to $20,000 frees room for exactly one of them.
     Slot 0 (P1): oldest = $10,001 ... newest = $10,010   (number = position, counted from the oldest)
     Slot 1 (P2): oldest = $10,010 ... newest = $10,001   (reversed: tells "oldest first" apart from "smallest first")
   Base: v4 with the extra money rows removed (PS5 slot A/D 6 of 6). Markers: Lucia's cash and the bank, as in pack v4.
   Read-only on inputs; writes only under --out.  Usage: node tools/make-pending-order.cjs [--out test-builds/pending-order] */
const fs = require("fs");
const path = require("path");
const G6 = require("../src/engine.js");
const { check } = require("../src/checks.js");
const T = require("./make-test-saves.cjs");
const P = require("./make-slot-pack.cjs");
const V = require("./make-slot-pack-v4.cjs");

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2), flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(flag("--out", path.join(ROOT, "test-builds", "pending-order")));
const N = 10, BASE = 10000;

/* The queue becomes the last N entries the game wrote, oldest first, with the given amounts. */
const keepLast = (amounts) => (js) => T.setPending(js, (els) => {
  if (els.length < amounts.length) throw new Error(`only ${els.length} pending entries to reuse`);
  return els.slice(-amounts.length).map((e, i) => T.setNum(e, T.E_AMT, amounts[i]));
});
const up = Array.from({ length: N }, (_, i) => BASE + 1 + i), down = up.slice().reverse();
const TESTS = [
  { id: "P1", what: `10 pending: oldest $${up[0].toLocaleString("en-US")} ... newest $${up[N - 1].toLocaleString("en-US")}`, edit: keepLast(up) },
  { id: "P2", what: `10 pending: oldest $${down[0].toLocaleString("en-US")} ... newest $${down[N - 1].toLocaleString("en-US")} (reversed)`, edit: keepLast(down) },
];

async function main() {
  if (fs.existsSync(OUT)) throw new Error(`${OUT} exists; move it away first (this tool never deletes)`);
  const rep = [], tbl = ["| Slot | Test | Lucia's cash | Bank | Pending |", "|---|---|---|---|---|"], zipEntries = [];
  for (let s = 0; s < TESTS.length; s++) {
    const t = TESTS[s], slot = `SARC000${s}`, dir = `sdimg_SAVEDATA${slot}`, src = path.join(V.TEMPLATE, dir);
    const js = new G6.Jsav(await P.sarcOf(V.V4));
    const notes = [...V.removeExtraRows(js), ...t.edit(js), ...V.marks(js, s)];
    const data = js.toBytes(); G6.verify(data);
    const walk = (d, rel) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) return walk(path.join(d, e.name), r);
      const bytes = e.name === slot ? data : new Uint8Array(fs.readFileSync(path.join(d, e.name)));
      fs.mkdirSync(path.join(OUT, dir, path.dirname(r)), { recursive: true }); fs.writeFileSync(path.join(OUT, dir, r), bytes); zipEntries.push({ name: `${dir}/${r}`, data: bytes }); });
    walk(src, "");
    const back = new G6.Jsav(data), q = T.splitArray(back.text([...T.findLedgerPath(back), "$0x92a8e532"])).map((e) => T.getNum(e, T.E_AMT));
    const m = G6.money(back, 0), F = check(back, { name: slot, bytes: data.length }).filter((f) => f.level !== "info");
    tbl.push(`| ${s} | ${t.id} | $${m.wallet.amount.toLocaleString("en-US")} | $${m.accounts.checking.total.toLocaleString("en-US")} | ${q.map((x) => "$" + x.toLocaleString("en-US")).join(", ")} (oldest first) |`);
    rep.push(`## Slot ${s}: ${t.id}, ${t.what}`, ...notes.map((n) => `- ${n}`), `- checker: ${F.length ? F.map((f) => `${f.level} ${f.code}`).join("; ") : "no errors or warnings"}`, "");
    console.log(`${slot} ${t.id}: cash ${m.wallet.amount} bank ${m.accounts.checking.total} pending ${q.join(",")} | ${F.map((f) => f.code).join(",") || "clean"}`);
  }
  const extras = (await G6.readZip(new Uint8Array(fs.readFileSync(path.join(V.SAVES, V.EXTRAS))))).filter((e) => !/^sdimg_SAVEDATASARC\d+\//.test(e.name));
  for (const e of extras) { fs.mkdirSync(path.dirname(path.join(OUT, e.name)), { recursive: true }); fs.writeFileSync(path.join(OUT, e.name), e.data); zipEntries.push(e); }
  fs.writeFileSync(`${OUT}.zip`, await G6.writeZip(zipEntries));
  fs.writeFileSync(`${OUT}-README.md`, ["# Pending order pack: which pending payment clears first?", "", ...tbl, "", ...rep].join("\n"));
  console.log(`\nwrote ${OUT}(.zip) with ${zipEntries.length} files`);
}
main().catch((e) => { console.error(e); process.exit(1); });
