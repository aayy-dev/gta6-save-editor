#!/usr/bin/env node
/* Adds police cars captured from the game to data/police_variants.json as looks of their own.
   Input: the JSON files tools/watch_baselines.cjs writes (test-builds/kerosene-larp/results/baselines): each is a vehicle
   record the game itself wrote after the player sat in the car (PC build, 6 Dec 2026). A capture is taken when its spec
   is its model's police spec (<model>_police_spec). The look keeps what the game wrote: that spec, every part word less
   the tracker (advanced_tracker bcd8a25f, integrated_tracker 3a402c7e) and the plate text. Entries carry captured (the
   date), spec and plate; re-running replaces them. Usage: node tools/add-captured-looks.cjs [baselines dir] */
const fs = require("fs"), path = require("path");
const D = path.join(__dirname, "..", "data"), SRC = process.argv[2] || path.join(__dirname, "..", "test-builds", "kerosene-larp", "results", "baselines");
const joaat = (s) => { let h = 0; for (const c of Buffer.from(s.toLowerCase())) { h = (h + c) >>> 0; h = (h + (h << 10)) >>> 0; h ^= h >>> 6; } h = (h + (h << 3)) >>> 0; h ^= h >>> 11; h = (h + (h << 15)) >>> 0; return h >>> 0; };
const TRACKERS = { bcd8a25f: "advanced", "3a402c7e": "standard" };
// Where each one was captured, by plate (the user's notes and screenshots, 6 Dec 2026).
const LABEL = { 21745546: "Valiant Tempesta, as the game builds it", "PFW  MQ1": "Enforcer Coquette, as the game builds it" };
// Department by plate, from the livery in the user's screenshots.
const DEPT = {};
for (const [dept, plates] of Object.entries({ "Vice Beach Police": ["90729699", "74542846", "29626372", "86207995", "82204709"], "Capri Police": ["47900967", "82209053", "86235976"], "Vice City Police": ["62545455", "49835904"], "Belville Police": ["27803663", "49314586", "74581227"], "Key Lento Police": ["34238418", "90723829"], "Watson Bay Police": ["47652371"], "Lummox County Sheriff": ["44978913", "49349384", "27511385"], "Kelly County Sheriff": ["77467953"] })) for (const p of plates) DEPT[p] = dept;
const P = path.join(D, "police_variants.json"), pv = JSON.parse(fs.readFileSync(P, "utf8"));
pv.variants = pv.variants.filter((v) => !v.captured);
const added = [];
for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith(".json") && !x.startsWith("_")).sort()) {
  const c = JSON.parse(fs.readFileSync(path.join(SRC, f), "utf8")), spec = parseInt(c.spec, 16) >>> 0;
  if (spec !== joaat(`${c.model}_police_spec`)) continue;
  const tracker = c.parts.map((p) => TRACKERS[p]).find(Boolean) || null;
  const parts = c.parts.filter((p) => !TRACKERS[p]).map((p) => parseInt(p, 16) >>> 0);
  const label = LABEL[c.plate] || `${DEPT[c.plate] || "Police"}, game-made (plate ${c.plate})`;
  pv.variants.push({ key: joaat(`captured:${c.model}:${c.plate}`), model: c.model, config: null, label, kind: "police", slicktop: false, ps5: false, preset: 0, parts, spec, plate: c.plate, captured: ((d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)(new Date(c.captured)), trackerRemoved: tracker });
  added.push(`${c.model} ${c.plate}: ${parts.length} parts, tracker removed: ${tracker || "none"} -> ${label}`);
}
fs.writeFileSync(P, JSON.stringify(pv) + "\n");
console.log(added.join("\n")); console.log(`${added.length} captured looks; ${pv.variants.length} variants in all`);
