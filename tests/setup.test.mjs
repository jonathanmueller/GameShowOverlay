// Die Steuerseite beim Einrichten, und dass sie sich auf jedem Gerät wie eine App verhält.
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { EIGHT, PHONE, becomes, sleep, startControl, until } from "./lib.mjs";

const all = await startControl(), { app, browser, c, o, ready, tab, still } = all;
after(all.close);
beforeEach(() => all.fresh());
const select = (id, value) => c.until((id, value) => { const e = q(id); if (![...e.options].some(o => o.value === value)) return false; e.value = value; e.dispatchEvent(new Event("change")); return true; }, id, value);

/* ---------- Einrichtung ---------- */

test("Umbenannte Gruppen erscheinen sofort überall", async () => {
  const d = await browser.page(app.url + "/", PHONE);
  await ready(d);
  await tab("setup");
  await c.type(".edit:nth-child(2) input:not([type=color])", "Wilde Wale");
  await d.until(() => qq(".group .who span")[1].textContent === "Wilde Wale");
  await o.until(() => qq(".layer.points .nm")[1]?.textContent === "Wilde Wale");
  await d.close();
});

test("Zwei bis acht Gruppen, Entfernen fragt nur bei Punkten nach", async () => {
  await tab("setup");
  const rows = n => c.until(n => qq(".edit").length === n, n); // erst dann stehen die Tasten wieder still
  for (let n = 5; n <= 8; n++) { await c.click("#add"); await becomes(() => app.state.groups.length, n); await rows(n); }
  await c.until(() => q("#add").disabled);
  await o.until(() => qq(".layer.points .seg").length === 8);
  await c.click(".edit:last-child button");
  await becomes(() => app.state.groups.length, 7, "ohne Punkte sofort weg");
  await rows(7);
  await c.click(".edit:first-child button");
  await c.click("#confirm button", "Abbrechen");
  await sleep(150);
  assert.equal(app.state.groups[0].name, "Löwen");
  await c.click(".edit:first-child button");
  await c.click("#yes");
  await becomes(() => app.state.groups[0].name, "Adler");
  await app.groups([["A", 0], ["B", 0]]);
  await c.until(() => qq(".edit button").length === 2 && qq(".edit button").every(b => b.disabled));
});

test("Jedes Design lässt sich wählen, die Vorlage bleibt dabei erhalten", async () => {
  await tab("setup");
  const designs = await (await fetch(app.url + "/api/designs")).json();
  assert.deepEqual(await c.ev(() => qq("#design option").map(o => o.value)), designs.map(d => d.key));
  for (const { key, name, templates } of designs) {
    await select("#design", key);
    await select("#template", templates.at(-1).key);
    await c.until((...names) => qq(".pick span").map(s => s.textContent).join() === names.join(), name, templates.at(-1).name);
    await o.until((key, tpl) => q(`.layer.points.${key}.tpl-${tpl}:not(.out)`), key, templates.at(-1).key);
  }
  await select("#design", "sektempfang");
  await select("#template", "links");
  const kept = [];
  for (const key of ["bauchbinde", "feuerwerk", "tischkarten"]) {
    await select("#design", key);
    await o.until(key => q(`.layer.points.${key}:not(.out)`), key);
    kept.push(await c.ev(() => q("#template").value));
  }
  assert.deepEqual(kept, ["links", "unten", "links"], "Feuerwerk hat kein links, danach gilt es wieder");
});

test("Größe ziehen und große Ansicht durchsichtig schalten", async () => {
  await tab("setup");
  for (const want of [160, 50, 120]) {
    const from = await c.ev(want => { const e = q("#size"); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(), at = v => r.x + 14 + (v - 50) / 110 * (r.width - 28); return { x: at(+e.value), y: r.y + r.height / 2, by: at(want) - at(+e.value) }; }, want);
    await c.drag(from, [from.by, 0]);
    // Auf einem langsamen PC kommen schon unterwegs Werte an, deshalb beides zusammen vergleichen.
    await until(async () => Math.abs(app.state.size * 100 - want) <= 5.01 && await c.ev(() => q("#size-out").textContent) === Math.round(app.state.size * 100) + " %", 5000, `Größe ${want} %`);
  }
  // Kommt beim Ziehen noch ein älterer Stand zurück, gilt trotzdem die letzte Stelle.
  await c.ev(() => { const e = q("#size"); e.value = 70; e.dispatchEvent(new Event("input")); e.value = 90; });
  await becomes(() => app.state.size, .7);
  await c.click("#clear");
  await o.until(() => +document.body.style.getPropertyValue("--see") < 1);
  await c.click("#clear");
  await o.until(() => +document.body.style.getPropertyValue("--see") === 1);
});

