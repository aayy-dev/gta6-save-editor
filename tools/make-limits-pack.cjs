#!/usr/bin/env node
/* Item limits pack (6 Dec 2026): which pocket-item and throwable amounts the game keeps.
   Every slot is the user's latest game-written save (Victory slot 10, decrypted) with every pocket item and thrown
   weapon of Jason and Lucia set to one amount: 6, 10, 15, 25, 50, 99, 100, 255, 999. Duplicate rows of one item are
   removed first, so each item is exactly one row (two Flash Grenade rows of 5 were what showed as 10).
   Container: a Garlic second-layer decrypted zip (the user's FIXED zip); each slot's SARC file, chives.dat (title,
   percent, and the edited save encrypted in, so Victory converters see it) and param.sfo SUBTITLE are replaced.
   Usage: node tools/make-limits-pack.cjs <base save JSAV> <garlic _dec zip> <out dir>
   Needs %LOCALAPPDATA%\gta6-ps5-to-victory\gta6_save_tool.py (ps5-to-victory's key file; checked by SHA-256). */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const G6 = require("../src/engine.js"), P = require("./make-slot-pack.cjs");
const V = require("./make-slot-pack-v4.cjs"); // slot markers: Lucia's cash $10,000 + $1,111 per slot, bank $1,999,900 + $11 per slot
const [BASE, ZIP, OUT] = process.argv.slice(2);
const TIERS = [6, 10, 15, 25, 50, 99, 100, 255, 999];
const POCKET = 0xdfb35a06, AMMO_SLOT = 0xb0117842;
const THROWN = new Set(["ammo_thrown_grenade", "ammo_thrown_bomb", "ammo_molotov", "ammo_thrown_flashbang"].map((n) => G6.joaat(n) >>> 0));

function setAll(js, q) {
  const notes = [];
  for (let rec = 0; rec < 2; rec++) {
    const v = G6.invRaw(js, rec), seen = new Map(), dup = [];
    for (let r = 0; r < v.n(); r++) {
      const it = v.item(r), sl = v.slot(r);
      if (!(sl === POCKET || (sl === AMMO_SLOT && THROWN.has(it)))) continue;
      if (seen.has(it)) { dup.push(r); continue; }
      seen.set(it, r);
    }
    if (dup.length) { v.removeRows(dup); notes.push(`record ${rec}: removed ${dup.length} duplicate row(s)`); }
    const v2 = G6.invRaw(js, rec); let n = 0;
    for (let r = 0; r < v2.n(); r++) { const it = v2.item(r), sl = v2.slot(r); if (sl === POCKET || (sl === AMMO_SLOT && THROWN.has(it))) { v2.setQty(r, q); n++; } }
    v2.save(); notes.push(`record ${rec}: ${n} rows set to ${q}`);
  }
  return notes;
}

(async () => {
  if (fs.existsSync(OUT)) throw new Error(`${OUT} exists; move it away first (this tool never deletes)`);
  const kf = path.join(process.env.LOCALAPPDATA, "gta6-ps5-to-victory", "gta6_save_tool.py"), kb = fs.readFileSync(kf);
  if (crypto.createHash("sha256").update(kb).digest("hex") !== G6.SAVE_TOOL.sha256) throw new Error("key file is not the reviewed version");
  const keys = G6.saveKeys(kb.toString("utf8"));
  const entries = await G6.readZip(new Uint8Array(fs.readFileSync(ZIP)));
  const base = new Uint8Array(fs.readFileSync(BASE)), lines = ["# Item limits pack", "", "Every pocket item and thrown weapon (Jason and Lucia) set to one amount per slot. Base: the Victory slot 10 save (6 Dec).", "", "| Slot (in-game list position may differ) | Amount |", "|---|---|"];
  const out = entries.map((e) => ({ ...e }));
  for (let s = 0; s < TIERS.length; s++) {
    const slot = `SARC000${s}`, dir = `sdimg_SAVEDATA${slot}`, q = TIERS[s], title = `LIMIT TEST x${q}`;
    const js = new G6.Jsav(base.slice()), notes = [...setAll(js, q), ...V.marks(js, s)], data = js.toBytes(); G6.verify(data);
    const se = out.find((e) => e.name === `${dir}/${slot}`), ce = out.find((e) => e.name === `${dir}/chives.dat`), sfo = out.find((e) => e.name === `${dir}/sce_sys/param.sfo`);
    if (!se || !ce || !sfo) throw new Error(`${dir} missing in the zip`);
    se.data = data;
    ce.data = await G6.encryptIntoChives(keys, P.relabelChives(ce.data, title, 100), data);
    sfo.data = P.setSfoString(sfo.data, "SUBTITLE", title);
    lines.push(`| ${slot} | ${q} |`); console.log(slot, title, notes.join("; "));
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "limits-pack_dec.zip"), await G6.writeZip(out));
  fs.writeFileSync(path.join(OUT, "README.md"), lines.join("\n") + "\n");
  console.log("wrote", path.join(OUT, "limits-pack_dec.zip"));
})().catch((e) => { console.error(e); process.exit(1); });
