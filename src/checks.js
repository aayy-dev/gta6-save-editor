/* Read-only save checker (FORK_PLAN P2). Takes a parsed G6.Jsav and returns findings; never edits.
   Levels: "error" = known to break saves or the editor's assumptions; "warn" = differs from game-written saves,
   impact unknown; "info" = worth knowing. Crash-related rules start as warnings until PS5 tests decide them.
   Every rule says where its threshold comes from. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./engine.js"));
  else root.G6Checks = factory(typeof G6 !== "undefined" ? G6 : root.G6); // G6 is a top-level const in the page, not a window property
})(typeof self !== "undefined" ? self : this, function (G6) {
  const K = G6.K;
  const LISTS = [K.INV].concat(G6.MONEY.SUBLISTS);
  const VEH_LIST = "$0x6ebbccb1", SERIAL = "$0x851442d9", SPOT = "$0xb4ca9f4d";
  // Baselines from game-written saves (all 44 unedited/game-resaved JSAV slots in ps5-test-saves).
  const STATS_BASELINE = { "$0x085ee24c": 6479, "$0x40ee3695": 5696 };
  const GAME_SHARED_GUIDS = 1;             // GUIDs the game itself shares between Jason and Lucia
  const AUTOSAVE_LIMIT = 2080000;          // NotHGM's re-pack margin for the 2 MiB autosave slot (savedit.py:27-32)
  const ITEMS_WARN = 5492, ITEMS_MAX = 5792; // 5,492 = most in a game-written PS5 save; edits may add 300 past it (Save Garage 1.55.0 money.py)
  const CASH_ROWS_WARN = 120;              // working saves have <= 110 cash rows; Garlic's $999M layout has ~676
  const PHONE_MAX = 40;                    // NotHGM garage.py:343, neon-tide save.rs:193
  const NON_ROAD = new Set(["Aircraft", "Military", "Watercraft", "Trains", "Trailers"]);

  const tail = (x) => (Array.isArray(x) ? [] : ["$data"]);
  function pedPath(js, rec) {
    const k = js.codeIndex(K.PED_BLOCK);
    return (...r) => ["CodeSaveBlocks", k, K.WRAP, `$${G6.hex8(K.PED_BLOCK)}`, K.PEDS, rec, ...r];
  }
  // Raw text tokens: GUIDs and serials are 64/32-bit integers that JSON.parse can round.
  function lists(js, rec) {
    const ped = ((js.block(K.PED_BLOCK) || {})[K.PEDS] || [])[rec], P = pedPath(js, rec), out = [];
    for (const L of LISTS) {
      const o = ped && ped[L];
      if (!o || !o[K.ID] || !o[K.ITEM] || !G6.arr(o[K.ID]).length) continue; // empty lists have no $data key
      out.push({ list: L, ids: js.tokens(P(L, K.ID, ...tail(o[K.ID]))), items: js.tokens(P(L, K.ITEM, ...tail(o[K.ITEM]))) });
    }
    return out;
  }

  function check(js, opts = {}) {
    const F = [], add = (level, code, msg, data) => F.push({ level, code, msg, ...(data ? { data } : {}) });
    const isAutosave = /memory\.dat$/i.test(opts.name || "");

    // container
    const bad = js.badEntries();
    if (bad.length) add("error", "JSAV_INDEX", `${bad.length} block index entries don't match their blocks`);
    try { js.doc(); } catch (e) { add("error", "JSON_PARSE", `save JSON does not parse: ${e.message}`); return F; }
    if (isAutosave && opts.bytes > AUTOSAVE_LIMIT)
      add("error", "AUTOSAVE_SIZE", `autosave is ${opts.bytes.toLocaleString("en-US")} bytes, over ${AUTOSAVE_LIMIT.toLocaleString("en-US")} (NotHGM's margin for the 2 MiB slot)`);

    // stats tables
    const st = js.block(K.STATS_BLOCK) || {};
    for (const [key, want] of Object.entries(STATS_BASELINE)) {
      const c = st[key]; if (!c) { add("error", "STATS_MISSING", `stats table ${key} missing`); continue; }
      const L = ["$0x92f37a48", "$0x4d20ff5b", "$0x46be9d78", "$0x450ce2f0"].map((x) => G6.arr(c[x]).length);
      if (new Set(L).size > 1) add("error", "STATS_COLUMNS", `stats table ${key}: columns disagree in length (${L.join(", ")})`);
      if (L[3] < want) add("error", "STATS_SHORT", `stats table ${key} has ${L[3]} entries; every game-written save has ${want}`, { have: L[3], want });
    }

    // inventories
    const n = G6.playerRecords(js), byRec = [];
    for (let rec = 0; rec < n; rec++) {
      let L; try { L = lists(js, rec); } catch (e) { add("error", "INVENTORY_READ", `record ${rec}: ${e.message}`); continue; }
      byRec[rec] = L;
      const count = new Map();
      for (const l of L) for (const g of l.ids) count.set(g, (count.get(g) || 0) + 1);
      const dup = [...count].filter(([, c]) => c > 1).length;
      if (dup) add("error", "GUID_DUP_IN_RECORD", `record ${rec}: ${dup} row IDs repeat within one character (NotHGM treats this as a damaged inventory)`);
      let rows = 0; try { rows = G6.invRaw(js, rec).n(); } catch (e) { add("error", "INVENTORY_COLUMNS", `record ${rec}: ${e.message}`); }
      try { const v = G6.invRaw(js, rec), seen = new Map(); let bad = 0;
        for (const h of v.handles()) { if ((h & 15) !== 1) continue; const r = h >> 4; if (!(r >= 0 && r < v.n())) bad++; else seen.set(r, (seen.get(r) || 0) + 1); }
        const twice = [...seen.values()].filter((c) => c > 1).length, missing = v.n() - seen.size;
        if (bad) add("error", "ITEMS_INDEX", `record ${rec}: ${bad} item-index entr${bad === 1 ? "y points" : "ies point"} past the end of the inventory`);
        if (twice || missing) add("warn", "ITEMS_INDEX_GAPS", `record ${rec}: ${missing} inventory row${missing === 1 ? " is" : "s are"} missing from the item index and ${twice} listed twice (every game-written save lists each row once)`);
      } catch (e) { /* reported above */ }
      const total = L.reduce((a, l) => a + l.ids.length, 0);
      if (total > ITEMS_MAX) add("error", "ITEMS_OVER", `record ${rec}: ${total} rows across five lists, above ${ITEMS_MAX} (300 past the most a game-written save held)`);
      else if (total > ITEMS_WARN) add("warn", "ITEMS_HIGH", `record ${rec}: ${total} rows across five lists (more than any game-written save seen; the editor allows up to ${ITEMS_MAX})`);
      let cash = 0; try { const v = G6.invRaw(js, rec); for (let i = 0; i < v.n(); i++) if (v.item(i) === G6.MONEY.CASH) cash++; } catch (e) { /* reported above */ }
      if (cash > CASH_ROWS_WARN) add("info", "CASH_ROWS", `record ${rec}: ${cash} money rows (Garlic's $999M layout has ~676; loads and works on PS5 per the edited-v2 re-test, but rows after the first in each box are never spent, per NotHGM)`, { cash });
      void rows;
    }
    if (byRec[0] && byRec[1]) {
      const a = new Map(); byRec[0].forEach((l) => l.ids.forEach((g, i) => a.set(g, l.items[i])));
      const shared = []; byRec[1].forEach((l) => l.ids.forEach((g, i) => { if (a.has(g)) shared.push({ guid: g, item0: a.get(g), item1: l.items[i], list1: l.list }); }));
      if (shared.length > GAME_SHARED_GUIDS)
        add("warn", "GUID_SHARED_RECORDS", `${shared.length} row IDs are used by both Jason and Lucia (game-written saves share ${GAME_SHARED_GUIDS}); seen in the unstable v5/v6 saves`, { count: shared.length, inVehicleList: shared.filter((x) => x.list1 === VEH_LIST).length });
    }

    // vehicles
    let V = [];
    try { V = G6.vehicles(js); } catch (e) { add("error", "VEHICLES_READ", e.message); }
    if (V.length > PHONE_MAX) add("warn", "VEHICLES_MANY", `${V.length} vehicle records; the phone lists at most ${PHONE_MAX}`);
    const nonRoad = V.filter((v) => v.car && NON_ROAD.has(v.car.cls || v.car[3]));
    const inGarage = nonRoad.filter((v) => v.garage);
    if (inGarage.length) add("warn", "NONROAD_IN_GARAGE", `${inGarage.length} aircraft/military/boat records parked in garage spots (NotHGM: aircraft in garages fail)`, { models: inGarage.map((v) => v.car.name || v.car[1]) });
    if (nonRoad.length > 1) add("info", "NONROAD_COUNT", `${nonRoad.length} aircraft/military/boat records (the stable v4 had 1; v5/v6 had 8)`, { models: nonRoad.map((v) => v.car.name || v.car[1]) });
    const plates = new Map(); V.forEach((v) => { if (v.plate.trim()) plates.set(v.plate, (plates.get(v.plate) || 0) + 1); });
    const dupPlates = [...plates].filter(([, c]) => c > 1);
    if (dupPlates.length) add("info", "PLATES_SHARED", `${dupPlates.length} plates used by more than one car (game saves do this too)`, { plates: dupPlates.map(([p, c]) => `${p.trim()} x${c}`) });
    // serials in the owned-vehicle lists (32-bit, so parsed values are exact)
    const serials = new Map();
    for (let rec = 0; rec < n; rec++) {
      const ped = ((js.block(K.PED_BLOCK) || {})[K.PEDS] || [])[rec], o = ped && ped[VEH_LIST];
      if (!o || !o[SERIAL]) continue;
      G6.arr(o[SERIAL]).forEach((v) => { const s = String(v | 0); if (s !== "0") serials.set(s, (serials.get(s) || 0) + 1); });
    }
    const dupSerials = [...serials].filter(([, c]) => c > 1);
    if (dupSerials.length) add("warn", "SERIALS_SHARED", `${dupSerials.length} serials used by more than one owned car (tracking is keyed by serial)`, { serials: dupSerials.map(([s, c]) => `${s} x${c}`) });
    // Owned vehicle rows parked in a garage container must look parked: spot set, not equipped, no owner. A row under
    // a garage with the "out" state (equipped / owner set / no spot) is what v4-v6's DriveShaft Marshall had; ordering
    // it from the phone crashed the PS5 (user report 2026-12-04, slot-pack T7).
    for (let rec = 0; rec < n; rec++) {
      const ped = ((js.block(K.PED_BLOCK) || {})[K.PEDS] || [])[rec], vl = ped && ped[VEH_LIST];
      if (!vl || !G6.arr(vl[K.ID]).length || !ped[G6.MONEY.PARENTS]) continue;
      let par, mids; try { par = js.tokens(pedPath(js, rec)(G6.MONEY.PARENTS, "$data")); mids = js.tokens(pedPath(js, rec)(K.INV, K.ID, "$data")); } catch (e) { continue; }
      const mit = G6.arr(ped[K.INV][K.ITEM]), col = (k) => G6.arr(vl[k]);
      const bad = [];
      col(K.ITEM).forEach((item, i) => {
        const pr = mids.indexOf(par[col(K.CAT)[i]]), parentName = pr >= 0 ? (G6.name(mit[pr]) || "") : "";
        if (!/^garage_\d+$/.test(parentName)) return;
        const eq = String(col(K.FLAGS)[i]) === "true", owner = Number(col("$0xfb1eff6a")[i] || 0) !== 0, spot = Number(col(SPOT)[i] || 0) !== 0;
        if (eq || owner || !spot) { const v = V.find((x) => (x.id >>> 0) === (Number(col("$0xd65b1f97")[i]) >>> 0)); bad.push(`${v && v.car ? v.car.name : G6.hex8(item)} in ${parentName}${eq ? ", equipped" : ""}${owner ? ", owner set" : ""}${spot ? "" : ", no spot"}`); }
      });
      if (bad.length) add("error", "GARAGE_ROW_OUT_STATE", `record ${rec}: ${bad.length} car(s) in a garage with an "out" state; ordering such a car crashed the PS5`, { models: bad });
    }
    try { const nr = G6.ownedWithoutRecord(js); if (nr && nr.length) add("info", "OWNED_NO_RECORD", `${nr.length} owned cars with no vehicle record (valid before delivery per NotHGM)`); } catch (e) { /* optional */ }
    void SPOT;
    return F;
  }

  return { check, LIMITS: { STATS_BASELINE, AUTOSAVE_LIMIT, ITEMS_WARN, ITEMS_MAX, CASH_ROWS_WARN, PHONE_MAX } };
});
