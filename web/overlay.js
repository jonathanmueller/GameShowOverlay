// Anzeige auf dem Beamer: baut je eine Ebene für Punkte und Timer aus dem gewählten Design auf.
import { connect, leftMs } from "./live.js";
import { gong } from "./gong.js";
import { wait } from "./kit.js";

const WIDTH = 1920;                                          // logische Breite, die Höhe folgt dem Bildschirm
const OTHER = { points: "timer", timer: "points" };
const query = new URLSearchParams(location.search);
const SOUND = query.has("show");                             // nur das echte Overlay macht Ton
const EDIT = query.has("edit");                              // Vorschau beim Verschieben der Flächen: zeigt immer beides klein

let S, design, sheet, wasRunning = false, frameId = 0, work = Promise.resolve();
const layers = { points: null, timer: null };
const loaded = new Map();

const mode = (k, s = S) => s.visible ? s[k] : "off";

/** Lädt CSS und JS eines Designs; fehlt es, das erste vorhandene. Das CSS wirkt erst nach wear(). */
function load(key) {
  if (!loaded.has(key)) loaded.set(key, (async () => {
    const css = Object.assign(document.createElement("link"), { rel: "stylesheet", media: "not all", href: `/designs/${key}/design.css` });
    const ready = new Promise((ok, no) => { css.onload = ok; css.onerror = () => no(new Error(`Design ${key} fehlt`)); });
    document.head.append(css);
    const [module, list] = await Promise.all([import(`/designs/${key}/design.js`), fetch("/api/designs").then(r => r.json()), ready]);
    await document.fonts.ready;
    return { key, css, module, templates: list.find(d => d.key === key)?.templates ?? [] };
  })().catch(async error => {
    console.error(error);
    loaded.delete(key);
    const first = (await fetch("/api/designs").then(r => r.json()))[0]?.key;
    if (!first || first === key) throw error;
    return load(first);
  }));
  return loaded.get(key);
}

/** Immer wirkt nur das CSS des gezeigten Designs, so können Designs einander nicht stören. Alte Ebenen gehen deshalb sofort. */
function wear() {
  if (sheet === design.css) return;
  if (sheet) sheet.media = "not all";
  sheet = design.css;
  sheet.media = "all";
}

const template = (s = S, d = design) => d.templates.find(t => t.key === s.template) ?? d.templates[0];
/** Flächen der Vorlage in Prozent des Bildschirms, selbst gezogene gehen vor. Die meisten Vorlagen haben keine. */
function areas(s = S, d = design) {
  const own = template(s, d);
  return own?.areas && { ...own.areas, ...s.areas[`${d.key}/${own.key}`] };
}
/** Wo es Flächen gibt, bestimmen sie die Größe. */
const zoom = (size, s = S, d = design) => size === "small" && !areas(s, d) ? s.size : 1;

const tagged = el => [...el.querySelectorAll("[data-morph]")];

/** Lässt eine Animation von dort, wo sie gerade ist, zurücklaufen. */
function reverse(a) {
  // Nicht mit negativer Geschwindigkeit: dabei zeigt der Browser im ersten Bild kurz das falsche Ende.
  const { delay, activeDuration, localTime, direction } = a.effect.getComputedTiming();
  const left = activeDuration - Math.min(activeDuration, Math.max(0, localTime - delay));
  a.effect.updateTiming({ fill: "both", delay: -left, direction: direction === "reverse" ? "normal" : "reverse" });
  a.currentTime = 0;
  a.play();
}

/** Ebene verlässt die Bühne: ihre Auftritte laufen rückwärts. Entfernt wird sie am Ende des Wechsels. */
function leave(layer) {
  if (layer.css !== design.css) return layer.el.remove(); // verblasst als Bild, siehe .swap
  layer.intro.forEach(a => { a.playbackRate = 1.5; reverse(a); });
  layer.el.classList.add("out");
}

/* ---------- Laufender Wechsel: lässt sich umkehren oder schnell beenden ---------- */

/** from und to: Szene davor und danach. here und gone: Ebenen, die bleiben und gehen. moves: alle Animationen. */
let change = null;

