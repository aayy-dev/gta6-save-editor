#!/usr/bin/env node
/* Slot pack v6: every open question in the fewest loads.
   Load in order: ALL (every main-save feature at once, plus the pending order), TROPHY, F, then G last.
   H only if G fails; the x- slots only if ALL fails (each holds one group of ALL, to find the one that broke it).
   Markers as before: Lucia's cash $10,000 + $1,111 x slot, bank $1,999,900 + $11 x slot.
   Read-only on inputs; writes only under --out.  Usage: node tools/make-slot-pack-v6.cjs [--out test-builds/slot-pack-v6] */
const fs = require("fs");
const path = require("path");
const G6 = require("../src/engine.js");
const { check } = require("../src/checks.js");
const T = require("./make-test-saves.cjs");
const P = require("./make-slot-pack.cjs");
const V = require("./make-slot-pack-v4.cjs");

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2), flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(flag("--out", path.join(ROOT, "test-builds", "slot-pack-v6")));
const D = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "data", f), "utf8"));
// the editor's game data, as build.py inlines it
{ G6.setTemplates(D("car_templates.json")); G6.setCheats(D("cheats.json"));
  const b = D("vehicle_builds.json"), l = D("learned_standouts.json"), seen = new Set(l.specials.map((y) => y.preset));
  b.specials = b.specials.filter((x) => !seen.has(x.preset)).concat(l.specials.map(({ source, about, ...y }) => y));
  for (const y of l.specials) if (y.about) b.presets[(y.preset >>> 0).toString(16).padStart(8, "0")] = [y.model, y.name, y.about];
  G6.setBuilds(b); G6.setWeapons(D("weapon_builds.json")); G6.setWardrobe(D("wardrobe.json")); G6.setVehicleMods(D("vehicle_mods.json"));
  G6.setItemData(D("item_data.json")); G6.setGunVariants(D("weapon_variants.json")); G6.setCompendium(D("vehicle_compendium.json")); G6.setHashLabels(D("hashdb_labels.json")); }

const MAIN = "old-v1/GTA6_ps5_MAIN_dec.BACKUP", V6 = "old-v2/GTA6_ps5_MAIN-edited-v6_dec.zip";
const WHO = ["lucia", "jason"];
/* runs one editor feature; a feature that doesn't apply is noted, not fatal */
const step = (log, label, fn) => { try { const r = fn(); log.push(`${label}: ${typeof r === "object" ? JSON.stringify(r).slice(0, 160) : r}`); } catch (e) { log.push(`${label}: skipped (${e.message})`); } };
const keepLast = (amounts) => (js) => T.setPending(js, (els) => els.slice(-amounts.length).map((e, i) => T.setNum(e, T.E_AMT, amounts[i])));

