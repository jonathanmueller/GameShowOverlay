import { h, esc, vars, num, places, rank, rel, shrink, count, wait } from "/web/kit.js";
import { glitter, strip, sky, spot, time, words, gain, rnd } from "/designs/neujahr-basis/basis.js";

/** Runder Timer: der Zeiger läuft nach oben, der Bogen zeigt die Restzeit. */
const dial = () => h(`<svg class="dial" data-morph="dial" viewBox="-110 -110 220 220"><circle r="104" class="plate"/><circle r="99" class="rim"/>
  ${[...Array(60).keys()].map(i => `<line y1="-96" y2="${i % 5 ? -93 : -89}" transform="rotate(${i * 6})" class="${i % 5 ? "" : "five"}"/>`).join("")}
  <circle r="99" class="arc" pathLength="100" transform="rotate(-90) scale(1 -1)"/><g class="hand"><path d="M0 -101 L3.200 -86 L0 -82 L-3.200 -86Z"/></g></svg>`);
function face(el, c, big, sizes) {
  const box = h('<div class="watch"><div class="tx"></div><div class="tm" data-morph="time"></div></div>'), text = box.querySelector(".tm"), svg = dial();
  box.prepend(svg);
  if (big) { const free = h('<div class="free"></div>'); free.append(box); el.append(free); } else el.append(box);
  const air = sky(el, c);
  let shown;
  return { tick({ s, frac, beat }) {
    if (s) time(text, s);
    if (shown !== places(s)) {
      const first = shown === undefined, ended = !s; shown = places(s);
      box.querySelector(".tx").textContent = s && big ? c.texts.timer : "";
      if (ended) words(text, c.texts.end);
      shrink(box.querySelector(".tx"), sizes[2]); shrink(text, s ? sizes[0] : sizes[1]);
      if (ended && !first) { const p = spot(box, el, c); for (let i = 0; i < (big ? 7 : 2); i++) setTimeout(() => air.flakes(p.x + rnd(-.5, .5) * p.w, p.y + rnd(-.4, .2) * p.h, "#e3c77a", { n: 90, wide: 3, speed: 900 }), i * 260); }
    }
    svg.querySelector(".hand").setAttribute("transform", `rotate(${-360 * frac})`);
    svg.querySelector(".arc").style.strokeDasharray = `${frac * 100} 100`;
    box.classList.toggle("beat", beat || !s);
  } };
}

export const points = {
  small(el, c) {
    const bar = h(`<div class="bar ${c.groups.length > 5 ? "tight" : ""}" data-morph="bar stretch back"></div>`);
    bar.append(strip(Math.round(c.width), 12)); el.append(bar);
    const air = sky(el, c), down = c.template === "oben";
    const all = c.groups.map((g, i) => { const e = h(`<div class="item" style="${vars(g, i)}"><div class="glow"></div><div class="gem" data-morph="gem stretch"></div><div class="nm"><span data-morph="name">${esc(g.name)}</span></div><div class="pt" data-morph="points">${num(g.points)}</div></div>`); bar.append(e); return e; });
    all.forEach(e => shrink(e.querySelector(".nm"), c.groups.length > 5 ? 26 : 40));
    const lead = () => c.groups.forEach((g, i) => all[i].classList.toggle("lead", g.points > 0 && rank(c.groups, g) === 1));
    lead();
    return { async award(i, d) {
      const e = all[i], points = e.querySelector(".pt"), p = spot(e, el, c), plus = h(`<div class="plus">${gain(d)}</div>`);
      e.append(plus); e.classList.add("lit");
      if (d > 0) air.flakes(p.x, down ? p.bottom : p.top, c.groups[i].color, { n: 110, dir: down ? Math.PI / 2 : -Math.PI / 2, wide: .9, speed: 820, spread: p.w * .4 });
      await plus.animate([{ opacity: 0, transform: "scale(.5)" }, { opacity: 1, transform: "none", offset: .2, easing: "linear" }, { opacity: 1, transform: "scale(1.04)", offset: .8 }, { opacity: 0, transform: "scale(1.2)" }], 1300).finished;
      plus.remove(); e.classList.remove("lit"); count(points, c.groups[i].points, 500); lead(); await wait(500);
    } };
  },
  large(el, c) {
    glitter(el, c, true);
    const cols = h('<div class="cols"></div>'), w = c.width / c.groups.length; el.append(h('<div class="nj-titel">Punktestand</div>'), cols);
    const air = sky(el, c);
    const all = c.groups.map((g, i) => { const e = h(`<div class="col" style="${vars(g, i)}"><div class="num" data-morph="points" style="font-size:${Math.min(170, w * .46)}px">${num(g.points)}</div><div class="beam" data-morph="gem stretch"></div><div class="nm"><span data-morph="name">${esc(g.name)}</span></div></div>`); cols.append(e); return e; });
    all.forEach(e => shrink(e.querySelector(".nm"), 64));
    const lay = () => c.groups.forEach((g, i) => all[i].querySelector(".beam").style.height = 14 + rel(c.groups, g) * (c.height - 770) + "px"); lay();
    return { async award(i, d) {
      const number = all[i].querySelector(".num"), p = spot(number, el, c), plus = h(`<div class="plus" style="font-size:${Math.min(150, w * .45)}px">${gain(d)}</div>`);
      all[i].prepend(plus);
      if (d > 0) air.flakes(p.x, p.y, c.groups[i].color, { n: 160, wide: 3.1, speed: 900 });
      lay(); count(number, c.groups[i].points, 900);
      await plus.animate([{ opacity: 0, transform: "translateY(60px)" }, { opacity: 1, transform: "none", offset: .2 }, { opacity: 1, offset: .75 }, { opacity: 0, transform: "translateY(-50px)" }], 1500).finished;
      plus.remove();
    } };
  },
};
export const timer = { small: (el, c) => face(el, c, false, [72, 50, 10]), large: (el, c) => { glitter(el, c, true); return face(el, c, true, [320, 150, 76]); } };
