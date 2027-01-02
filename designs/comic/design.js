// Comicseite: schräge Felder mit Rasterpunkten, Zackensterne, und der Timer ist eine Bombe mit brennender Lunte.
import { h, esc, vars, num, sgn, places, rank, rel, shrink, fit, time, words, count, wait } from "/web/kit.js";

document.fonts.add(await new FontFace("Comic", "url(/designs/comic/bangers.ttf)").load());

/** Schriftgröße, bei der eine Zahl samt Kontur in die Breite passt. */
const fits = (v, width) => width / (String(Math.abs(v)).length * .5 + (v < 0 ? .52 : .2));
const WORDS = ["Bäm!", "Zack!", "Wow!", "Jawoll!"];
let word = 0;

/** Zackenstern in einem Feld von 200 x 200, mit ungleich langen Zacken. q: wie tief die Zacken sind. */
function star(n, q, seed = 3) {
  let z = seed * 9973, path = "";
  for (let k = 0; k < n * 2; k++) {
    z = z * 16807 % 2147483647;
    const a = k * Math.PI / n, r = k % 2 ? 100 * q : 80 + z / 2147483647 * 20;
    path += `${k ? "L" : "M"}${(100 + r * Math.cos(a)).toFixed(1)} ${(100 + r * Math.sin(a)).toFixed(1)}`;
  }
  return path + "Z";
}
const burst = (x, y, w, high, fill, text, size, seed) => h(`<div class="burst" style="left:${x - w / 2}px;top:${y - high / 2}px;width:${w}px;height:${high}px;font-size:${size}px"><svg viewBox="0 0 200 200" preserveAspectRatio="none"><path d="${star(15, .7, seed)}" fill="${fill}"/></svg><div class="say"><span>${esc(text)}</span></div></div>`);

/** Der Stern springt auf, steht und verschwindet wieder. */
async function pop(el, e, ms) {
  el.append(e);
  await e.animate([
    { transform: "scale(0) rotate(-25deg)", easing: "ease-out" },
    { transform: "scale(1.25) rotate(8deg)", offset: .14 },
    { transform: "scale(1) rotate(-4deg)", offset: .24 },
    { transform: "scale(1.04) rotate(-4deg)", offset: .8, easing: "ease-in" },
    { transform: "scale(0) rotate(10deg)" },
  ], ms).finished;
  e.remove();
}
const shake = (e, px) => e.animate([0, -1, .85, -.6, .4, -.2, 0].map(k => ({ translate: `${px * k}px ${-px * k * .7}px` })), 420);

/* ---------- Punkte ---------- */

/** Ab 5 Punkten zieht ein Streifen mit Gruppe und Zahl über den ganzen Bildschirm. */
async function splash(el, c, g, i, d) {
  const e = h(`<div class="splash" style="${vars(g, i)}"><div class="band"></div><div class="shout"><div class="who"><span></span><span>${WORDS[word++ % WORDS.length]}</span></div><div class="much">${sgn(d)}</div></div></div>`), [band, shout] = e.children;
  e.querySelector(".who span").textContent = g.name;
  el.append(e);
  fit(e.querySelector(".who"), 160, 380);
  const slide = (x0, x1, x2, x3) => [
    { transform: `rotate(-6deg) translateX(${x0}px)`, easing: "cubic-bezier(.1,.9,.2,1)" },
    { transform: `rotate(-6deg) translateX(${x1}px)`, offset: .2 },
    { transform: `rotate(-6deg) translateX(${x2}px)`, offset: .82, easing: "cubic-bezier(.8,0,1,.6)" },
    { transform: `rotate(-6deg) translateX(${x3}px)` },
  ];
  const far = c.width * 1.3, how = { duration: 1800, fill: "forwards" };
  band.animate(slide(-far, 0, 0, far), how);
  await shout.animate(slide(far, 50, -50, -far), how).finished;
  e.remove();
}

