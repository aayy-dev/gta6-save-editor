#!/usr/bin/env node
/* Slot pack v5: the open questions in one zip.
   - P1/P2: which pending payment the game lists on top and clears first (10 payments of about $10,000).
   - C100/CHAR/GEAR/WORLD: one slot per group of editor features not yet seen working on a PS5, each applied by the
     editor's own code to the user's unedited main save (no Marshall row, no earlier mods).
   - F/H/G: the three tests left over from pack v4 (same edits as v4).
   Markers as before: Lucia's cash $10,000 + $1,111 x slot, bank $1,999,900 + $11 x slot.
   Read-only on inputs; writes only under --out.  Usage: node tools/make-slot-pack-v5.cjs [--out test-builds/slot-pack-v5] */
const fs = require("fs");
const path = require("path");
const G6 = require("../src/engine.js");
const { check } = require("../src/checks.js");
const T = require("./make-test-saves.cjs");
const P = require("./make-slot-pack.cjs");
const V = require("./make-slot-pack-v4.cjs");

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2), flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(flag("--out", path.join(ROOT, "test-builds", "slot-pack-v5")));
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
const up = Array.from({ length: 10 }, (_, i) => 101 + i); // $101..$110: below a delivery fee ($100-400), above the $89-100 of room the bank marker leaves

const TESTS = [
  { id: "P1", src: MAIN, what: "10 pending: oldest $101 ... newest $110", edit: (js) => keepLast(up)(js) },
  { id: "P2", src: MAIN, what: "10 pending: oldest $110 ... newest $101 (reversed)", edit: (js) => keepLast(up.slice().reverse())(js) },
  { id: "C100", src: MAIN, what: "our 100% completion (all 27 lines, map, places)", edit: (js) => { const l = [];
    step(l, "complete", () => { const keys = G6.completion(js).lines.filter((x) => x.can).map((x) => x.key); const r = G6.complete(js, keys, { character: "lucia" }); return `${keys.length} lines, ${r.rows} rows`; });
    step(l, "map areas revealed", () => G6.revealMap(js)); step(l, "place kinds discovered", () => G6.discoverPlaces(js));
    l.push(`computed 100%: ${G6.completion(js).computed.toFixed(2)}%`); return l; } },
  { id: "CHAR", src: MAIN, what: "character stats: levels (strength 5/5 Lucia, 4/5 Jason), skills, capacities, meter, relationship 100, gyms, vest, tools, armour, health", edit: (js) => { const l = [];
    for (const who of WHO) {
      for (const [k, v] of [["muscle", who === "lucia" ? 4 : 3], ["cardio", 3], ["focus", 3]]) step(l, `${who} ${k} level ${v + 1}`, () => (G6.setLevel(js, who, k, v), "set"));
      step(l, `${who} skills ${who === "lucia" ? 99 : 60}`, () => G6.setSkills(js, who, who === "lucia" ? 99 : 60));
      const ch = G6.characters(js).find((c) => c.key === who) || { caps: [] };
      for (const c of ch.caps.filter((x) => x.ok && x.value < 100)) step(l, `${who} capacity ${c.label} 100`, () => (G6.setCapacity(js, who, c.key, 100), "set"));
      step(l, `${who} special meter`, () => G6.fillMeter(js, who));
      step(l, `${who} vest`, () => (G6.addVest(js, who), "on")); step(l, `${who} tools`, () => G6.addTools(js, who));
    }
    step(l, "relationship 100 (above the story cap)", () => (G6.setRelationship(js, 100, true), "set"));
    step(l, "gym memberships", () => G6.addGyms(js)); step(l, "armour", () => G6.fillArmour(js)); step(l, "health 250", () => (G6.setHealth(js, 250), "set"));
    return l; } },
  { id: "GEAR", src: MAIN, what: "wardrobe and weapons: all garments (no watches), all guns incl. untested *, finishes, variants, ammo, pocket items", edit: (js) => { const l = [];
    for (const who of WHO) {
      step(l, `${who} garments`, () => G6.addGarments(js, who, "all"));
      step(l, `${who} guns`, () => G6.addGuns(js, who, "all")); step(l, `${who} finishes`, () => G6.addFinishes(js, who, true));
      step(l, `${who} missing ammo`, () => G6.addMissingAmmo(js, who));
      step(l, `${who} pocket items`, () => { let n = 0; for (const c of G6.pocketCounters(js, who)) if (c.qty < c.limit) { G6.addPocketItem(js, who, c.item); n++; } return n; });
    }
    step(l, "weapon variants", () => G6.unlockVariants(js));
    for (let r = 0; r < G6.playerRecords(js); r++) step(l, `ammo record ${r}`, () => G6.fillAmmo(js, r).length);
    return l; } },
  { id: "WORLD", src: MAIN, what: "cheats (all, before story end), missed side events re-offered, time 12:00, moved to the safehouse, repair bills cleared", edit: (js) => { const l = [];
    step(l, "cheats", () => G6.unlockCheats(js, "all", true));
    step(l, "missed events re-offered", () => { const m = G6.missedEvents(js).filter((e) => e.slot >= 0); m.forEach((e) => G6.reofferEvent(js, e.key)); return m.map((e) => e.key).join(", ") || "none missed"; });
    step(l, "time 12:00", () => (G6.setTime(js, 12, 0), "set")); step(l, "location: safehouse", () => G6.setLocation(js, -2353.04, -5530.98, 7.0));
    step(l, "repair bills", () => G6.clearRepairs(js));
    return l; } },
  { id: "F", src: V6, what: "v4 leftover: v6, extra rows REMOVED, Jason/Lucia ID clashes kept", edit: (js) => V.removeExtraRows(js) },
  { id: "H", src: V.V4, what: "v4 leftover: v4, rows REMOVED + 224 pending at $200,000 + position", edit: (js) => [...V.removeExtraRows(js), ...V.pendingCoded(js, 0, 200000)] },
  { id: "G", src: V.V4, what: "v4 leftover (test LAST): v4, rows REMOVED + 1,000 pending at $1,000,000 + position", edit: (js) => [...V.removeExtraRows(js), ...V.pendingCoded(js, 1000, 1000000)] },
];

async function main() {
  if (fs.existsSync(OUT)) throw new Error(`${OUT} exists; move it away first (this tool never deletes)`);
  const rep = [], tbl = ["| Slot | Test | Lucia's cash | Bank | Base | What |", "|---|---|---|---|---|---|"], zipEntries = [];
  for (let s = 0; s < TESTS.length; s++) {
    const t = TESTS[s], slot = `SARC000${s}`, dir = `sdimg_SAVEDATA${slot}`, src = path.join(V.TEMPLATE, dir);
    const js = new G6.Jsav(await P.sarcOf(t.src));
    const notes = [].concat(await t.edit(js) || [], V.marks(js, s));
    const data = js.toBytes(); G6.verify(data);
    const walk = (d, rel) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) return walk(path.join(d, e.name), r);
      const bytes = e.name === slot ? data : new Uint8Array(fs.readFileSync(path.join(d, e.name)));
      fs.mkdirSync(path.join(OUT, dir, path.dirname(r)), { recursive: true }); fs.writeFileSync(path.join(OUT, dir, r), bytes); zipEntries.push({ name: `${dir}/${r}`, data: bytes }); });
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
  fs.writeFileSync(`${OUT}-README.md`, ["# Slot pack v5: open questions in one zip", "", ...tbl, "", ...rep].join("\n"));
  console.log(`\nwrote ${OUT}(.zip) with ${zipEntries.length} files`);
}
main().catch((e) => { console.error(e); process.exit(1); });
