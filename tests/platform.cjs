#!/usr/bin/env node
/* Tests for PS5 / PC (VIctory-style) detection and the two export paths. Reads the saves in ../ps5-test-saves and never
   writes them. Needs the save key file: %LOCALAPPDATA%\gta6-ps5-to-victory\gta6_save_tool.py (the one ps5-to-victory
   keeps), else it is fetched from the pinned URL the editor uses. Usage: node tests/platform.cjs  (exit 1 on a failure) */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const G6 = require("../src/engine.js");
const ROOT = path.resolve(__dirname, ".."), SAVES = path.join(ROOT, "..", "ps5-test-saves");
const PS5_ZIP = path.join(SAVES, "ORIGINAL-stock-9slots_dec.zip"), PC_ZIP = path.join(SAVES, "victory", "PS5 save for Victory import.zip");
let fails = 0, passes = 0;
const ok = (cond, what) => { if (cond) passes++; else { fails++; console.log("FAIL", what); } };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const hdrVer = (u8) => (G6.asavHeader(u8) || {}).version;

async function keys() {
  const local = path.join(process.env.LOCALAPPDATA || "", "gta6-ps5-to-victory", "gta6_save_tool.py");
  let text = fs.existsSync(local) ? fs.readFileSync(local, "utf8") : null;
  const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");
  if (!text || sha(text) !== G6.SAVE_TOOL.sha256) text = await (await fetch(G6.SAVE_TOOL.url)).text();
  if (sha(text) !== G6.SAVE_TOOL.sha256) throw new Error("key file doesn't match the pinned SHA-256");
  return G6.saveKeys(text);
}
const readZip = (p) => G6.readZip(new Uint8Array(fs.readFileSync(p)));
const cashOf = (jsav) => G6.money(new G6.Jsav(jsav), 1).wallet.amount;
function editCash(jsav, v) { const js = new G6.Jsav(jsav); G6.setCash(js, 1, v); const b = js.toBytes(); G6.verify(b); return b; }

