// Check für Designs: zeigt ein Design in allen Ansichten, misst nach und legt Bilderbögen ab.
// Startet dafür das echte Programm mit eigenem Port und eigenem Stand und öffnet die Anzeige in einem unsichtbaren Browser.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, watch, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { EIGHT, FOUR, ROOT, cleanup, freePort, missing, sleep, start, startApp, until } from "../../../tests/lib.mjs";

const OUT = join(tmpdir(), "gso-check");
const { values: opt, positionals: keys } = parseArgs({
  allowPositionals: true,
  options: { background: { type: "string", multiple: true, default: [] }, part: { type: "string", multiple: true }, live: { type: "boolean", default: false }, visible: { type: "boolean", default: false } },
});
if (!keys.length) quit("Aufruf: node check.mjs <design> [weitere Designs] [--part views|award|sizes|motion] [--background bild.png] [--visible] [--live]");
if (missing()) quit(missing());

function quit(text) { console.error(text); process.exit(2); }

/** Läuft in der Anzeige: Animationen anhalten, Hintergrund unterlegen, Texte und Teile nachmessen. */
function inPage() {
  const endless = a => a.effect.getComputedTiming().iterations === Infinity;
  const start = Document.prototype.startViewTransition;
  window.bench = {
    held: null, halt: false,
    /** Spielt alles Laufende zu Ende. Liefert die Klassen der Ebenen, sobald die Ansicht ruht. */
    rest(freeze) {
      for (const a of document.getAnimations()) {
        if (!endless(a)) a.finish();
        else if (freeze) { a.pause(); a.currentTime = 0; }
        else if (a.playState === "paused") a.play();
      }
      const layers = [...document.querySelectorAll(".layer")];
      return !document.activeViewTransition && !layers.some(e => e.matches(".out, .still")) && layers.map(e => e.className).sort().join("|") + " ";
    },
    /**
     * Stellt den angehaltenen Wechsel auf eine Zeit, mit end auf sein letztes Bild, und wartet, bis das gezeichnet ist.
     * Der winzige Ruck erzwingt neues Zeichnen: sonst zeigt der Browser manchmal noch das Bild vor dem Anhalten.
     */
    async at(ms, end) {
      const drawn = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
      bench.held.forEach(a => { a.pause(); a.currentTime = end ? Math.max(0, a.effect.getComputedTiming().endTime - .01) : ms; });
      const moved = bench.held.filter(a => !a.effect.pseudoElement).map(a => a.effect.target);
      for (const nudge of [".01px", ""]) { moved.forEach(e => e.style.translate = nudge); await drawn(); }
    },
    /** Hält alles an, was gerade läuft. */
    catch() {
      const all = document.getAnimations();
      bench.held = all.filter(a => !endless(a) && a.effect.getComputedTiming().duration < 1e5);
      [...bench.held, ...all.filter(endless)].forEach(a => { a.pause(); a.currentTime = 0; });
    },
    slide: css => { document.documentElement.style.background = css; },
    measure,
  };
  if (start) Document.prototype.startViewTransition = function (apply) {
    const view = start.call(this, apply);
    view.ready.then(() => bench.halt && bench.catch()).catch(() => {});
    return view;
  };

  /** Was sich messen lässt: abgeschnittene Texte, Texte außerhalb, Überdeckungen. Dazu die kleinste Schrift. */
  function measure() {
    const pen = document.createElement("canvas").getContext("2d"), layers = [...document.querySelectorAll(".layer:not(.out)")], found = {}, texts = [];
    const kind = (k, size) => layers.find(e => e.matches(`.${k}.${size}`));
    const add = (kind, text) => found[kind] ??= text; // je Art und Klasse genügt ein Beispiel
    const cls = e => "." + (e.closest("[class]:not(.layer)")?.getAttribute("class").split(" ")[0] ?? e.localName);
    const label = e => `"${(e.querySelector(".od") ? "Zahl" : e.textContent.trim()).slice(0, 24)}"`;
    const cover = (a, b) => Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    let least = null;
    for (const layer of layers) {
      const walk = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT), rolls = new Set();
      for (let node; (node = walk.nextNode());) {
        let el = node.parentElement, rect;
        if (!node.data.trim() || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const roll = el.closest(".od, .od-sign")?.parentElement, style = getComputedStyle(el);
        if (roll) { // Rollenzähler: sichtbar ist nur je eine Ziffer
          if (rolls.has(roll)) continue;
          rolls.add(el = roll);
          const all = [...roll.querySelectorAll(".od")].map(e => e.getBoundingClientRect());
          rect = { left: Math.min(...all.map(r => r.left)), right: Math.max(...all.map(r => r.right)), top: all[0].top, bottom: all[0].bottom };
        } else { // sichtbare Tinte statt Zeilenkasten: sonst gälte jede enge Zeilenhöhe als abgeschnitten
          const range = document.createRange();
          range.selectNodeContents(node);
          const box = range.getBoundingClientRect();
          if (!box.width) continue;
          pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const m = pen.measureText(node.data.trim()), k = box.height / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
          rect = { left: box.left, right: box.right, top: box.top + (m.fontBoundingBoxAscent - m.actualBoundingBoxAscent) * k, bottom: box.top + (m.fontBoundingBoxAscent + m.actualBoundingBoxDescent) * k };
        }
        const part = el.closest("[data-morph]"), owner = part && !part.querySelector("[data-morph]") && !/ (stretch|back)/.test(part.dataset.morph) ? part : el;
        texts.push({ layer, owner, rect });
        const size = parseFloat(style.fontSize) * new DOMMatrix(getComputedStyle(layer).transform).a * 1920 / innerWidth;
        if (!least || size < least.size) least = { size: Math.round(size), text: label(owner) };
        const out = Math.max(-rect.left, -rect.top, rect.right - innerWidth, rect.bottom - innerHeight);
        if (out > 2) add("raus" + cls(owner), `Text ${cls(owner)} ragt aus dem Bild, etwa ${label(owner)}`);
        const card = el.closest("[data-morph*=' stretch']")?.getBoundingClientRect();
        if (card && Math.max(card.left - rect.left, rect.right - card.right, card.top - rect.top, rect.bottom - card.bottom) > 2) add("karte" + cls(owner), `Text ${cls(owner)} läuft aus seiner Fläche, etwa ${label(owner)}`);
        for (let e = el; e !== layer; e = e.parentElement) {
          const { overflowX, overflowY } = getComputedStyle(e), r = e.getBoundingClientRect();
          const wide = overflowX !== "visible" && Math.max(r.left - rect.left, rect.right - r.right) > 2, high = overflowY !== "visible" && Math.max(r.top - rect.top, rect.bottom - r.bottom) > 2;
          if (wide || high) { add(`ab${wide}${cls(e)}`, `Text in ${cls(e)} ist in der ${wide ? "Breite" : "Höhe"} abgeschnitten, etwa ${label(owner)}`); break; }
        }
      }
    }
    for (const [i, a] of texts.entries()) for (const b of texts.slice(i + 1)) {
      if (a.owner !== b.owner && a.owner.textContent !== b.owner.textContent && cover(a.rect, b.rect) > 3) add("text" + cls(a.owner) + cls(b.owner), `Texte ${cls(a.owner)} und ${cls(b.owner)} überdecken sich, etwa ${label(a.owner)} und ${label(b.owner)}`);
    }
    const parts = (layer, within = "") => layer ? [...layer.querySelectorAll(`${within} [data-morph]`)].filter(e => !/ (back|soft)/.test(e.dataset.morph)).map(e => e.getBoundingClientRect()).filter(r => r.width && r.height) : [];
    const words = layer => texts.filter(t => t.layer === layer).map(t => t.rect);
    const clash = (one, two, what) => { const px = Math.round(Math.max(0, ...one.flatMap(a => two.map(b => cover(a, b))))); if (px > 2) add(what, `${what} überdecken sich, etwa um ${px} px`); };
    const small = { points: kind("points", "small"), timer: kind("timer", "small") }, large = { points: kind("points", "large"), timer: kind("timer", "large") };
    clash([...parts(large.timer, ".free"), ...words(large.timer)], [...parts(small.points), ...words(small.points)], "großer Timer und kleine Punkte");
    clash(parts(small.timer), parts(small.points), "kleiner Timer und kleine Punkte");
    clash(parts(small.timer), words(large.points), "kleiner Timer und große Punkte");
    return { found, least };
  }
}

