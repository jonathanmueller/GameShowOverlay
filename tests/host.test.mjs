// Das Feld am Tray-Symbol: Adresse, QR-Code, PIN, Bildschirm und Beenden. Bildschirme und Adressen sind vorgegeben,
// damit der Test auf jedem PC dasselbe sieht.
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { becomes, start, until } from "./lib.mjs";

const { app, browser, close } = await start();
after(close);
const c = await browser.page(null, {
  width: 288, height: 480,
  inject: () => {
    const real = window.fetch;
    window.calls = [];
    window.fake = { hosts: ["192.168.178.123", "desktop-abc1234.local"], screens: ["Laptop", "EPSON PJ"], chosen: "2" };
    window.fetch = async (url, options) => {
      if (options) {
        calls.push(url);
        if (url === "/api/host/screen") fake.chosen = JSON.parse(options.body).port;
        if (/screen|size|close/.test(url)) return new Response();
      }
      const reply = await real(url, options);
      if (url !== "/api/host") return reply;
      const screens = fake.screens.map((name, i) => ({ port: String(i + 1), name, current: String(i + 1) === fake.chosen }));
      return new Response(JSON.stringify({ ...await reply.json(), hosts: fake.hosts, screens }));
    };
  },
});
const info = async () => (await fetch(app.url + "/api/host")).json();
/** Wie neu geöffnet, mit anderen Bildschirmen oder Adressen. */
const reopen = async change => {
  await c.ev(change => { Object.assign(fake, change); q("#port").options[0].old = true; dispatchEvent(new Event("focus")); }, change);
  await c.until(() => !q("#port").options[0].old && (q("#qr").hidden || q("#qr").complete)); // die Einträge kommen mit jeder Antwort neu
};
const isOpen = id => c.ev(id => q(id).matches(":open"), id);

beforeEach(async () => {
  await c.open(app.url + "/host");
  await c.until(() => q("#pin").value.length === 4 && q("#qr").complete && q("#port").value);
});

test("Alles passt ins Feld, mit jeder Zahl von Bildschirmen und Adressen", async () => {
  const long = "EPSON EB-2250U mit einem sehr langen Namen";
  for (const change of [{ screens: ["Laptop"] }, { screens: ["Laptop", "EPSON PJ"] }, { screens: ["Laptop", long, "DELL U2723QE"] }, { hosts: ["192.168.178.123"] }, { hosts: [] }]) {
    await reopen({ hosts: ["192.168.178.123", "desktop-abc1234.local"], screens: ["Laptop", "EPSON PJ"], ...change });
    const seen = await c.ev(() => ({
      outside: qq("#qr, #host, #port, #pin, #save, #open, #quit").filter(e => e.offsetWidth).filter(e => { const r = e.getBoundingClientRect(); return r.left < 22 || r.right > 266 || r.height < 20; }).map(e => e.id),
      wide: document.documentElement.scrollWidth, screen: !q("#screen").hidden, choice: !q("#host").disabled, qr: !q("#qr").hidden,
    }));
    const { hosts, screens } = await c.ev(() => fake);
    assert.deepEqual(seen, { outside: [], wide: 288, screen: screens.length > 1, choice: hosts.length > 1, qr: hosts.length > 0 }, JSON.stringify(change));
  }
});

test("Bildschirm wählen, mit der Maus und mit der Tastatur", async () => {
  assert.equal(await c.ev(() => q("#port").selectedOptions[0].text), "EPSON PJ");
  await c.click("#port");
  await until(() => isOpen("#port"), 2000, "Liste offen");
  assert.ok(await c.ev(() => [...q("#port").options].every(o => { const r = o.getBoundingClientRect(); return r.left >= 22 && r.right <= innerWidth - 22 && r.top >= 0 && r.bottom <= innerHeight; })), "die Liste passt ins Fenster");
  await c.press(await c.ev(() => { const r = q("#port").options[0].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  await becomes(() => c.ev(() => fake.chosen), "1");
  assert.equal(await isOpen("#port"), false);

  await c.until(() => q("#port").options[0].defaultSelected); // die Liste kommt nach der Wahl neu vom Programm
  await c.ev(() => q("#port").focus());
  await c.key(" ", 32, { text: " " });
  await until(() => isOpen("#port"), 2000, "Leertaste öffnet");
  await c.until(() => document.activeElement === q("#port").options[0]);
  await c.key("ArrowDown", 40);
  await c.until(() => document.activeElement === q("#port").options[1]);
  await c.key("Enter", 13, { text: "\r" });
  await becomes(() => c.ev(() => fake.chosen), "2");
});

test("Esc schließt erst die Liste, dann das Feld", async () => {
  await c.click("#host");
  await until(() => isOpen("#host"), 2000, "Liste offen");
  await c.ev(() => { calls.length = 0; });
  await c.key("Escape", 27);
  await until(async () => !await isOpen("#host"), 2000, "Liste zu");
  assert.deepEqual(await c.ev(() => calls), []);
  await c.key("Escape", 27);
  await becomes(() => c.ev(() => calls), ["/api/host/close"]);
});

test("Der QR-Code gehört zur gewählten Adresse, und die bleibt gewählt", async () => {
  await c.ev(() => { q("#host").selectedIndex = 1; q("#host").onchange(); });
  await c.until(() => q("#qr").src.includes("desktop-abc1234.local") && q("#qr").complete && q("#qr").naturalWidth > 0);
  await reopen({});
  assert.equal(await c.ev(() => q("#host").value), "desktop-abc1234.local");
});

test("PIN ändern: erst vollständig möglich, beim Wiederöffnen verworfen, dann übernommen", async () => {
  const { pin } = await info(), other = pin === "9753" ? "9754" : "9753", locked = () => c.ev(() => q("#save").disabled);
  assert.ok(await locked());
  await c.type("#pin", "97");
  assert.ok(await locked(), "zwei Ziffern reichen nicht");
  await c.type("#pin", other);
  assert.equal(await locked(), false);
  await reopen({});
  assert.deepEqual([await c.ev(() => q("#pin").value), await locked()], [pin, true]);
  await c.type("#pin", other);
  await c.click("#save");
  await becomes(async () => (await info()).pin, other);
  await c.until(() => q("#save").disabled);
});

test("Keine Fehler in der Seite", () => assert.deepEqual(browser.errors, []));

test("Beenden beendet das Programm", async () => {
  await c.click("#quit");
  await until(() => app.process.exitCode !== null, 5000, "Programm endet");
  assert.equal(app.process.exitCode, 0);
});
