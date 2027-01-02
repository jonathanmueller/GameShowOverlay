// Werkzeug für die Tests und den Design-Check: startet das echte Programm mit eigenem Port und eigenem Stand
// und steuert einen unsichtbaren Browser über das DevTools-Protokoll. Braucht nur Node und Edge oder Chrome.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";

export { sleep };
export const ROOT = resolve(import.meta.dirname, "..");
/** Die Debug-Version, mit GSO_EXE eine andere. */
export const EXE = process.env.GSO_EXE ? resolve(process.env.GSO_EXE) : join(ROOT, "src-tauri/target/debug/game-show-overlay" + (process.platform === "win32" ? ".exe" : ""));
const BROWSER = [
  process.env.BROWSER_EXE,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
].find(path => path && existsSync(path));

/** Was zum Starten fehlt, sonst undefined. */
export function missing() {
  if (!existsSync(EXE)) return `${EXE} fehlt. Erst bauen: cargo build --manifest-path src-tauri/Cargo.toml`;
  if (!BROWSER) return "Edge oder Chrome nicht gefunden, Pfad in BROWSER_EXE angeben";
}

/** Wartet, bis fn etwas Wahres liefert. */
export async function until(fn, ms = 5000, what = String(fn)) {
  for (const end = Date.now() + ms; ;) {
    const value = await Promise.resolve().then(fn).catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error("Zeit abgelaufen: " + what);
    await sleep(40);
  }
}

/** Wartet, bis get() das Erwartete liefert, und zeigt sonst den Unterschied. */
export async function becomes(get, want, what, ms = 5000) {
  let is;
  await until(async () => isDeepStrictEqual(is = await get(), want), ms).catch(() => {});
  assert.deepEqual(is, want, `${what ? what + ": " : ""}${JSON.stringify(is)} statt ${JSON.stringify(want)}`);
}

/* ---------- Programm ---------- */

export const freePort = () => new Promise(ok => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
export const FOUR = [["Löwen", 45], ["Adler", 60], ["Füchse", 30], ["Gipsy Queens", 55]];
export const EIGHT = [...FOUR, ["Bären", 120], ["Eulen", 1250], ["Hasen", -15], ["Die Unbesiegbaren", 341]];

/** Startet das Programm neben einem laufenden, ohne dessen Stand oder Port zu berühren. */
export async function startApp({ port, data, exe = EXE, visible = false }) {
  const host = `127.0.0.1:${port}`, env = { ...process.env, GSO_TEST_PORT: String(port), GSO_DATA: data, WEBVIEW2_USER_DATA_FOLDER: join(data, "webview") };
  if (!visible) env.GSO_HIDDEN = "1"; // nur der Server, ohne Fenster auf dem Bildschirm
  const process_ = spawn(exe, [], { env, stdio: "ignore" });
  const ended = new Promise(ok => process_.once("exit", ok));
  await until(() => fetch(`http://${host}/api/designs`).then(r => r.ok), 20000, "Programm antwortet nicht");
  const ws = new WebSocket(`ws://${host}/live`);
  const app = {
    url: `http://${host}`, process: process_, ended, state: null,
    send: command => ws.send(JSON.stringify(command)),
    stop() { process_.kill(); return ended; },
    async groups(list) {
      for (let n = app.state.groups.length; n < list.length; n++) app.send({ cmd: "addGroup" });
      app.state.groups.slice(list.length).forEach(g => app.send({ cmd: "removeGroup", id: g.id }));
      await until(() => app.state.groups.length === list.length, 3000, "Gruppenzahl");
      list.forEach(([name, points], i) => {
        const g = app.state.groups[i];
        app.send({ cmd: "group", id: g.id, name });
        if (points !== g.points) app.send({ cmd: "award", group: g.id, amount: points - g.points });
      });
      await until(() => list.every(([name, points], i) => app.state.groups[i].name === name && app.state.groups[i].points === points), 3000, "Punkte");
    },
    award: (i, amount) => app.send({ cmd: "award", group: app.state.groups[i].id, amount }),
    /** Derselbe Anfang für jeden Test: vier Gruppen, beides klein, eine Minute auf der Uhr. */
    async reset(list = FOUR, design = "bauchbinde") {
      app.send({ cmd: "show", visible: false });
      app.send({ cmd: "clock", op: "set", ms: 60000 });
      app.send({ cmd: "setup", design, template: "unten", size: 1, opaque: true, timerText: "Gleich geht's los!", endText: "Zeit ist um!" });
      await app.groups(list);
      app.send({ cmd: "show", points: "small", timer: "small", visible: true });
      await until(() => app.state.visible && app.state.design === design, 3000, "Anfang");
    },
  };
  ws.onmessage = ({ data }) => { if (data !== "pong") app.state = JSON.parse(data); };
  await until(() => app.state, 5000, "kein Stand vom Programm");
  app.send({ cmd: "setup", gong: false }); // Prüfläufe bleiben stumm
  return app;
}

/** Ein Programm und ein Browser mit eigenem Ordner, den close() wieder entfernt. */
export async function start({ visible } = {}) {
  const lack = missing();
  if (lack) throw new Error(lack);
  const data = mkdtempSync(join(tmpdir(), "gso-run-"));
  const [app, browser] = await Promise.all([freePort().then(port => startApp({ port, data: join(data, "data"), visible })), startBrowser(join(data, "browser"))]);
  return {
    app, browser, data,
    async close() {
      await Promise.all([browser.stop(), app.stop()]);
      cleanup(data);
    },
  };
}
export function cleanup(dir) {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Der Browser gibt sein Profil manchmal spät frei. */ }
}

