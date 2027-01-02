// Bausteine für Designs.
export const h = html => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };
export const esc = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const wait = ms => new Promise(r => setTimeout(r, ms));

const luminance = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255)
  .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
/** Gut lesbare Schriftfarbe auf der Farbe c. */
export const ink = c => luminance(c) > .2 ? "#14161a" : "#fff";
/** style-Angaben einer Gruppe: --c Farbe, --ink Schriftfarbe, --i Nummer. */
export const vars = (g, i) => `--c:${g.color};--ink:${ink(g.color)};--i:${i}`;

export const num = v => (v < 0 ? "−" : "") + Math.abs(v);
export const sgn = v => (v < 0 ? "−" : "+") + Math.abs(v);
export const fmt = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

export const rank = (groups, g) => 1 + groups.filter(o => o.points > g.points).length;
/** Anteil am höchsten Punktestand, 0 bis 1. */
export const rel = (groups, g) => Math.max(0, g.points) / Math.max(1, ...groups.map(o => o.points));

/** Verkleinert die Schrift, bis der Text in die Breite passt. */
export function shrink(el, size) {
  el.style.fontSize = size + "px";
  while (size > 14 && el.scrollWidth > el.clientWidth + 1) el.style.fontSize = (size -= 2) + "px";
}

/** Verkleinert den Text, bis er in die Breite passt und höchstens high hoch ist. Anders als bei shrink darf er umbrechen. */
export function fit(el, size, high) {
  const text = el.firstElementChild ?? el;
  el.style.fontSize = size + "px";
  while (size > 11 && (el.scrollWidth > el.clientWidth || text.offsetHeight > high)) el.style.fontSize = --size + "px";
}

/** Stellen der Uhrzeit, 0 am Ende. Ändern sie sich, muss die Schriftgröße neu eingepasst werden. */
export const places = s => s ? fmt(s).length : 0;

/** Uhrzeit, in der jedes Zeichen ein eigenes Element ist: .di Ziffer, .co Doppelpunkt. Mit fester Breite zittert sie in keiner Schrift. */
export function time(el, s) {
  const text = fmt(s);
  if (el.dataset.t === text) return;
  el.dataset.t = text;
  el.innerHTML = [...text].map(x => `<span class="${x === ":" ? "co" : "di"}">${x}</span>`).join("");
}
/** Text an der Stelle der Uhrzeit. */
export function words(el, text) { el.dataset.t = ""; el.textContent = text; }

/** Zählt eine Zahl hoch oder herunter. */
export function count(el, to, ms = 600) {
  const from = parseInt(el.textContent.replace("−", "-")) || 0, start = performance.now();
  (function step(t) {
    const k = Math.min(1, Math.max(0, (t - start) / ms));
    el.textContent = num(Math.round(from + (to - from) * k));
    if (k < 1) requestAnimationFrame(step);
  })(start);
}

/** Zahl als Rollenzähler; jeder weitere Aufruf rollt zum neuen Wert. */
export function odo(el, value) {
  const digits = String(Math.abs(value));
  let sign = el.querySelector(".od-sign");
  if (!sign) el.prepend(sign = h('<span class="od-sign"></span>'));
  sign.textContent = value < 0 ? "−" : "";
  const rolls = [...el.querySelectorAll(".od")];
  while (rolls.length < digits.length) {
    const roll = h(`<span class="od"><i>${[...Array(10).keys()].map(x => `<b>${x}</b>`).join("")}</i></span>`);
    sign.after(roll);
    rolls.unshift(roll);
  }
  while (rolls.length > digits.length) rolls.shift().remove();
  el.offsetHeight;
  rolls.forEach((roll, i) => roll.firstChild.style.transform = `translateY(-${digits[i]}em)`);
}
