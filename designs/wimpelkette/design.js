// Oben hängen die Wimpel an einer Schnur, unten wehen sie an Masten.
import { h, esc, vars, num, sgn, fmt, places, rel, count, wait } from "/web/kit.js";

document.fonts.add(await new FontFace("Wimpel", "url(/designs/wimpelkette/lilita-one.ttf)").load());

/** Breite der breitesten Ziffer im Verhältnis zur Schriftgröße. */
const DIGIT = .56;
const rnd = (a, b) => a + Math.random() * (b - a);

/** Verkleinert den Text, bis er in die Breite passt und höchstens high hoch ist. Anders als bei shrink darf er umbrechen. */
function fit(el, size, high) {
  const text = el.firstElementChild ?? el;
  el.style.fontSize = size + "px";
  while (size > 11 && (el.scrollWidth > el.clientWidth || text.offsetHeight > high)) el.style.fontSize = --size + "px";
}

/** Uhrzeit mit gleich breiten Ziffern, damit nichts zittert. */
function time(el, s) {
  const text = fmt(s);
  if (el.dataset.t === text) return;
  el.dataset.t = text;
  el.innerHTML = [...text].map(x => `<span class="${x === ":" ? "co" : "di"}">${x}</span>`).join("");
}
function words(el, text) { el.dataset.t = ""; el.textContent = text; }

/* ---------- Schnur, Wimpel und Masten ---------- */

/** Spannt eine Schnur von x0 nach x1, die in der Mitte um sag durchhängt. Liefert zu einem x die Höhe und die Neigung. */
function cord(el, x0, x1, y, sag, morph = "") {
  el.append(h(`<svg class="cord" ${morph}><path d="M${x0} ${y}Q${(x0 + x1) / 2} ${y + 2 * sag} ${x1} ${y}"/><path d="M${x0} ${y}Q${(x0 + x1) / 2} ${y + 2 * sag} ${x1} ${y}"/></svg>`));
  return x => {
    const t = (x - x0) / (x1 - x0);
    return { y: y + 4 * sag * t * (1 - t), tilt: Math.atan(4 * sag * (1 - 2 * t) / (x1 - x0)) * 57.3 };
  };
}
const box = (x, y, w, high, tilt = 0) => `left:${x}px;top:${y}px;width:${w}px;height:${high}px;rotate:${tilt}deg`;
const swinging = (cls, style, inner) => h(`<div class="pen ${cls}" style="${style}"><div class="sw"><div class="air">${inner}</div></div></div>`);

/** So weit hängt die Schnur der kleinen Ansicht durch. */
const slack = c => c.width / 64;

/** Kleiner Zierwimpel ohne Gruppe. */
const tri = (x, line, k, w) => swinging("tri", `${box(x - w / 2, line(x).y - 7, w, w * 1.3, line(x).tilt)};--i:${k}`, `<div class="bunt ${k % 2 ? "dots" : "stripes"}" data-morph="tri back soft"></div>`);

/** Wimpel einer Gruppe: Name, darunter die Punkte. */
function flag(g, i, cls, style) {
  return swinging(cls, `${vars(g, i)};${style}`, `<div class="flag" data-morph="card stretch"><div class="cloth"></div><div class="nm"><span data-morph="name">${esc(g.name)}</span></div><div class="pt" data-morph="points">${num(g.points)}</div></div>`);
}

/** Hängt eine Reihe Wimpel auf und füllt die Lücken mit Zierwimpeln. free: Plätze am Ende, die leer bleiben. */
function hang(el, c, ids, { y, sag, w, high, free = 0, lean = 1 }) {
  const slots = ids.length + free, step = c.width / slots, line = cord(el, -20, c.width + 20, y, sag, `data-morph="cord${ids[0]} back soft"`), gap = step - w, n = Math.floor(gap / 84);
  for (let k = 0; k <= ids.length; k++) for (let j = 0; j < n; j++) {
    const x = k * step + (j + .5 - n / 2) * (gap / n);
    if (x > 24 && x < c.width - 24) el.append(tri(x, line, ids[0] * 10 + k * n + j, Math.min(62, gap / n - 16)));
  }
  return ids.map((i, k) => {
    const x = (k + .5) * step, { y: top, tilt } = line(x), e = flag(c.groups[i], i, "down", box(x - w / 2, top - 12, w, high, tilt * lean));
    el.append(e);
    return Object.assign(e, { x, top: top - 12, high });
  });
}

