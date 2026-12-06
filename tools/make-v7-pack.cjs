#!/usr/bin/env node
/* Test pack v7 (6 Dec 2026): car nicknames, cardio/focus at 5, the relationship past the story lock, criminal profile
   tier edges, stunt jump challenges. Base: the user's latest game-written save (Victory slot 10, decrypted).
   Container: a Garlic second-layer decrypted zip; each slot's SARC, chives.dat (title + the save encrypted in, so
   Victory converters see it) and param.sfo SUBTITLE are replaced.
   Usage: node tools/make-v7-pack.cjs <base JSAV> <garlic _dec zip> <out dir> */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const G6 = require("../src/engine.js"), P = require("./make-slot-pack.cjs");
const V = require("./make-slot-pack-v4.cjs"); // slot markers: Lucia's cash $10,000 + $1,111 per slot, bank $1,999,900 + $11 per slot
const [BASE, ZIP, OUT] = process.argv.slice(2);
const html = fs.readFileSync(path.join(__dirname, "..", "GTA6-Save-Editor.html"), "utf8");
const blob = (id) => { const a = html.indexOf(`id="${id}">`), s = html.indexOf(">", a) + 1; return JSON.parse(html.slice(s, html.indexOf("</script>", s))); };
G6.setNames(blob("names")); G6.setCars(blob("cars")); G6.setTemplates(blob("cartpl")); G6.setBuilds(blob("builddata")); G6.setWardrobe(blob("wardrobedata")); G6.setItemData(blob("itemdata")); G6.setCompendium(blob("compdata")); G6.setHashLabels(blob("hashlabels"));
const word = (list, w) => G6.NICK[list].find((x) => x[1] === w)[0];
const carN = (js, re) => G6.vehicles(js).findIndex((v) => v.car && re.test(v.car.name) && G6.nickname(js, v.n));
const profile = (j, l) => (js) => { G6.setProfile(js, "jason", j); G6.setProfile(js, "lucia", l); return [`Jason profile ${j}`, `Lucia profile ${l}`]; };
const TESTS = [
  ["NICKNAMES", (js) => { const out = [];
    const set = (re, a, b, what) => { const n = carN(js, re); if (n < 0) { out.push(`no ${re} car`); return; } const r = G6.setNickname(js, n, a, b); out.push(`${G6.vehicles(js)[n].car.name}: ${what} -> ${r.text}`); };
    set(/Growler/, word("first", "Sweaty"), word("second", "Rizzler"), "two list words");
    set(/Tempesta/, word("first", "Turbo"), word("first", "Turbo"), "first-list word in both places");
    set(/Ganado/, word("second", "Monster"), word("first", "Deadass"), "words in swapped lists");
    set(/Emerus/, 0xbde010d8, word("second", "Van"), "a game text that is not a nickname word (Vice City Real Estate)");
    set(/Burrito/, G6.joaat("my custom name") >>> 0, word("second", "Wagon"), "a made-up hash (custom text)");
    set(/Contender/, word("first", "Big"), 0, "one word only");
    return out; }],
  ["CARDIO+FOCUS 5", (js) => { G6.setDanger(true); for (const w of ["jason", "lucia"]) { G6.setLevel(js, w, "cardio", 4); G6.setLevel(js, w, "focus", 4); } G6.setDanger(false); return ["cardio and focus stored 4 (shows 5) for both"]; }],
  ["RELATIONSHIP 4/4", (js) => { const r = G6.forceRelationship(js, 3, 100); return [`relationship level ${r.before.relLevel} -> 3 (shows 4, Hot Together), score ${r.before.relationship} -> 100, lock cleared`]; }],
  ["PROFILE 0 | -24.75", profile(0, -24.75)],
  ["PROFILE -25.25 | -49.75", profile(-25.25, -49.75)],
  ["PROFILE -50.25 | -74.75", profile(-50.25, -74.75)],
  ["PROFILE -75.25 | -99.75", profile(-75.25, -99.75)],
  ["PROFILE -100 | 0.25", profile(-100, 0.25)],
  ["STUNT CHALLENGES", (js) => { const r = G6.complete(js, ["stunts"]); return [`complete stunts: ${JSON.stringify(r.done)}`]; }],
];
(async () => {
  if (fs.existsSync(OUT)) throw new Error(`${OUT} exists; move it away first (this tool never deletes)`);
  const kf = path.join(process.env.LOCALAPPDATA, "gta6-ps5-to-victory", "gta6_save_tool.py"), kb = fs.readFileSync(kf);
  if (crypto.createHash("sha256").update(kb).digest("hex") !== G6.SAVE_TOOL.sha256) throw new Error("key file is not the reviewed version");
  const keys = G6.saveKeys(kb.toString("utf8"));
  const out = (await G6.readZip(new Uint8Array(fs.readFileSync(ZIP)))).map((e) => ({ ...e }));
  const base = new Uint8Array(fs.readFileSync(BASE)), md = ["# Test pack v7", "", "Base: the Victory slot 10 save (6 Dec). One test per slot; the in-game title says which.", ""];
  for (let s = 0; s < TESTS.length; s++) {
    const [title, fn] = TESTS[s], slot = `SARC000${s}`, dir = `sdimg_SAVEDATA${slot}`;
    const js = new G6.Jsav(base.slice()), notes = [...fn(js), ...V.marks(js, s)], data = js.toBytes(); G6.verify(data);
    const se = out.find((e) => e.name === `${dir}/${slot}`), ce = out.find((e) => e.name === `${dir}/chives.dat`), sfo = out.find((e) => e.name === `${dir}/sce_sys/param.sfo`);
    if (!se || !ce || !sfo) throw new Error(`${dir} missing in the zip`);
    se.data = data; ce.data = await G6.encryptIntoChives(keys, P.relabelChives(ce.data, title, 100), data); sfo.data = P.setSfoString(sfo.data, "SUBTITLE", title);
    md.push(`## ${slot}: ${title}`, ...notes.map((n) => `- ${n}`), ""); console.log(slot, title, "|", notes.join("; "));
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "v7-pack_dec.zip"), await G6.writeZip(out));
  fs.writeFileSync(path.join(OUT, "README.md"), md.join("\n"));
  console.log("wrote", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