/** Läuft in einer eigenen Seite: vergleicht Bilder und setzt Bögen zusammen. */
function inLab() {
  const load = async src => createImageBitmap(await (await fetch(src)).blob());
  const paint = (w, h) => { const c = Object.assign(document.createElement("canvas"), { width: w, height: h }); return [c, c.getContext("2d", { willReadFrequently: true })]; };
  window.cells = [];
  /** Zahl der 16-px-Felder, die deutlich anders aussehen. Kantenglättung zählt nicht. */
  window.differ = async (a, b) => {
    const [x, y] = await Promise.all([a, b].map(async src => { const image = await load(src), [, g] = paint(image.width, image.height); g.drawImage(image, 0, 0); return g.getImageData(0, 0, image.width, image.height); }));
    const fields = new Map();
    for (let i = 0; i < x.data.length; i += 4) {
      if (Math.max(...[0, 1, 2].map(k => Math.abs(x.data[i + k] - y.data[i + k]))) <= 70) continue;
      const p = i / 4, key = (Math.floor(p / x.width) >> 4) * 1000 + (p % x.width >> 4);
      fields.set(key, (fields.get(key) ?? 0) + 1);
    }
    return [...fields.values()].filter(n => n > 90).length;
  };
  window.sheet = async (columns, width) => {
    const images = await Promise.all(cells.map(c => load(c.src))), high = Math.round(width * .625), row = high + 30;
    const [canvas, g] = paint(columns * (width + 8) - 8, Math.ceil(cells.length / columns) * row);
    g.fillStyle = "#222"; g.fillRect(0, 0, canvas.width, canvas.height); g.font = "18px sans-serif"; g.fillStyle = "#fff"; g.imageSmoothingQuality = "high";
    images.forEach((image, i) => {
      const x = i % columns * (width + 8), y = Math.floor(i / columns) * row;
      g.fillText(cells[i].label, x + 6, y + 21);
      g.drawImage(image, x, y + 30, width, width * image.height / image.width);
    });
    cells = [];
    return canvas.toDataURL("image/png");
  };
}