/** Eine Schriftgröße für alle Zahlen, die längste bestimmt sie. */
function fitNumbers(all, c, size, room) {
  const digits = Math.max(...c.groups.map(g => num(g.points).length));
  all.forEach(e => e.querySelector(".pt").style.fontSize = Math.min(size, room / (digits * DIGIT)) + "px");
}

/* ---------- Vergabe ---------- */

/** Mini-Wimpel als Konfetti. */
function confetti(el, x, y, color, { n = 26, up = 260, wide = 230 } = {}) {
  for (let k = 0; k < n; k++) {
    const s = rnd(14, 30), vx = rnd(-wide, wide), vy = rnd(.3, 1) * up, turn = rnd(-720, 720), fall = rnd(.8, 1.15);
    const bit = h(`<div class="bit" style="left:${x}px;top:${y}px;width:${s}px;height:${s * 1.2}px;background:${k % 3 ? color : "var(--cream)"}"></div>`);
    el.append(bit);
    bit.animate(Array.from({ length: 9 }, (_, f) => {
      const t = f / 8;
      return { transform: `translate(${vx * t * (1.6 - .6 * t)}px, ${-vy * 4 * t * (1 - t) * .8 + 420 * fall * t * t}px) rotate(${turn * t}deg)`, opacity: t > .8 ? (1 - t) * 5 : 1 };
    }), 1500).onfinish = () => bit.remove();
  }
}

/** Bewegung bei einer Vergabe, k ist die Stärke. */
const SWING = {
  down: k => [0, 11, -8, 5, -3, 1, 0].map(a => `rotate(${a * k}deg)`),
  side: () => [0, -9, 6, -6, 3, -2, 0].map((a, n) => `skewY(${a}deg) scaleX(${1 - n % 2 * .05})`),
};
/** Bei einem Abzug löst sich eine Ecke, am Mast wird das Tuch schlaff. */
const SLUMP = {
  down: k => [0, 24, 16, 22, 18, 20, 0].map(a => `translateX(-50%) rotate(${a * k}deg) translateX(50%)`),
  side: () => [0, 9, 5, 8, 6, 7, 0].map(a => `skewY(${a}deg) scaleX(${1 - a * .02})`),
};

/** Ein Schild mit der Zahl erscheint bei (x, y). Plus fliegt in den Wimpel, Minus fällt ab. show zeigt den neuen Stand. */
async function give(el, e, d, { x, y, size, color }, show) {
  const kind = e.classList.contains("down") ? "down" : "side", up = d > 0, swing = e.querySelector(".sw"), pt = e.querySelector(".pt");
  const strength = Math.min(1, 210 / e.offsetHeight) ** .7; // lange Wimpel schwingen sonst zu weit
  const sign = h(`<div class="plus" style="--c:${color};left:${x}px;top:${y}px;font-size:${size}px">${sgn(d)}</div>`);
  el.append(sign);
  const a = pt.getBoundingClientRect(), b = sign.getBoundingClientRect(), k = sign.offsetWidth / b.width;
  const into = `translate(calc(-50% + ${(a.left + a.width / 2 - b.left - b.width / 2) * k}px), calc(-50% + ${(a.top + a.height / 2 - b.top - b.height / 2) * k}px))`, here = "translate(-50%, -50%)";
  swing.animate((up ? SWING : SLUMP)[kind](strength).map(transform => ({ transform, easing: "ease-in-out" })), up ? 1700 : 1500);
  if (up) confetti(el, x, y, color, { up: size * 3.4, wide: size * 3.4 });
  const run = sign.animate(up ? [
    { transform: here + " scale(0) rotate(-20deg)", easing: "cubic-bezier(.2,.9,.3,1)" },
    { transform: here + " scale(1.18) rotate(5deg)", offset: .16, easing: "ease-in-out" },
    { transform: here + " scale(1)", offset: .26 },
    { transform: here + " scale(1)", offset: .72, easing: "cubic-bezier(.6,0,.9,.6)" },
    { transform: into + " scale(.25)" },
  ] : [
    { transform: here + " scale(0)", easing: "cubic-bezier(.2,.9,.3,1)" },
    { transform: here + " scale(1)", offset: .16 },
    { transform: here + " scale(1) rotate(-6deg)", offset: .6, opacity: 1, easing: "cubic-bezier(.5,0,.9,.5)" },
    { transform: `translate(-50%, ${size * 5}px) rotate(50deg)`, opacity: 0 },
  ], up ? 1400 : 1500);
  if (up) await run.finished; else await wait(700);
  show();
  if (up) pt.animate([{ scale: 1 }, { scale: 1.22, offset: .3 }, { scale: 1 }], 380);
  await run.finished;
  sign.remove();
  await wait(up ? 350 : 0);
}

