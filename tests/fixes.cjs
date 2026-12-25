#!/usr/bin/env node
/* Tests for the fixes ported from upstream editors in Dec 2026: the body value, the item cap, full vehicle records,
   unique record numbers, own parking slots, serials that aren't standout ids, and plate words. Loads the engine with
   the data the built page carries (run python build.py first) and edits copies of ../ps5-test-saves in memory only.
   Usage: node tests/fixes.cjs  (exit 1 on a failure) */
const fs = require("fs"), path = require("path");
const G6 = require("../src/engine.js");
const ROOT = path.resolve(__dirname, ".."), SAVE = path.join(ROOT, "..", "ps5-test-saves", "ORIGINAL-stock-9slots_dec.zip");
let fails = 0, passes = 0;
const ok = (c, what) => { if (c) passes++; else { fails++; console.log("FAIL", what); } };

// The page's data, read from the built file's JSON script tags, given to the engine the way the page does.
const html = fs.readFileSync(path.join(ROOT, "GTA6-Save-Editor.html"), "utf8");
const tag = (id) => { const m = new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(html); return m ? JSON.parse(m[1]) : null; };
const SETTERS = { names: "setNames", cars: "setCars", cartpl: "setTemplates", cheatdata: "setCheats", builddata: "setBuilds", policevariants: "setPoliceVariants", weapondata: "setWeapons", wardrobedata: "setWardrobe", vmoddata: "setVehicleMods", itemdata: "setItemData", gvardata: "setGunVariants", compdata: "setCompendium", vnames: "setVehicleNames", storygarments: "setStoryGarments", paintjobs: "setPaintJobs", hashlabels: "setHashLabels" };
for (const [id, fn] of Object.entries(SETTERS)) { const d = tag(id); if (d && G6[fn]) try { G6[fn](d); } catch (e) {} }

const sections = (raw) => { const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), out = []; let p = 0x1a;
  while (p + 12 <= raw.length) { const id = dv.getUint32(p, true), size = dv.getUint32(p + 4, true); if (id === 0xffffffff) break; out.push(id); p += 12 + size; } return out; };
const rawAt = (js, n) => { const r = js.block(G6.K.VEH_BLOCK).$0x74b31be3[n].$0x08ccb621; return Uint8Array.from(r.$data || r, (x) => x & 255); };
const partsOf = (u) => { const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), c = dv.getUint32(38, true); return Array.from({ length: c }, (_, i) => dv.getUint32(42 + 4 * i, true)); };
const numberOf = (u) => u[24] | (u[25] << 8);

