// Steuerseite: schickt Befehle und zeigt immer den Stand, den das Programm zurückmeldet.
import { connect, leftMs } from "./live.js";
import { ink, num, sgn, fmt } from "./kit.js";

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const icon = name => {
  const box = document.createElement("template");
  box.innerHTML = `<svg class="ic"><use href="#i-${name}"/></svg>`;
  return box.content.firstChild;
};
const PICKS = [30, 60, 120, 180, 300, 600, 900];
const AMOUNTS = [5, 10, 20, 50, 100];
const MODES = [["off", "Aus"], ["small", "Klein"], ["large", "Groß"]];

let S, designs = [];
const send = connect(render, on => { document.body.classList.toggle("lost", !on); $("#lost").hidden = on; });

/* ---------- Bausteine ---------- */

/** Auswahl mit genau einer aktiven Taste. */
function segmented(box, options, pick) {
  box.replaceChildren(...options.map(([value, label]) => {
    const b = el("button", { textContent: label, onclick: () => pick(value) });
    b.dataset.value = value;
    return b;
  }));
}
const press = (box, value) => box.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.value === String(value)));

/** Nicht überschreiben, was gerade jemand eingibt. */
const fill = (input, value) => { if (document.activeElement !== input) input.value = value; };

/** Sendet beim Tippen leicht verzögert, beim Verlassen des Feldes sofort. */
function typed(input, save, ms = 300) {
  let timer, pending = false;
  const flush = () => { clearTimeout(timer); if (pending) { pending = false; save(input.value); } };
  input.addEventListener("input", () => { pending = true; clearTimeout(timer); timer = setTimeout(flush, ms); });
  input.addEventListener("blur", flush);
  return input;
}

/** Öffnet einen Dialog und liefert den Wert der gedrückten Taste, leer bei Abbruch. */
function ask(dialog, ready) {
  return new Promise(done => {
    dialog.returnValue = "";
    dialog.onclose = () => done(dialog.returnValue);
    // Auch der Innenrand des Dialogs meldet sich als Dialog, deshalb zählt die Stelle.
    dialog.onclick = e => {
      const r = dialog.getBoundingClientRect();
      const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (e.target === dialog && outside) dialog.close("");
    };
    dialog.showModal();
    ready?.();
  });
}
async function confirmed(question, action) {
  $("#confirm h2").textContent = question;
  $("#yes").textContent = action;
  return await ask($("#confirm")) === "ok";
}

/** Blätter lassen sich am Griff nach unten wegziehen. */
for (const sheet of document.querySelectorAll(".sheet")) {
  const grab = sheet.querySelector(".grab");
  let from = null;
  const moved = e => Math.max(0, e.clientY - from);
  grab.onpointerdown = e => { from = e.clientY; grab.setPointerCapture(e.pointerId); };
  grab.onpointermove = e => { if (from !== null) sheet.style.transform = `translateY(${moved(e)}px)`; };
  grab.onpointerup = grab.onpointercancel = e => {
    if (from === null) return;
    const away = e.type === "pointerup" && moved(e) > 90;
    from = null;
    sheet.style.transform = "";
    if (away) sheet.close("");
  };
}

/* ---------- Show ---------- */

for (const box of document.querySelectorAll("[data-mode]")) segmented(box, MODES, mode => send({ cmd: "show", [box.dataset.mode]: mode }));
$("#visible").onclick = () => send({ cmd: "show", visible: !S.visible });

/* Punkte */

const amount = $("#amount input");
function setAmount(text) {
  amount.value = text.replace(/\D/g, "").replace(/^0+/, "").slice(0, 5);
  document.querySelectorAll(".stepper button").forEach(b => b.disabled = !amount.value);
}
amount.oninput = () => setAmount(amount.value);
// Am PC: Eingabetaste gibt dazu, statt die erste Taste im Formular (Abziehen) auszulösen.
amount.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $(".stepper button[value='1']").click(); } };
const key = (label, press, props) => el("button", { type: "button", onclick: press, ...props }, label);
$("#amount .chips").append(...AMOUNTS.map(n => key(String(n), () => setAmount(String(n)))));
$("#amount .pad").append(
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => key(String(n), () => setAmount(amount.value + n))),
  el("span"),
  key("0", () => setAmount(amount.value + "0")),
  key(icon("back"), () => setAmount(amount.value.slice(0, -1)), { className: "plain", ariaLabel: "Löschen" }),
);

async function otherAmount(group) {
  const sheet = $("#amount");
  sheet.querySelector("h2").textContent = group.name;
  sheet.style.cssText = `--c:${group.color};--ink:${ink(group.color)}`;
  setAmount("");
  const sign = +await ask(sheet, () => amount.focus());
  if (sign) send({ cmd: "award", group: group.id, amount: sign * amount.value });
}

