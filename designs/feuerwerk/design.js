import { h, esc, vars, num, places, rank, shrink, count, wait } from "/web/kit.js";
import { glitter, sky, spot, time, words, gain, rnd } from "/designs/neujahr-basis/basis.js";

const RISE = 195;
/** Rakete steigt vom Punkt p auf, explodiert in Gruppenfarbe und lässt die Vergabe stehen. */
async function rocket(el, c, air, p, color, d, size, dir = -1) {
  const y = p.y + dir * RISE, edge = size * 1.27, x = Math.min(c.width - edge, Math.max(edge, p.x));
  for (let i = 0; i <= 14; i++) setTimeout(() => air.spark(p.x + (x - p.x) * i / 14, p.y + (y - p.y) * (1 - (1 - i / 14) ** 2), 5), i * 30);
  await wait(430);
  air.burst(x, y, color, { n: 120 }); air.burst(x, y, color, { n: 60, speed: 340, delay: .12 });
  const plus = h(`<div class="plus" style="left:${x}px;top:${y}px;font-size:${size}px;--c:${color}">${gain(d)}</div>`); el.append(plus);
  plus.animate([{ opacity: 0, transform: "translate(-50%, -50%) scale(.2)" }, { opacity: 1, transform: "translate(-50%, -50%) scale(1.12)", offset: .14 }, { opacity: 1, transform: "translate(-50%, -50%)", offset: .75 }, { opacity: 0, transform: "translate(-50%, -38%)" }], 1700).finished.then(() => plus.remove());
  await wait(500);
}

export const points = {
  small(el, c) {
    const n = c.groups.length, row = h(`<div class="row ${n > 5 ? "tight" : ""}"></div>`); el.append(h('<div class="veil" data-morph="veil stretch back soft"></div>'), row);
    const air = sky(el, c), dir = c.template === "oben" ? 1 : -1;
    const all = c.groups.map((g, i) => { const e = h(`<div class="item" style="${vars(g, i)}"><div class="nm"><span data-morph="name">${esc(g.name)}</span></div><div class="pt" data-morph="points">${num(g.points)}</div><i class="mark" data-morph="mark stretch"></i></div>`); row.append(e); return e; });
    const lead = () => c.groups.forEach((g, i) => { all[i].classList.toggle("lead", g.points > 0 && rank(c.groups, g) === 1); shrink(all[i].querySelector(".nm"), n > 5 ? 30 : 42); }); lead();
    return { async award(i, d) {
      const points = all[i].querySelector(".pt");
      if (d > 0) await rocket(el, c, air, spot(points, el, c), c.groups[i].color, d, 120, dir);
      else { const p = spot(points, el, c); air.flakes(p.x, p.y, c.groups[i].color, { n: 40, dir: Math.PI / 2, speed: 260 }); }
      count(points, c.groups[i].points, 600); lead(); await wait(d > 0 ? 900 : 600);
    } };
  },
  large(el, c) {
    // Menükarte: nach Punkten sortiert, Zeilen tauschen bei Überholung den Platz.
    glitter(el, c);
    const n = c.groups.length, rowH = Math.min(190, (c.height - 330) / n), list = h(`<div class="menu" style="--row:${rowH}px;top:${(c.height + 190 - n * rowH) / 2}px;height:${n * rowH}px"></div>`);
    el.append(h('<div class="nj-titel">Punktestand</div>'), list);
    const air = sky(el, c);
    const all = c.groups.map((g, i) => { const e = h(`<div class="line" style="${vars(g, i)}"><i class="mark" data-morph="mark stretch"></i><span class="nm"><span data-morph="name">${esc(g.name)}</span></span><span class="dots"></span><span class="pt" data-morph="points">${num(g.points)}</span></div>`); list.append(e); return e; });
    all.forEach(e => shrink(e.querySelector(".nm"), rowH * .56));
    const lay = () => c.groups.map((g, i) => i).sort((a, b) => c.groups[b].points - c.groups[a].points || a - b).forEach((i, place) => all[i].style.transform = `translateY(${place * rowH}px)`); lay();
    return { async award(i, d) {
      const points = all[i].querySelector(".pt");
      // Die Rakete platzt rechts neben der Zeile, damit keine Namen verdeckt werden.
      if (d > 0) await rocket(el, c, air, { x: c.width, y: spot(points, el, c).y + RISE }, c.groups[i].color, d, 150);
      count(points, c.groups[i].points, 600); lay(); await wait(900);
    } };
  },
};

/** Wunderkerze: brennt von rechts nach links ab. */
function sparkler(el, c, box, sizes, intro) {
  const text = box.querySelector(".tm"), stick = box.querySelector(".stick"), glow = box.querySelector(".spark"); el.append(box);
  const air = sky(el, c);
  let shown, last = 0;
  return { tick({ s, frac, beat, running }) {
    if (s) time(text, s);
    if (shown !== places(s)) {
      const first = shown === undefined, ended = !s; shown = places(s);
      if (intro) { box.querySelector(".tx").textContent = s ? c.texts.timer : ""; shrink(box.querySelector(".tx"), 100); }
      if (ended) words(text, c.texts.end); shrink(text, s ? sizes[0] : sizes[1]);
      if (ended && !first) for (let i = 0; i < (intro ? 8 : 2); i++) setTimeout(() => { const p = spot(box, el, c); intro ? air.burst(rnd(.12, .88) * c.width, rnd(.15, .6) * c.height, ["#e6194b", "#4363d8", "#3cb44b", "#d9a928", "#911eb4"][i % 5], { n: 130, speed: 800 }) : air.burst(p.x, p.y - 260, "#d9a928"); }, i * 330);
    }
    stick.style.setProperty("--left", frac); glow.style.left = frac * 100 + "%"; box.classList.toggle("on", running); box.classList.toggle("beat", beat); box.classList.toggle("done", !s);
    if (running && performance.now() - last > 30) { last = performance.now(); const p = spot(glow, el, c); air.spark(p.x, p.y, intro ? 5 : 2); }
  } };
}
export const timer = {
  small: (el, c) => (el.append(h('<div class="veil" data-morph="veil stretch back soft"></div>')), sparkler(el, c, h('<div class="clock"><div class="tm" data-morph="time"></div><div class="stick" data-morph="stick stretch"><i class="spark"></i></div></div>'), [116, 62], false)),
  large: (el, c) => { glitter(el, c); return sparkler(el, c, h('<div class="full free"><div class="tx"></div><div class="tm" data-morph="time"></div><div class="stick" data-morph="stick stretch"><i class="spark"></i></div></div>'), [500, 270], true); },
};