// Pending order in ONE slot: oldest -> newest amounts are a mix, so each possible rule clears a different one first
// (oldest first: $106, newest first: $105, smallest first: $101, largest first: $110), and the top row shows the list order.
const ORDER = [106, 101, 110, 103, 108, 102, 109, 104, 107, 105];
const GROUPS = {
  PEND: (js, l) => { l.push(...keepLast(ORDER)(js)); },
  C100: (js, l) => {
    step(l, "complete", () => { const keys = G6.completion(js).lines.filter((x) => x.can).map((x) => x.key); const r = G6.complete(js, keys, { character: "lucia" }); return `${keys.length} lines, ${r.rows} rows`; });
    step(l, "map areas revealed", () => G6.revealMap(js)); step(l, "place kinds discovered", () => G6.discoverPlaces(js));
    l.push(`computed 100%: ${G6.completion(js).computed.toFixed(2)}%`); },
  CHAR: (js, l) => {
    for (const who of WHO) {
      for (const [k, v] of [["muscle", who === "lucia" ? 4 : 3], ["cardio", 3], ["focus", 3]]) step(l, `${who} ${k} level ${v + 1}`, () => (G6.setLevel(js, who, k, v), "set"));
      step(l, `${who} skills ${who === "lucia" ? 99 : 60}`, () => G6.setSkills(js, who, who === "lucia" ? 99 : 60));
      const ch = G6.characters(js).find((c) => c.key === who) || { caps: [] };
      for (const c of ch.caps.filter((x) => x.ok && x.value < 100)) step(l, `${who} capacity ${c.label} 100`, () => (G6.setCapacity(js, who, c.key, 100), "set"));
      step(l, `${who} special meter`, () => G6.fillMeter(js, who));
      step(l, `${who} vest`, () => (G6.addVest(js, who), "on")); step(l, `${who} tools`, () => G6.addTools(js, who));
    }
    step(l, "relationship 100 (above the story cap)", () => (G6.setRelationship(js, 100, true), "set"));
    NEW.relationship(js, l); NEW.record(js, l);
    step(l, "gym memberships", () => G6.addGyms(js)); step(l, "armour", () => G6.fillArmour(js)); step(l, "health 250", () => (G6.setHealth(js, 250), "set")); },
  GEAR: (js, l) => {
    for (const who of WHO) {
      step(l, `${who} garments`, () => G6.addGarments(js, who, "all"));
      step(l, `${who} guns`, () => G6.addGuns(js, who, "all")); step(l, `${who} finishes`, () => G6.addFinishes(js, who, true));
      step(l, `${who} missing ammo`, () => G6.addMissingAmmo(js, who));
      step(l, `${who} pocket items`, () => { let n = 0; for (const c of G6.pocketCounters(js, who)) if (c.qty < c.limit) { G6.addPocketItem(js, who, c.item); n++; } return n; });
    }
    step(l, "weapon variants", () => G6.unlockVariants(js));
    for (let r = 0; r < G6.playerRecords(js); r++) step(l, `ammo record ${r}`, () => G6.fillAmmo(js, r).length); },
  WORLD: (js, l) => {
    step(l, "cheats", () => G6.unlockCheats(js, "all", true));
    step(l, "missed events re-offered", () => { const m = G6.missedEvents(js).filter((e) => e.slot >= 0); m.forEach((e) => G6.reofferEvent(js, e.key)); return m.map((e) => e.key).join(", ") || "none missed"; });
    step(l, "time 12:00", () => (G6.setTime(js, 12, 0), "set")); step(l, "location: safehouse", () => G6.setLocation(js, -2353.04, -5530.98, 7.0));
    step(l, "repair bills", () => G6.clearRepairs(js));
    NEW.world(js, l); },
  TROPHY: (js, l) => NEW.trophy(js, l),
};
/* features from other editors, filled in below once their exact writes are known */
const enc = new TextEncoder(), hx = (n) => "0x" + (n >>> 0).toString(16).padStart(8, "0");
const setAt = (js, p, v) => { const [k, a, z] = js.span(p); js.replaceSpan(k, a, z, enc.encode(String(v))); };
const NEW = {
  /* Trophies one action short (after tmkdmbm6n8-lab/save-garage prepare_trophies.py, rewritten): mark target - 1 with
     our own writers, holding back what the player then does once in game. */
  trophy(js, l) {
    const items = (k) => G6.completionItems(js, k).items, only = {};
    const ch = G6.completion(js).lines.find((x) => x.key === "challenges"), chDone = items("challenges").filter((x) => x.done).length;
    if (chDone < 49) { only.challenges = items("challenges").filter((x) => !x.done).slice(0, 49 - chDone).map((x) => x.id); l.push(`One Last Thing: ${chDone} -> 49 challenges done (complete any one in game for 50)`); }
    const vaults = items("vaults"), vDone = vaults.filter((x) => x.done).length;
    if (vDone < 4) { only.vaults = vaults.filter((x) => !x.done && x.id !== "f11a988d").slice(0, 4 - vDone).map((x) => x.id); l.push(`Maximum Withdrawal: ${vDone} -> 4 vaults (rob Fleeca - Downtown in game for 5)`); }
    const sr = items("shootingranges"), keep = sr.find((x) => !x.done);
    if (keep) { only.shootingranges = sr.filter((x) => !x.done && x !== keep).map((x) => x.id); l.push(`The Shootist: gold on every course except ${keep.label} (get gold there in game)`); }
    const keys = Object.keys(only); if (!keys.length) { l.push("no trophy left to prepare"); return; }
    step(l, "written", () => { const r = G6.complete(js, keys, { only, character: "lucia" }); return `${r.rows} rows`; });
    const L = G6.completion(js).lines; for (const k of keys) { const x = L.find((y) => y.key === k); l.push(`  ${k}: ${x.value}/${x.of}`); }
  },
  /* Relationship while the story locks it (Astra XO's rellock, rewritten): only the state the game itself wrote in 37 of
     40 locked saves: score 100, level 3, the two pending values 0; the lock flags stay. */
  relationship(js, l) {
    const k = js.codeIndex(0x22a87829), b = js.block(0x22a87829), P = ["CodeSaveBlocks", k, "$0x7a47cb05", "$0x22a87829"];
    if (!(b && b.$0x5a51aa09 === true && b.$0xa166f47a === false)) { l.push("relationship: not locked, left alone"); return; }
    const was = b.$0xab1347a3, isF = js.text(P.concat("$0xab1347a3")).includes(".");
    setAt(js, P.concat("$0xab1347a3"), isF ? "100.000000" : 100); setAt(js, P.concat("$0x650b110b"), 3);
    for (const q of ["$0x3ad16e12", "$0x4dd72bd6"]) setAt(js, P.concat(q), js.text(P.concat(q)).includes(".") ? "0.000000" : 0);
    l.push(`relationship (story-locked): ${was} -> 100, level 3`);
  },
  /* Clean record (Astra XO's _record, rewritten): deaths, busted and died-in-mission counters to 0; money lost to
     wasted/busted to 0, and the unqualified money-lost total down by the same amount. */
  record(js, l) {
    const is = (v, ...ns) => ns.some((n) => v === n || v === hx(G6.joaat(n))), R = G6.stats(js);
    let n = 0, cut = {};
    for (const r of R) {
      if (is(r.cat, "deaths", "busted", "diedinmission") && Number(r.value)) { G6.setValue(js, r.path, 0); n++; }
      if (is(r.cat, "lifetimemoneylost") && is(r.field, "wasted", "busted") && Number(r.value)) { cut[r.sub] = (cut[r.sub] || 0) + Number(r.value); G6.setValue(js, r.path, 0); n++; }
    }
    for (const r of G6.stats(js)) if (is(r.cat, "lifetimemoneylost") && (r.field === "" || r.field === 0 || r.field === "0x00000000") && cut[r.sub]) { G6.setValue(js, r.path, Math.max(0, Number(r.value) - cut[r.sub])); n++; }
    l.push(`clean record: ${n} stat rows`);
  },
  /* Phone apps (gta6lab --unlock-phone-apps, rewritten): every app mask in the phone block |= 8111, the bits seen in played saves. */
  phone(js, l) {
    const S = js.doc().ScriptSaveBlocks, i = S.findIndex((b) => b && b.$0x24d043f2 && b.$0x24d043f2.$0x96f1a1c3); if (i < 0) { l.push("phone apps: no phone block"); return; }
    const out = [];
    (function walk(o, p) { if (!o || typeof o !== "object") return; for (const [k, v] of Object.entries(o)) { const q = p.concat(Array.isArray(o) ? Number(k) : k); if (k === "$0x13964c2c" && typeof v === "number") out.push([q, v]); else walk(v, q); } })(S[i].$0x24d043f2.$0x96f1a1c3, ["ScriptSaveBlocks", i, "$0x24d043f2", "$0x96f1a1c3"]);
    for (const [p, v] of out) if ((v | 8111) !== v) setAt(js, p, v | 8111);
    l.push(`phone apps: ${out.map(([, v]) => `${v} -> ${v | 8111}`).join(", ")}`);
  },
  world(js, l) { NEW.phone(js, l); },
};
/* Save date sources, each with its own month so the load menu shows which one it reads (day = 10 + slot):
   September = the zip's file dates (Garlic may keep them), October = the time in chives.dat's header (offset 64),
   November = the real save time inside the save body (ScriptInitialSpawn), set only on slots normally not loaded. */