export const points = {
  small(el, c) {
    const n = c.groups.length, beside = c.other === "small", side = /links|rechts/.test(c.template), up = c.template === "oben", edge = 30;
    // Wird es zu eng, stehen die Felder in zwei Spalten oder Zeilen.
    const room = side ? c.height - 2 * edge - (beside ? 285 : 0) : c.width - 2 * edge - (beside ? 262 : 0), cols = side ? room / n < 84 ? 2 : 1 : room / n < 150 ? Math.ceil(n / 2) : n, rows = Math.ceil(n / cols);
    const pitch = side ? Math.min(162, room / rows) : Math.min(380, room / cols), w = side ? cols > 1 ? 210 : 290 : pitch - 20, high = side ? Math.min(148, pitch - 12) : 148, label = Math.min(w < 230 ? 36 : 42, high * .31), size = high - label * 1.21 - 6;
    const down = side ? pitch : high + 14;
    const top = side ? edge + (room - rows * pitch) / 2 : up ? edge - 6 : c.height - edge - high - (rows - 1) * down;
    const all = c.groups.map((g, i) => {
      const x = i % cols * (w + 20), e = h(`<div class="tile" data-morph="card stretch" style="${vars(g, i)};${c.template === "rechts" ? "right" : "left"}:${edge + 6 + x}px;top:${top + Math.floor(i / cols) * down}px;width:${w}px;height:${high}px"><div class="bx"></div><div class="nm" data-morph="name">${esc(g.name)}</div><div class="pt" data-morph="points">${num(g.points)}</div></div>`);
      el.append(e);
      shrink(e.querySelector(".nm"), label);
      return e;
    });
    const numbers = () => all.forEach(e => e.querySelector(".pt").style.fontSize = Math.min(size, ...c.groups.map(g => fits(g.points, w - 40))) + "px");
    numbers();
    let busy = false;
    return {
      async award(i, d) {
        const e = all[i], g = c.groups[i], text = sgn(d);
        // Läuft schon ein Streifen, bekommt die nächste Gruppe einen Stern. Sonst lägen zwei übereinander.
        if (d >= 5 && !busy) {
          busy = true;
          await splash(el, c, g, i, d);
          busy = false;
        } else {
          const wide = 150 + text.length * 34, x = e.offsetLeft + w / 2 + (side ? (w / 2 + wide / 2 - 20) * (c.template === "links" ? 1 : -1) : 0), y = e.offsetTop + (side ? high / 2 + 7 : up ? high + 88 : -98);
          pop(el, burst(Math.max(wide / 2, Math.min(c.width - wide / 2, x)), y, wide, 196, d < 0 ? "#c3c8d4" : "#ffd91f", text, 88), 1100);
          await wait(450);
        }
        count(e.querySelector(".pt"), g.points, 350);
        numbers();
        await e.animate([{ transform: "none" }, { transform: "scale(1.16) rotate(-4deg)" }, { transform: "none" }], 400).finished;
        await wait(d >= 5 ? 0 : 300);
      },
    };
  },

  large(el, c) {
    // Wer mehr Punkte hat, bekommt das breitere Feld, wer führt, dazu Strahlen.
    const n = c.groups.length, two = n > 4, m = two ? Math.ceil(n / 2) : n, page = h('<div class="page"></div>'), strips = [...Array(two ? 2 : 1)].map(() => h('<div class="strip"></div>'));
    el.append(h('<div class="bg paper"></div>'), h('<div class="ttl">Punktestand</div>'), page);
    page.append(...strips);
    const all = c.groups.map((g, i) => {
      const e = h(`<div class="panel" data-morph="card stretch" style="${vars(g, i)}"><div class="in"><div class="rays"></div></div><div class="nm" data-morph="name">${esc(g.name)}</div><div class="pt" data-morph="points">${num(g.points)}</div></div>`);
      strips[i < m ? 0 : 1].append(e);
      return e;
    });
    const weight = g => .8 + rel(c.groups, g) * .44;
    const lay = () => {
      // Breiten selbst ausrechnen: messen ließen sie sich erst, wenn sie fertig gewachsen sind.
      const wide = c.groups.map((g, i) => {
        const row = c.groups.filter((_, k) => k < m === i < m);
        return weight(g) / row.reduce((sum, o) => sum + weight(o), 0) * (c.width - 60 + 40 * (row.length - 1));
      });
      const size = Math.min(two ? 270 : 420, ...c.groups.map((g, i) => fits(g.points, wide[i] - 100)));
      c.groups.forEach((g, i) => {
        const name = all[i].querySelector(".nm");
        all[i].style.flexGrow = weight(g);
        all[i].classList.toggle("lead", g.points > 0 && rank(c.groups, g) === 1);
        all[i].querySelector(".pt").style.fontSize = size + "px";
        name.style.maxWidth = wide[i] - 116 + "px";
        shrink(name, two ? 68 : 84);
      });
    };
    lay();
    return {
      async award(i, d) {
        const e = all[i], text = sgn(d), wide = (two ? 250 : 310) + text.length * 42, x = Math.max(wide / 2, Math.min(c.width - wide / 2, e.offsetLeft + e.parentNode.offsetLeft + page.offsetLeft + e.offsetWidth / 2));
        e.classList.add("hit");
        shake(page, 14);
        const gone = pop(el, burst(x, page.offsetTop + e.parentNode.offsetTop + e.offsetHeight * .56, wide, two ? 340 : 460, d < 0 ? "#c3c8d4" : "#ffd91f", text, two ? 160 : 200), 1400);
        await wait(1000);
        count(e.querySelector(".pt"), c.groups[i].points, 350);
        lay();
        await gone;
        e.classList.remove("hit");
        await wait(250);
      },
    };
  },
};

/* ---------- Timer ---------- */

/** Bombe mit der Uhrzeit darauf. Die Lunte kommt dahinter und gehört dazu, damit beides zusammen wandert. */
function shell(x, y, size) {
  const bomb = h(`<div class="bomb" data-morph="bomb" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px"><div class="ball"><div class="cork"></div><div class="body" style="border-width:${size * .034}px"></div><div class="tm"><span data-morph="time"></span></div></div></div>`);
  return { bomb, ball: bomb.firstChild, text: bomb.querySelector(".tm span") };
}

