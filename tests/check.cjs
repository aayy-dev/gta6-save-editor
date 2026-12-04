#!/usr/bin/env node
/* Runs src/checks.js over every decrypted save in ps5-test-saves (or the paths given) and writes
   tests/out/checks.md. Read-only on the inputs.  Usage: node tests/check.cjs [file-or-folder ...] */
const fs = require("fs");
const path = require("path");
const G6 = require("../src/engine.js");
const { check } = require("../src/checks.js");

const ROOT = path.resolve(__dirname, "..");
const data = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "data", f), "utf8"));
G6.setNames(data("names.json")); G6.setCars(data("cars.json"));

const targets = process.argv.slice(2).length ? process.argv.slice(2) : [path.join(ROOT, "..", "ps5-test-saves")];
function collect(p, out) {
  const st = fs.statSync(p);
  if (st.isFile()) { if (/\.zip$/i.test(p) && !/_enc/i.test(p)) out.push({ kind: "zip", path: p }); return; }
  const kids = fs.readdirSync(p);
  if (kids.some((k) => k.startsWith("sdimg_"))) { out.push({ kind: "folder", path: p }); return; }
  for (const k of kids) collect(path.join(p, k), out);
}
async function entriesOf(inp) {
  if (inp.kind === "zip") return G6.readZip(new Uint8Array(fs.readFileSync(inp.path)));
  const out = [];
  const walk = (d, rel) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
    e.isDirectory() ? walk(p, r) : out.push({ name: r, data: new Uint8Array(fs.readFileSync(p)) }); });
  walk(inp.path, "");
  return out;
}

(async () => {
  const inputs = []; targets.forEach((t) => collect(path.resolve(t), inputs));
  const lines = ["# Checker results", "", "Levels: error = known bad; warn = differs from game-written saves, impact unknown; info = context.", ""];
  for (const inp of inputs.sort((a, b) => a.path.localeCompare(b.path))) {
    const rel = path.relative(path.join(ROOT, ".."), inp.path).replace(/\\/g, "/");
    for (const e of await entriesOf(inp)) {
      const base = e.name.split("/").pop();
      if (!/^(SARC\d+|memory\.dat)$/i.test(base) || G6.kind(e.data) !== "jsav") continue;
      let F;
      try { F = check(new G6.Jsav(e.data), { name: base, bytes: e.data.length }); } catch (err) { F = [{ level: "error", code: "CHECKER_CRASH", msg: err.message }]; }
      const tally = ["error", "warn", "info"].map((l) => `${F.filter((f) => f.level === l).length} ${l}`).join(", ");
      lines.push(`## ${rel} :: ${base} (${tally})`);
      for (const f of F) lines.push(`- **${f.level}** \`${f.code}\` ${f.msg}${f.data && f.data.models ? ` — ${f.data.models.join(", ")}` : ""}`);
      lines.push("");
      console.log(`${rel} :: ${base}: ${tally}`);
    }
  }
  fs.mkdirSync(path.join(ROOT, "tests", "out"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "tests", "out", "checks.md"), lines.join("\n"));
})().catch((e) => { console.error(e); process.exit(1); });
