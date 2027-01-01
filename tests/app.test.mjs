// Das Programm selbst: Neustart, eigene Designs, Anmeldung und Zugriff.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { EXE, PHONE, ROOT, becomes, cleanup, freePort, sleep, start, startApp, until } from "./lib.mjs";

const { app, browser, close } = await start();
after(close);

test("Nach einem Neustart lädt sich die Seite neu, im selben Reiter und mit dem alten Stand", async () => {
  const data = mkdtempSync(join(tmpdir(), "gso-run-")), port = await freePort();
  let own = await startApp({ port, data });
  try {
    await own.reset();
    await own.groups([["Löwen", 12], ["Adler", -3]]);
    const c = await browser.page(own.url + "/#timer", PHONE);
    await c.until(() => qq(".group").length === 2);
    await c.ev(() => { window.old = true; for (let i = 0; i < 5; i++) document.dispatchEvent(new Event("visibilitychange")); });
    await sleep(800);
    assert.ok(await c.ev(() => window.old && q("#lost").hidden), "nur neu verbinden lädt nicht neu");

    await sleep(500); // der Stand wird kurz nach der letzten Änderung gespeichert
    await own.stop();
    await c.until(() => !q("#lost").hidden);
    own = await startApp({ port, data });
    await c.until(() => !window.old && window.qq?.(".group").length === 2 && q("#lost").hidden);
    assert.deepEqual(await c.ev(() => [!q("#timer").hidden, ...qq(".group b").map(b => b.textContent)]), [true, "12", "−3"]);
    await c.ev(() => { window.old = true; });
    await sleep(1500);
    assert.ok(await c.ev(() => window.old), "danach lädt sie nicht immer wieder");
    browser.errors.splice(0, Infinity, ...browser.errors.filter(e => !/ERR_CONNECTION|WebSocket/.test(e)));
    await c.close();
  } finally { await own.stop(); cleanup(data); }
});

test("Die .exe allein hat alle Designs, ein Ordner daneben ergänzt und ersetzt sie im Betrieb", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gso-run-")), exe = join(dir, "GameShowOverlay.exe"), folder = join(dir, "designs"), source = join(ROOT, "designs");
  cpSync(EXE, exe);
  const own = await startApp({ port: await freePort(), data: join(dir, "data"), exe });
  const list = async () => (await (await fetch(own.url + "/api/designs")).json()).map(d => d.key);
  const file = async path => Buffer.from(await (await fetch(`${own.url}/designs/${path}`)).arrayBuffer());
  try {
    const built = await list(), folders = readdirSync(source).filter(name => statSync(join(source, name)).isDirectory());
    assert.deepEqual(built.toSorted(), folders.filter(name => readdirSync(join(source, name)).includes("design.json")).toSorted());
    for (const path of folders.flatMap(name => readdirSync(join(source, name)).map(f => `${name}/${f}`))) assert.ok(readFileSync(join(source, path)).equals(await file(path)), path);

    cpSync(join(source, "bauchbinde"), join(folder, "eigenes"), { recursive: true });
    writeFileSync(join(folder, "eigenes/design.json"), JSON.stringify({ name: "Eigenes", order: 99, templates: [{ key: "unten", name: "Unten" }] }));
    mkdirSync(join(folder, "mitternacht"));
    writeFileSync(join(folder, "mitternacht/design.css"), "/* eigen */");
    assert.deepEqual(await list(), [...built, "eigenes"]);
    assert.equal(String(await file("mitternacht/design.css")), "/* eigen */");
    assert.ok((await file("mitternacht/design.js")).equals(readFileSync(join(source, "mitternacht/design.js"))), "der Rest bleibt eingebaut");
    writeFileSync(join(dir, "geheim.txt"), "liegt neben dem Ordner");
    for (const path of ["..%2Fgeheim.txt", "%2e%2e/geheim.txt", "eigenes%2F..%2F..%2Fgeheim.txt"]) assert.equal((await fetch(`${own.url}/designs/${path}`)).status, 404, path);
    await own.reset(undefined, "eigenes");
    const o = await browser.page(own.url + "/overlay");
    await o.until(() => q(".layer.points.eigenes")?.textContent.includes("Löwen"));
    await o.close();

    rmSync(folder, { recursive: true });
    assert.deepEqual(await list(), built);
    const rest = await browser.page(own.url + "/overlay");
    await rest.until(() => q(".layer.points")?.textContent.includes("Löwen")); // das gewählte Design fehlt, die Anzeige läuft trotzdem
    await rest.close();
    browser.errors.splice(0, Infinity, ...browser.errors.filter(e => !/designs\/eigenes\/|Design eigenes fehlt/.test(e)));
  } finally { await own.stop(); cleanup(dir); }
});

test("Fremde Webseiten im selben Browser dürfen nicht mitsteuern", async () => {
  const status = Origin => new Promise((ok, no) => request(app.url + "/api/designs", { headers: { Origin } }, r => { r.resume(); ok(r.statusCode); }).on("error", no).end());
  assert.equal(await status(app.url), 200);
  assert.equal(await status("http://boese.example"), 403);
});

test("Die Anmeldeseite passt auf jedes Handy, auch mit Meldung", async () => {
  for (const width of [320, 390, 430]) {
    const c = await browser.page(app.url + "/web/login.html", { width, height: 700, mobile: true });
    await c.until(() => q("[role=alert]"));
    for (const text of ["", "Falsche PIN", "Zu viele Versuche, kurz warten"]) {
      const seen = await c.ev(text => {
        q("[role=alert]").textContent = text; q("#pin").value = "8888";
        const [pin, button] = ["#pin", "button"].map(s => { const r = q(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; });
        return { wide: document.documentElement.scrollWidth, centered: Math.abs(pin[0] + pin[1] - innerWidth) < 2, same: pin.join() === button.join(), fits: q("#pin").scrollWidth <= q("#pin").clientWidth };
      }, text);
      assert.deepEqual(seen, { wide: width, centered: true, same: true, fits: true }, `${width} px, „${text}“`);
    }
    await c.close();
  }
});

test("Die Steuerseite lässt sich als App ablegen, die PIN steckt in der Startadresse", async () => {
  const reply = await fetch(app.url + "/app.webmanifest"), manifest = await reply.json();
  assert.match(reply.headers.get("content-type"), /^application\/manifest\+json/);
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/?pin=" + (await (await fetch(app.url + "/api/host")).json()).pin);
  for (const src of [...manifest.icons.map(i => i.src), "/web/icons/180.png"]) {
    const icon = await fetch(app.url + src);
    assert.ok(icon.ok && icon.headers.get("content-type") === "image/png", src);
  }
});

test("Keine Fehler in den Seiten", () => assert.deepEqual(browser.errors, []));
