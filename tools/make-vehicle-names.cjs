#!/usr/bin/env node
/* Phone names for every vehicle the editor offers, written to data/vehicle_names.json.
   A car's name in the phone's vehicle list is two text-label hashes (its owned row's nickname columns). Any game text
   works as a word, but in game (PC build, 6 Dec 2026) only labels from the English text table data.rpf@19be010 showed;
   labels only in other tables (1b2e010, 198e010, 19a4010, 1997010) showed blank. Rows show about 26 characters.
   Rules: a standout gets its own name (if that's game text; else its model's name); an aircraft or military vehicle
   "model + what it is" (Rhino Tank, Dodo Plane); any other model "model + class" (Growler Sports, Emerus Supercar).
   data/vehicle_names_overrides.json holds the names these rules don't get right. Trailers aren't named (no engine).
   Labels come from sixng's text search of the game files (needs C:\bin\sixng.exe and the game dump, or SIXNG / SIXNG_GAME);
   every word looked up is kept in data/text_label_cache.json, so a run only searches for words it hasn't seen.
   Usage: node tools/make-vehicle-names.cjs [--offline]   (--offline: cache only; words not in it are reported missing) */
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const D = path.join(__dirname, "..", "data"), rd = (f) => JSON.parse(fs.readFileSync(path.join(D, f), "utf8"));
const CARS = rd("cars.json"), BUILDS = rd("vehicle_builds.json"), LEARNED = rd("learned_standouts.json"), OV = rd("vehicle_names_overrides.json");
const CACHE_F = path.join(D, "text_label_cache.json"), cache = fs.existsSync(CACHE_F) ? JSON.parse(fs.readFileSync(CACHE_F, "utf8")) : {};
const OFFLINE = process.argv.includes("--offline"), SIXNG = process.env.SIXNG || "C:/bin/sixng.exe", MAX = 26;

const CLASS = { "Sports": "Sports", "Supercars": "Supercar", "Muscle Cars": "Muscle", "Sedans": "Sedan", "Vans": "Van", "Pickups": "Pickup", "SUVs": "SUV",
  "Coupes": "Coupe", "Bikes": "Bike", "Off-Road Vehicles": "Off-Road", "Utility": "Utility", "Watercraft": "Boat", "Trucks": "Truck", "Industrial": "Industrial",
  "Emergency": "Emergency", "Transport Vehicles": "Bus", "Military": "Military", "Trains": null, "Other land vehicles": null, "Unclassified": null };
const KIND = { rhino: "Tank", lazer: "Jet", valkyrie: "Helicopter", buzzard: "Helicopter", cargobob: "Helicopter", dodo: "Plane", seasparrow: "Helicopter",
  nimbus: "Jet", mallard: "Plane", maverick: "Helicopter", polmav: "Helicopter", supervolito: "Helicopter", volatus: "Helicopter", swift: "Helicopter",
  shamal: "Jet", jet: "Plane", jet2: "Plane", duster: "Plane", duster2: "Plane", mammatus: "Plane", crake: "Helicopter", "216cstreamer": "Plane",
  dzy80: "Drone", dzy200: "Drone" };
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const modelWord = (name, maker) => name.replace(/\s*\(.*\)$/, "").replace(maker ? new RegExp("^" + reEsc(maker) + "\\s+") : /^$/, "")
  .replace(/\s+'\d\d$/, "").replace(/^'\d\d\s+/, "").trim();