function groupRow(g) {
  const give = n => el("button", { textContent: sgn(n), ariaLabel: `${g.name} ${sgn(n)}`, onclick: () => send({ cmd: "award", group: g.id, amount: n }) });
  const row = el("div", { className: "group" },
    el("div", { className: "who" }, el("span", { textContent: g.name }), el("b")),
    give(-1), give(1),
    el("button", { textContent: "±", ariaLabel: `${g.name}, andere Punktzahl`, onclick: () => otherAmount(g) }));
  row.style.cssText = `--c:${g.color};--ink:${ink(g.color)}`;
  return row;
}

/* Timer */

$("#toggle").onclick = () => send({ cmd: "clock", op: S.clock.running && leftMs(S.clock) ? "pause" : "start" });
$("#reset").onclick = () => send({ cmd: "clock", op: "reset" });
$("#minus").onclick = () => send({ cmd: "clock", op: "add", ms: -10000 });
$("#plus").onclick = () => send({ cmd: "clock", op: "add", ms: 10000 });
const setDuration = s => send({ cmd: "clock", op: "set", ms: s * 1000 });

/** Drehrad: rastet beim Scrollen ein, der Wert steht in der Mitte. */
function wheel(box, values, digits) {
  const row = () => box.firstChild.offsetHeight;
  box.append(...values.map((v, i) => el("div", { textContent: String(v).padStart(digits, "0"), onclick: () => box.scrollTo({ top: i * row(), behavior: "smooth" }) })));
  return {
    get value() { return values[Math.min(values.length - 1, Math.max(0, Math.round(box.scrollTop / row())))]; },
    set value(v) { box.scrollTop = values.findLastIndex(x => x <= v) * row(); },
  };
}
const minutes = wheel($("#min"), [...Array(100).keys()], 1), seconds = wheel($("#sec"), [...Array(12).keys()].map(i => i * 5), 2);

async function otherDuration() {
  const total = Math.round(S.clock.total / 1000);
  const answer = await ask($("#time"), () => { minutes.value = Math.floor(total / 60); seconds.value = total % 60; });
  if (answer === "ok" && picked) setDuration(picked);
}
// Beim Schließen sind die Räder schon unsichtbar, deshalb den Wert vorher festhalten.
let picked = 0;
$("#time form").onsubmit = () => { picked = minutes.value * 60 + seconds.value; };

$("#picks").append(
  ...PICKS.map(s => { const b = el("button", { textContent: fmt(s), onclick: () => setDuration(s) }); b.dataset.value = s; return b; }),
  (() => { const b = el("button", { onclick: otherDuration }); b.dataset.value = "other"; return b; })(),
);

/* ---------- Einrichtung ---------- */

segmented($("#opaque"), [["true", "Deckend"], ["false", "Durchscheinend"]], v => send({ cmd: "setup", opaque: v === "true" }));
$("#size").oninput = () => { $("#size-out").textContent = $("#size").value + " %"; };
typed($("#size"), v => send({ cmd: "setup", size: v / 100 }), 60);
typed($("#timer-text"), v => send({ cmd: "setup", timerText: v }));
typed($("#end-text"), v => send({ cmd: "setup", endText: v }));
$("#gong").onchange = e => send({ cmd: "setup", gong: e.target.checked });
$("#add").onclick = () => send({ cmd: "addGroup" });
$("#zero").onclick = async () => { if (await confirmed("Alle Punkte auf 0 setzen?", "Zurücksetzen")) send({ cmd: "resetPoints" }); };

function editRow(g) {
  const name = typed(el("input", { maxLength: 30, ariaLabel: "Name", enterKeyHint: "done", autocomplete: "off" }), v => send({ cmd: "group", id: g.id, name: v }));
  const color = typed(el("input", { type: "color", ariaLabel: "Farbe" }), v => send({ cmd: "group", id: g.id, color: v }), 100);
  const remove = el("button", {
    ariaLabel: "Gruppe entfernen",
    async onclick() {
      const now = S.groups.find(x => x.id === g.id);
      if (now && (!now.points || await confirmed(`${now.name} mit ${num(now.points)} Punkten entfernen?`, "Entfernen"))) send({ cmd: "removeGroup", id: g.id });
    },
  }, icon("trash"));
  const row = el("div", { className: "edit" }, color, name, remove);
  row.dataset.id = g.id;
  return row;
}

async function loadDesigns() {
  designs = await (await fetch("/api/designs")).json();
  segmented($("#designs"), designs.map(d => [d.key, d.name]), design => send({ cmd: "setup", design }));
  if (S) render(S);
}

/* ---------- Ansicht ---------- */