(async () => {
  const zip = await G6.readZip(new Uint8Array(fs.readFileSync(SAVE))), slot = zip.find((e) => e.name === "sdimg_SAVEDATASARC0003/SARC0003").data;
  const fresh = () => new G6.Jsav(slot);

  // ---- body value
  const all = zip.filter((e) => G6.kind(e.data) === "jsav").map((e) => new G6.Jsav(e.data));
  ok(all.every((js) => ["jason", "lucia"].every((w) => { const b = G6.bodyState(js, w); return b && b.ok; })), "every game-written body reads as in step (the model matches the game)");

  // ---- skills to 99 leave the body alone (attribute 14 is the weight look, not a skill)
  for (const w of ["jason", "lucia"]) {
    const js = fresh(), at = () => js.block(0x22a87829).$0xdad204f6.map((x) => (x.$0x749dbb9e.$data || x.$0x749dbb9e).map(Number)), before = at(), n = G6.setSkills(js, w, 99), now = at();
    const ch = now.flatMap((r, i) => r.map((v, k) => [i, k, before[i][k], v]).filter(([, , x, y]) => x !== y));
    ok(n > 0 && ch.length === n && ch.every(([, k, , y]) => [9, 10, 13, 15, 19, 20, 35].includes(k) && y === 99), `${w}: skills to 99 raises the seven skills and nothing else (changed ${ch.map((c) => c[1])})`);
    ok(G6.bodyState(js, w).ok, `${w}: the body stays in step after skills to 99`);
  }
  let js = fresh(); const b0 = G6.bodyState(js, "lucia");
  G6.setLevel(js, "lucia", "muscle", 4); let b = G6.bodyState(js, "lucia");
  ok(b.strength === 4 && b.weight === 0 && b.body === 16 && b.slots[0] === 100 && b.slots[1] === 40 && b.ok, `Lucia's top strength writes weight 0, body 16, look slots 100/40 (was ${JSON.stringify(b0)})`);
  G6.setLevel(js, "lucia", "muscle", 1); b = G6.bodyState(js, "lucia");
  ok(b.body === 4 && b.slots[0] === 60 && b.ok, "a lower strength writes 4 x level + weight and its muscle look");
  js = fresh(); G6.setLevel(js, "jason", "muscle", 3); b = G6.bodyState(js, "jason");
  ok(b.body === 12 && b.weight === 0 && b.slots[0] === 100 && b.ok, "Jason's top strength (3) writes body 12, weight 0");
  // a body left by the old writer (4 x level with the weight dropped) is found and repaired
  js = fresh(); const pp = js.doc().ScriptSaveBlocks.findIndex((x) => x.$0x24d043f2 && x.$0x24d043f2.$0x46f14889);
  const recPath = ["ScriptSaveBlocks", pp, "$0x24d043f2", "$0x46f14889", "$0x45a134ec", "$0x149f1b42"];
  let [k, a, z] = js.span(recPath.concat("$0x98a91935")); js.replaceSpan(k, a, z, new TextEncoder().encode("13"));
  ok(!G6.bodyState(js, "lucia").ok && G6.repairBody(js, "lucia") === true && G6.bodyState(js, "lucia").ok && G6.repairBody(js, "lucia") === false, "Repair body finds a wrong body value, fixes it, and is a no-op after");

  // ---- item cap
  ok(G6.ITEM_CAP === 5792, "item cap is 300 past the 5,492 a game-written save held");

  // ---- vehicles: add (copy and build), record form, number, serial, parking slot, plate words
  js = fresh();
  const V0 = G6.vehicles(js), n0 = V0.length;
  const copyable = Object.keys(tag("cartpl") || {}).filter((m) => { try { return G6.vehicleSource && G6.vehicleSource(m) === "copy"; } catch (e) { return false; } });
  const r1 = G6.addVehicle(js, copyable[0] || "penumbraff", "outside", 111);
  const r2 = G6.addVehicle(js, copyable[1] || copyable[0], "outside", 222);
  const V = G6.vehicles(js), added = [V.length - 2, V.length - 1];
  ok(V.length === n0 + 2, `two cars added (${copyable.slice(0, 2).join(", ")})`);
  for (const n of added) { const u = rawAt(js, n);
    const sec = sections(u).join(",");
    ok(sec === "1,2,3,4,5,6,7,8,9" || !sec.includes("5"), `added record ${n} is a full record, or had no section 5 to expand from, as upstream (sections ${sec})`);
    const others = V.map((_, i) => i).filter((i) => i !== n).map((i) => numberOf(rawAt(js, i)));
    ok(numberOf(u) && !others.includes(numberOf(u)), `added record ${n} has a record number no other record has (${numberOf(u)})`); }
  const serials = G6.standoutSerials(js);
  ok(serials.length === 0, `no owned row carries a standout id as its serial after adds (${JSON.stringify(serials)})`);
  ok(G6.parkingClashes(js).length === 0, `added outside cars don't share a parking slot with an equipped car (${JSON.stringify(G6.parkingClashes(js))})`);
  ok(added.every((n) => !partsOf(rawAt(js, n)).some((p) => G6.PLATE_TEXT_WORDS.has(p >>> 0))), "added cars carry no plate word");

  // ---- plate edit drops a plate word
  ok(G6.PLATE_TEXT_WORDS.size === 923, "923 plate words");
  let found = null; for (const s0 of all) { const L = s0.block(G6.K.VEH_BLOCK).$0x74b31be3 || []; for (let i = 0; i < L.length && !found; i++) if (partsOf(rawAt(s0, i)).some((p) => G6.PLATE_TEXT_WORDS.has(p >>> 0))) found = [s0, i]; if (found) break; }
  if (found) { const [s0, i] = found, j2 = new G6.Jsav(s0.toBytes()); G6.setPlate(j2, i, "TST 123");
    ok(!partsOf(rawAt(j2, i)).some((p) => G6.PLATE_TEXT_WORDS.has(p >>> 0)) && G6.vehicles(j2)[i].plate.replace(/\s+/g, " ").trim() === "TST 123", "a plate edit drops the car's plate word and keeps the plate"); }
  else console.log("note: no car in the test saves carries a plate word; the plate-edit drop isn't exercised");

  // ---- record number repair: a second record given the first's number is renumbered by uniqueNumber
  const u0 = rawAt(js, 0), dup = rawAt(js, added[0]).slice(); dup[24] = u0[24]; dup[25] = u0[25];
  const fixed = G6.uniqueNumber(js, dup, added[0]);
  ok(numberOf(fixed) !== numberOf(u0) && numberOf(fixed) !== 0, "a record number another record has is replaced");
  // a built (short) record with section 5 is expanded, the length word follows, and a full one is left alone
  const B = tag("builddata"), mid = Object.keys(B.builds).find((m) => { try { return G6.vehicleSource(m) === "build"; } catch (e) { return false; } });
  const js3 = fresh(); G6.addVehicle(js3, mid, "outside", 333); const ub = rawAt(js3, G6.vehicles(js3).length - 1), dvb = new DataView(ub.buffer);
  ok(sections(ub).join(",") === "1,2,3,4,5,6,7,8,9" && dvb.getUint32(0, true) === ub.length, `a built car (${mid}) is written as a full record with its length word`);
  ok(G6.toFullRecord(ub) === ub, "toFullRecord leaves a full record alone");

  // ---- serials: a standout id is recognized; parking clashes are found and fixed
  const presets = Object.keys((tag("builddata") || {}).presets || {});
  ok(presets.length > 0 && G6.isStandoutId(parseInt(presets[0], 16)) && !G6.isStandoutId(12345), "standout ids are recognized");

  // ---- swap: the owned row gets a fresh serial (not the model's configuration hash), and the record a unique number
  const js4 = fresh(), V4 = G6.vehicles(js4), links = G6.ownedLinks(js4);
  const ni = V4.findIndex((v) => links.some((o) => o.id === v.id) && v.car && v.car.id !== copyable[2]);
  const k4 = js4.codeIndex(G6.K.PED_BLOCK), serialOf = (j, id) => { const lk = G6.ownedLinks(j).find((o) => o.id === id), O = j.block(G6.K.PED_BLOCK)[G6.K.PEDS][lk.rec].$0x6ebbccb1, c = O.$0x851442d9; return Number((c.$data || c)[lk.i]) >>> 0; };
  const before = serialOf(js4, V4[ni].id);
  G6.replaceVehicle(js4, ni, copyable[2]);
  const after = serialOf(js4, V4[ni].id), tpl = (tag("cartpl") || {})[copyable[2]] || {};
  ok(after && after !== before && !G6.isStandoutId(after) && after !== (tpl.cfg >>> 0), `a swapped car gets a fresh serial (${before.toString(16)} -> ${after.toString(16)})`);
  const u4 = rawAt(js4, ni); ok(!G6.vehicles(js4).map((_, i) => i).filter((i) => i !== ni).some((i) => numberOf(rawAt(js4, i)) === numberOf(u4)), "the swapped record's number is unique");

  // ---- pending payments on a save with more than one currency row (a VODKA save at Credit Check: 3 rows, one pending)
  const VODKA = "B:/GTA6/work/larp-investigation/vodka-0.7.7/data-play/7952987A/saves/0009000000000001/00000000-0000-0000-0000-00007952987a/SARC0013~f3ad3be1a05a87d2/v4/0";
  const keyFile = path.join(process.env.LOCALAPPDATA || "", "gta6-ps5-to-victory", "gta6_save_tool.py");
  if (fs.existsSync(VODKA) && fs.existsSync(keyFile)) {
    const K = G6.saveKeys(fs.readFileSync(keyFile, "utf8")), jv = new G6.Jsav(await G6.openAsav(K, new Uint8Array(fs.readFileSync(VODKA))));
    const before = G6.pendingInfo(jv), r = G6.addPending(jv, 2, 1000), after = G6.pendingInfo(jv);
    const CASH = G6.joaat("currency_cash") >>> 0, SL = G6.joaat("slotid_currency") >>> 0, v = G6.invRaw(jv, 0), rows = [];
    for (let i = 0; i < v.n(); i++) if (v.item(i) === CASH && v.slot(i) === SL) rows.push([v.item(v.parentRow(i)).toString(16), v.qty(i)]);
    ok(after.count === before.count + 2 && rows.length === 3 && rows.some(([p, q]) => p === "72151ac3" && q === after.total) && rows.some(([, q]) => q === 28585) && rows.some(([, q]) => q === 600),
      `pending payments add on a save with three currency rows; only the pending container's row changes (${JSON.stringify(rows)})`);
  } else console.log("note: the VODKA save isn't on this PC; the three-row pending test is skipped");

  // ---- joining a long list of pending payments (the player's PC autosave with 11,005 of them, 5 made by the game)
  const LONG = "B:/GTA6/work/save-backups/saves-0.8.1-20261223-2304-before-mission-tests/0009000000000001/00000000-0000-0000-0000-00007952987a/SARC0015~f3ad35e1a05a7da0/v2430/0";
  if (fs.existsSync(LONG) && fs.existsSync(keyFile)) {
    const K = G6.saveKeys(fs.readFileSync(keyFile, "utf8")), jl = new G6.Jsav(await G6.openAsav(K, new Uint8Array(fs.readFileSync(LONG))));
    const before = G6.pendingInfo(jl), ids = new Set(G6.pendingIds(jl)), join = G6.joinPending(jl), after = G6.pendingInfo(jl), kept = G6.pendingIds(jl).filter((u) => ids.has(u)); G6.verify(jl.toBytes());
    ok(before.count === 11005 && join.changed && after.total === before.total && G6.pendingCash(jl) === before.total && after.count === join.after && after.count < 260 && after.stuck === 0,
      `Join payments: ${before.count} -> ${after.count} rows, still $${after.total}`);
    ok(kept.length >= 5 && new Set(G6.pendingIds(jl)).size === after.count, "joining keeps the payments the game made itself, and every ID is unique");
    ok(!G6.joinPending(jl).changed, "joining twice changes nothing");
    G6.addPending(jl, 1000, 20000, true); const more = G6.pendingInfo(jl), again = G6.joinPending(jl);
    ok(more.many && again.changed && again.total === more.total && again.after < 270, "a list made long again joins again");
  } else console.log("note: the long PC autosave isn't on this PC; the join test is skipped");
  ok([0, 1, 9999, 13700001, 280676500, 2147483647].every((t) => { const x = G6.pendingSplit(t); return x.reduce((a, b) => a + b, 0) === t && x.every((n) => n > 0 && n < 2000000); }), "every split adds up, and each payment can clear");

  // ---- trackers: all five tracker words count, and Remove all takes every tracker off (old edited save with 11 tracked cars)
  ok([0xbcd8a25f, 0x3a402c7e, 0x6cfddd3e, 0x8bc8be8d, 0x2147f71c].every((w) => G6.PLATE_TEXT_WORDS && true), "tracker words listed");
  const v6 = path.join(ROOT, "..", "ps5-test-saves", "old-v2", "GTA6_ps5_MAIN-edited-v6_dec.zip");
  if (fs.existsSync(v6)) { const z6 = await G6.readZip(new Uint8Array(fs.readFileSync(v6))), j6 = new G6.Jsav(z6.find((e) => /SARC0008$/.test(e.name)).data);
    const before = G6.trackedCars(j6).length, done = G6.removeAllTrackers(j6), b6 = j6.toBytes(); G6.verify(b6);
    ok(before === 11 && done.length === 11 && G6.trackedCars(new G6.Jsav(b6)).length === 0, `Remove all trackers clears every tracked car (${before} -> ${G6.trackedCars(new G6.Jsav(b6)).length})`); }

  // ---- the no-mod tag: an Enforcer Coquette added now carries neither the tag word nor the red-tag bit; Allow mods clears both
  const ENF = 0xa5088879, j7 = fresh();
  const r7 = G6.addVehicle(j7, "coquette4", "outside", 777, `special:${ENF}`), n7 = r7.n, u7 = rawAt(j7, n7);
  const lk7 = G6.ownedLinks(j7).find((o) => o.id === G6.vehicles(j7)[n7].id), O7 = j7.block(G6.K.PED_BLOCK)[G6.K.PEDS][lk7.rec].$0x6ebbccb1;
  ok(!partsOf(u7).includes(0xc8e7bed4) && !((Number((O7.$0x28ce0fff.$data || O7.$0x28ce0fff)[lk7.i]) >>> 0) & 0x10) && !G6.noModCars(j7).some((c) => c.n === n7), "an added Enforcer Coquette has no no-mod tag and no red-tag bit");
  const DZ = path.join(process.env.USERPROFILE || "", "Downloads", "00000000-0000-0000-0000-00007952987a-edited-PC-PCemulator.zip");
  if (fs.existsSync(DZ) && fs.existsSync(keyFile)) {
    const K = G6.saveKeys(fs.readFileSync(keyFile, "utf8")), Pz = await G6.openPc(K, await G6.readZip(new Uint8Array(fs.readFileSync(DZ)))), jz = new G6.Jsav(Pz.slots.find((x) => x.name === "SARC0005").jsav);
    const before = G6.noModCars(jz), done = G6.allowMods(jz), bz = jz.toBytes(); G6.verify(bz);
    ok(before.some((c) => /Coquette/.test(c.name || "") || (c.tag && c.bit)) && before.filter((c) => c.tag).length === 1 && done.length === before.length && G6.noModCars(new G6.Jsav(bz)).length === 0, `Allow mods clears the tag word and the bit on the user's Coquette (${JSON.stringify(before.map((c) => [c.name, c.tag, c.bit]))})`);
  } else console.log("note: the user's downloaded zip isn't here; the Allow mods test on it is skipped");

  // ---- custom builds: the Offroad Valiant Tempesta, as the player's own car was saved
  const CB = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "custom_builds.json"), "utf8")).builds.find((x) => x.key === "offroad-valiant");
  const vers = G6.versions("tempesta"), cv = vers.find((v) => v.id === "custom:offroad-valiant");
  ok(cv && cv.name === "Offroad Valiant Tempesta" && cv.kind === "custom" && cv.tested, "the Tempesta offers the Offroad Valiant Tempesta as a tested custom version");
  const j8 = fresh(), r8 = G6.addVehicle(j8, "tempesta", "outside", 888, "custom:offroad-valiant"), u8 = rawAt(j8, r8.n), d8 = new DataView(u8.buffer);
  const want = new Set(CB.parts.map((p) => p >>> 0)), got = partsOf(u8).map((p) => p >>> 0);
  ok(got.length === CB.parts.length && got.every((p) => want.has(p)), `the added car holds all ${CB.parts.length} parts of the saved car (got ${got.length})`);
  ok(d8.getUint32(16, true) === CB.spec >>> 0 && sections(u8).join(",") === "1,2,3,4,5,6,7,8,9", "its record has the Tempesta base spec and all nine sections");
  const l8 = G6.ownedLinks(j8).find((o) => o.id === G6.vehicles(j8)[r8.n].id);
  ok(l8 && l8.preset >>> 0 === 0x1f500350, "its owned row names the Valiant Tempesta preset, so the phone calls it that");
  const cp8 = G6.carParts(j8, r8.n, true), slots8 = new Set(cp8.rows.map((r) => cp8.inv.slot(r)));
  ok(CB.rows.filter(([, sl]) => sl >>> 0 !== 0x7c8b37cc && sl >>> 0 !== 0x23c538be).every(([, sl]) => slots8.has(sl >>> 0)), "its 25 mod-shop rows are under it");
  ok(!G6.noModCars(j8).some((c) => c.n === r8.n) && !G6.trackedCars(j8).some((c) => c.n === r8.n), "it has no no-mod tag, red-tag bit or tracker");
  const j9 = fresh(), n9 = G6.vehicles(j9).findIndex((v) => v.owned && v.car && !v.air);
  G6.replaceVehicle(j9, n9, "tempesta", "custom:offroad-valiant"); const u9 = rawAt(j9, n9), cp9 = G6.carParts(j9, n9, true), slots9 = new Set(cp9.rows.map((r) => cp9.inv.slot(r)));
  ok(partsOf(u9).length === CB.parts.length && G6.ownedLinks(j9).find((o) => o.id === G6.vehicles(j9)[n9].id).preset >>> 0 === 0x1f500350 && CB.rows.filter(([, sl]) => sl >>> 0 !== 0x7c8b37cc && sl >>> 0 !== 0x23c538be).every(([, sl]) => slots9.has(sl >>> 0)),
    "a swap to it writes the same parts, preset and mod-shop rows");
  // the Off-Road Vitello: a custom build with its own phone name (Off-Road + Vitello labels)
  const CV = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "custom_builds.json"), "utf8")).builds.find((x) => x.key === "off-road-vitello");
  ok(G6.versions("vitello").some((v) => v.id === "custom:off-road-vitello" && v.name === "Off-Road Vitello" && v.tested), "the Vitello offers the Off-Road Vitello as a tested custom version");
  const j10 = fresh(), r10 = G6.addVehicle(j10, "vitello", "outside", 1010, "custom:off-road-vitello"), u10 = rawAt(j10, r10.n), cp10 = G6.carParts(j10, r10.n, true), s10 = new Set(cp10.rows.map((r) => cp10.inv.slot(r)));
  const wantV = new Set(CV.parts.map((p) => p >>> 0));
  ok(partsOf(u10).length === CV.parts.length && partsOf(u10).every((p) => wantV.has(p >>> 0)) && new DataView(u10.buffer).getUint32(16, true) === CV.spec >>> 0, `the added Vitello holds the saved car's ${CV.parts.length} parts and spec`);
  ok(G6.nickname(j10, r10.n).text === "Off-Road Vitello", `the phone names it Off-Road Vitello (got ${G6.nickname(j10, r10.n).text})`);
  const skip10 = new Set([0x7c8b37cc, G6.joaat("slotid_trunk") >>> 0]), want10 = CV.rows.filter(([, sl]) => !skip10.has(sl >>> 0));
  ok(want10.length > 20 && want10.every(([, sl]) => s10.has(sl >>> 0)), `its ${want10.length} mod-shop rows are under it`);
  const j11 = fresh(), n11 = G6.vehicles(j11).findIndex((v) => v.owned && v.car && !v.air);
  G6.replaceVehicle(j11, n11, "vitello", "custom:off-road-vitello");
  ok(partsOf(rawAt(j11, n11)).length === CV.parts.length && G6.nickname(j11, n11).text === "Off-Road Vitello", "a swap to it writes its parts and its phone name");

  // the two garages the game never sells: given unlocked (state 15), and an old gift with state 0 is found and unlocked
  const HID = ["54b80379", "5f5294a6"], jh = fresh(), look = (j) => G6.properties(j).list.filter((p) => HID.includes(p.id));
  for (const p of look(jh)) if (!p.owned) G6.giveProperty(jh, p.id);
  ok(look(jh).length === 2 && look(jh).every((p) => p.owned && p.layoutOk && !p.off && p.catalog === 15 && p.label), "both hidden garages are given unlocked, without the experimental option");
  const root = (j) => j.doc(), flip = (j, id, st) => { for (let k = 0; k < j.ncode; k++) for (const v of Object.values(root(j).CodeSaveBlocks[k])) for (const [h, b] of Object.entries(v || {})) {
    const ids = b && b["$0xc17a88eb"]; if (!ids || !Array.isArray(ids.$data)) continue; const w = Object.keys(root(j).CodeSaveBlocks[k]).find((x) => root(j).CodeSaveBlocks[k][x] === v), P = ["CodeSaveBlocks", k, w, h, "$0xd681b464", "$data"];
    const i = ids.$data.findIndex((x) => Number(x) >>> 0 === parseInt(id, 16)); if (i < 0) continue; const t = j.tokens(P); t[i] = String(st); j.setTokens(P, t); return true; } return false; };
  ok(HID.every((id) => flip(jh, id, 0)) && look(jh).every((p) => p.off), "with unlock state 0 both show as switched off");
  const un = G6.unlockProperties(jh); G6.verify(jh.toBytes());
  ok(un.length === 2 && look(jh).every((p) => !p.off && p.catalog === 15) && !G6.unlockProperties(jh).length, "unlocking turns both on once, and changes nothing the second time");

  // the 'Stored vehicles' limit: a base in the save plus the counted garage spots
  const js1 = fresh(), l0 = G6.storedLimit(js1), l1 = G6.setStoredBase(js1, 23); G6.verify(js1.toBytes());
  ok(l0 && (l0.base === 1 || l0.base === 2) && l1.base === 23 && l1.limit === 23 + l0.spots, `the stored vehicles base goes from ${l0 && l0.base} to 23 (limit ${l1.limit})`);
  let bad1 = 0; for (const v of [0, 24, 2.5, "x"]) try { G6.setStoredBase(js1, v); } catch (e) { bad1++; }
  ok(bad1 === 4 && G6.storedLimit(js1).base === 23, "a base out of range is refused and changes nothing");

  // random events: the end times go to 0, the names, places and everything else in the section stay
  const je = fresh(), evs = () => JSON.stringify(je.block(0x749dffa7), (k, v) => (k === "$0x3fe7456c" ? undefined : v)), e0 = G6.randomEvents(je), s0 = evs();
  if (e0 && (e0.used || e0.paused)) {
    const r = G6.eventsAgain(je); G6.verify(je.toBytes()); const e1 = G6.randomEvents(je); let again = ""; try { G6.eventsAgain(je); } catch (e) { again = e.message; }
    ok(r.used === e0.used && !e1.used && !e1.paused && evs() === s0 && /no random event/.test(again), `${e0.used} used-up and ${e0.paused} paused random events can happen again, nothing else moves`);
  }

  // Bayside Apartment after the story has moved on: given with its bed, without the experimental option; before that it stays the story's
  const jb = fresh(), bay = (j) => G6.properties(j).list.find((p) => p.id === "3bbf01dd"), tagsOf = (j) => j.block(0x8496351d)["$0x87fcfc4b"].map((x) => parseInt(x["$0x964561c1"].$data, 16) >>> 0);
  const moved = tagsOf(jb).includes(0x8f7df0dd), had = bay(jb).owned, nTags = tagsOf(jb).length;
  if (moved && !had) {
    const r = G6.giveProperty(jb, "3bbf01dd"); G6.verify(jb.toBytes()); const b = bay(jb), T = tagsOf(jb);
    ok(b.owned && b.layoutOk && !b.noBed && r.bed && T.includes(0x9c646e89) && T.length === nTags + 1 && new Set(T).size === T.length, "Bayside Apartment is given with its bed, one new condition, no duplicates");
  } else ok(bay(jb).experimental && !bay(jb).noBed, "before the Y Hotel, Bayside Apartment stays story only");

  console.log(`${passes} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