function begin(c) {
  change = c;
  c.done = new Promise(ok => c.end = ok);
  follow(c);
}

/** Räumt auf, sobald alles steht. Ist das Fenster verdeckt, sofort: dort laufen keine Animationen. */
function follow(c) {
  const lap = c.lap = Symbol();
  Promise.race([Promise.allSettled(c.moves.map(a => a.finished)), wait(document.hidden ? 0 : 3000)]).then(() => c.lap === lap && settle(c));
}

/** Zurück zur Szene davor: dieselben Ebenen, alle Animationen drehen an Ort und Stelle um. */
function turn() {
  const c = change;
  [c.from, c.to, c.here, c.gone, c.turned] = [c.to, c.from, c.gone, c.here, true];
  Object.assign(layers, c.here);
  c.moves.forEach(reverse);
  follow(c);
}

/** Es geht woandershin weiter: den laufenden Wechsel schnell zu Ende bringen, statt zu springen. */
async function hurry() {
  const c = change;
  c.moves.forEach(a => a.playState === "running" && a.updatePlaybackRate(5));
  await Promise.race([c.done, wait(250)]);
  settle(c);
}

function settle(c) {
  if (change !== c) return;
  change = null;
  Object.values(c.gone).forEach(layer => layer?.el.remove());
  if (c.turned) Object.values(c.here).forEach(layer => layer && rest(layer));
  name([]);
  c.hold?.cancel();
  c.view?.skipTransition();
  document.documentElement.classList.remove("swap");
  c.end();
}

/** Ebene nach dem Umkehren wieder so, als wäre sie nie weg gewesen. */
function rest(layer) {
  layer.el.classList.remove("out");
  tagged(layer.el).forEach(e => e.style.visibility = "");
  layer.intro.forEach((a, i) => { a.effect.updateTiming(layer.timing[i]); a.playbackRate = 1; a.finish(); });
}

/** Folgt das Element der Vorlage? Der kleine Timer weicht großen Punkten in eine feste Ecke aus. */
const placed = (k, s = S) => mode(k, s) === "small" && !(k === "timer" && mode("points", s) === "large");

/** Woran man erkennt, ob eine Ebene wandern muss (place) oder nur neu gezeichnet wird (content). */
function sign(k, s, d) {
  const size = mode(k, s), small = size === "small";
  const own = Object.entries(placed(k, s) && areas(s, d) || {}).filter(([name]) => (name === "timer") === (k === "timer"));
  return size === "off" ? null : {
    place: [d.key, size, placed(k, s) && template(s, d)?.key, small && mode(OTHER[k], s)].join(),
    content: JSON.stringify([innerWidth, innerHeight, zoom(size, s, d), own, k === "timer" ? s.texts : s.groups.map(g => [g.id, g.name, g.color])]),
  };
}
const scene = (s, d) => JSON.stringify([sign("points", s, d), sign("timer", s, d)]);

/** Fläche auf dem Bildschirm, die eine Ebene nach ihren Auftritten einnimmt. */
function extent(el, intro = []) {
  const times = intro.map(a => a.currentTime);
  intro.forEach(a => a.currentTime = a.effect.getComputedTiming().endTime);
  const rects = tagged(el).filter(e => !e.dataset.morph.includes(" soft")).map(e => e.getBoundingClientRect());
  intro.forEach((a, i) => a.currentTime = times[i]);
  return {
    left: Math.min(...rects.map(r => r.left)), right: Math.max(...rects.map(r => r.right)),
    top: Math.min(...rects.map(r => r.top)), bottom: Math.max(...rects.map(r => r.bottom)),
  };
}

/** Belegter Platz auf dem Bildschirm: jede Fläche einzeln, ohne Flächen die Ebene im Ganzen. */
function taken({ el, ctx, scale }, intro) {
  if (!ctx.areas) return [extent(el, intro)];
  const rects = ctx.areas.points ? [ctx.areas.points] : ctx.groups.map((_, i) => ctx.areas[`group-${i + 1}`]);
  return rects.map(r => ({ left: r.x * scale, right: (r.x + r.w) * scale, top: r.y * scale, bottom: (r.y + r.h) * scale }));
}

