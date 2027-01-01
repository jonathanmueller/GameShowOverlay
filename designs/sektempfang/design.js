import { h, esc, vars, num, places, rank, rel, shrink, count, wait } from "/web/kit.js";
import { glitter, sky, time, words, gain, rnd } from "/designs/neujahr-basis/basis.js";

let id = 0;
/** Sektglas; --f ist der Füllstand von 0 bis 1. Die Perlen sind am Flüssigkeitsspiegel abgeschnitten (wet) und bleiben selbst ruhig, wenn er steigt (calm). */
const flute = () => { const k = "glas" + ++id; return `<svg class="flute" data-morph="glass" viewBox="0 0 100 260"><defs><clipPath id="${k}"><path d="M24 12C22 72 27 128 50 158C73 128 78 72 76 12Z"/></clipPath><clipPath id="${k}w"><rect y="12" width="100" height="150"/></clipPath></defs>
  <g clip-path="url(#${k})"><g class="wine"><rect x="0" y="12" width="100" height="150"/><ellipse cx="50" cy="12" rx="34" ry="4.500"/></g><g class="wet" clip-path="url(#${k}w)"><g class="calm">${[...Array(7).keys()].map(i => `<circle class="bub" cx="${36 + (i * 37 % 29)}" cy="156" r="${1.3 + i % 3 * .7}" style="animation-delay:${-i * .47}s;animation-duration:${2.2 + i % 4 * .5}s"/>`).join("")}</g></g></g>
  <path class="glass" d="M21 8C18 72 24 130 47 160V234C47 244 28 246 22 251H78C72 246 53 244 53 234V160C76 130 82 72 79 8"/><ellipse class="glass" cx="50" cy="8" rx="29" ry="4"/><path class="shine" d="M30 22C29 66 32 104 41 130"/></svg>`; };
const fill = (e, v) => e.style.setProperty("--f", v);
const level = (c, g) => .1 + rel(c.groups, g) * .82;

function guests(box, c, name, card) {
  const all = c.groups.map((g, i) => { const e = h(`<div class="guest" ${card ? 'data-morph="card stretch"' : ""} style="${vars(g, i)}">${flute()}<div class="nm"><span data-morph="name">${esc(g.name)}</span></div><div class="pt" data-morph="points">${num(g.points)}</div></div>`); box.append(e); return e; });
  all.forEach(e => shrink(e.querySelector(".nm"), name));
  const lay = () => c.groups.forEach((g, i) => { fill(all[i], level(c, g)); all[i].classList.toggle("lead", g.points > 0 && rank(c.groups, g) === 1); });
  lay();
  return { async award(i, d) {
    const bubble = h(`<div class="bubble">${gain(d)}</div>`), up = d > 0;
    all[i].append(bubble); shrink(bubble, parseFloat(getComputedStyle(bubble).fontSize));
    lay(); count(all[i].querySelector(".pt"), c.groups[i].points, 1100);
    await bubble.animate(up
      ? [{ transform: "translate(-50%, 60%) scale(.2)", opacity: 0 }, { transform: "translate(-50%, 0)", opacity: 1, offset: .25 }, { transform: "translate(-44%, -30%)", offset: .5 }, { transform: "translate(-54%, -60%)", opacity: 1, offset: .88 }, { transform: "translate(-50%, -72%) scale(1.5)", opacity: 0 }]
      : [{ transform: "translate(-50%, -40%)", opacity: 0 }, { transform: "translate(-50%, -20%)", opacity: 1, offset: .2 }, { opacity: 1, transform: "translate(-50%, 0)", offset: .75 }, { transform: "translate(-50%, 50%) scale(.3)", opacity: 0 }], { duration: 1700, easing: "ease-in-out" }).finished;
    bubble.remove();
  } };
}

export const points = {
  small(el, c) {
    const side = /links|rechts/.test(c.template), many = c.groups.length > 5, row = h(`<div class="row ${many ? side ? "many" : "tight" : ""}"></div>`);
    el.append(row);
    return guests(row, c, many ? 26 : side ? 32 : 38, true);
  },
  large(el, c) {
    glitter(el, c);
    const n = c.groups.length, bar = h(`<div class="counter" style="--h:${Math.min(c.height - 610, (c.width - 120) / n * 2.5)}px;--n:${Math.min(170, 800 / n)}px"></div>`);
    el.append(h('<div class="nj-titel">Punktestand</div>'), bar);
    return guests(bar, c, 62);
  },
};

export const timer = {
  small(el, c) {
    const box = h(`<div class="guest clock" data-morph="card stretch" style="--c:#e0b23c;--ink:#1d1e22;--i:4">${flute()}<div class="tm" data-morph="time"></div></div>`), text = box.querySelector(".tm");
    el.append(box);
    let shown;
    return { tick({ s, frac, beat }) {
      if (s) time(text, s);
      if (shown !== places(s)) { shown = places(s); if (!s) words(text, c.texts.end); shrink(text, 76); }
      fill(box, frac * .92); box.classList.toggle("beat", beat || !s);
    } };
  },
  large(el, c) {
    // Der ganze Bildschirm ist das Glas: mit der Zeit sinkt der Sekt.
    glitter(el, c);
    const drink = h(`<div class="drink"><div class="foam">${[...Array(46).keys()].map(i => `<i style="left:${i * 2.2}%;--s:${30 + i * 31 % 46}px;animation-delay:${-i * .31}s"></i>`).join("")}</div>${[...Array(34).keys()].map(i => `<i class="fizz" style="left:${(i * 29.3) % 100}%;--s:${8 + i * 7 % 20}px;animation-delay:${-i * .37}s;animation-duration:${3 + i % 5 * .7}s"></i>`).join("")}</div>`);
    const box = h('<div class="full free"><div class="tx"></div><div class="tm" data-morph="time"></div></div>'), text = box.querySelector(".tm");
    el.append(drink, box);
    const air = sky(el, c);
    let shown;
    return { tick({ s, frac, beat }) {
      if (s) time(text, s);
      if (shown !== places(s)) {
        const first = shown === undefined, ended = !s; shown = places(s);
        box.querySelector(".tx").textContent = s ? c.texts.timer : ""; if (ended) words(text, c.texts.end);
        shrink(box.querySelector(".tx"), 100); shrink(text, s ? 480 : 270);
        if (ended && !first) for (let i = 0; i < 6; i++) setTimeout(() => air.flakes(rnd(.2, .8) * c.width, c.height, "#d9a928", { n: 110, wide: .5, speed: 1900, spread: 200 }), i * 280);
      }
      drink.style.transform = `translateY(${(1 - frac * .96) * 100}%)`; box.classList.toggle("beat", beat);
    } };
  },
};
