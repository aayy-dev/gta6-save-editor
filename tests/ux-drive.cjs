#!/usr/bin/env node
/* Drives the editor in a private headless Chromium, one browser per session number, for "novice user" test agents.
   Usage: node tests/ux-drive.cjs <session> <command> [args]
     start                 launch the browser and open the editor
     look                  what is on screen: title, tab, notes, dialogs seen, and numbered controls
     read                  full visible text of the page
     click <n>             click control n (numbers come from the last "look")
     type <n> <text>       replace the text in field n and press nothing else
     choose <n> <value>    pick an option in dropdown n (by visible text or value)
     upload <path>         open a save file (zip) as if picked in the file dialog
     key <name>            press a key: Enter, Escape, Tab, or ctrl+z
     dialogs <yes|no>      how to answer future "are you sure?" popups (default yes)
     shot <file.png>       save a screenshot
     downloads             list files the page has downloaded
     stop                  close the browser
   Popups (confirm/alert) are answered automatically and their text is shown by "look". */
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), os = require("os");
const [, , sid, cmd, ...args] = process.argv;
if (!sid || !cmd) { console.log(fs.readFileSync(__filename, "utf8").split("*/")[0]); process.exit(1); }
const PORT = 9400 + Number(sid);
const BASE = path.join(os.tmpdir(), "g6-ux", `s${sid}`);
const DL = path.join(BASE, "downloads");
const URL0 = process.env.G6_URL || "http://localhost:8765/gta6-hybrid-editor/GTA6-Save-Editor.html";
const CHROME = process.env.G6_CHROME || path.join(process.env.LOCALAPPDATA || "", "ms-playwright", "chromium-1234", "chrome-win64", "chrome.exe");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function browserDl() {
  const v = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  await new Promise((r) => { ws.onmessage = r; ws.send(JSON.stringify({ id: 1, method: "Browser.setDownloadBehavior", params: { behavior: "allow", downloadPath: DL } })); setTimeout(r, 1000); });
  return ws; /* download permission lasts only while this connection is open */
}
async function targets() { const r = await fetch(`http://127.0.0.1:${PORT}/json`); return r.json(); }
async function connect() {
  const page = (await targets()).find((t) => t.type === "page");
  if (!page) throw new Error("no page; run start");
  const ws = new WebSocket(page.webSocketDebuggerUrl); let id = 0; const wait = {};
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; wait[i] = res; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result?.result?.value; };
  return { ws, send, ev };
}
/* installed in the page: popup capture and control numbering */
const PRELUDE = `(() => { if (window.__ux) return; window.__ux = { answer: true, seen: [] };
  for (const k of ["confirm", "alert", "prompt"]) { const f = k; window[k] = (m) => { window.__ux.seen.push(f + ": " + m); return f === "alert" ? undefined : f === "prompt" ? (window.__ux.answer ? "" : null) : window.__ux.answer; }; }
})()`;
const SETTLE = `new Promise((r) => { let n = 0; const t = () => { const b = document.querySelector('#busy, .busy, [aria-busy=true]'); const nt = document.querySelector('#note'); const busy = (b && !b.hidden && getComputedStyle(b).display !== 'none') || (nt && /…|\.\.\.$/.test(nt.textContent)); if (!busy || ++n > 120) setTimeout(r, 250); else setTimeout(t, 250); }; setTimeout(t, 300); })`;
const LOOK = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !e.closest('[hidden]'); };
  const label = (e) => { let t = (e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || e.title || '').trim().replace(/\\s+/g, ' ');
    if (e.matches('input,select,textarea')) { const l = e.id && document.querySelector('label[for="' + e.id + '"]'); const near = (l && l.innerText) || (e.closest('label') && e.closest('label').innerText) || ''; t = (near.trim().replace(/\\s+/g,' ') + ' [' + (e.type || e.tagName.toLowerCase()) + (e.matches('select') ? ': ' + [...e.options].map(o => o.text).slice(0, 12).join(' | ') : '') + ' = "' + (e.value || '') + '"' + (e.placeholder ? ' placeholder "' + e.placeholder + '"' : '') + ']').trim(); }
    return t.slice(0, 140); };
  const els = [...document.querySelectorAll('button, [role=tab], a[href], input, select, textarea, summary, label.btn')].filter((e) => vis(e) && !(e.type === 'file'));
  els.forEach((e, i) => e.dataset.ux = i + 1);
  const tab = document.querySelector('[role=tab][aria-selected=true], [role=tab].on');
  const out = [];
  out.push('PAGE: ' + document.title + (tab ? '   |   current tab: ' + tab.innerText.trim() : ''));
  const note = document.querySelector('#note'); if (note && note.innerText.trim()) out.push('MESSAGE: ' + note.innerText.trim());
  const cnt = document.querySelector('#count'); if (cnt) out.push('STATUS: ' + cnt.innerText.trim());
  if (window.__ux && window.__ux.seen.length) { out.push('POPUPS SINCE LAST LOOK (answered ' + (window.__ux.answer ? 'OK/yes' : 'Cancel/no') + '):'); window.__ux.seen.splice(0).forEach((m) => out.push('  ' + m.replace(/\\s+/g, ' ').slice(0, 400))); }
  const dlg = [...document.querySelectorAll('dialog[open]')]; dlg.forEach((d) => out.push('OPEN DIALOG: ' + d.innerText.trim().replace(/\\s+/g, ' ').slice(0, 600)));
  const main = document.querySelector('main'); if (main) out.push('SCREEN TEXT (start): ' + main.innerText.trim().replace(/\\n{2,}/g, '\\n').slice(0, 1500));
  out.push('CONTROLS:'); els.forEach((e, i) => out.push('  [' + (i + 1) + '] ' + (e.disabled ? '(disabled) ' : '') + (e.getAttribute('role') === 'tab' ? 'tab: ' : e.matches('input,select,textarea') ? 'field: ' : 'button: ') + label(e)));
  return out.join('\\n'); })()`;

(async () => {
  if (cmd === "start") {
    fs.mkdirSync(DL, { recursive: true });
    try { await targets(); console.log("already running"); } catch {
      const p = spawn(CHROME, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(BASE, "profile")}`, "--headless=new", "--no-first-run", "--no-default-browser-check", "--window-size=1366,900", URL0], { detached: true, stdio: "ignore" });
      p.unref();
      for (let i = 0; i < 40; i++) { await sleep(250); try { await targets(); break; } catch {} }
    }
    let c; for (let i = 0; i < 60; i++) { await sleep(500); try { c = await connect(); if (await c.ev(`document.readyState === "complete" && !!document.querySelector("input[type=file]") && !!window.__g6`)) break; c.ws.close(); c = null; } catch { c = null; } }
    if (!c) throw new Error("the page didn't load");
    await c.ev(PRELUDE); console.log(await c.ev(LOOK)); c.ws.close(); return;
  }
  if (cmd === "stop") { try { const c = await connect(); await c.send("Browser.close"); } catch {} console.log("stopped"); return; }
  const c = await connect();
  await c.ev(PRELUDE);
  const bws = await browserDl();
  const el = (n) => `document.querySelector('[data-ux="${Number(n)}"]')`;
  if (cmd === "look") console.log(await c.ev(LOOK));
  else if (cmd === "read") console.log(await c.ev(`document.body.innerText`));
  else if (cmd === "dialogs") { await c.ev(`window.__ux.answer = ${args[0] !== "no"}`); console.log("popups will be answered " + (args[0] !== "no" ? "OK/yes" : "Cancel/no")); }
  else if (cmd === "click") { const ok = await c.ev(`(() => { const e = ${el(args[0])}; if (!e) return 'no control ' + ${JSON.stringify(args[0])} + '; run look again'; if (e.disabled) return 'that control is disabled'; e.scrollIntoView({block:'center'}); e.click(); return 'clicked'; })()`); console.log(ok); await c.ev(SETTLE); console.log(await c.ev(LOOK)); }
  else if (cmd === "type") { const text = args.slice(1).join(" "); console.log(await c.ev(`(() => { const e = ${el(args[0])}; if (!e) return 'no control'; e.focus(); e.value = ${JSON.stringify(text)}; e.dispatchEvent(new Event('input', {bubbles:true})); e.dispatchEvent(new Event('change', {bubbles:true})); return 'typed'; })()`)); await c.ev(SETTLE); console.log(await c.ev(LOOK)); }
  else if (cmd === "choose") { const v = args.slice(1).join(" "); console.log(await c.ev(`(() => { const e = ${el(args[0])}; if (!e || !e.options) return 'not a dropdown'; const o = [...e.options].find(o => o.text.trim() === ${JSON.stringify(v)} || o.value === ${JSON.stringify(v)}) || [...e.options].find(o => o.text.includes(${JSON.stringify(v)})); if (!o) return 'no such option'; e.value = o.value; e.dispatchEvent(new Event('change', {bubbles:true})); return 'chose ' + o.text; })()`)); await c.ev(SETTLE); console.log(await c.ev(LOOK)); }
  else if (cmd === "key") {
    const k = args[0] || "Enter"; const ctrl = /^ctrl\+/i.test(k); const key = ctrl ? k.split("+")[1] : k;
    const code = { Enter: 13, Escape: 27, Tab: 9 }[key] || key.toUpperCase().charCodeAt(0);
    for (const type of ["keyDown", "keyUp"]) await c.send("Input.dispatchKeyEvent", { type, key, code: key.length === 1 ? "Key" + key.toUpperCase() : key, windowsVirtualKeyCode: code, modifiers: ctrl ? 2 : 0 });
    await c.ev(SETTLE); console.log(await c.ev(LOOK));
  }
  else if (cmd === "upload") {
    const f = path.resolve(args.join(" ")); if (!fs.existsSync(f)) { console.log("no such file: " + f); process.exit(1); }
    await c.send("DOM.enable"); const doc = await c.send("DOM.getDocument", {}); const q = await c.send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: "input[type=file]" });
    await c.send("DOM.setFileInputFiles", { nodeId: q.result.nodeId, files: [f] });
    await sleep(1000); await c.ev(SETTLE); await sleep(1500); console.log(await c.ev(LOOK));
  }
  else if (cmd === "shot") { const r = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.resolve(args[0]), Buffer.from(r.result.data, "base64")); console.log("saved " + path.resolve(args[0])); }
  else if (cmd === "downloads") { console.log(fs.existsSync(DL) ? fs.readdirSync(DL).map((f) => `${f}  ${fs.statSync(path.join(DL, f)).size} bytes  (${path.join(DL, f)})`).join("\n") || "none" : "none"); }
  else console.log("unknown command " + cmd);
  if (cmd === "click" || cmd === "key") await sleep(2500);
  c.ws.close(); bws.close();
})().catch((e) => { console.log("ERROR: " + e.message); process.exit(1); });
