// Baut das Programm und tauscht das laufende dagegen aus, der Stand bleibt. Nur für Windows.
// Aufruf: npm run swap
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";

const ROOT = resolve(import.meta.dirname, "..");
const BUILT = join(ROOT, "src-tauri/target/release/game-show-overlay.exe"), DIST = join(ROOT, "dist/GameShowOverlay.exe"), ASIDE = BUILT.replace(".exe", ".old.exe");

const stop = text => { console.error(text); process.exit(1); };
if (process.platform !== "win32") stop("Nur für Windows. Auf macOS baut src-tauri/macos/bundle.sh die App.");

function powershell(command) {
  const { stdout, stderr, status } = spawnSync("powershell", ["-NoProfile", "-Command", `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${command}`], { encoding: "utf8" });
  if (status) stop(stderr);
  return stdout.trim();
}
async function until(fn, ms, what) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    const value = await Promise.resolve().then(fn).catch(() => null);
    if (value) return value;
  }
  stop(what);
}
const alive = pid => { try { return process.kill(pid, 0); } catch { return false; } };

/** Adresse eines laufenden Programms. */
const address = pid => {
  const port = powershell(`(Get-NetTCPConnection -State Listen -OwningProcess ${pid} -ErrorAction SilentlyContinue | Select-Object -First 1).LocalPort; exit 0`);
  return port && `127.0.0.1:${port}`;
};
/** Was nach dem Tausch gleich sein muss: alles, was gespeichert wird. Eine laufende Uhr zählt weiter. */
const state = host => new Promise((ok, no) => {
  const ws = new WebSocket(`ws://${host}/live`);
  ws.onerror = no;
  ws.onmessage = ({ data }) => { ws.close(); const { run, clock, ...rest } = JSON.parse(data); ok(rest); };
});

const same = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase();
const copies = JSON.parse(powershell(`ConvertTo-Json @(Get-Process GameShowOverlay, game-show-overlay -ErrorAction SilentlyContinue | Where-Object Path | ForEach-Object { @{ pid = $_.Id; path = $_.Path } }); exit 0`) || "[]");
const old = copies.find(c => same(c.path, BUILT) || same(c.path, DIST)), other = copies.find(c => c !== old && !c.path.includes("\\target\\debug\\"));
// Ein zweites Programm würde nur das erste nach vorne holen und sich gleich wieder beenden.
if (other && !process.env.GSO_TEST_PORT) stop(`Es läuft noch eine andere Kopie, bitte erst beenden: ${other.path}`);

// Das laufende Programm blockiert seine Datei. Umbenennen geht, so läuft es bis zum Tausch weiter.
const aside = old && same(old.path, BUILT);
if (aside) { rmSync(ASIDE, { force: true }); renameSync(BUILT, ASIDE); }
const { status } = spawnSync("cargo", ["build", "--release", "--manifest-path", join(ROOT, "src-tauri/Cargo.toml")], { stdio: "inherit" });
if (status !== 0 || !existsSync(BUILT)) {
  if (aside) { rmSync(BUILT, { force: true }); renameSync(ASIDE, BUILT); }
  stop("Nicht gebaut" + (old ? ", das bisherige Programm läuft weiter." : "."));
}

let before;
if (old) {
  const host = address(old.pid) || stop(`Das laufende Programm (${old.pid}) antwortet nicht, bitte selbst beenden.`);
  before = await state(host);
  await fetch(`http://${host}/api/host/quit`, { method: "POST" }).catch(() => {}); // es antwortet oft nicht mehr
  await until(() => !alive(old.pid), 10000, `Das laufende Programm (${old.pid}) beendet sich nicht, bitte selbst beenden.`);
  if (aside) rmSync(ASIDE, { force: true, maxRetries: 10, retryDelay: 200 });
}
mkdirSync(dirname(DIST), { recursive: true });
copyFileSync(BUILT, DIST);
console.log(`Neu: ${DIST}`);
if (!old) process.exit(0);

// Vom selben Ort wie vorher, sonst fragt die Firewall erneut.
const app = spawn(old.path, [], { detached: true, stdio: "ignore" });
app.unref();
const host = await until(() => address(app.pid), 20000, "Das neue Programm startet nicht.");
const now = await until(() => state(host), 5000, "Das neue Programm antwortet nicht.");
if (!isDeepStrictEqual(now, before)) stop(`Läuft auf ${host}, aber mit anderem Stand.\nvorher: ${JSON.stringify(before)}\njetzt:  ${JSON.stringify(now)}`);
console.log(`Läuft auf ${host}, der Stand ist geblieben.`);
process.exit(0);