let rows = "", edits = "", templates = "";
function render(state) {
  S = state;
  $("#visible").replaceChildren(icon(S.visible ? "eye" : "eye-off"), S.visible ? "Ausblenden" : "Einblenden");
  $("#visible").classList.toggle("off", !S.visible);
  $("#show").classList.toggle("hidden-on-stage", !S.visible);
  for (const box of document.querySelectorAll("[data-mode]")) press(box, S[box.dataset.mode]);

  const look = JSON.stringify(S.groups.map(g => [g.id, g.name, g.color]));
  if (look !== rows) { rows = look; $("#groups").replaceChildren(...S.groups.map(groupRow)); }
  S.groups.forEach((g, i) => $("#groups").children[i].querySelector("b").textContent = num(g.points));

  const ids = S.groups.map(g => g.id).join();
  if (ids !== edits) { edits = ids; $("#edit").replaceChildren(...S.groups.map(editRow)); }
  S.groups.forEach((g, i) => {
    const [color, name] = $("#edit").children[i].querySelectorAll("input");
    fill(color, g.color);
    fill(name, g.name);
  });
  document.querySelectorAll("#edit button").forEach(b => b.disabled = S.groups.length <= 2);
  $("#add").disabled = S.groups.length >= 8;
  $("#zero").disabled = S.groups.every(g => !g.points);

  const design = designs.find(d => d.key === S.design) ?? designs[0];
  if (design) {
    press($("#designs"), design.key);
    if (templates !== design.key) {
      templates = design.key;
      segmented($("#templates"), design.templates.map(t => [t.key, t.name]), template => send({ cmd: "setup", template }));
    }
    const chosen = design.templates.find(t => t.key === S.templates[design.key]) ?? design.templates[0];
    press($("#templates"), chosen?.key);
  }
  press($("#opaque"), S.opaque);
  fill($("#size"), Math.round(S.size * 100));
  $("#size-out").textContent = $("#size").value + " %";
  fill($("#timer-text"), S.texts.timer);
  fill($("#end-text"), S.texts.end);
  $("#gong").checked = S.gong;
  tick();
}

function tick() {
  if (!S) return;
  const ms = leftMs(S.clock), s = Math.ceil(ms / 1000 - 1e-6), running = S.clock.running && ms > 0;
  $("#clock").textContent = fmt(s);
  $("#clock").classList.toggle("hot", running && s <= 10);
  $("#clock").classList.toggle("end", !s);
  const state = running ? "pause" : "start";
  if ($("#toggle").dataset.state !== state) {
    $("#toggle").dataset.state = state;
    $("#toggle").replaceChildren(icon(running ? "pause" : "play"), running ? "Pause" : "Start");
  }
  $("#minus").disabled = $("#plus").disabled = !s;
  // Eine neue Dauer hält den Timer an, deshalb nicht während er läuft.
  const total = Math.round(S.clock.total / 1000), pick = PICKS.includes(total) ? String(total) : "other";
  for (const b of $("#picks").children) {
    b.disabled = running;
    b.setAttribute("aria-pressed", b.dataset.value === pick);
    if (b.dataset.value === "other") b.textContent = pick === "other" ? fmt(total) : "Andere";
  }
}
setInterval(tick, 100);

/* ---------- Reiter und Verhalten wie eine App ---------- */

function tab(name) {
  for (const main of document.querySelectorAll("main")) main.hidden = main.id !== name;
  for (const b of document.querySelectorAll("[data-tab]")) b.setAttribute("aria-selected", b.dataset.tab === name);
  $("h1").textContent = $(`[data-tab=${name}]`).textContent;
  history.replaceState(null, "", "#" + name);
}
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => tab(b.dataset.tab));
tab(location.hash === "#setup" ? "setup" : "show");

// iOS übergeht das Zoom-Verbot im viewport, deshalb auch die Geste selbst abfangen.
addEventListener("gesturestart", e => e.preventDefault());
addEventListener("dblclick", e => e.preventDefault());
// Erst mit einem Touch-Zuhörer zeigt iOS gedrückte Tasten (:active).
addEventListener("touchstart", () => {}, { passive: true });
const root = document.documentElement;
root.classList.toggle("standalone", !!navigator.standalone || matchMedia("(display-mode: standalone)").matches);

// Bildschirmtastatur: iOS schiebt sonst die ganze Seite hoch, um das Feld zu zeigen. Deshalb rückt das
// Feld vorher selbst nach oben, und was iOS trotzdem verschiebt, wird zurückgesetzt.
const isText = e => e?.matches?.("main input:not([type=color], [type=range], [type=checkbox])");
const typing = () => root.classList.contains("typing");
addEventListener("focusin", ({ target }) => {
  if (!isText(target) || !matchMedia("(pointer: coarse)").matches) return;
  root.classList.add("typing");
  const box = target.getBoundingClientRect();
  if (box.bottom > innerHeight * .42) target.closest("main").scrollTop += box.top - innerHeight * .25;
});
addEventListener("focusout", () => setTimeout(() => {
  if (!typing() || isText(document.activeElement)) return;
  root.classList.remove("typing");
  scrollTo(0, 0);
}, 50));
visualViewport.addEventListener("resize", () => { if (typing()) scrollTo(0, 0); });
addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("main input")) e.target.blur(); });
// Safari zeichnet <input switch> selbst, mit Vibration. Andere Browser bekommen den nachgebauten Schalter.
if (!("switch" in HTMLInputElement.prototype)) $("#gong").classList.add("switch");
loadDesigns();
