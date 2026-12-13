#!/usr/bin/env node
// README screenshots: 3 desktop (1440x1500) and 4 phone (390x844 at 2x) captures in one run,
// plus the overview headline numbers read at capture time, so the README text can match the images.
//
// usage: node scripts/screenshots.mjs [baseUrl] [outDir]
//   baseUrl  default https://desk.basispoint.xyz (or http://localhost:3000 for a local build)
//   outDir   default docs/screenshots
//   CHROME   env var: path to a Chrome/Chromium binary (default: macOS Google Chrome)
//
// No dependencies: headless Chrome driven over the DevTools protocol with Node 22's global WebSocket.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const base = (process.argv[2] || "https://desk.basispoint.xyz").replace(/\/$/, "");
const out = resolve(process.argv[3] || join(root, "docs/screenshots"));
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const NVDAX = "/fill?mint=Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh";
const NVDA = "/consistency?u=NVDA";

mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9400 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(join(tmpdir(), "desk-shots-"));
const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  "--hide-scrollbars", "--no-first-run", "about:blank",
], { stdio: "ignore" });
async function done(code) {
  const exited = new Promise((r) => chrome.once("exit", r));
  chrome.kill();
  await Promise.race([exited, sleep(3000)]);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  process.exit(code);
}
process.on("unhandledRejection", (e) => { console.error(e); done(1); });
process.on("exit", () => chrome.kill()); // also on a crash, which skips done()

let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  await sleep(200);
  try {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    wsUrl = targets.find((t) => t.type === "page")?.webSocketDebuggerUrl;
  } catch {}
}
if (!wsUrl) { console.error(`Chrome did not start (${CHROME}); set CHROME=/path/to/chrome`); await done(1); }

const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
const waiters = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method) for (const w of [...waiters]) if (w.ev === d.method) { w.res(d); waiters.splice(waiters.indexOf(w), 1); }
};
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const once = (ev, ms) => new Promise((res) => { waiters.push({ ev, res }); setTimeout(() => res(null), ms); });
async function evaluate(expression) {
  const r = (await send("Runtime.evaluate", { expression, returnByValue: true })).result;
  if (r.exceptionDetails) throw new Error(`page script failed: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
  return r.result.value;
}
const viewport = (width, height, mobile) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
async function go(path) {
  const loaded = once("Page.loadEventFired", 30000);
  await send("Page.navigate", { url: base + path });
  await loaded;
  await sleep(2500); // charts and fonts
}
async function save(name, params = {}) {
  const shot = await send("Page.captureScreenshot", { format: "png", ...params });
  writeFileSync(join(out, name), Buffer.from(shot.result.data, "base64"));
  console.log(`  ${name}`);
}
const readHeadline = () => evaluate(`(() => {
  const t = document.body.innerText;
  const m = (re) => (t.match(re) || [])[1];
  return {
    headline: document.querySelector("h1").innerText.replace(/\\s+/g, " ").trim(),
    routable: m(/([\\d,]+)\\s*\\/\\s*([\\d,]+)\\s*quoted tokens/) || m(/([\\d,]+)\\s*\\/\\s*[\\d,]+/),
    quoted: m(/[\\d,]+\\s*\\/\\s*([\\d,]+)/),
    quotes: m(/Quotes priced against fair value\\s*([\\d,]+)/),
    trades: m(/Pool trades collected\\s*([\\d,]+)/),
  };
})()`);

await send("Page.enable");
console.log(`${base} -> ${out}`);

// Overview, desktop then phone, back to back: the headline is live and can tick between captures,
// so retake the pair until both show the same numbers.
let d, p;
for (let attempt = 1; attempt <= 4; attempt++) {
  await viewport(1440, 1500, false);
  await go("/");
  d = await readHeadline();
  await save("overview.png");
  await viewport(390, 844, true);
  await go("/");
  p = await readHeadline();
  await save("overview-mobile.png");
  if (d.headline === p.headline && d.routable === p.routable) break;
  console.log(`  headline changed between captures (${d.headline} | ${p.headline}); retaking`);
}

await viewport(1440, 1500, false);
for (const [name, path] of [["fill-nvdax.png", NVDAX], ["consistency-nvda.png", NVDA]]) { await go(path); await save(name); }

await viewport(390, 844, true);
await go(NVDAX);
await save("fill-nvdax-mobile.png");
// Reference stack: the top of /consistency on a phone is mostly the ticker list, so start at the stack.
await go(NVDA);
const y = await evaluate(`(() => {
  const h = [...document.querySelectorAll("h2,h3")].find((x) => x.textContent.startsWith("Reference stack"));
  const s = h.closest("section") || h.parentElement;
  return Math.round(s.getBoundingClientRect().top + scrollY - 24);
})()`);
await viewport(390, y + 844, true);
await sleep(600);
await save("consistency-nvda-mobile.png", { clip: { x: 0, y, width: 390, height: 844, scale: 1 } });
// Menu open
await viewport(390, 844, true);
await go(NVDA);
await evaluate(`document.querySelector('[aria-controls="site-menu"]').click()`);
await sleep(500);
await save("menu-mobile.png");

// Headline numbers for the README line under the screenshots
const at = new Date();
const when = `${at.getUTCDate()} ${at.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} ${at.getUTCFullYear()}, `
  + `${at.toISOString().slice(11, 16)} UTC, a ${at.toLocaleString("en-GB", { weekday: "long", timeZone: "UTC" })}`;
console.log(`\nDesktop overview: ${JSON.stringify(d)}\nPhone overview:   ${JSON.stringify(p)}`);
if (d.headline !== p.headline || d.routable !== p.routable) {
  console.log("\nWARNING: the headline kept changing between the desktop and phone captures; run again.");
  ws.close(); await done(2);
}
console.log(`\nREADME line:\nHeadline at capture (${when}): **${d.headline.replace(/, and /, " and ")}** `
  + `${d.routable} of the ${d.quoted} quoted tokens have an executable route for a $25k order; `
  + `${d.quotes} quotes priced against fair value and ${d.trades} pool trades collected since 10 Dec. `
  + `These move with every refresh, and RFQ covers far more tokens on weekdays.`);
ws.close();
await done(0);