/* ---------- Punkte ---------- */

export const points = {
  small(el, c) {
    const n = c.groups.length, free = c.other === "small" ? 1 : 0, ids = c.groups.map((_, i) => i), top = c.template === "oben";
    let all, size, room, tight;
    if (top) {
      const step = c.width / (n + free), w = Math.min(290, step - 20);
      tight = w < 230;
      all = hang(el, c, ids, { y: 8, sag: slack(c), w, high: tight ? 200 : 214, free });
      [size, room] = [tight ? 68 : 86, w - 36];
    } else {
      const step = (c.width - 44) / (n + free), w = Math.min(310, step - 18), high = 144;
      tight = w < 230;
      if (tight) el.classList.add("tight");
      all = ids.map(i => {
        const x = 22 + (i + .5) * step - w / 2, e = flag(c.groups[i], i, "side", box(x, c.height - high - 26, w, high));
        e.prepend(h('<div class="pole" data-morph="pole back soft"></div>'));
        el.append(e);
        return Object.assign(e, { x: x + w / 2, top: c.height - high - 26, high });
      });
      [size, room] = [tight ? 62 : 78, w - 46];
    }
    all.forEach(e => fit(e.querySelector(".nm"), tight ? 36 : 44, tight || top ? 58 : 46));
    fitNumbers(all, c, size, room);
    return {
      award: (i, d) => give(el, all[i], d, { x: all[i].x, y: top ? all[i].top + all[i].high + 14 : all[i].top - 72, size: 62, color: c.groups[i].color }, () => {
        count(all[i].querySelector(".pt"), c.groups[i].points, 350);
        fitNumbers(all, c, size, room);
      }),
    };
  },

  large(el, c) {
    sky(el);
    el.append(h('<div class="ttl">Punktestand</div>'));
    // Je mehr Punkte, desto länger der Wimpel.
    const n = c.groups.length, rows = n > 4 ? 2 : 1, m = Math.ceil(n / rows), sag = rows > 1 ? 26 : 40, y = rows > 1 ? 196 : 246;
    const w = Math.min(rows > 1 ? 380 : 420, c.width / m - 96), most = rows > 1 ? (c.height - y - 2 * sag - 40) / 2 - 24 : Math.min(c.height - y - sag - 50, w * 1.9), size = rows > 1 ? 150 : 230;
    const least = size + (rows > 1 ? 168 : 230), long = g => least + rel(c.groups, g) * Math.max(0, most - least);
    if (rows > 1) el.classList.add("two");
    const all = Array.from({ length: rows }, (_, r) => hang(el, c, c.groups.map((_, i) => i).slice(r * m, (r + 1) * m), { y: y + r * (most + sag + 24), sag, w, high: most, lean: .5 })).flat();
    const lay = () => all.forEach((e, i) => e.style.height = long(c.groups[i]) + "px");
    lay();
    all.forEach(e => fit(e.querySelector(".nm"), rows > 1 ? 66 : 84, rows > 1 ? 78 : 106));
    fitNumbers(all, c, size, w - 50);
    return {
      award: (i, d) => give(el, all[i], d, { x: all[i].x, y: Math.min(c.height - 90, all[i].top + all[i].offsetHeight + (rows > 1 ? 36 : -10)), size: rows > 1 ? 84 : 130, color: c.groups[i].color }, () => {
        count(all[i].querySelector(".pt"), c.groups[i].points, 350);
        fitNumbers(all, c, size, w - 50);
        lay();
      }),
    };
  },
};

/* ---------- Timer ---------- */

/** Himmel mit unscharfen Wimpelketten in der Ferne. Der Abendhimmel (dusk) kommt für die letzten 10 Sekunden. */
function sky(el, dusk) {
  const far = [[120, 90], [430, 150], [760, 120]].map(([y, sag], r) => Array.from({ length: 15 }, (_, k) => {
    const x = (k + .5 + r * .3) * 130 - 40, t = (x + 20) / 1960, top = y + 4 * sag * t * (1 - t);
    return `<path d="M${x - 40} ${top}h80l-40 100z"/>`;
  }).join("")).join("");
  el.append(h('<div class="bg day"></div>'), ...dusk ? [h('<div class="bg dusk"></div>')] : [], h(`<svg class="bg far" viewBox="0 0 1920 1200" preserveAspectRatio="xMidYMin slice">${far}</svg>`));
}