/* ---------- Prüfen ---------- */

const LIGHT = "linear-gradient(#eef0f2, #d4d9de)";
const PHOTO = "radial-gradient(circle at 30% 35%, #f2c14e 0 9%, #0000 10%), radial-gradient(circle at 72% 30%, #fff 0 5%, #0000 16%), linear-gradient(#3d6f9e 0 45%, #2c4a2f 46% 70%, #151d14)";
const FLAT = "rgb(60 110 90)"; // zum Vergleichen: weder helle noch dunkle Teile gehen darin unter

/** Ein Programm, ein Browser und alle Handgriffe für ein Design. Jeder Teil der Prüfung bekommt seine eigene Werkbank. */
async function workbench({ key, templates }, dir, result, name) {
  const { app, browser, close } = await start({ visible: opt.visible });
  const lab = await browser.page("about:blank"), o = await browser.page(app.url + "/overlay", { inject: inPage });
  await lab.ev(`(${inLab})()`);
  const { problems } = result, report = (text, where, kind = text) => { if (!problems.has(kind)) problems.set(kind, { text, where: new Set() }); problems.get(kind).where.add(where); };
  const front = page => page.cmd("Page.bringToFront");
  const slides = opt.background.length ? opt.background.map(file => `url(data:image/${/png$/i.test(file) ? "png" : "jpeg"};base64,${readFileSync(file, "base64")}) center/100% 100%`) : [LIGHT, PHOTO];
  const slide = n => o.ev(css => bench.slide(css), n === undefined ? FLAT : slides[n % slides.length]);
  let now = {}, height = 800, failed = 0;

  const classes = (k, w) => {
    const other = w[k === "points" ? "timer" : "points"];
    return w[k] === "off" ? null : `.layer.${key}.${k}.${w[k]}` + (w[k] === "small" ? `.other-${other}` + (k === "timer" && other === "large" ? "" : `.tpl-${w.template}`) : "");
  };
  /** Wartet, bis die Anzeige die gewünschte Ansicht zeigt und nichts mehr läuft. */
  const rest = async (page, freeze = true) => {
    const want = ["points", "timer"].map(k => now.visible ? classes(k, now) : null).filter(Boolean);
    let last;
    await until(async () => {
      const seen = await page.ev(f => bench.rest(f), freeze), fits = seen && await page.ev(w => document.querySelectorAll(".layer").length === w.length && w.every(s => document.querySelector(s)), want);
      const calm = fits && seen === last;
      last = fits ? seen : null;
      return calm;
    }, 8000, `${key}: Ansicht ${JSON.stringify(now)} erscheint nicht`);
  };
  const send = change => {
    const { points, timer, visible, design, template, size, opaque } = now = { ...now, ...change };
    app.send({ cmd: "setup", design, template, size, opaque });
    app.send({ cmd: "show", points, timer, visible });
  };
  const view = async change => { send(change); await rest(o); };
  const clock = async ms => { app.send({ cmd: "clock", op: "set", ms: ms || 1000 }); if (!ms) { app.send({ cmd: "clock", op: "start" }); await until(() => o.ev(() => !document.querySelector(".layer.timer .tm, .layer.timer")?.textContent.match(/^\D*0:01/)), 3000, "Timer läuft ab"); await sleep(1150); } await sleep(70); };
  const groups = async list => { await view({ visible: false }); await app.groups(list); await view({ visible: true }); };
  const format = async h => { height = h; await o.size(1280, h); await until(() => o.ev(h => innerHeight === h, h), 3000, "Bildformat"); await rest(o); };
  const at = (ms, end = false, format = "png") => o.ev((ms, end) => bench.at(ms, end), ms, end).then(() => o.shot(format));
  const measure = async where => {
    const m = await o.ev(() => bench.measure()), file = `size-${name}-${failed + 1}.png`;
    if (Object.keys(m.found).some(kind => !problems.has(kind))) { failed++; writeFileSync(join(dir, file), Buffer.from((await o.shot("png")).split(",")[1], "base64")); where += ` (${file})`; }
    Object.entries(m.found).forEach(([kind, text]) => report(text, where, kind));
    result.views++;
    if (m.least && !(m.least.size >= result.least?.size)) result.least = m.least;
  };
  const cell = async (label, src) => lab.ev((src, label) => { cells.push({ src, label }); }, src ?? await o.shot(), label);
  const sheet = async (name, columns, width) => writeFileSync(join(dir, name + ".png"), Buffer.from((await lab.ev((c, w) => sheet(c, w), columns, width)).split(",")[1], "base64"));
  /** Vergleicht zwei Bilder. take nimmt das zu prüfende auf, bei einer Abweichung noch einmal: unter Last hinkt der Browser manchmal ein Bild hinterher. */
  const same = async (take, should, text, where, limit = 3) => {
    let is;
    for (let i = 0; i < 3; i++) {
      is = await take();
      if (await lab.ev((a, b) => differ(a, b), is, should) < limit) return;
    }
    const kept = await lab.ev(() => cells.splice(0)), file = `diff-${name}-${++failed}`;
    await cell("soll", should); await cell("ist: " + text, is); await sheet(file, 2, 900);
    await lab.ev(old => { cells = old; }, kept);
    report(text, `${where} (${file}.png)`);
  };
  /** Dieselbe Ansicht in einer frisch geladenen Anzeige. */
  const fresh = async () => {
    const page = await browser.page(app.url + "/overlay", { inject: inPage });
    try {
      await front(page); await page.size(1280, height); await page.ev(css => bench.slide(css), FLAT); await rest(page);
      return await page.shot("png");
    } finally { await page.cmd("Page.close").catch(() => {}); await front(o); }
  };
  const asFresh = async (text, where) => {
    const should = await fresh(), is = () => rest(o).then(() => o.shot("png"));
    for (let i = 0; i < 8 && await lab.ev((a, b) => differ(a, b), await is(), should) >= 3; i++) await sleep(400); // Funken dürfen noch verglühen
    await same(is, should, text, where);
  };

  const first = templates[0].key, side = templates.find(t => /links|rechts/.test(t.key))?.key ?? templates.at(-1).key;
  await front(o);
  now = { design: key, template: first, points: "small", timer: "small", visible: true, size: 1, opaque: true };
  await groups(FOUR); await clock(60000);
  return {
    app, o, lab, key, templates, first, side, report, slide, rest, send, view, clock, groups, format, measure, at, cell, sheet, same, asFresh, award: app.award,
    async close() {
      new Set(o.errors).forEach(text => report("Fehler in der Konsole: " + text, "Anzeige"));
      await close();
    },
  };
}

