// Gemeinsame Grundlage der Neujahrs-Designs: Schrift, Glitzer wie auf den Folien, Funken.
import { fmt, h } from "/web/kit.js";

document.fonts.add(await new FontFace("Neujahr", "url(/designs/neujahr-basis/bodoni-moda.ttf)", { weight: "400 900" }).load());

const SILVER = ["#ffffff", "#f4f6f8", "#8b939b", "#6d757d", "#dfe5ea", "#a9b2ba"];
const TINT = ["#cfe0ff", "#ffe9c9", "#e7d9ff", "#d5f0e2", "#ffd9d9"];
const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
export const rnd = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];

/** Hintergrund der großen Ansichten: unscharfer Glitzer, hell wie die Folien oder als Nachthimmel. */
export function glitter(el, c, night = false) {
  const cv = document.createElement("canvas"), k = 1280 / c.width, W = 1280, H = Math.round(c.height * k), g = cv.getContext("2d"), r = random(77);
  cv.width = W; cv.height = H; cv.className = "bg";
  const base = g.createLinearGradient(0, 0, W * .3, H);
  (night ? ["#1b2030", "#0d0f17"] : ["#ccd2d7", "#b3bac1"]).forEach((color, i) => base.addColorStop(i, color));
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1500; i++) {
    const y = r() ** (night ? .45 : .8) * H, near = y / H, soft = r() < .16, size = soft ? 4 + r() * 11 : .8 + r() * 2.6 * (.6 + near);
    const color = r() < .13 ? TINT[Math.floor(r() * 5)] : SILVER[Math.floor(r() * 6)];
    g.globalAlpha = soft ? .05 + r() * .16 : (.2 + r() * .6) * (night ? .75 : .8);
    g.fillStyle = color; g.beginPath(); g.arc(r() * W, y, size, 0, 7); g.fill();
  }
  el.append(cv);
  for (let i = 0; i < 16; i++) el.append(h(`<i class="twinkle" style="left:${r() * 100}%;top:${r() * 100}%;animation-delay:${-r() * 5}s;--s:${6 + r() * 12}px"></i>`));
}

/** Schmaler Streifen aus scharfem Silberglitzer, als Kante. */
export function strip(width, height) {
  const cv = document.createElement("canvas"), g = cv.getContext("2d"), r = random(9);
  cv.width = width; cv.height = height; cv.className = "strip-glitter";
  for (let i = 0; i < width * height / 9; i++) {
    g.fillStyle = r() < .1 ? TINT[Math.floor(r() * 5)] : SILVER[Math.floor(r() * 6)];
    const s = 1.5 + r() * 3; g.globalAlpha = .55 + r() * .45; g.fillRect(r() * width, r() * height, s, s);
  }
  return cv;
}

/** Zeichenfläche für Funken und Flitter; rechnet nur, solange etwas fliegt. */
export function sky(el, c) {
  const cv = document.createElement("canvas"), k = Math.min(1, 1920 / c.width), g = cv.getContext("2d");
  cv.width = c.width * k; cv.height = c.height * k; cv.className = "sky"; el.append(cv);
  let list = [], id = 0, last = 0;
  function draw(t) {
    const dt = Math.min(.04, (t - last) / 1000); last = t;
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, c.width, c.height);
    list = list.filter(p => (p.age += dt) < p.life);
    for (const p of list) {
      if (p.age < 0) continue;
      const slow = p.drag ** (dt * 60); p.vx *= slow; p.vy = p.vy * slow + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const rest = 1 - p.age / p.life; g.globalAlpha = Math.min(1, rest * 1.8);
      if (p.flake) { const turn = Math.abs(Math.cos(p.age * p.spin)); g.fillStyle = p.color; g.save(); g.translate(p.x, p.y); g.rotate(p.spin + p.age * 2); g.fillRect(-p.size / 2, -p.size * turn / 2, p.size, p.size * turn + .6); g.restore(); }
      else { g.strokeStyle = p.color; g.lineWidth = p.size * (.4 + .6 * rest); g.lineCap = "round"; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * .08, p.y - p.vy * .08); g.stroke(); }
    }
    id = list.length ? requestAnimationFrame(draw) : 0;
  }
  const add = parts => { list.push(...parts); if (!id && list.length) { last = performance.now(); id = requestAnimationFrame(draw); } };
  const make = o => ({ age: 0, life: 1, g: 0, drag: 1, size: 4, spin: rnd(4, 12), flake: false, color: "#fff", ...o });
  return {
    /** Silberner Flitter mit Farbanteil, wirft aus (x, y) in Richtung dir. */
    flakes: (x, y, color, { n = 60, dir = -Math.PI / 2, wide = 1, speed = 700, spread = 40 } = {}) => add(Array.from({ length: n }, () => {
      const a = dir + rnd(-wide, wide), v = speed * rnd(.3, 1);
      return make({ x: x + rnd(-spread, spread), y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 620, drag: .975, life: rnd(.9, 1.9), size: rnd(5, 13), flake: true, color: Math.random() < .45 ? color : pick(SILVER) });
    })),
    /** Rakete explodiert: Ringe aus Lichtspuren. */
    burst: (x, y, color, { n = 90, speed = 620, delay = 0 } = {}) => add(Array.from({ length: n }, (_, i) => {
      const a = i / n * 6.283 + rnd(-.05, .05), v = speed * (i % 3 ? rnd(.85, 1) : rnd(.35, .6));
      return make({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 170, drag: .955, life: rnd(.9, 1.5), size: rnd(3, 6), age: -delay, color: i % 3 ? color : pick(["#c9a24a", "#e8c872", "#8a6a22"]) });
    })),
    /** Ein paar Funken einer Wunderkerze. */
    spark: (x, y, n = 3) => add(Array.from({ length: n }, () => {
      const a = rnd(0, 6.283), v = rnd(120, 420);
      return make({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 260, drag: .93, life: rnd(.18, .5), size: rnd(2, 4), color: pick(["#c98a12", "#f0b429", "#fff3c4", "#a8660a"]) });
    })),
  };
}

/** Lage eines Elements in den Maßen der Zeichenfläche. */
export function spot(e, el, c) {
  const a = e.getBoundingClientRect(), b = el.getBoundingClientRect(), k = c.width / b.width;
  return { x: (a.left - b.left + a.width / 2) * k, y: (a.top - b.top + a.height / 2) * k, top: (a.top - b.top) * k, bottom: (a.bottom - b.top) * k, left: (a.left - b.left) * k, w: a.width * k, h: a.height * k };
}

/** Uhrzeit mit gleich breiten Ziffern, damit nichts zittert. Ändert nur, was sich ändert. */
export function time(el, s) {
  const text = fmt(s);
  if (el.dataset.t === text) return;
  el.dataset.t = text;
  el.innerHTML = [...text].map(x => x === ":" ? '<i class="co">:</i>' : `<i class="di">${x}</i>`).join("");
}
/** Vergabe mit kräftigem Vorzeichen; das der Schrift ist auf Entfernung zu dünn. */
export const gain = d => `<span class="gain"><span class="sign">${d < 0 ? "−" : "+"}</span>${Math.abs(d)}</span>`;
export function words(el, text) { el.dataset.t = ""; el.textContent = text; }