export const timer = {
  small(el, c) {
    const beside = c.other === "small", slots = c.groups.length + 1, high = c.height, top = c.template === "oben" || c.other === "large";
    let style, D = 172, stem;
    if (c.other === "large") { D = 150; stem = 18; style = box(c.width - D - 46, 0, D, D + stem); }
    else if (top) {
      const step = c.width / slots, x = beside ? c.width - step / 2 : c.width - 170, t = (x + 20) / (c.width + 40), y = beside ? 8 + 4 * slack(c) * t * (1 - t) : 0;
      D = Math.min(D, step - 30); stem = beside ? 26 : 34; style = box(x - D / 2, y, D, D + stem);
    } else {
      const step = (c.width - 44) / slots, x = beside ? c.width - 12 - step / 2 : c.width - 130;
      D = Math.min(D, step - 24); stem = 26; style = box(x - D / 2, high - D - stem, D, D + stem);
    }
    const tag = swinging(`tag ${top ? "down" : "up"}`, `${style};--d:${D}px;--stem:${stem}px`, `<div class="disc" data-morph="card"><div class="tm"><span data-morph="time"></span></div></div>`);
    el.append(tag);
    const disc = tag.querySelector(".disc"), text = tag.querySelector(".tm span");
    let shown, last;
    return {
      tick({ s, frac, running, beat }) {
        if (s) time(text, s);
        if (shown !== places(s)) { shown = places(s); if (!s) words(text, c.texts.end); fit(text.parentNode, s ? 74 : 46, D * .6); }
        disc.style.setProperty("--f", frac);
        disc.classList.toggle("beat", beat || !s);
        if (s !== last && running && s <= 10) tag.querySelector(".sw").animate([0, 7, -5, 3, 0].map(a => ({ transform: `rotate(${s % 2 ? a : -a}deg)`, easing: "ease-in-out" })), 950);
        last = s;
      },
    };
  },

  large(el, c) {
    // Eine Wimpelkette zwischen zwei Masten: mit der Zeit fällt ein Wimpel nach dem anderen ab.
    sky(el, true);
    const N = 20, left = 130, right = c.width - 130, room = h('<div class="free"></div>');
    el.append(room);
    room.append(h(`<div class="post" style="left:${left}px"></div>`), h(`<div class="post" style="left:${right}px"></div>`));
    const line = cord(room, left, right, 84, 84), step = (right - left) / N;
    const row = Array.from({ length: N }, (_, k) => {
      const x = left + (k + .5) * step, { y, tilt } = line(x), g = c.groups[k % c.groups.length];
      const e = swinging("tri", `${box(x - 34, y - 9, 68, 112, tilt)};--i:${k};--c:${g.color}`, '<div class="bunt"></div>');
      room.append(e);
      return e;
    });
    const card = h('<div class="full"><div class="tx"></div><div class="tm"><span data-morph="time"></span></div></div>'), text = card.querySelector(".tm span"), label = card.querySelector(".tx");
    room.append(card);
    let shown, kept;
    return {
      tick({ s, frac, beat }) {
        const keep = Math.ceil(frac * N - 1e-6), first = kept === undefined;
        if (keep !== kept) row.forEach((e, k) => {
          const off = k >= keep, was = e.classList.contains("off");
          if (off === was) return;
          e.classList.toggle("off", off);
          e.firstChild.getAnimations().forEach(a => a instanceof CSSAnimation || a.cancel());
          if (off && !first) e.firstChild.animate([
            { transform: "none", visibility: "visible", easing: "ease-in-out" },
            { transform: "translateX(-50%) rotate(70deg) translateX(50%)", offset: .25, easing: "cubic-bezier(.5,0,.9,.6)" },
            { transform: `translateY(${c.height}px) rotate(${rnd(120, 320)}deg)`, visibility: "visible" },
          ], 1400);
        });
        kept = keep;
        if (s) time(text, s);
        if (shown !== places(s)) {
          const ended = !s && shown !== undefined;
          shown = places(s);
          label.textContent = s ? c.texts.timer : "";
          fit(label, 100, 200);
          if (!s) words(text, c.texts.end);
          fit(text.parentNode, s ? 560 : 340, card.clientHeight - label.offsetHeight);
          if (ended) for (let k = 0; k < 6; k++) setTimeout(() => confetti(el, (k * 2 % 6 + .5) * c.width / 6, c.height * .45, c.groups[k % c.groups.length].color, { n: 30, up: 620, wide: 420 }), k * 160);
        }
        el.classList.toggle("late", s <= 10);
        card.classList.toggle("beat", beat);
      },
    };
  },
};