(async () => {
  for (const f of ["names.json", "cars.json"]) { const p = path.join(ROOT, "data", f); if (fs.existsSync(p)) G6[f === "names.json" ? "setNames" : "setCars"](JSON.parse(fs.readFileSync(p, "utf8"))); }
  const K = await keys(), ps5 = await readZip(PS5_ZIP), pc = await readZip(PC_ZIP);

  // ---- detection
  ok(G6.detectPlatform(ps5) === "ps5", "PS5 Garlic zip detected as ps5");
  ok(G6.detectPlatform(pc) === "pc", "Victory import zip detected as pc");
  ok(G6.pcLayout(pc) === "victory", "Victory zip layout is victory");
  ok(G6.detectPlatform([{ name: "notes.txt", data: new TextEncoder().encode("hello") }]) === null, "a random file is neither");
  const mandy = pc.filter((e) => !e.name.endsWith("/")).map((e) => ({ name: e.name.replace(/^saves\//, ""), data: e.data }));
  ok(G6.detectPlatform(mandy) === "pc" && G6.pcLayout(mandy) === "mandy", "Mandy backup layout (paths from the user folder)");
  const larp = pc.filter((e) => !e.name.endsWith("/")).map((e) => ({ name: e.name.replace(/^saves\/[^/]+\/[^/]+\//, "B:\\GTA6\\Larp\\data\\x\\").replace(/\//g, "\\"), data: e.data }));
  ok(G6.detectPlatform(larp) === "pc", "a Larp save folder with Windows paths is pc");
  const pcSlot0 = pc.find((e) => /SARC\d+~[^/]+\/v\d+\/0$/.test(e.name));
  ok(G6.detectPlatform([{ name: "0", data: pcSlot0.data }]) === "pc", "a loose PC ASAV file is pc");
  ok(G6.detectPlatform([{ name: "SARC0000", data: G6.chivesAsav(ps5.find((e) => e.name === "sdimg_SAVEDATASARC0000/chives.dat").data) }]) === null, "a loose PS5 ASAV is not taken for pc");

  // ---- PC containers and opening
  const cont = G6.pcContainers(pc);
  ok(cont.bad.length === 0 && cont.containers.some((c) => c.name === "Player") && cont.containers.some((c) => /^SARC/.test(c.name)), "PC containers read and validated");
  const damaged = pc.map((e) => (e.name === pcSlot0.name ? { ...e, data: Uint8Array.from(e.data, (b, i) => (i === 500 ? b ^ 1 : b)) } : e));
  ok(G6.pcContainers(damaged).bad.length === 1, "a container whose files disagree is refused");
  const P = await G6.openPc(K, pc);
  ok(P.slots.length >= 1 && G6.kind(P.slots[0].jsav) === "jsav", "openPc decrypts the story save to JSAV");
  ok(P.keep.some((c) => c.name === "Player"), "openPc keeps the profile");
  const loose = await G6.openPc(K, [{ name: "0", data: pcSlot0.data }]);
  ok(loose.slots.length === 1 && loose.slots[0].name === P.slots[0].name, "loose file named from its header");

  // ---- retarget: PS5 -> PC -> PS5 is byte-identical, and the body is unchanged
  const ch0 = ps5.find((e) => e.name === "sdimg_SAVEDATASARC0000/chives.dat"), a1 = G6.chivesAsav(ch0.data);
  const a2 = await G6.retargetAsav(K, a1, 2), back = await G6.retargetAsav(K, a2, 1);
  ok(hdrVer(a2) === 2 && hdrVer(back) === 1 && same(back, a1), "retarget v1 -> v2 -> v1 gives the original bytes");
  ok(same(await G6.openAsav(K, a2), ps5.find((e) => e.name === "sdimg_SAVEDATASARC0000/SARC0000").data), "the PC copy decrypts to the PS5 slot's JSAV");

  // ---- PS5 source -> PC export, edited
  const sarc0 = ps5.find((e) => e.name === "sdimg_SAVEDATASARC0000/SARC0000").data, edited = editCash(sarc0, 12345);
  const now = 1797000000, f0 = await G6.sealAsav(K, a1, edited, { version: 2, now });
  ok(hdrVer(f0) === 2 && (G6.asavHeader(f0) || {}).time === now, "sealed PC save: version 2, date set to now");
  for (const target of ["victory", "mandy", "larpcity", "direct"]) {
    const files = G6.pcExport([{ name: "SARC0000", f0 }], { target, keep: P.keep, now }), zip = await G6.readZip(await G6.writeZip(files));
    ok(G6.detectPlatform(zip) === "pc", `${target}: the exported zip is detected as pc`);
    const back2 = await G6.openPc(K, zip), s = back2.slots.find((x) => x.name === "SARC0000");
    ok(s && same(s.jsav, edited) && cashOf(s.jsav) === 12345, `${target}: the edit round-trips through the PC zip`);
    const layout = G6.pcLayout(zip);
    ok(layout === (target === "direct" ? "direct" : target), `${target}: the zip reads back as the same layout (${layout})`);
    if (target === "victory") ok(zip.some((e) => e.name === "saves/") && zip.some((e) => /Player~/.test(e.name)), "victory: folder entries and the profile are in");
    if (target === "larpcity") ok(zip.some((e) => e.name.endsWith(`/v${now}/blobs`)) && zip.every((e) => e.name.startsWith("7952987A/saves/")), "larpcity: data-folder paths, version = now, blobs");
    if (target === "direct") ok(!zip.some((e) => /blobs$|Player~/.test(e.name)), "direct: no blobs, no profile");
  }

  // ---- PS5 source -> PS5 (unchanged behaviour): chives.dat re-encrypted with the date bumped
  const ch1 = await G6.encryptIntoChives(K, ch0.data, edited, now), h1 = G6.asavHeader(G6.chivesAsav(ch1));
  ok(h1.version === 1 && h1.time === now && same(await G6.openAsav(K, G6.chivesAsav(ch1)), edited), "PS5 chives.dat: version 1, edited body, date bumped");

  // ---- PC source -> PC, edited (the original PC header is the template)
  const ps = P.slots[0], pcEdited = editCash(ps.jsav, 777), pcF0 = await G6.sealAsav(K, ps.asav, pcEdited, { now });
  ok(hdrVer(pcF0) === 2 && G6.asavHeader(pcF0).title === ps.title && G6.asavHeader(pcF0).time === now, "PC re-seal keeps version 2 and title, bumps the date");
  const rt = await G6.openPc(K, await G6.readZip(await G6.writeZip(G6.pcExport([{ name: ps.name, f0: pcF0 }], { target: "victory", keep: P.keep, now }))));
  ok(cashOf(rt.slots[0].jsav) === 777, "PC -> PC: the edit is there after export and reopen");

  // ---- PC source -> PS5, on the PS5 template
  const v1 = await G6.sealAsav(K, ps.asav, pcEdited, { version: 1, now });
  const R = G6.ps5FromTemplate(ps5, [{ name: ps.name, jsav: pcEdited, asav: v1 }, { name: "SARC0013", jsav: pcEdited, asav: v1 }, { name: "SARC0015", jsav: pcEdited, asav: v1 }]);
  ok(R.done.length === 1 && R.done[0] === ps.name, "PC -> PS5: the slot the template has is written");
  ok(R.skipped.some((x) => x.name === "SARC0013") && R.skipped.some((x) => x.name === "SARC0015"), "PC -> PS5: a missing slot and the autosave are skipped");
  const dir = `sdimg_SAVEDATA${ps.name}`, get = (n) => R.entries.find((e) => e.name === `${dir}/${n}`).data;
  ok(same(get(ps.name), pcEdited), "PC -> PS5: the decrypted slot file is the edited save");
  const cA = G6.chivesAsav(get("chives.dat"));
  ok(hdrVer(cA) === 1 && same(await G6.openAsav(K, cA), pcEdited) && G6.asavHeader(cA).time === now, "PC -> PS5: chives.dat holds the edited save as version 1, date bumped");
  const sfo = G6.sfo(get("sce_sys/param.sfo"));
  ok(sfo.SUBTITLE === ps.title.slice(0, sfo.SUBTITLE.length) && sfo.SUBTITLE.length > 0 && sfo.SAVEDATA_LIST_PARAM === ps.list, "PC -> PS5: param.sfo shows the PC save's title and percent");
  ok(G6.detectPlatform(R.entries) === "ps5" && R.entries.length === ps5.length, "PC -> PS5: the result is a full PS5 zip");
  ok(R.entries.filter((e) => e.name.startsWith("sdimg_SAVEDATASARC0001/")).every((e) => same(e.data, ps5.find((x) => x.name === e.name).data)), "PC -> PS5: other slots are untouched");
  let threw = false; try { G6.ps5FromTemplate(pc, []); } catch (e) { threw = true; } ok(threw, "PC -> PS5: a PC zip is refused as the template");

  console.log(`${passes} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
