// Die Steuerseite während des Spiels, bedient wie auf dem Handy: Punkte, Timer und die Leiste.
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { PHONE, becomes, sleep, startControl, until } from "./lib.mjs";

const all = await startControl(), { app, browser, c, o, ready, tab, still } = all;
after(all.close);
beforeEach(() => all.fresh());
const points = () => app.state.groups.map(g => g.points);
const shown = () => [app.state.visible, app.state.points, app.state.timer].join();
const pressed = part => c.ev(part => qq(`[data-part=${part}] button`).map(b => b.ariaPressed).join(), part);

/* ---------- Punkte ---------- */

test("+1 und −1, auch schnell hintereinander, kommen in der Anzeige an", async () => {
  for (let i = 0; i < 4; i++) await c.click('[aria-label="Löwen +1"]');
  await c.click('[aria-label="Adler −1"]');
  const want = [49, 59, 30, 55];
  await becomes(points, want);
  await becomes(() => c.ev(() => qq(".group b").map(b => +b.textContent)), want, "Steuerseite");
  await becomes(() => o.ev(() => qq(".layer.points .pt").map(p => +[...p.querySelectorAll(".od i")].map(i => -parseFloat(i.style.transform.slice(11))).join(""))), want, "Anzeige");
});

test("Beliebige Punktzahl über das Zahlenfeld, mit − und +", async () => {
  await c.click('[aria-label="Löwen, andere Punktzahl"]');
  await still(c);
  assert.ok(await c.ev(() => qq(".stepper button").every(b => b.disabled)), "ohne Zahl sind − und + gesperrt");
  for (const digit of "125") await c.click("#amount .pad button", digit);
  await c.click('#amount [aria-label="Löschen"]');
  await c.click('.stepper button[value="1"]');
  await becomes(points, [57, 60, 30, 55]);

  await c.click('[aria-label="Adler, andere Punktzahl"]');
  await still(c);
  await c.click("#amount .chips button", "50");
  await c.click('.stepper button[value="-1"]');
  await becomes(points, [57, 10, 30, 55]);
});

test("Am PC gibt die Eingabetaste die getippte Zahl dazu", async () => {
  await c.click('[aria-label="Füchse, andere Punktzahl"]');
  await c.type("#amount input", "7");
  await c.key("Enter", 13, { text: "\r" });
  await becomes(points, [45, 60, 37, 55]);
});

test("Zurücksetzen fragt nach und ist ohne Punkte gesperrt", async () => {
  await c.click("#zero");
  await c.click("#confirm button", "Abbrechen");
  await sleep(150);
  assert.deepEqual(points(), [45, 60, 30, 55]);
  await c.click("#zero");
  await c.click("#yes");
  await becomes(points, [0, 0, 0, 0]);
  await c.until(() => q("#zero").disabled);
});

test("Ein Blatt schließt beim Tippen daneben, nicht beim Tippen in seinen Rand", async () => {
  for (const [name, id, opener] of [["points", "#amount", ".group button:last-child"], ["timer", "#time", "#picks [data-value=other]"]]) {
    await tab(name);
    await c.click(opener);
    await still(c);
    for (const [x, y] of [[195, 840], [4, 760]]) await c.press({ x, y });
    await sleep(100);
    assert.ok(await c.ev(id => q(id).open, id), `${id} bleibt beim Tippen in den Rand offen`);
    await c.press({ x: 195, y: 60 });
    await c.until(id => !q(id).open, id);
  }
});

/* ---------- Timer ---------- */

test("Dauer wählen, auch mit dem Drehrad", async () => {
  await tab("timer");
  await c.click("#picks button", "3:00");
  await becomes(() => app.state.clock.total, 180000);
  await c.click("#picks button", "Andere");
  await still(c);
  await c.ev(() => { for (const [id, row] of [["#min", 7], ["#sec", 6]]) q(id).scrollTop = row * q(id).firstChild.offsetHeight; });
  await sleep(300); // Räder rasten ein
  await c.click("#time button.main");
  await becomes(() => app.state.clock.total, 450000);
  await becomes(() => c.ev(() => [q("#clock").textContent, q("#picks [aria-pressed=true]").textContent]), ["7:30", "7:30"]);
});

test("Timer starten, verstellen, anhalten und zurücksetzen", async () => {
  app.send({ cmd: "show", visible: false });
  await tab("timer");
  await c.click("#picks button", "0:30");
  await becomes(() => app.state.clock.total, 30000);
  assert.equal(app.state.visible, false, "Dauer wählen blendet nichts ein");

  await c.click("#toggle");
  await o.until(() => /^0:(29|30)$/.test(q(".layer.timer.small .tbox")?.textContent));
  assert.equal(shown(), "true,small,small", "Start blendet den Timer ein");
  await c.until(() => qq("#picks button").every(b => b.disabled)); // während er läuft, ist die Dauer gesperrt
  await c.click("[data-tab=points]");
  await c.until(() => /^0:(2\d|30)$/.test(q("[data-tab=timer] span").textContent)); // in jedem Reiter zu sehen
  await c.click("[data-tab=timer]");
  await c.click("#minus");
  await c.click("#minus");
  await c.until(() => q("#clock").classList.contains("hot"));
  const both = await Promise.all([c.ev(() => q("#clock").textContent), o.ev(() => q(".layer.timer .tbox").textContent)]);
  assert.ok(Math.abs(both[0].slice(2) - both[1].slice(2)) <= 1, "Steuerseite und Anzeige zeigen dieselbe Zeit: " + both);
  await c.click("#toggle");
  await becomes(() => app.state.clock.running, false);
  await c.click("#reset");
  await becomes(() => c.ev(() => q("#clock").textContent), "0:30");
});