/** Lunte entlang eines Pfads, der an der Bombe beginnt. Liefert eine Funktion, die den Rest (0 bis 1) und die Flamme zeigt. */
function fuse(el, path, width) {
  const svg = h(`<svg class="fuse"><path d="${path}" stroke="#111" stroke-width="${width * 1.9}"/><path d="${path}" stroke="#e0bd85" stroke-width="${width}"/><path class="twist" d="${path}" stroke="#a87c48" stroke-width="${width}"/><g><g class="spark"><path d="${star(9, .45)}" transform="translate(${-width * 3.6} ${-width * 3.6}) scale(${width * .036})"/></g></g></svg>`);
  el.prepend(svg);
  const [line, ...rest] = svg.querySelectorAll(":scope > path"), spark = svg.querySelector("g"), length = line.getTotalLength();
  const twist = rest[1], dash = `${width * .35} ${width * .9}`;
  return (frac, running) => {
    const now = length * frac, p = line.getPointAtLength(now);
    [line, rest[0]].forEach(e => e.style.strokeDasharray = `${now} ${length}`);
    const one = width * 1.25, full = Math.floor(now / one);
    twist.style.strokeDasharray = full ? Array(full).fill(dash).join(" ") + ` 0 ${length}` : `0 ${length}`;
    spark.setAttribute("transform", `translate(${p.x} ${p.y})`);
    spark.style.opacity = running ? 1 : 0;
    svg.style.display = frac > 0 ? "" : "none";
  };
}

export const timer = {
  small(el, c) {
    // Neben großen Punkten ist über den Feldern weniger Platz.
    const big = c.other === "large", u = big ? .82 : 1, D = 176 * u, left = c.template === "links" && !big, top = c.template === "oben" || big;
    const x = left ? 136 : c.width - 136 * u, y = top ? 20 + 176 * u : c.height - 116, k = left ? -u : u;
    const at = (dx, dy) => `${D / 2 + dx * k} ${D / 2 + dy * u}`;
    const box = h(`<div class="boom ${left ? "left" : ""}"></div>`), { bomb, ball, text } = shell(x - D / 2, y - D / 2, D);
    el.append(box);
    const burn = fuse(bomb, `M${at(34, -84)}C${at(66, -150)} ${at(-10, -176)} ${at(-52, -142)}S${at(-96, -96)} ${at(-112, -138)}`, 10 * u);
    const bang = burst(x, y - 14 * u, 256 * u, 244 * u, "#ff5a1f", c.texts.end, 62, 5);
    box.append(bomb, bang);
    fit(bang.querySelector(".say"), 62, 120 * u);
    let shown;
    return {
      tick({ s, frac, running, beat }) {
        burn(frac, running);
        if (s) time(text, s);
        if (shown !== places(s)) {
          const ended = !s && shown !== undefined;
          shown = places(s);
          if (!s) words(text, "");
          else shrink(text.parentNode, 92 * u);
          box.classList.toggle("over", !s);
          if (ended) bang.animate([{ transform: "scale(0) rotate(-20deg)" }, { transform: "scale(1.35)", offset: .4 }, { transform: "none" }], { duration: 500, easing: "ease-out" });
        }
        ball.classList.toggle("beat", beat);
      },
    };
  },

  large(el, c) {
    const free = h('<div class="free"></div>'), scene = h(`<div class="scene" style="--k:${c.height / 1200};left:${(c.width - c.width * c.height / 1200) / 2}px"></div>`);
    el.append(h('<div class="bg day"></div>'), h('<div class="bg late"></div>'), h('<div class="bg bang"></div>'), free);
    free.append(scene);
    const { bomb, ball, text } = shell(450, 292, 800);
    const burn = fuse(bomb, "M535 14C580 -162 800 -222 950 -142S1240 98 1340 -32S1250 -232 1150 -152S1110 138 1250 288S1400 488 1270 628S1050 728 960 638", 22);
    const note = h('<div class="note"><span></span></div>'), bang = h('<div class="blast"></div>');
    bang.append(burst(960, 600, 1900, 1180, "#ff9a1f", "", 10, 7), burst(960, 600, 1560, 900, "#fff", c.texts.end, 260, 4));
    scene.append(bomb, note, bang);
    fit(bang.querySelector(".burst + .burst .say"), 285, 580);
    note.firstChild.textContent = c.texts.timer;
    note.hidden = !c.texts.timer;
    fit(note, 110, 190);
    let shown;
    return {
      tick({ s, frac, running, beat }) {
        burn(frac, running);
        if (s) time(text, s);
        if (shown !== places(s)) {
          const ended = !s && shown !== undefined;
          shown = places(s);
          if (!s) words(text, "");
          else shrink(text.parentNode, 400);
          el.classList.toggle("over", !s);
          if (ended) {
            [...bang.children].forEach((e, k) => e.animate([{ transform: "scale(0) rotate(-14deg)" }, { transform: "scale(1.15) rotate(3deg)", offset: .6 }, { transform: "none" }], { duration: 480, delay: k * 110, fill: "backwards", easing: "ease-out" }));
            shake(scene, 30);
          }
        }
        el.classList.toggle("hurry", s <= 10);
        ball.classList.toggle("beat", beat);
      },
    };
  },
};
