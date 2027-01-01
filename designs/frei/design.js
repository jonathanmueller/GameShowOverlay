// Flächen aus der Vorlage oder selbst gezogen (c.areas). Die großen Ansichten kommen von der Bauchbinde.
import { h, esc, vars, num, sgn, fmt, places, shrink, odo, wait } from "/web/kit.js";
import * as base from "/designs/bauchbinde/design.js";

const at = r => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
/** Breite einer Ziffer im Verhältnis zur Schriftgröße. */
const DIGIT = .58;

/** Teilt eine Fläche in n Kacheln, mit der Spaltenzahl, bei der sie am besten geformt sind. */
function grid(area, n) {
  const gap = Math.min(12, area.w * .06, area.h * .06);
  const cuts = Array.from({ length: n }, (_, i) => {
    const cols = i + 1, rows = Math.ceil(n / cols), w = (area.w - gap * (cols - 1)) / cols, high = (area.h - gap * (rows - 1)) / rows;
    return { cols, w, high, score: Math.min(w / 1.9, high) * (1 - (cols * rows - n) * .03) };
  });
  const { cols, w, high } = cuts.reduce((best, cut) => cut.score > best.score ? cut : best);
  return Array.from({ length: n }, (_, i) => ({ x: area.x + i % cols * (w + gap), y: area.y + Math.floor(i / cols) * (high + gap), w, h: high }));
}

/** Große Ansichten und der kleine Timer neben großen Punkten sehen aus wie bei der Bauchbinde. */
const borrow = make => (el, c) => { el.classList.add("bauchbinde"); return make(el, c); };

export const points = {
  small(el, c) {
    const rects = c.areas.points ? grid(c.areas.points, c.groups.length) : c.groups.map((_, i) => c.areas[`group-${i + 1}`]);
    const tiles = c.groups.map((g, i) => {
      const r = rects[i], tile = h(`<div class="tile ${r.w > r.h * 2.1 ? "row" : ""}" data-morph="card stretch" style="${vars(g, i)};${at(r)};--pad:${r.h * .2}px"><div class="nm"><span data-morph="name">${esc(g.name)}</span></div><div class="pt" data-morph="points"></div></div>`);
      el.append(tile);
      return tile;
    });
    const show = i => odo(tiles[i].querySelector(".pt"), c.groups[i].points);
    // Die längste Zahl bestimmt die Schriftgröße für alle.
    const fit = () => {
      const digits = Math.max(2, ...c.groups.map(g => num(g.points).length));
      tiles.forEach((tile, i) => {
        const r = rects[i], row = tile.classList.contains("row");
        const size = row ? Math.min(r.h * .74, r.w * .42 / (digits * DIGIT)) : Math.min(r.h * .56, r.w * .84 / (digits * DIGIT));
        tile.querySelector(".pt").style.fontSize = size + "px";
        shrink(tile.querySelector(".nm"), Math.round(row ? Math.min(r.h * .42, size * .7) : Math.min(r.h * .25, size * .6)));
      });
    };
    tiles.forEach((_, i) => show(i));
    fit();
    return {
      async award(i, d) {
        const plate = h(`<div class="plate"><span>${sgn(d)}</span></div>`), dir = d < 0 ? -1 : 1;
        tiles[i].append(plate);
        shrink(plate, Math.round(rects[i].h * .7));
        const run = plate.animate([
          { transform: `translateY(${101 * dir}%)`, easing: "cubic-bezier(.2,.9,.3,1)" },
          { transform: "none", offset: .28 },
          { transform: "none", offset: .68, easing: "cubic-bezier(.7,0,.8,.3)" },
          { transform: `translateY(${-101 * dir}%)` },
        ], 1150);
        await wait(780);
        show(i);
        fit();
        await run.finished;
        plate.remove();
      },
    };
  },
  large: borrow(base.points.large),
};

export const timer = {
  small(el, c) {
    if (c.other === "large") return borrow(base.timer.small)(el, c);
    const r = c.areas.timer, box = h(`<div class="clock" data-morph="box" style="${at(r)}"><span></span><div class="line" style="height:${Math.max(6, r.h * .07)}px"></div></div>`), text = box.querySelector("span");
    el.append(box);
    let shown;
    return {
      tick({ s, frac, beat }) {
        if (s) text.textContent = fmt(s);
        if (shown !== places(s)) {
          shown = places(s);
          if (!s) text.textContent = c.texts.end;
          shrink(text, Math.round(r.h * .72));
        }
        box.querySelector(".line").style.transform = `scaleX(${frac})`;
        box.classList.toggle("tock", !s || beat);
      },
    };
  },
  large: borrow(base.timer.large),
};
