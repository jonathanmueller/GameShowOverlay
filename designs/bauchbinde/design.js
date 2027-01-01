import { h, esc, vars, num, sgn, fmt, places, rank, rel, shrink, count, odo, wait } from "/web/kit.js";

export const points = {
  small(el, c) {
    const side = /links|rechts/.test(c.template), tight = side || c.width / c.groups.length < 380;
    const strip = h(`<div class="strip ${tight ? "tight" : ""}"></div>`);
    el.append(strip);
    const segs = c.groups.map((g, i) => {
      const seg = h(`<div class="seg" data-morph="card stretch" style="${vars(g, i)}"><div class="nm"><span data-morph="name">${esc(g.name)}</span></div><div class="pt" data-morph="points"></div></div>`);
      strip.append(seg);
      odo(seg.querySelector(".pt"), g.points);
      return seg;
    });
    segs.forEach(seg => shrink(seg.querySelector(".nm"), side ? 36 : tight ? 30 : 46));
    const lead = () => c.groups.forEach((g, i) => segs[i].classList.toggle("lead", g.points > 0 && rank(c.groups, g) === 1));
    lead();
    return {
      async award(i, d) {
        const plate = h(`<div class="plate">${sgn(d)}</div>`), dir = d < 0 ? -1 : 1;
        segs[i].append(plate);
        shrink(plate, tight ? 64 : 88);
        const run = plate.animate([
          { transform: `translateY(${101 * dir}%)`, easing: "cubic-bezier(.2,.9,.3,1)" },
          { transform: "none", offset: .28 },
          { transform: "none", offset: .68, easing: "cubic-bezier(.7,0,.8,.3)" },
          { transform: `translateY(${-101 * dir}%)` },
        ], 1150);
        await wait(780);
        odo(segs[i].querySelector(".pt"), c.groups[i].points);
        lead();
        await run.finished;
        plate.remove();
      },
    };
  },

  large(el, c) {
    el.append(h('<div class="bg"></div>'), h('<div class="ttl">Punktestand</div>'));
    const cols = h('<div class="cols"></div>');
    el.append(cols);
    const col = c.groups.map((g, i) => {
      const e = h(`<div class="col" style="${vars(g, i)}"><div class="num" data-morph="points">${num(g.points)}</div><div class="body" data-morph="card stretch"><div class="grow"></div><div class="foot"><div class="nm"><span data-morph="name">${esc(g.name)}</span></div></div></div></div>`);
      cols.append(e);
      return e;
    });
    col.forEach(e => shrink(e.querySelector(".nm"), 74));
    const lay = () => {
      const digits = Math.max(...c.groups.map(g => num(g.points).length));
      const size = Math.min(230, c.width / c.groups.length * .88 / (digits * .56));
      c.groups.forEach((g, i) => {
        col[i].querySelector(".grow").style.height = 8 + rel(c.groups, g) * (c.height - 590) + "px";
        col[i].querySelector(".num").style.fontSize = size + "px";
      });
    };
    lay();
    return {
      async award(i, d) {
        const grow = col[i].querySelector(".grow"), number = col[i].querySelector(".num");
        const brick = h(`<div class="brick" style="bottom:${190 + grow.offsetHeight}px">${sgn(d)}</div>`);
        col[i].append(brick);
        if (d > 0) {
          number.animate([{ opacity: 1 }, { opacity: 0, offset: .2 }, { opacity: 0, offset: .8 }, { opacity: 1 }], 900);
          await brick.animate([
            { transform: `translateY(${-c.height}px)`, easing: "cubic-bezier(.6,0,.9,.6)" },
            { transform: "none", offset: .6 },
            { transform: "scaleY(.8) translateY(14px)", offset: .75 },
            { transform: "none" },
          ], 620).finished;
          await wait(180);
        } else {
          await brick.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-260px) rotate(6deg)", opacity: 0 }], 600).finished;
        }
        brick.remove();
        lay();
        count(number, c.groups[i].points, 400);
        await wait(420);
      },
    };
  },
};

export const timer = {
  small(el, c) {
    const box = h('<div class="tbox" data-morph="box"><div class="line"></div><span></span></div>'), text = box.querySelector("span");
    el.append(box);
    let shown;
    return {
      tick({ s, frac, beat }) {
        if (s) text.textContent = fmt(s);
        if (shown !== places(s)) {
          shown = places(s);
          if (!s) text.textContent = c.texts.end;
          shrink(text, 92);
        }
        box.querySelector(".line").style.transform = `scaleX(${frac})`;
        box.classList.toggle("tock", !s || beat);
      },
    };
  },

  large(el, c) {
    // Zwei gleiche Ebenen: die helle sinkt mit der Restzeit nach unten und gibt die dunkle frei.
    const faces = ["lo", "hi"].map(name => h(`<div class="full ${name}"><div class="free"><div class="tx"></div><div class="tm"></div></div></div>`));
    const stage = h('<div class="stage" data-morph="box"></div>');
    stage.append(...faces);
    el.append(stage);
    let shown;
    return {
      tick({ s, frac, beat }) {
        for (const face of faces) {
          const time = face.querySelector(".tm");
          if (s) time.textContent = fmt(s);
          if (shown !== places(s)) {
            face.querySelector(".tx").textContent = s ? c.texts.timer : "";
            if (!s) time.textContent = c.texts.end;
            shrink(face.querySelector(".tx"), 100);
            shrink(time, s ? 600 : 300);
          }
          face.classList.toggle("beat", beat);
        }
        shown = places(s);
        const light = s ? frac * 100 : 100;
        faces[0].style.clipPath = `inset(0 0 ${Math.max(0, light - .1)}% 0)`;
        faces[1].style.clipPath = `inset(${100 - light}% 0 0 0)`;
      },
    };
  },
};