const NAME = { off: "aus", small: "klein", large: "groß" }, title = ([p, t]) => `P ${NAME[p]}, T ${NAME[t]}`;

const PARTS = {
  /** Bögen small.png und large.png: jede Vorlage hell und über einem Foto, jede große Ansicht. */
  async views({ o, lab, templates, first, side, slide, view, clock, groups, cell, sheet, award, app }) {
    const shots = { four: [], award: [], eight: [] };
    for (const t of templates) {
      await slide(0); await view({ template: t.key, visible: true }); await o.ev(() => bench.rest(false)); shots.four.push(await o.shot());
      await slide(1); award(0, 5); await sleep(700); shots.award.push(await o.shot()); await sleep(1900); award(0, -5); await sleep(2200);
    }
    await groups(EIGHT); await clock(754000); await slide(1);
    for (const t of templates) { await view({ template: t.key, visible: true }); shots.eight.push(await o.shot()); }
    for (const [i, t] of templates.entries()) { await cell(`${t.name}, 4 Gruppen`, shots.four[i]); await cell(`${t.name}, Vergabe +5`, shots.award[i]); await cell(`${t.name}, 8 Gruppen`, shots.eight[i]); }
    await sheet("small", 3, 640);

    await view({ template: first, points: "large", timer: "small" }); await slide(0); const eight = await o.shot();
    await groups(FOUR); await clock(60000); await view({ points: "large", visible: true }); await cell("Punkte groß, 4 Gruppen");
    await cell("Punkte groß, 8 Gruppen", eight);
    await view({ timer: "off" }); await cell("Punkte groß, ohne Timer");
    await view({ points: "small", timer: "large" }); await cell("Timer groß, Punkte klein");
    await view({ points: "off" }); await clock(10000); app.send({ cmd: "clock", op: "start" }); await sleep(200); await cell("letzte 10 Sekunden");
    await clock(1000); app.send({ cmd: "clock", op: "start" }); await sleep(1500); await cell("Zeit ist um");
    await clock(754000); await slide(1); await view({ opaque: false, points: "small", template: side }); await cell("Timer groß, durchsichtig");
    await view({ points: "large", timer: "small" }); await cell("Punkte groß, durchsichtig");
    await sheet("large", 3, 640);
  },

  /** Bogen award.png. Danach, auch nach mehreren gleichzeitig, muss alles wie frisch geladen aussehen. */
  async award({ o, first, slide, view, clock, cell, sheet, award, asFresh, rest, measure }) {
    await slide(0);
    for (const points of ["small", "large"]) {
      await view({ template: first, points, timer: "off" }); await o.ev(() => bench.rest(false));
      for (const [d, times] of [[25, [150, 450, 800, 1200, 1700, 2300]], [-25, [300, 800, 1400]]]) {
        const start = performance.now(), late = () => performance.now() - start; award(3, d);
        for (const ms of times) { await sleep(Math.max(0, ms - late())); await cell(`${NAME[points]}, ${d > 0 ? "+" : "−"}25 nach ${Math.round(late())} ms`); }
        await sleep(Math.max(0, 3200 - late()));
      }
    }
    await sheet("award", 3, 640); await slide();
    for (const points of ["small", "large"]) {
      await view({ points }); award(0, 20); await sleep(300); award(0, 5); award(1, -70); await sleep(2500);
      await asFresh("Nach Vergaben bleibt etwas liegen oder fehlt", `Punkte ${NAME[points]}`);
      award(0, -25); award(1, 70); await sleep(2500);
    }
    for (const timer of ["small", "large"]) {
      await view({ points: "small", timer }); await clock(0); await rest(o); await measure(`Timer ${NAME[timer]} abgelaufen`);
      await asFresh("Nach Ablauf sieht der Timer anders aus als frisch geladen", `Timer ${NAME[timer]}`);
    }
  },

  /** Nachmessen: jede Vorlage, beide Bildformate, mehrere Größen, kurze und lange Zeiten. */
  async sizes({ templates, slide, view, clock, groups, format, measure }) {
    await slide();
    for (const [list, sizes] of [[FOUR, [1, 1.6]], [EIGHT, [1]]]) {
      await groups(list);
      for (const h of [800, 720]) {
        await format(h);
        for (const size of sizes) for (const t of templates) for (const timer of ["small", "large"]) {
          await view({ size, template: t.key, points: "small", timer });
          for (const ms of timer === "small" ? [60000, 754000, 5999000] : [60000, 754000]) { await clock(ms); await measure(`${t.key}, Timer ${NAME[timer]}, ${list.length} Gruppen, Größe ${size}, 16:${h / 80}`); }
        }
        await view({ size: 1, points: "large", timer: "small" }); await measure(`Punkte groß, ${list.length} Gruppen, 16:${h / 80}`);
        await view({ points: "small", timer: "small" });
      }
    }
  },

  /** Auftritte und Übergänge, Bogen transition.png. */
  async motion({ o, templates, first, side, slide, view, send, rest, at, cell, sheet, same, asFresh }) {
    // Auftritt: im ersten Bild darf noch nichts zu sehen sein.
    await slide(); await view({ visible: false }); const empty = await o.shot("png");
    for (const [points, timer, t] of [...templates.map(t => ["small", "small", t.key]), ["large", "off", first], ["off", "large", first]]) {
      send({ points, timer, template: t, visible: true });
      await until(() => o.ev(() => { if (!document.querySelector(".layer")) return false; bench.catch(); return true; }), 4000, "Auftritt");
      await same(() => at(0), empty, "Beim Auftritt steht schon etwas da, statt hereinzukommen", `${t}, ${title([points, timer])}`, 2);
      await view({ visible: false });
    }
    // Übergang: erstes und letztes Bild müssen nahtlos an die ruhenden Ansichten passen.
    const S = ["small", "small"], steps = [[["small", "off"], S], [S, ["large", "small"]], [["large", "small"], S], [S, ["small", "large"]], [["small", "large"], S], [["small", "large"], ["large", "off"]], ...side === first ? [] : [[S, S, side]]];
    for (const [a, b, template = first] of steps) {
      const where = template === first ? `${title(a)} zu ${title(b)}` : `Vorlage ${first} zu ${template}`;
      await view({ visible: true, template: first, points: a[0], timer: a[1] }); const before = await o.shot("png");
      await o.ev(() => { bench.held = null; bench.halt = true; }); send({ template, points: b[0], timer: b[1] });
      await until(() => o.ev(() => !!bench.held), 4000, "Übergang " + where);
      await same(() => at(0), before, "Das erste Bild eines Übergangs springt", where);
      const middle = [await at(180, false, "jpeg"), await at(400, false, "jpeg")], end = await at(0, true);
      await o.ev(() => { bench.halt = false; }); await rest(o); const after = await o.shot("png");
      await same(() => end, after, "Das letzte Bild eines Übergangs springt", where);
      await cell(where, before); await cell("180 ms", middle[0]); await cell("400 ms", middle[1]); await cell("danach", after);
    }
    await sheet("transition", 4, 480);
    for (const [points, timer] of [S, ["small", "large"], S, ["small", "off"], ["large", "small"], ["small", "large"], S]) { send({ points, timer }); await sleep(90); }
    await sleep(600); await asFresh("Nach schnellem Umschalten sieht es anders aus als frisch geladen", "klein und groß im Wechsel");
  },
};