/** Der freie Platz, in den das verkleinerte Bild am größten hineinpasst. */
function largestGap(blocks, W, H, gap) {
  let best = { k: 0 };
  for (const x of [0, ...blocks.map(b => b.right + gap)]) for (const y of [0, ...blocks.map(b => b.bottom + gap)])
    for (const right of [W, ...blocks.map(b => b.left - gap)]) for (const bottom of [H, ...blocks.map(b => b.top - gap)]) {
      const w = right - x, h = bottom - y, k = Math.min(w / W, h / H);
      if (k < best.k || (k === best.k && w * h <= best.w * best.h)) continue;
      if (k > 0 && !blocks.some(b => b.left < right && b.right > x && b.top < bottom && b.bottom > y)) best = { x, y, w, h, k };
    }
  return best;
}

/** Der große Timer (.free) rückt in den Platz, den die kleinen Punkte frei lassen, egal wo sie stehen. Ohne .free die ganze Ebene. */
function makeRoom() {
  const { timer, points } = layers;
  if (mode("timer") !== "large" || !timer) return;
  let fit = "none";
  if (points) {
    const W = innerWidth, H = innerHeight, room = largestGap(points.taken, W, H, W / 60);
    // Ist kaum etwas frei, bleibt der Timer groß und liegt dahinter.
    const { x, y, w, h, k } = room.k > .1 ? room : { x: 0, y: 0, w: W, h: H, k: 1 }, unit = WIDTH / W;
    fit = `translate(${(x + (w - W * k) / 2) * unit}px, ${(y + (h - H * k) / 2) * unit}px) scale(${k})`;
  }
  if (timer.el.querySelector(".free")) timer.el.style.setProperty("--fit", fit);
  else timer.el.style.transform = `scale(${timer.scale}) ${fit === "none" ? "" : fit}`;
}

/** how: "enter" mit Auftritt, "morph" aus der alten Ebene heraus, "quiet" sofort an Ort und Stelle. */
function mount(k, how, sign) {
  const old = layers[k], size = mode(k), scale = innerWidth / WIDTH * zoom(size);
  const ctx = {
    groups: S.groups.map(g => ({ ...g })),
    texts: S.texts,
    width: innerWidth / scale,
    height: innerHeight / scale,
    template: template()?.key,
    other: mode(OTHER[k]),
  };
  const own = placed(k) && areas(), part = { x: ctx.width / 100, y: ctx.height / 100 };
  if (own) ctx.areas = Object.fromEntries(Object.entries(own).map(([name, [x, y, w, h]]) => [name, { x: x * part.x, y: y * part.y, w: w * part.x, h: h * part.y }]));
  const el = document.createElement("div");
  el.className = `layer ${design.key} ${k} ${size} still`;
  if (size === "small") el.classList.add(`other-${ctx.other}`);
  if (placed(k)) el.classList.add(`tpl-${ctx.template}`);
  Object.assign(el.style, { width: ctx.width + "px", height: ctx.height + "px", transform: `scale(${scale})` });
  document.body.append(el);
  const api = design.module[k][size](el, ctx);
  const intro = el.getAnimations({ subtree: true }).filter(a => a instanceof CSSAnimation && a.effect.getComputedTiming().iterations !== Infinity);
  layers[k] = { ...sign, css: design.css, el, scale, ctx, api, intro, timing: intro.map(a => a.effect.getTiming()), taken: taken({ el, ctx, scale }, intro), busy: new Set() };
  if (how === "quiet") {
    intro.forEach(a => a.finish());
    old?.el.remove();
  } else if (how === "morph") {
    // Was aus der alten Ebene herüberwandert, tritt nicht noch einmal auf. Der Rest schon.
    const parts = tagged(el);
    for (const a of intro) {
      const { target, pseudoElement } = a.effect;
      if (parts.some(e => e.contains(target) || (!pseudoElement && target.contains(e)))) a.finish();
    }
    tagged(old.el).forEach(e => e.style.visibility = "hidden");
    leave(old);
  }
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove("still")));
}