const yearFirst = (name, maker) => { const y = (name.match(/'(\d\d)\b/) || [])[1]; return y ? `'${y} ${modelWord(name, maker)}` : null; };

// 1. candidate words per vehicle
const models = [], byId = new Map();
for (const [hash, [id, name, maker, cls]] of Object.entries(CARS)) {
  const lid = String(id).toLowerCase(); byId.set(id, { name, maker, cls });
  if (cls === "Trailers" || (OV.skipModels || []).includes(id)) continue;
  const ov = OV.models[id], kind = KIND[lid];
  const first = ov ? [ov[0]] : [modelWord(name, maker), yearFirst(name, maker)].filter(Boolean);
  const second = ov ? ov[1] : kind || (cls in CLASS ? CLASS[cls] : null);
  models.push({ id, hash: hash.replace(/^0x/, ""), name, cls, first, second, rule: ov ? "override" : kind ? "type" : "class" });
}
const standouts = new Map();
for (const [ph, [model, name]] of Object.entries(BUILDS.presets || {})) standouts.set(ph, { model, name });
for (const x of [...(BUILDS.specials || []), ...(LEARNED.specials || [])]) { const ph = (x.preset >>> 0).toString(16).padStart(8, "0"); if (x.name && !standouts.has(ph)) standouts.set(ph, { model: x.model, name: x.name }); }

// 2. look words up (cache first)
const want = new Set();
for (const m of models) { m.first.forEach((w) => want.add(w)); if (m.second) want.add(m.second); }
for (const [ph, s] of standouts) { const ov = (OV.standouts || {})[ph]; if (ov) { want.add(ov[0]); if (ov[1]) want.add(ov[1]); } else want.add(s.name); }
want.add("Police"); // the first word of a car in a police look ("Police Tempesta")
const todo = [...want].filter((w) => !(w in cache));
if (todo.length && !OFFLINE) {
  if (!fs.existsSync(SIXNG)) { console.error(`sixng not found at ${SIXNG}: ${todo.length} new word(s) left unlooked-up (use --offline to build anyway)`); process.exit(2); }
  const sx = (args) => JSON.parse(execFileSync(SIXNG, ["--quiet", "text", "data", "--plain", ...args], { encoding: "utf8", maxBuffer: 256 << 20 }));
  const cands = new Map(), low = new Map(todo.map((w) => [w.toLowerCase(), w]));
  for (let i = 0; i < todo.length; i += 60) { process.stderr.write(`searching the game text: ${i}/${todo.length}\r`);
    for (const h of sx(["--limit", "20000", "--find", "^(" + todo.slice(i, i + 60).map(reEsc).join("|") + ")$"]).hits) {
      const k = low.get(h.text.toLowerCase()); if (k) (cands.get(k) || cands.set(k, new Set()).get(k)).add(h.label); } }
  const all = [...new Set([...cands.values()].flatMap((s) => [...s]))], en = new Map();
  for (let i = 0; i < all.length; i += 80) for (const l of sx(["--label", all.slice(i, i + 80).map((h) => "0x" + h).join(",")]).labels) {
    const e = l.found.filter((f) => parseInt(f.table.split("@")[1], 16) < 0x2000000); // English tables
    en.set(l.hash, { texts: [...new Set(e.map((f) => f.text))], tables: e.map((f) => f.table.split("@")[1]) }); }
  const RANK = { "19be010": 2, "1b29010": 1 };
  for (const w of todo) { let best = null;
    for (const h of cands.get(w) || []) { const e = en.get(h); if (!e || e.texts.length !== 1 || e.texts[0] !== w) continue;
      const r = Math.max(0, ...e.tables.map((t) => RANK[t] || 0)); if (r && (!best || r > best.r)) best = { h, r }; }
    cache[w] = best ? "0x" + best.h + (best.r === 1 ? "@1b29010" : "") : null; }
  const sorted = Object.fromEntries(Object.keys(cache).sort().map((k) => [k, cache[k]]));
  fs.writeFileSync(CACHE_F, JSON.stringify(sorted, null, 0).replace(/,"/g, ',\n"') + "\n");
}
const lab = (w) => { const v = w ? cache[w] : null; return v ? parseInt(v.split("@")[0], 16) >>> 0 : 0; };

// 3. resolve
const out = { _about: "Generated by tools/make-vehicle-names.cjs: [first label, second label, first word, second word] per model id and standout id. Do not edit; change data/vehicle_names_overrides.json.", models: {}, standouts: {} }, problems = [];
const finish = (key, f, s, where, label) => {
  if (f && s && f.endsWith(" " + s)) s = null;
  const a = lab(f), b = lab(s), text = [a ? f : null, b ? s : null].filter(Boolean).join(" ");
  if (!a) { problems.push(`${label}: no game text for "${f}"`); return; }
  if (s && !b) problems.push(`${label}: no game text for "${s}" (named "${f}" alone)`);
  if (text.length > MAX && !(OV.allowLong || []).includes(text)) problems.push(`${label}: "${text}" is ${text.length} characters (the phone shows about ${MAX})`);
  out[where][key] = [a, b, a ? f : "", b ? s : ""];
};
for (const m of models) { const f = m.first.find((w) => lab(w)) || m.first[0]; finish(m.id, f, m.second, "models", m.name); }
for (const [ph, s] of standouts) {
  const ov = (OV.standouts || {})[ph];
  if (ov) { finish(ph, ov[0], ov[1], "standouts", s.name); continue; }
  if (lab(s.name)) { finish(ph, s.name, null, "standouts", s.name); continue; }
  const base = out.models[s.model]; if (base) { out.standouts[ph] = base; problems.push(`${s.name}: not game text, uses its model's name "${[base[2], base[3]].filter(Boolean).join(" ")}"`); }
  else problems.push(`${s.name}: no game text, and its model has no name`);
}
if (lab("Police")) { out.police = [lab("Police"), "Police"];
  for (const id of new Set(rd("police_variants.json").variants.filter((v) => v.kind === "police").map((v) => v.model).concat(Object.keys(BUILDS.police || {})))) { const b = out.models[id], t = b ? `Police ${b[2]}` : "";
    if (!b) problems.push(`police look of ${id}: its model has no name`); else if (b[3] !== "Police" && t.length > MAX) problems.push(`police look of ${id}: "${t}" is ${t.length} characters (the phone shows about ${MAX})`); } }
else problems.push("no game text for Police: police looks keep their model's name");
fs.writeFileSync(path.join(D, "vehicle_names.json"), JSON.stringify(out) + "\n");
console.log(`vehicle names: ${Object.keys(out.models).length} models, ${Object.keys(out.standouts).length} standouts${problems.length ? `; ${problems.length} note(s):` : ""}`);
problems.forEach((p) => console.log("  " + p));