/** Was sich ohne Anzeige prüfen lässt. */
function readFiles(design, list, report) {
  const folder = join(ROOT, "designs", design.key);
  if (!existsSync(folder)) return;
  const files = readdirSync(folder), twin = list.find(d => d.key !== design.key && d.order === design.order);
  if (twin) report(`order ${design.order} hat auch ${twin.key}`, "design.json");
  if (files.some(f => /\.(ttf|otf|woff2?)$/i.test(f)) && !files.some(f => /^(OFL|LICEN[SC]E)/i.test(f))) report("Schrift ohne Lizenzdatei (OFL.txt)", design.key);
  for (const file of files.filter(f => /\.(css|js|json)$/.test(f))) if (/[\u2012-\u2015]/.test(readFileSync(join(folder, file), "utf8"))) report("Gedankenstrich im Quelltext, den lehnt der Commit-Hook ab", file);
}

/* ---------- Ablauf ---------- */

const data = mkdtempSync(join(tmpdir(), "gso-run-")), launch = { port: await freePort(), data, visible: opt.live || opt.visible };
let app;
process.on("exit", () => { app?.process.kill(); cleanup(data); });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
app = await startApp(launch);
const list = await (await fetch(app.url + "/api/designs")).json(), unknown = keys.filter(key => !list.some(d => d.key === key));
if (!opt.live || unknown.length) app.process.kill();
if (unknown.length) quit(`Unbekannt: ${unknown.join(", ")}. Vorhanden: ${list.map(d => d.key).join(", ")}. Fehlt ein Design, ist seine design.json ungültig.`);

