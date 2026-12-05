#!/usr/bin/env node
/* AHOL street-art test: the game counts 11 pieces, the save keeps 112 entries (streetartaholtrashloc001..112).
   Takes the user's game-written ALL re-save (POST_TESTING slot 9, which has entry 102 found and shows 1/11) and marks
   entries 001-005 found too (6 entries in all). Read the Collections count: 6/11 = one entry per piece; 2/11 = entries
   001-005 are one piece; 1/11 = those entries don't count; 11/11 = any entry completes it. Writes test-builds/ahol-test.zip. */
const fs = require("fs"), path = require("path"), G6 = require("../src/engine.js");
const ROOT = path.resolve(__dirname, ".."), SRC = path.join(ROOT, "test-builds", "slot-pack-v6-POST_TESTING_dec", "sdimg_SAVEDATASARC0009");
G6.setNames(JSON.parse(fs.readFileSync(path.join(ROOT, "data", "names.json"), "utf8")));
(async () => {
  const entries = [];
  (function walk(d, rel) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name), r = rel ? `${rel}/${f.name}` : f.name;
    if (f.isDirectory()) walk(p, r); else entries.push({ name: `sdimg_SAVEDATASARC0009/${r}`, data: new Uint8Array(fs.readFileSync(p)) }); } })(SRC, "");
  const e = entries.find((x) => /\/SARC0009$/.test(x.name)), js = new G6.Jsav(e.data);
  console.log("before", JSON.stringify(G6.streetArt(js)));
  console.log("marked", JSON.stringify(G6.completeStreetArt(js, [1, 2, 3, 4, 5])));
  e.data = js.toBytes(); const chk = new G6.Jsav(e.data); console.log("after", JSON.stringify(G6.streetArt(chk)), "100%", G6.completion(chk).computed.toFixed(2));
  fs.writeFileSync(path.join(ROOT, "test-builds", "ahol-test.zip"), await G6.writeZip(entries));
  console.log("wrote test-builds/ahol-test.zip");
})();