const utc = (m, d) => Date.UTC(2026, m - 1, d, 12, 0, 0) / 1000;
const dosDate = (m, d) => ((2026 - 1980) << 9) | (m << 5) | d, DOS_NOON = 12 << 11;
function setBodyTime(js, t) {
  const i = js.doc().ScriptSaveBlocks.findIndex((b) => b.$0x24d043f2 && b.$0x24d043f2.$0xec2a7ce9);
  if (i < 0) throw new Error("no ScriptInitialSpawn");
  const p = ["ScriptSaveBlocks", i, "$0x24d043f2", "$0xec2a7ce9", "$0x45a134ec", "$0xdee94c27", "$0xebeb1c7f"], was = Number(js.text(p));
  const [k, a, z] = js.span(p); js.replaceSpan(k, a, z, new TextEncoder().encode(String(t)));
  return `save time in the body: ${new Date(was * 1000).toISOString()} -> ${new Date(t * 1000).toISOString()}`;
}
const run = (...gs) => (js) => { const l = []; for (const g of gs) { l.push(`[${g}]`); GROUPS[g](js, l); } return l; };
const TESTS = [
  { id: "ALL", src: MAIN, what: "everything below at once: pending order + 100% + character + gear + world", edit: run("PEND", "C100", "CHAR", "GEAR", "WORLD") },
  { id: "TROPHY", src: MAIN, what: "trophies left one action short (other editors' method)", edit: run("TROPHY") },
  { id: "F", src: V6, what: "v4 leftover: v6, extra rows REMOVED, Jason/Lucia ID clashes kept", edit: (js) => V.removeExtraRows(js) },
  { id: "G", src: V.V4, what: "v4 leftover (test LAST): v4, rows REMOVED + 1,000 pending at $1,000,000 + position", edit: (js) => [...V.removeExtraRows(js), ...V.pendingCoded(js, 1000, 1000000)] },
  { id: "H", src: V.V4, what: "ONLY IF G FAILS: v4, rows REMOVED + 224 pending at $200,000 + position", edit: (js) => [...V.removeExtraRows(js), ...V.pendingCoded(js, 0, 200000)] },
  { id: "x-C100", src: MAIN, what: "ONLY IF ALL FAILS: pending order + 100% completion", edit: run("PEND", "C100") },
  { id: "x-CHAR", src: MAIN, what: "ONLY IF ALL FAILS: character stats", edit: run("CHAR") },
  { id: "x-GEAR", src: MAIN, what: "ONLY IF ALL FAILS: wardrobe and weapons", edit: run("GEAR") },
  { id: "x-WORLD", src: MAIN, what: "ONLY IF ALL FAILS: world features", edit: run("WORLD") },
];

