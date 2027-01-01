// Anzeige auf dem Beamer: baut je eine Ebene für Punkte und Timer aus dem gewählten Design auf.
import { connect, leftMs } from "./live.js";
import { gong } from "./gong.js";

const WIDTH = 1920;                                          // logische Breite, die Höhe folgt dem Bildschirm
const OTHER = { points: "timer", timer: "points" };
const SOUND = new URLSearchParams(location.search).has("show"); // nur das echte Overlay macht Ton

let S, design, wasRunning = false, frameId = 0, work = Promise.resolve();
const layers = { points: null, timer: null };
const loaded = new Map();

const mode = k => S.visible ? S[k] : "off";

/** Lädt CSS und JS eines Designs; fehlt es, das erste vorhandene. */
function load(key) {
  if (!loaded.has(key)) loaded.set(key, (async () => {
    const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: `/designs/${key}/design.css` });
    const ready = new Promise((ok, no) => { css.onload = ok; css.onerror = () => no(new Error(`Design ${key} fehlt`)); });
    document.head.append(css);
    const [module, list] = await Promise.all([import(`/designs/${key}/design.js`), fetch("/api/designs").then(r => r.json()), ready]);
    await document.fonts.ready;
    return { key, module, templates: list.find(d => d.key === key)?.templates.map(t => t.key) ?? [] };
  })().catch(async error => {
    console.error(error);
    loaded.delete(key);
    const first = (await fetch("/api/designs").then(r => r.json()))[0]?.key;
    if (!first || first === key) throw error;
    return load(first);
  }));
  return loaded.get(key);
}

const template = () => {
  const chosen = S.templates[design.key];
  return design.templates.includes(chosen) ? chosen : design.templates[0];
};

function unmount(k, quiet) {
  const el = layers[k]?.el;
  layers[k] = null;
  if (!el) return;
  if (quiet) return el.remove();
  el.classList.add("out");
  setTimeout(() => el.remove(), 400);
}

function mount(k, quiet, sign) {
  unmount(k, quiet);
  const size = mode(k), scale = innerWidth / WIDTH * (size === "small" ? S.size : 1);
  const ctx = {
    groups: S.groups.map(g => ({ ...g })),
    texts: S.texts,
    width: innerWidth / scale,
    height: innerHeight / scale,
    template: template(),
    other: mode(OTHER[k]),
  };
  const el = document.createElement("div");
  el.className = `layer ${design.key} ${k} ${size} other-${ctx.other} quiet still`;
  if (!quiet) el.classList.remove("quiet");
  // Vorlagen gelten nur für das kleine Layout und nur, solange keine große Ansicht dahinterliegt.
  if (size === "small" && ctx.other !== "large") el.classList.add(`tpl-${ctx.template}`);
  Object.assign(el.style, { width: ctx.width + "px", height: ctx.height + "px", transform: `scale(${scale})` });
  document.body.append(el);
  layers[k] = { ...sign, el, ctx, busy: new Set(), api: design.module[k][size](el, ctx) };
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove("still")));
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
    if (layers.points === layer) award(i);
  });
}

async function update(next) {
  const used = await load(next.design);
  const silent = S && S.silent !== next.silent;
  S = next;
  design = used;
  document.body.style.setProperty("--see", S.opaque ? 1 : .58);
  for (const k of ["points", "timer"]) {
    const size = mode(k);
    if (size === "off") { unmount(k); continue; }
    const small = size === "small", other = mode(OTHER[k]);
    const sign = {
      hard: [design.key, size, small && template()].join(),
      soft: JSON.stringify([innerWidth, innerHeight, small && S.size, small && other, k === "timer" ? S.texts : S.groups.map(g => [g.id, g.name, g.color])]),
    };
    const layer = layers[k];
    if (layer?.hard !== sign.hard) mount(k, false, sign);
    else if (layer.soft !== sign.soft || (k === "points" && silent)) mount(k, true, sign);
    else if (k === "points") S.groups.forEach((_, i) => award(i));
  }
  cancelAnimationFrame(frameId);
  frame();
}

function frame() {
  const ms = leftMs(S.clock), s = Math.ceil(ms / 1000 - 1e-6), running = S.clock.running && ms > 0;
  layers.timer?.api.tick({ s, frac: Math.min(1, ms / S.clock.total), running, beat: running && s <= 10 && ms % 1000 > 500 });
  if (wasRunning && !ms && S.gong && SOUND && mode("timer") !== "off") gong();
  wasRunning = running;
  if (running) frameId = requestAnimationFrame(frame);
}

// Nacheinander, weil das Laden eines Designs kurz dauert.
const enqueue = state => work = work.then(() => update(state)).catch(console.error);
connect(enqueue);
addEventListener("resize", () => S && enqueue(S));