/** Für die Tests der Steuerseite: ein Handy (c) und die Anzeige (o). */
export async function startControl() {
  const all = await start(), { app, browser } = all;
  const c = await browser.page(app.url + "/", PHONE), o = await browser.page(app.url + "/overlay");
  const ready = page => page.until(n => qq(".group").length === n, app.state.groups.length);
  return {
    ...all, c, o, ready,
    /** Frisch geladen im gewünschten Reiter. */
    async tab(name) { await c.open(`${app.url}/#${name}`); await ready(c); },
    /** Jeder Test beginnt gleich: beides klein zu sehen, das Handy auf „Punkte“. */
    async fresh() { await app.reset(); await o.until(() => q(".layer.points") && q(".layer.timer")); await this.tab("points"); },
    still: page => page.until(() => !document.getAnimations().some(a => a.playState === "running" && a.effect.getComputedTiming().iterations !== Infinity)),
  };
}

/* ---------- Browser ---------- */

export const PHONE = { width: 390, height: 844, mobile: true };

export async function startBrowser(profile) {
  const port = await freePort();
  // msWindowTabManagerPublic: sonst meldet Edge jede Seite auch unsichtbar bei Alt+Tab an, und der Eintrag bleibt für immer stehen.
  const process_ = spawn(BROWSER, ["--headless=new", "--disable-features=msWindowTabManagerPublic", "--mute-audio", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
  const ended = new Promise(ok => process_.once("exit", ok));
  const { webSocketDebuggerUrl } = await until(() => fetch(`http://127.0.0.1:${port}/json/version`).then(r => r.json()), 15000, "Browser startet nicht");
  const main = await connect(webSocketDebuggerUrl), errors = [];
  return {
    errors,
    /** Jede Seite bekommt ihr eigenes Fenster. So bleiben alle sichtbar und laufen gleichzeitig weiter. */
    async page(url, options) {
      const { targetId } = await main.cmd("Target.createTarget", { url: "about:blank", newWindow: true });
      return openPage(`ws://127.0.0.1:${port}/devtools/page/${targetId}`, url, errors, options);
    },
    stop() { process_.kill(); return ended; },
  };
}

async function connect(url, heard = () => {}) {
  const ws = new WebSocket(url), open = new Map();
  let id = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = ({ data }) => {
    const { id, method, params, ...rest } = JSON.parse(data);
    if (id) { open.get(id)?.(rest); open.delete(id); } else heard(method, params);
  };
  ws.onclose = () => open.forEach(done => done({ error: { message: "Seite ist zu" } }));
  return {
    cmd: (method, params = {}) => new Promise((ok, no) => {
      if (ws.readyState !== WebSocket.OPEN) return no(new Error("Seite ist zu"));
      const late = setTimeout(() => no(new Error("keine Antwort: " + method)), 20000);
      open.set(++id, ({ error, result }) => { clearTimeout(late); error ? no(new Error(`${method}: ${error.message}`)) : ok(result); });
      ws.send(JSON.stringify({ id, method, params }));
    }),
  };
}

/** Steht jeder Seite zur Verfügung: kurze Suche, und die Mitte eines Elements zum Antippen. */
function helpers() {
  window.q = selector => document.querySelector(selector);
  window.qq = selector => [...document.querySelectorAll(selector)];
  window.middle = (selector, text) => {
    const e = qq(selector).find(e => text === null || e.textContent.trim() === text);
    if (!e || e.disabled) return null;
    e.scrollIntoView({ block: "center" });
    const r = e.getBoundingClientRect();
    return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  };
}

async function openPage(socket, url, allErrors, { width = 1280, height = 800, mobile = false, inject } = {}) {
  const errors = [], hooks = {};
  const fail = text => { errors.push(text); allErrors.push(text); };
  const { cmd } = await connect(socket, (method, params) => {
    if (method === "Runtime.exceptionThrown") fail(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    else if (method === "Runtime.consoleAPICalled" && params.type === "error") fail(params.args.map(a => a.description ?? a.value).join(" "));
    else if (method === "Log.entryAdded" && params.entry.level === "error") fail(`${params.entry.text} ${params.entry.url ?? ""}`);
    else hooks[method]?.(params).catch(() => {});
  });
  const touch = (type, ...at) => cmd("Input.dispatchTouchEvent", { type, touchPoints: at });
  const page = {
    cmd, errors, hooks,
    async ev(code, ...args) {
      const expression = typeof code === "function" ? `(${code})(...${JSON.stringify(args)})` : code;
      const { result, exceptionDetails: bad } = await cmd("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (bad) throw new Error(bad.exception?.description ?? bad.text);
      return result.value;
    },
    until: (code, ...args) => until(() => page.ev(code, ...args), 6000, `${code} ${args.length ? JSON.stringify(args) : ""}`),
    size: (width, height, phone = mobile) => cmd("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: phone }),
    shot: async (format = "jpeg") => `data:image/${format};base64,` + (await cmd("Page.captureScreenshot", { format, ...(format === "jpeg" && { quality: 88 }) })).data,
    front: () => cmd("Page.bringToFront"),
    close: () => cmd("Page.close").catch(() => {}),
    /** Lädt die Seite von Grund auf neu, auch wenn sich nur der Teil hinter # ändert. */
    async open(url) { await cmd("Page.navigate", { url: "about:blank" }); await cmd("Page.navigate", { url }); await page.until(() => document.readyState === "complete" && location.href !== "about:blank"); },
    /** Echter Mausklick auf die Mitte eines Elements, auf Wunsch das mit genau diesem Text. */
    async click(selector, text = null) { await page.press(await page.until((s, t) => middle(s, t), selector, text)); },
    async press({ x, y }) { for (const type of ["mousePressed", "mouseReleased"]) await cmd("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); },
    /** Finger aufsetzen, ziehen, loslassen. by in px, ohne by nur antippen. */
    async drag({ x, y }, [dx, dy] = [0, 0], held) {
      await touch("touchStart", { x, y });
      for (let i = 1; (dx || dy) && i <= 10; i++) { await touch("touchMove", { x: x + dx * i / 10, y: y + dy * i / 10 }); await sleep(16); }
      await held?.();
      await touch("touchEnd");
    },
    async tap(selector, text = null) { await page.drag(await page.until((s, t) => middle(s, t), selector, text)); },
    /** Feld leeren und ausfüllen. */
    async type(selector, text) { await page.ev(s => { q(s).focus(); q(s).select(); }, selector); await cmd("Input.insertText", { text }); },
    async key(key, code, { text, shift } = {}) { for (const type of ["keyDown", "keyUp"]) await cmd("Input.dispatchKeyEvent", { type, key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: code, modifiers: shift ? 8 : 0, ...(text && type === "keyDown" && { text }) }); },
  };
  await Promise.all(["Runtime", "Log", "Page"].map(name => cmd(name + ".enable")));
  await page.size(width, height);
  if (mobile) await cmd("Emulation.setTouchEmulationEnabled", { enabled: true });
  for (const script of [helpers, inject]) if (script) await cmd("Page.addScriptToEvaluateOnNewDocument", { source: `(${script})()` });
  if (url) await cmd("Page.navigate", { url });
  return page;
}