async function main() {
  if (fs.existsSync(OUT)) throw new Error(`${OUT} exists; move it away first (this tool never deletes)`);
  const rep = [], tbl = ["| Slot | Test | Lucia's cash | Bank | Base | What |", "|---|---|---|---|---|---|"], zipEntries = [];
  for (let s = 0; s < TESTS.length; s++) {
    const t = TESTS[s], slot = `SARC000${s}`, dir = `sdimg_SAVEDATA${slot}`, src = path.join(V.TEMPLATE, dir);
    const js = new G6.Jsav(await P.sarcOf(t.src));
    const notes = [].concat(await t.edit(js) || [], V.marks(js, s));
    if (t.id === "H" || t.id.startsWith("x-")) notes.push(setBodyTime(js, utc(11, 10 + s)));
    const data = js.toBytes(); G6.verify(data);
    const walk = (d, rel) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) return walk(path.join(d, e.name), r);
      let bytes = e.name === slot ? data : new Uint8Array(fs.readFileSync(path.join(d, e.name)));
      if (e.name === "chives.dat") { bytes = bytes.slice(); const dv = new DataView(bytes.buffer); const was = dv.getUint32(64, true); dv.setUint32(64, utc(10, 10 + s), true);
        notes.push(`chives.dat header time: ${new Date(was * 1000).toISOString()} -> ${new Date(utc(10, 10 + s) * 1000).toISOString()}`); }
      fs.mkdirSync(path.join(OUT, dir, path.dirname(r)), { recursive: true }); fs.writeFileSync(path.join(OUT, dir, r), bytes);
      zipEntries.push({ name: `${dir}/${r}`, data: bytes, date: dosDate(9, 10 + s), time: DOS_NOON }); });
    walk(src, "");
    const back = new G6.Jsav(data), m = G6.money(back, 0), F = check(back, { name: slot, bytes: data.length }).filter((f) => f.level !== "info");
    tbl.push(`| ${s} | ${t.id} | $${m.wallet.amount.toLocaleString("en-US")} | $${m.accounts.checking.total.toLocaleString("en-US")} | ${t.src.split("/").pop()} | ${t.what} |`);
    rep.push(`## Slot ${s}: ${t.id}, ${t.what}`, `- base: ${t.src}`, ...notes.map((n) => `- ${n}`), `- 100% (computed): ${G6.completion(back).computed.toFixed(2)}%`,
      `- checker: ${F.length ? F.map((f) => `${f.level} ${f.code}`).join("; ") : "no errors or warnings"}`, "");
    console.log(`${slot} ${t.id}: cash ${m.wallet.amount} bank ${m.accounts.checking.total} | ${F.map((f) => f.code).join(",") || "clean"}`);
  }
  const extras = (await G6.readZip(new Uint8Array(fs.readFileSync(path.join(V.SAVES, V.EXTRAS))))).filter((e) => !/^sdimg_SAVEDATASARC\d+\//.test(e.name));
  for (const e of extras) { fs.mkdirSync(path.dirname(path.join(OUT, e.name)), { recursive: true }); fs.writeFileSync(path.join(OUT, e.name), e.data); zipEntries.push(e); }
  fs.writeFileSync(`${OUT}.zip`, await G6.writeZip(zipEntries));
  fs.writeFileSync(`${OUT}-README.md`, ["# Slot pack v6: every open question in the fewest loads", "", ...tbl, "", ...rep].join("\n"));
  console.log(`\nwrote ${OUT}(.zip) with ${zipEntries.length} files`);
}
main().catch((e) => { console.error(e); process.exit(1); });