test("Am Ende steht der eigene Text in der Anzeige", async () => {
  await tab("setup");
  await c.type("#end-text", "Stifte weg!");
  await c.ev(() => document.activeElement.blur());
  await becomes(() => app.state.texts.end, "Stifte weg!");
  app.send({ cmd: "show", timer: "large" });
  app.send({ cmd: "clock", op: "set", ms: 1000 });
  app.send({ cmd: "clock", op: "start" });
  await o.until(() => q(".layer.timer.large .tm")?.textContent === "Stifte weg!");
});

test("Alarm am Ende: auf jedem Gerät, auch über einem offenen Blatt, und nur kurz", async () => {
  const d = await browser.page(app.url + "/", PHONE);
  await ready(d);
  await d.click(".group button:last-child");
  const red = page => page.ev(() => { const r = q("#alarm").getBoundingClientRect(); return q("#alarm").classList.contains("on") && r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight; });
  const run = ms => { app.send({ cmd: "clock", op: "set", ms }); app.send({ cmd: "clock", op: "start" }); };
  run(1500);
  await sleep(600);
  assert.deepEqual([await red(c), await red(d)], [false, false], "vorher kein Alarm");
  await until(async () => await red(c) && await red(d), 3000, "Alarm auf beiden Geräten");
  const from = Date.now();
  assert.ok(await d.ev(() => q("#amount").open && q("#alarm").matches(":popover-open") && document.elementFromPoint(195, 780).closest("#amount")), "liegt über dem Blatt und lässt Tippen durch");
  const late = await browser.page(app.url + "/", PHONE);
  await ready(late);
  await sleep(300);
  assert.equal(await red(late), false, "wer die Seite erst danach öffnet, bekommt keinen Alarm");
  await until(async () => !await red(c), 6000, "Alarm endet");
  assert.ok(Date.now() - from > 2500 && Date.now() - from < 5500, `dauert etwa 4 s, war ${Date.now() - from} ms`);

  run(1000);
  await until(() => red(c), 3000, "zweiter Alarm");
  app.send({ cmd: "clock", op: "reset" });
  await until(async () => !await red(c), 2000, "Zurücksetzen beendet den Alarm");
  run(5000);
  app.send({ cmd: "clock", op: "pause" });
  app.send({ cmd: "clock", op: "set", ms: 60000 });
  await sleep(400);
  assert.equal(await red(c), false, "Anhalten und neue Dauer lösen keinen Alarm aus");
  await Promise.all([d.close(), late.close()]);
});

/* ---------- Leiste ---------- */

test("Von Aus, Klein und Groß ist jeder andere Zustand einen Tipp entfernt", async () => {
  const look = { off: "false,false", small: "true,false", large: "true,true" };
  for (const part of ["points", "timer"]) for (const [from, side, to] of [["off", "first", "small"], ["off", "last", "large"], ["small", "first", "off"], ["small", "last", "large"], ["large", "first", "off"], ["large", "last", "small"]]) {
    app.send({ cmd: "show", points: "off", timer: "off" });
    await becomes(() => pressed(part), look.off);
    app.send({ cmd: "show", [part]: from });
    await becomes(() => pressed(part), look[from]);
    await c.click(`[data-part=${part}] button:${side}-child`);
    await becomes(() => app.state[part], to, `${part} ${from}, Taste ${side}`);
    await becomes(() => pressed(part), look[to]);
  }
});

test("Nur eins von beiden ist groß", async () => {
  await c.click("[data-part=points] button:last-child");
  await becomes(shown, "true,large,small");
  await c.click("[data-part=timer] button:last-child");
  await until(() => app.state.timer === "large" && app.state.points !== "large");
  await o.until(() => qq(".layer.large").length === 1 && q(".layer.timer.large"));
});

test("Ausgeblendet lässt sich alles vorbereiten, ohne dass es erscheint", async () => {
  await c.click("#visible");
  await o.until(() => !q(".layer"));
  await c.click("[data-part=timer] button:last-child");
  await becomes(() => app.state.timer, "large");
  await c.click("[data-part=points] button:first-child");
  await sleep(300);
  assert.ok(!app.state.visible && await o.ev(() => !q(".layer")), "nichts ist zu sehen");
  assert.equal(await c.ev(() => q("#visible").ariaLabel), "Einblenden");
  await c.click("#visible");
  await o.until(() => q(".layer.timer.large"));
});

test("Keine Fehler in den Seiten", () => assert.deepEqual(browser.errors, []));
