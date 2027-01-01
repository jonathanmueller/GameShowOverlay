import { h, esc, vars, num, places, rank, shrink, count, wait } from "/web/kit.js";
import { glitter, time, words, gain } from "/designs/neujahr-basis/basis.js";

const card = (g, i) => h(`<div class="card" data-morph="card stretch" style="${vars(g, i)}"><div class="flip"><div class="face"><div class="nm"><span data-morph="name">${esc(g.name)}</span></div><div class="pt" data-morph="points">${num(g.points)}</div></div><div class="face back"></div></div></div>`);

/** Karte dreht sich um, zeigt die Vergabe und kommt mit dem neuen Stand zurück. */
function cards(box, c, name) {
  const all = c.groups.map((g, i) => { const e = card(g, i); box.append(e); return e; });
  // Der Schmuck der Führenden braucht Platz, deshalb Namen jedes Mal neu einpassen.
  const lead = () => c.groups.forEach((g, i) => { all[i].classList.toggle("lead", g.points > 0 && rank(c.groups, g) === 1); shrink(all[i].querySelector(".nm"), name); });
  lead();
  return {
    async award(i, d) {
      const flip = all[i].querySelector(".flip"), points = all[i].querySelector(".pt"), turn = (from, to, ms) => flip.animate([{ transform: `rotateX(${from}deg)` }, { transform: `rotateX(${to}deg)` }], { duration: ms, easing: "cubic-bezier(.5,0,.2,1)", fill: "forwards" }).finished;
      all[i].querySelector(".back").innerHTML = `<div>${gain(d)}</div>`;
      await turn(0, 180, 480);
      await wait(620);
      const old = num(c.groups[i].points - d);
      await turn(180, 360, 480);
      points.textContent = old;
      flip.getAnimations().forEach(a => a.cancel());
      count(points, c.groups[i].points, 450);
      lead();
      await wait(460);
    },
  };
}

export const points = {
  small(el, c) {
    const side = /links|rechts/.test(c.template), many = c.groups.length > 5, row = h(`<div class="row ${many ? "tight" : ""}"></div>`);
    el.append(row);
    return cards(row, c, many ? 28 : side ? 32 : 36);
  },
  large(el, c) {
    glitter(el, c);
    const n = c.groups.length, cols = n <= 4 ? n : Math.ceil(n / 2), grid = h(`<div class="grid ${n > 4 ? "two" : ""}" style="--cols:${cols}"></div>`);
    el.append(h('<div class="nj-titel">Punktestand</div>'), grid);
    return cards(grid, c, n > 4 ? 48 : 60);
  },
};

export const timer = {
  small(el, c) {
    const box = h('<div class="face clock" data-morph="card stretch"><span data-morph="time"></span><div class="line" data-morph="line stretch"></div></div>'), text = box.querySelector("span");
    el.append(box);
    let shown;
    return { tick({ s, frac, beat }) {
      if (s) time(text, s);
      if (shown !== places(s)) { shown = places(s); if (!s) words(text, c.texts.end); shrink(text, 88); }
      box.querySelector(".line").style.transform = `scaleX(${frac})`;
      box.classList.toggle("beat", beat || !s);
    } };
  },
  large(el, c) {
    glitter(el, c);
    const box = h('<div class="face big" data-morph="card stretch"><div class="tx"></div><div class="tm" data-morph="time"></div><div class="line" data-morph="line stretch"></div></div>'), text = box.querySelector(".tm");
    const free = h('<div class="free"></div>');
    free.append(box);
    el.append(free);
    let shown;
    return { tick({ s, frac, beat }) {
      if (s) time(text, s);
      if (shown !== places(s)) { shown = places(s); box.querySelector(".tx").textContent = s ? c.texts.timer : ""; if (!s) words(text, c.texts.end); shrink(box.querySelector(".tx"), 84); shrink(text, s ? 400 : 230); }
      box.querySelector(".line").style.transform = `scaleX(${frac})`;
      box.classList.toggle("beat", beat);
    } };
  },
};