/**
 * Höhe im Stapel während des Übergangs, passend zu den ruhenden Ansichten. Von unten nach oben:
 * 0 große Ebenen als Ganzes und was unter den Punkten liegt, 1 Hintergründe (back),
 * 2 bis 4 die untere Ebene, 6 bis 8 die obere. Text je ganz oben, sonst läge alles Neue über ihm.
 */
function level(e, looks, above) {
  if (looks.includes("back")) return 1;
  const text = e instanceof HTMLElement && e.textContent.trim() && !e.querySelector("[data-morph]");
  return (text ? 4 : looks.includes("stretch") ? 2 : 3) + (above ? 4 : 0);
}
/** Text ohne data-morph, der über einem wandernden Teil liegt, bekommt selbst eins. Sonst verschwände er unterwegs dahinter. */
function claim(layer) {
  const rects = tagged(layer.el).map(e => e.getBoundingClientRect());
  const loose = [...layer.el.querySelectorAll("*")].filter(e => !e.closest("[data-morph]") && !e.querySelector("[data-morph]") && [...e.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.data.trim()));
  loose.filter(e => rects.some(r => overlap(r, e.getBoundingClientRect()))).forEach((e, i) => e.dataset.morph = `text${i} soft`);
}
const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
const isLarge = layer => !!layer?.el.classList.contains("large");

/** Merkt sich die Teile des großen Timers, die in seiner Ansicht über den kleinen Punkten lägen. */
function findUnder(under) {
  const { timer, points } = layers;
  if (!isLarge(timer) || !points || isLarge(points)) return;
  for (const e of tagged(timer.el)) if (points.taken.some(r => overlap(e.getBoundingClientRect(), r))) under.add(e.dataset.morph.split(" ")[0]);
}

/**
 * Gibt allen mit data-morph markierten Teilen dieser Ebenen einen Namen, damit der Browser alt und neu zuordnet.
 * Was nicht wandert (whole), bekommt ihn als Ganzes. Sonst läge es mit dem Hintergrund unter allem, was wandert.
 */
let named = [];
function name(keys, upper, whole = {}, under = new Set()) {
  named.forEach(e => e.style.viewTransitionName = e.style.viewTransitionClass = "");
  named = keys.flatMap(k => tagged(layers[k].el).map(e => {
    const [part, ...looks] = e.dataset.morph.split(" ");
    e.style.viewTransitionName = [k, part, k === "points" ? getComputedStyle(e).getPropertyValue("--i").trim() : ""].join("-");
    e.style.viewTransitionClass = [...looks, `z${k === "timer" && under.has(part) ? 0 : level(e, looks, k === upper)}`].join(" ");
    return e;
  }));
  for (const k in whole) {
    const el = whole[k]?.el;
    if (!el?.isConnected) continue;
    el.style.viewTransitionName = k + "-whole";
    el.style.viewTransitionClass = `whole z${isLarge(whole[k]) ? 0 : k === upper ? 6 : 2}`;
    named.push(el);
  }
}

/** Führt apply als Übergang aus und liefert ihn, sobald er läuft. */
async function morph(keys, apply) {
  const page = document.documentElement;
  page.classList.toggle("swap", sheet !== design.css);
  // Der Timer liegt vorne. Nur wenn beide die Plätze tauschen, würde seine wachsende Fläche die Punkte verdecken.
  const large = k => mode(k) === "large" || isLarge(layers[k]), upper = large("timer") && large("points") ? "points" : "timer";
  const others = Object.fromEntries(Object.entries(layers).filter(([k]) => !keys.includes(k))), under = new Set();
  keys.forEach(k => claim(layers[k]));
  findUnder(under);
  name(keys, upper, others, under);
  const view = document.startViewTransition(() => {
    apply();
    keys.forEach(k => claim(layers[k]));
    for (const k in others) others[k] = layers[k] ?? others[k];
    findUnder(under);
    name(keys, upper, others, under);
  });
  const ready = view.ready.then(() => view, error => { console.warn(error); return null; }); // etwa bei verdecktem Fenster
  await view.updateCallbackDone;
  return ready;
}

