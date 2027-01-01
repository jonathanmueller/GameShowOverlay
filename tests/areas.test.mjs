// Flächen verschieben: auf der Steuerseite mit dem Finger und den Pfeiltasten ziehen, die Anzeige folgt.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { PHONE, becomes, sleep, start, until } from "./lib.mjs";

const { app, browser, data, close } = await start();
after(close);
const c = await browser.page(null, PHONE), o = await browser.page(app.url + "/overlay");
const START = { points: [3, 80, 74, 15.5], timer: [79, 80, 18, 15.5] };

/** Bild des Bildschirms, das ohne Anzeigefenster sonst fehlt. */
before(async () => {
  const body = await c.ev(() => { const e = Object.assign(document.createElement("canvas"), { width: 320, height: 200 }); e.getContext("2d").fillRect(0, 0, 320, 200); return e.toDataURL().split(",")[1]; });
  c.hooks["Fetch.requestPaused"] = ({ requestId }) => c.cmd("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "image/png" }], body });
  await c.cmd("Fetch.enable", { patterns: [{ urlPattern: "*/api/shot*" }] });
});
const setup = change => app.send({ cmd: "setup", ...change });
/** Die Rahmen im Editor, in Prozent. */
const boxes = () => c.ev(() => Object.fromEntries(qq("[data-area]").map(e => [e.dataset.area, ["left", "top", "width", "height"].map(side => parseFloat(e.style[side]))])));
const box = async name => (await boxes())[name];
/** Wo etwas in der Anzeige liegt, in Prozent. */
const shown = selector => o.ev(s => {
  const r = qq(s).map(e => e.getBoundingClientRect()), x = Math.min(...r.map(r => r.left)), y = Math.min(...r.map(r => r.top));
  return [x / innerWidth, y / innerHeight, (Math.max(...r.map(r => r.right)) - x) / innerWidth, (Math.max(...r.map(r => r.bottom)) - y) / innerHeight].map(v => v * 100);
}, selector);
const near = (is, want, by = .25) => is?.every((v, i) => Math.abs(v - want[i]) < by);
const follows = async (selector, rect) => { let is; await until(async () => near(is = await shown(selector), rect)).catch(() => assert.deepEqual(is, rect)); };
/** Zieht mit dem Finger, by in Prozent des Bildschirms. */
async function pull(selector, by, held) {
  const { at, size } = await c.ev(s => ({ at: middle(s, null), size: [q("#stage").clientWidth, q("#stage").clientHeight] }), selector);
  await c.drag(at, by.map((v, i) => v / 100 * size[i]), held);
}

beforeEach(async () => {
  await app.reset(undefined, "frei");
  app.send({ cmd: "resetAreas", layout: "frei/unten" });
  app.send({ cmd: "resetAreas", layout: "frei/einzeln" });
  await o.until(() => qq(".layer:not(.out) .tile").length === 4 && q(".layer:not(.out) .clock"));
  await c.open(app.url + "/#setup");
  await c.click("#arrange");
  await c.until(() => q("#stage img").naturalWidth > 0 && qq("[data-area]").length === 2 && q("#stage iframe").contentDocument?.querySelector(".layer"));
});

test("Nur ein Design mit Flächen hat den Editor, dafür keine Größe", async () => {
  const cells = () => c.ev(() => [!q("#arrange").hidden, !q("#size").parentElement.hidden]);
  await becomes(cells, [true, false]);
  setup({ design: "bauchbinde" });
  await becomes(cells, [false, true]);
  assert.equal(await c.ev(() => q("#areas").open), false, "wählt jemand ein anderes Design, geht der Editor zu");
});

test("Punkte und Timer füllen ihre Fläche, die Größe wirkt dort nicht", async () => {
  setup({ size: 1.5 });
  await until(() => app.state.size === 1.5);
  await sleep(300);
  await follows(".layer:not(.out) .tile", START.points);
  await follows(".layer:not(.out) .clock", START.timer);
  const [image, frame] = await c.ev(() => { const i = q("#stage img"), s = q("#stage").getBoundingClientRect(); return [i.naturalWidth / i.naturalHeight, s.width / s.height]; });
  assert.ok(Math.abs(image - frame) < .02, `Bild unverzerrt: ${image}, ${frame}`);
});

test("Ziehen verschiebt, die Anzeige folgt, und am Rand ist Schluss", async () => {
  await pull("[data-area=timer]", [-20, -33]);
  const at = await box("timer");
  assert.ok(near(at, [59, 47, 18, 15.5], 3.5) && at[2] === 18 && at[3] === 15.5, at.join());
  await follows(".layer:not(.out) .clock", at);
  await pull("[data-area=timer]", [-75, -75]);
  assert.deepEqual(await box("timer"), [0, 0, 18, 15.5]);
});

test("Kanten rasten in der Mitte und am Randabstand ein, mit Hilfslinie", async () => {
  await pull("[data-area=timer]", [-37.5, -75], async () => assert.deepEqual(await c.ev(() => qq(".guide").map(g => [g.hidden, g.style.left || g.style.top])), [[false, "50%"], [false, "4.5%"]]));
  assert.deepEqual(await box("timer"), [41, 4.5, 18, 15.5]);
  assert.ok(await c.ev(() => qq(".guide").every(g => g.hidden)), "Hilfslinien danach weg");
});

test("Ecken ändern die Größe, kleiner als 5 % geht nicht", async () => {
  await pull("[data-area=timer]", [-37.5, -75]);
  assert.equal(await c.ev(() => qq("[data-area] i").filter(i => i.offsetWidth).length), 4, "Ecken nur an der gewählten Fläche");
  await pull("[data-area=timer] .se", [13, 17]);
  const big = await box("timer");
  assert.ok(big[0] === 41 && big[1] === 4.5 && big[2] > 27 && big[3] > 27, big.join());
  await pull("[data-area=timer] .nw", [50, 50]);
  const tiny = await box("timer");
  assert.ok(near(tiny, [big[0] + big[2] - 5, big[1] + big[3] - 5, 5, 5], .05), tiny.join());
  await pull("[data-area=timer]", [-10, 10]);
  assert.ok((await box("timer"))[0] < tiny[0] - 5, "auch die kleinste lässt sich greifen");
});

test("Pfeiltasten verschieben, mit Umschalt ändern sie die Größe", async () => {
  await c.ev(() => q("[data-area=points]").focus());
  await c.key("ArrowUp", 38);
  const moved = await box("points");
  assert.ok(moved[1] < 80 && moved[3] === 15.5, moved.join());
  await c.key("ArrowDown", 40, { shift: true });
  const grown = await box("points");
  assert.ok(grown[1] === moved[1] && grown[3] > moved[3], grown.join());
});

test("Eine schmale Fläche ordnet die Gruppen untereinander", async () => {
  app.send({ cmd: "area", layout: "frei/unten", name: "points", rect: [3, 10, 15, 80] });
  await o.until(() => new Set(qq(".layer:not(.out) .tile").map(t => Math.round(t.getBoundingClientRect().left))).size === 1);
});

test("Flächen werden gespeichert, kommen auf anderen Geräten an und lassen sich zurücksetzen", async () => {
  await pull("[data-area=timer]", [-30, -40]);
  const mine = await box("timer");
  await until(() => near(JSON.parse(readFileSync(join(data, "data/stand.json"), "utf8")).show.areas["frei/unten"].timer, mine), 4000, "gespeichert");
  await sleep(700); // was man gerade selbst gezogen hat, gilt so lange vor dem Stand vom Programm
  app.send({ cmd: "area", layout: "frei/unten", name: "timer", rect: [10, 10, 30, 20] });
  await becomes(() => box("timer"), [10, 10, 30, 20]);
  await c.click("#areas-reset");
  await c.click("#yes");
  await becomes(boxes, START);
  assert.ok(await c.ev(() => q("#areas-reset").disabled && q("#areas").open));
});

test("Gruppen einzeln: je Gruppe eine Fläche, auch für neue, und der große Timer weicht allen aus", async () => {
  setup({ template: "einzeln" });
  const names = async () => Object.keys(await boxes());
  await becomes(names, ["timer", "group-1", "group-2", "group-3", "group-4"]);
  app.send({ cmd: "addGroup" });
  await becomes(async () => (await names()).includes("group-5"), true);
  app.send({ cmd: "show", timer: "large" });
  await o.until(() => q(".layer.timer.large") && !q(".out") && !document.activeViewTransition);
  await o.until(() => {
    const rects = s => qq(s).map(e => e.getBoundingClientRect()), times = rects(".layer.timer .tm");
    return times.length && times.every(t => t.width > 200 && !rects(".tile").some(r => Math.min(r.right, t.right) > Math.max(r.left, t.left) && Math.min(r.bottom, t.bottom) > Math.max(r.top, t.top)));
  });
  assert.deepEqual(await c.ev(() => { const view = q("#stage iframe").contentDocument; return [!!view.querySelector(".layer.timer.small"), !!view.querySelector(".layer.large")]; }), [true, false], "die Vorschau bleibt klein");
});

test("Ohne offenen Editor werden keine Bilder geholt", async () => {
  await c.click("#areas .main");
  await c.until(() => !q("#areas").open);
  await sleep(300);
  await c.ev(() => performance.clearResourceTimings());
  await sleep(1500);
  assert.deepEqual(await c.ev(() => performance.getEntriesByType("resource").map(e => e.name).filter(n => n.includes("/api/shot"))), []);
});

// Schließt der Editor, während die Vorschau noch ein Design lädt, bricht das Laden ab. Das sieht niemand.
test("Keine Fehler in den Seiten", () => assert.deepEqual(browser.errors.filter(e => !e.startsWith("TypeError: Failed to fetch")), []));