/* ---------- Verhalten wie eine App ---------- */

test("Passt auf jeden Bildschirm, auch mit acht Gruppen", async () => {
  await app.groups(EIGHT);
  for (const [w, h] of [[320, 568], [375, 667], [430, 932], [844, 390], [1280, 800]]) {
    await c.size(w, h, w < 1000);
    await tab("points");
    for (const name of ["points", "timer", "setup"]) {
      await c.click(`[data-tab=${name}]`);
      const bad = await c.ev(name => {
        const main = document.getElementById(name), out = [], box = e => e.getBoundingClientRect(), say = (what, e) => out.push(`${what}: ${e.id || e.className || e.tagName}`);
        for (const e of main.querySelectorAll("*")) if (box(e).width && (box(e).left < -1 || box(e).right > innerWidth + 1)) say("ragt zur Seite hinaus", e);
        for (const e of main.querySelectorAll("section")) if (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) say("ist gestaucht", e);
        main.scrollTop = main.scrollHeight;
        const bar = box(q("#bar"));
        for (const e of main.querySelectorAll("button, input, label")) if (e.offsetHeight && box(e).bottom > bar.top) say("bleibt unter der Leiste", e);
        if (bar.left < 8 || bar.right > innerWidth - 8 || bar.bottom >= box(q("nav")).top) say("Leiste sitzt falsch", q("#bar"));
        for (const e of qq("#bar button")) if (box(e).width < 44 || box(e).height < 44 || e.scrollWidth > e.clientWidth) say("Taste zu klein", e);
        return out;
      }, name);
      assert.deepEqual(bad, [], `${w}×${h}, ${name}`);
    }
    await c.click("[data-tab=points]");
    await c.click(".group button:last-child");
    await still(c);
    assert.ok(await c.ev(() => { const r = q("#amount").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth; }), `${w}×${h}: Zahlenfeld passt ganz hinein`);
  }
  await c.size(PHONE.width, PHONE.height);
});

test("Wischen, das auf einer Auswahlliste beginnt, scrollt die Seite", async () => {
  await c.size(390, 600);
  await tab("setup");
  await c.drag(await c.ev(() => middle("#template", null)), [0, -180]);
  await c.until(() => q("#setup").scrollTop > 80);
  await c.size(PHONE.width, PHONE.height);
});

test("Beim Tippen weicht die Leiste, und das Feld liegt über der Tastatur", async () => {
  await tab("setup");
  for (const field of ["#end-text", ".edit:nth-child(2) input:not([type=color])"]) {
    await c.tap(field);
    await c.until(() => document.documentElement.classList.contains("typing"));
    const { nav, bottom } = await c.ev(() => ({ nav: q("nav").offsetHeight, bottom: document.activeElement.getBoundingClientRect().bottom }));
    assert.ok(!nav && bottom > 60 && bottom < 844 * .45, `${field}: Leiste ${nav} px hoch, Feld endet bei ${Math.round(bottom)}`);
    await c.ev(() => document.activeElement.blur());
    await c.until(() => q("nav").offsetHeight && !scrollY);
  }
});

test("Einen Rahmen um das gewählte Feld gibt es nur mit der Tastatur", async () => {
  await tab("setup");
  const rings = () => c.ev(() => qq("*").filter(e => { const s = getComputedStyle(e); return s.outlineStyle !== "none" && parseFloat(s.outlineWidth); }).map(e => e.id || e.className || e.tagName));
  for (const field of ["#timer-text", "#gong", "#size"]) {
    await c.tap(field);
    await sleep(150);
    assert.deepEqual(await rings(), [], "nach Tippen auf " + field);
    await c.ev(() => document.activeElement?.blur());
  }
  await c.ev(() => q("#design").focus());
  await c.key("Tab", 9);
  await until(async () => (await rings()).length, 2000, "Rahmen mit Tabulator");
  await c.tap("#timer-text");
  await c.key("a", 65, { text: "a" });
  await c.ev(() => q("#add").focus()); // wie beim Öffnen eines Blatts. Nach dem Tippen von Text will der Browser hier einen Rahmen zeigen
  assert.ok(await c.ev(() => q("#add").matches(":focus-visible")));
  await becomes(rings, []);
});

test("Keine Fehler in den Seiten", () => assert.deepEqual(browser.errors, []));