/** Zeigt neue Punkte an. Was während einer Animation dazukommt, folgt zusammengefasst danach. */
function award(i) {
  const layer = layers.points;
  if (!layer || layer.busy.has(i)) return;
  const shown = layer.ctx.groups[i], amount = S.groups[i].points - shown.points;
  if (!amount) return;
  shown.points += amount;
  layer.busy.add(i);
  Promise.resolve(layer.api.award(i, amount)).catch(console.error).then(() => {
    layer.busy.delete(i);
    if (layers.points !== layer) return;
    layer.taken = taken(layer); // wer jetzt führt, steht oft etwas vor
    makeRoom();
    award(i);
  });
}

let shown = "";
async function update(next) {
  const used = await load(next.design), silent = S && S.silent !== next.silent;
  const goal = scene(next, used), back = change && !silent && goal === change.from;
  if (change && !back && (silent || goal !== change.to)) {
    await hurry();
    return update(latest);
  }
  const from = shown, swap = sheet !== used.css, old = { ...layers }, steps = [], moving = [], quiet = [];
  S = next;
  design = used;
  shown = goal;
  document.body.style.setProperty("--see", S.opaque ? 1 : .58);
  if (back) turn();
  for (const k of ["points", "timer"]) {
    const layer = layers[k], to = sign(k, S, design);
    if (!to) { if (layer) steps.push(() => { leave(layer); layers[k] = null; }); }
    else if (!layer) steps.push(() => mount(k, "enter", to));
    else if (layer.place !== to.place) { moving.push(k); steps.push(() => mount(k, "morph", to)); }
    else if (layer.content !== to.content || (k === "points" && silent)) { quiet.push(k); steps.push(() => mount(k, "quiet", to)); }
    else if (k === "points") S.groups.forEach((_, i) => award(i));
  }
  const apply = () => {
    wear();
    steps.forEach(step => step());
    makeRoom();
    cancelAnimationFrame(frameId);
    frame();
  };
  const view = moving.length ? await morph(moving, apply) : apply();
  const fresh = Object.keys(layers).filter(k => layers[k] !== old[k] && !quiet.includes(k));
  if (back || !fresh.length) return;
  const pick = all => Object.fromEntries(fresh.map(k => [k, all[k]])), here = pick(layers), gone = pick(old);
  begin({
    from: swap || quiet.length ? null : from, to: goal, here, gone, view,
    moves: [
      ...Object.values(here).flatMap(layer => layer?.intro.filter(a => a.playState !== "finished") ?? []),
      ...Object.values(gone).flatMap(layer => layer?.el.isConnected ? [...layer.intro, ...layer.el.getAnimations()] : []),
      ...document.getAnimations().filter(a => a.effect.pseudoElement?.startsWith("::view-transition")),
    ],
    // Hält die Bilder des Übergangs fest, bis settle() die echten Ebenen zeigt.
    hold: view && document.documentElement.animate({ opacity: [1, 1] }, { duration: 1e6, pseudoElement: "::view-transition" }),
  });
}

function frame() {
  const ms = leftMs(S.clock), s = Math.ceil(ms / 1000 - 1e-6), running = S.clock.running && ms > 0;
  layers.timer?.api.tick({ s, frac: Math.min(1, ms / S.clock.total), running, beat: running && s <= 10 && ms % 1000 > 500 });
  if (wasRunning && !ms && S.gong && SOUND && mode("timer") !== "off") gong();
  wasRunning = running;
  if (running) frameId = requestAnimationFrame(frame);
}

// Nacheinander und immer mit dem neuesten Stand, weil das Laden eines Designs kurz dauert.
let latest;
const enqueue = state => { latest = EDIT ? { ...state, visible: true, points: "small", timer: "small" } : state; work = work.then(() => update(latest)).catch(console.error); };
connect(enqueue);
addEventListener("resize", () => latest && enqueue(latest));