if (opt.live) {
  await app.groups(FOUR);
  app.send({ cmd: "clock", op: "set", ms: 60000 }); app.send({ cmd: "setup", design: keys[0] }); app.send({ cmd: "show", points: "small", timer: "small", visible: true });
  console.log(`${keys[0]} liegt jetzt auf dem Bildschirm. Steuerseite: ${app.url}/`);
  // Beendet jemand das Programm im Tray, endet auch der Check. Nach Änderungen startet es mit demselben Stand neu.
  let timer, restarting = false;
  const mind = () => app.process.on("exit", () => restarting || process.exit(0));
  mind();
  watch(join(ROOT, "designs"), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      restarting = true; await app.stop();
      app = await startApp(launch); mind(); restarting = false;
      console.log("Geändert, neu geladen");
    }, 400);
  });
  await new Promise(() => {});
}

let bad = 0;
const jobs = keys.map(key => {
  const design = list.find(d => d.key === key), dir = join(OUT, key);
  if (!opt.part) rmSync(dir, { recursive: true, force: true }); // der Ordner gehört dem Check
  mkdirSync(dir, { recursive: true });
  return { design, dir, result: { problems: new Map(), least: null, views: 0 } };
});
const queue = jobs.flatMap(job => Object.entries(PARTS).filter(([name]) => !opt.part || opt.part.includes(name)).map(([name, part]) => async () => {
  let bench;
  try { bench = await workbench(job.design, job.dir, job.result, name); await part(bench); } catch (error) { job.result.problems.set(name, { text: `Teil ${name} brach ab: ${error.stack}`, where: [] }); } finally { await bench?.close(); }
}));
await Promise.all(Array.from({ length: Math.min(12, Math.max(2, availableParallelism() >> 1)) }, async () => { while (queue.length) await queue.shift()(); }));
for (const { design, dir, result: { problems, least, views } } of jobs) {
  readFiles(design, list, (text, where) => problems.set(text, { text, where: [where] }));
  for (const { text, where } of problems.values()) { const [first, second, ...more] = where; console.log(`FEHLER ${text}\n       ${[first, second].filter(Boolean).join("; ")}${more.length ? ` und ${more.length} weitere` : ""}`); }
  console.log(`${design.key}: ${problems.size || "keine"} Fehler${least ? `, ${views} Ansichten gemessen, kleinste Schrift ${least.size} px (${least.text})` : ""}\n  Bilder: ${dir}`);
  bad += problems.size;
}
process.exit(bad ? 1 : 0);
