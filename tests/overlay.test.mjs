// Die Anzeige auf dem Beamer: Übergänge, die jederzeit umkehren oder weitergehen können, und Designs, die einander nicht stören.
// Jeder Test hat sein eigenes Programm, damit mehrere gleichzeitig laufen können.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, existsSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { ROOT, cleanup, freePort, missing, sleep, startApp, startBrowser, until } from "./lib.mjs";

const lack = missing();
if (lack) throw new Error(lack);
const DESIGNS = readdirSync(join(ROOT, "designs")).filter(name => existsSync(join(ROOT, "designs", name, "design.json")));
const data = mkdtempSync(join(tmpdir(), "gso-run-")), browser = await startBrowser(join(data, "browser"));
after(async () => { await browser.stop(); cleanup(data); });

/** Werkzeug in jeder Anzeige. */
function tools() {
  const change = a => a.effect.pseudoElement?.startsWith("::view-transition");
  const moving = () => document.getAnimations().filter(a => a.effect.getComputedTiming().iterations !== Infinity && a.effect.pseudoElement !== "::view-transition");
  /** Was endlos schwingt, steht für einen Vergleich überall am Anfang. */
  const still = () => document.getAnimations().filter(a => a.effect.getComputedTiming().iterations === Infinity).forEach(a => a.currentTime = 0);
  // Nach freeze() wartet, was die Anzeige abspielen will, bis release(). So lässt sich der Augenblick des Umkehrens in Ruhe ansehen.
  let waiting = null;
  const play = Animation.prototype.play;
  Animation.prototype.play = function () { waiting ? waiting.push(this) : play.call(this); };
  Object.assign(window, {
    groups: () => [...new Set(document.getAnimations().map(a => a.effect.pseudoElement).filter(p => p?.startsWith("::view-transition-group")))].map(p => p.slice(24, -1)).filter(n => n !== "root"),
    height: name => +getComputedStyle(document.documentElement, `::view-transition-group(${name})`).zIndex || 0,
    /** Prüft in jedem Bild statt von außen, so wird auch auf einem langsamen PC kein Übergang verpasst. */
    frame: test => new Promise((ok, no) => {
      const end = performance.now() + 8000, step = () => { const value = test(); value ? ok(value) : performance.now() > end ? no(new Error("Zeit abgelaufen: " + test)) : requestAnimationFrame(step); };
      step();
    }),
    catchNext(then) { window.caught = frame(() => changing() && then()); caught.catch(() => {}); },
    /** Läuft ein Übergang, den die Anzeige schon umkehren könnte? */
    changing: () => document.getAnimations().some(a => a.effect.pseudoElement === "::view-transition"),
    calm: () => !q(".out") && !document.activeViewTransition && !document.getAnimations().some(change) && !qq("*").some(e => e.style?.viewTransitionName || e.style?.visibility),
    mark: () => qq(".layer").forEach((e, i) => e.dataset.mark = i),
    marks: () => qq(".layer").map(e => e.dataset.mark ?? "neu").sort().join(),
    hold: ms => moving().forEach(a => { a.pause(); a.currentTime = ms; }),
    finish: () => moving().forEach(a => a.finish()),
    /** Wo gerade alles ist: die Teile eines Übergangs, sonst die markierten Teile der Ebenen. */
    places() {
      const names = groups(), box = (x, y, w, h) => [x, y, w, h].map(Math.round);
      if (names.length) return Object.fromEntries(names.map(n => {
        const s = getComputedStyle(document.documentElement, `::view-transition-group(${n})`), m = new DOMMatrix(s.transform);
        return [n, box(m.e, m.f, parseFloat(s.width) * m.a, parseFloat(s.height) * m.d)];
      }));
      still();
      return Object.fromEntries(qq(".layer [data-morph]").map((e, i) => { const r = e.getBoundingClientRect(); return [i + e.dataset.morph, box(r.x, r.y, r.width, r.height)]; }));
    },
    freeze(ms) { hold(ms); waiting = []; return places(); },
    turned: () => waiting.length > 0,
    release() { const all = waiting; waiting = null; all.forEach(a => a.play()); },
    /** Was man sieht, zum Vergleich mit einer frisch geladenen Seite. */
    sight() {
      still();
      // text… vergibt die Anzeige erst bei einem Wechsel, siehe claim() in overlay.js
      return qq(".layer").sort((a, b) => a.className < b.className ? -1 : 1).flatMap(l => [l.className, ...[...l.querySelectorAll('[data-morph]:not([data-morph^="text"])')].map(e => {
        const r = e.getBoundingClientRect();
        return [e.querySelector("[data-morph]") ? "" : e.textContent, r.x, r.y, r.width, r.height].map(v => typeof v === "number" ? Math.round(v) : v);
      })]);
    },
  });
}

/** Ein Programm mit einer Anzeige im gewünschten Design, auf der beides klein zu sehen ist. */
async function stage(t, design) {
  const app = await startApp({ port: await freePort(), data: mkdtempSync(join(data, "data-")) }), pages = [];
  t.after(async () => { await Promise.all(pages.map(o => o.close())); await app.stop(); });
  await app.reset(undefined, design);
  const open = async () => { const o = await browser.page(app.url + "/overlay", { inject: tools }); pages.push(o); await o.until(() => q(".layer")); return o; };
  const o = await open();
  await o.until(() => qq(".layer").length === 2 && calm());
  await o.ev(() => finish());
  return { app, o, open, show: change => app.send({ cmd: "show", ...change }), setup: change => app.send({ cmd: "setup", ...change }) };
}
const MIDDLE = 220; // ms, dann ist etwa der halbe Weg geschafft

describe("Anzeige", { concurrency: Math.max(4, availableParallelism() / 4) }, () => {
  const VIEWS = [["large", "small"], ["small", "large"]];
  /** Spult vor, bis genau diese Ansicht fertig dasteht. */
  const shows = (o, design, [points, timer]) => o.ev((d, points, timer) => frame(() => {
    finish();
    return q(`.layer.${d}.points.${points}:not(.out)`) && q(`.layer.${d}.timer.${timer}:not(.out)`) && qq(".layer").length === 2 && !q(".still") && calm();
  }), design, points, timer);
  /** Zeigt ein Design fertig aufgebaut und liefert, wie jedes Teil davon aussieht. */
  const look = async ({ o, show, setup }, design, [points, timer]) => {
    setup({ design });
    show({ points, timer });
    await shows(o, design, [points, timer]);
    for (let i = 0; i < 2; i++) { await sleep(40); await o.ev(() => finish()); } // was erst nach dem Aufbau losläuft
    return o.ev(d => qq(`.layer.${d} *`).filter(e => !e.matches(".bub,.fizz,.twinkle,.foam i")).map(e => { // außer Zufälligem
      const s = getComputedStyle(e);
      return [e.tagName + "." + e.getAttribute("class"), s.color, s.backgroundColor, s.fontFamily, s.fontSize, s.fontWeight, s.display, s.position, Math.round(e.offsetWidth), Math.round(e.offsetHeight)].join(" | ");
    }), design);
  };

  test("Kein Design verändert ein anderes", async t => {
    const s = await stage(t, DESIGNS[0]), fresh = {};
    for (const design of DESIGNS) {
      s.setup({ design });
      const o = await s.open();
      for (const view of VIEWS) fresh[design + view] = await look({ ...s, o }, design, view);
      await o.close();
    }
    for (const design of DESIGNS) await look(s, design, VIEWS[0]);
    // Jedes Design bekommt eine Regel, die alle anderen entstellt, falls sie nach außen wirkt.
    assert.equal(await s.o.ev(() => qq('link[href*="/designs/"]').map(({ sheet, href }) => sheet.insertRule(`.layer:not(.${href.split("/").at(-2)}) * { color: lime !important; font-size: 9px !important; }`, sheet.cssRules.length)).length), DESIGNS.length);
    for (const design of DESIGNS) for (const view of VIEWS) assert.deepEqual(await look(s, design, view), fresh[design + view], `${design} ${view}`);
  });

  for (const seed of [3, 11, 42]) test(`Nach wildem Schalten sieht es aus wie frisch geladen (Folge ${seed})`, async t => {
    let state = seed;
    const { app, o, open, show, setup } = await stage(t, "bauchbinde");
    const random = n => (state = state * 48271 % 2147483647) % n, one = list => list[random(list.length)], SIZES = ["off", "small", "large"];
    for (let i = 0; i < 25; i++) {
      const r = random(20);
      if (r < 6) show({ timer: one(SIZES) });
      else if (r < 11) show({ points: one(SIZES) });
      else if (r < 13) show({ visible: !app.state.visible });
      else if (r < 15) setup({ design: one(DESIGNS) });
      else if (r < 16) setup({ template: one(["unten", "oben", "links", "rechts"]) });
      else if (r < 17) setup({ size: one([.8, 1, 1.2]) });
      else if (r < 18) app.send({ cmd: "group", id: app.state.groups[random(4)].id, name: one(["Löwen", "Adler", "Gipsy Queens", "Die Füchse"]) });
      else app.award(random(4), 5);
      await sleep(random(3) ? random(240) : random(900));
    }
    show({ visible: true, points: app.state.points === "off" ? "small" : app.state.points });
    const fresh = await open();
    let now, want;
    // 1 px Spielraum für gerundete Kanten
    await until(async () => {
      [now, want] = [await o.ev(() => calm() && sight()), await fresh.ev(() => calm() && sight())];
      return now && want && now.length === want.length && now.flat().every((v, i) => typeof v === "number" ? Math.abs(v - want.flat()[i]) <= 1 : v === want.flat()[i]);
    }, 8000).catch(() => assert.deepEqual(now, want));
  });

  for (const design of DESIGNS) test(`${design}: umkehren, weiterschalten und aus- und einblenden mitten im Übergang`, async t => {
    const { o, show } = await stage(t, design);
    /** Hält mitten im Wechsel an, schaltet zurück und prüft, dass alles von dort zurückläuft, wo es gerade ist. */
    const turn = async (change, back, selector = null) => {
      await o.ev((selector, ms) => { window.caught = frame(() => (selector ? q(selector) : changing()) && freeze(ms)); }, selector, MIDDLE);
      show(change);
      const before = await o.ev(() => caught);
      show(back);
      await o.until(() => turned());
      const now = await o.ev(() => places()), jumps = Object.entries(before).filter(([n, at]) => !now[n] || at.some((v, i) => Math.abs(v - now[n][i]) > 1));
      assert.deepEqual(jumps.map(([n, at]) => `${n} springt von ${at} nach ${now[n]}`), []);
      await o.ev(() => release());
    };
    const settled = (timer, layers) => o.until((timer, layers) => calm() && qq(".layer").length === layers && !!q(".layer.timer") === (timer !== "off") && (timer === "off" || q(`.layer.timer.${timer}`)), timer, layers);

    await o.ev(() => mark());
    await turn({ timer: "large" }, { timer: "small" });
    await settled("small", 2);
    assert.equal(await o.ev(() => marks()), "0,1", "zurück sind es dieselben Ebenen");

    await turn({ timer: "large" }, { timer: "small" });
    show({ timer: "large" });
    await settled("large", 2);

    await o.ev(() => catchNext(() => true));
    show({ timer: "small" });
    await o.ev(() => caught);
    show({ timer: "off" });
    await settled("off", 1);

    await o.ev(() => catchNext(() => ({ timer: height("timer-whole"), points: Math.max(...groups().filter(n => n.startsWith("points")).map(height)) })));
    show({ timer: "small" });
    const over = await o.ev(() => caught);
    assert.ok(over.timer > over.points, `der kleine Timer liegt unterwegs über den Punkten: ${JSON.stringify(over)}`);
    await o.ev(() => finish());
    await settled("small", 2);

    await o.ev(() => mark());
    await turn({ visible: false }, { visible: true }, ".layer.out");
    await settled("small", 2);
    assert.equal(await o.ev(() => marks()), "0,1", "aus und gleich wieder ein sind es dieselben Ebenen");

    show({ visible: false });
    await settled("off", 0);
    await turn({ timer: "large", visible: true }, { visible: false }, ".layer.timer.large");
    await settled("off", 0);
  });

  for (const [i, design] of DESIGNS.entries()) {
    const next = DESIGNS[(i + 1) % DESIGNS.length];
    test(`${design} zu ${next}: Texte bleiben über den Flächen`, async t => {
      const { o, show, setup } = await stage(t, design);
      for (const view of [{ points: "small", timer: "small" }, { points: "small", timer: "large" }, { points: "large", timer: "small" }]) {
        setup({ design });
        show(view);
        await shows(o, design, [view.points, view.timer]);
        await o.ev(() => catchNext(() => {
          const names = groups(), text = names.filter(n => /-(name|points|time)-/.test(n)), area = names.filter(n => !/-(name|points|time|box|whole)\b/.test(n));
          return { text, below: text.filter(t => area.some(a => a.split("-")[0] === t.split("-")[0] && height(a) >= height(t))) };
        }));
        setup({ design: next });
        const { text, below } = await o.ev(() => caught);
        assert.ok(text.length);
        assert.deepEqual(below, [], JSON.stringify(view));
        await o.ev(() => finish());
      }
    });
  }

  for (const design of DESIGNS) test(`${design}: der große Timer weicht den kleinen Punkten aus, auch ohne .free`, async t => {
    const s = await stage(t, design), covered = () => s.o.ev(() => {
      const box = e => e.getBoundingClientRect(), digits = qq(".layer.timer *").filter(e => !e.children.length && /\d/.test(e.textContent)).map(box);
      const hits = qq(".layer.points [data-morph^=points], .layer.points [data-morph^=name]").map(box).filter(r => digits.some(d => Math.min(r.right, d.right) - Math.max(r.left, d.left) > 1 && Math.min(r.bottom, d.bottom) - Math.max(r.top, d.top) > 1));
      return digits.length ? hits.length : "keine Uhr";
    });
    s.app.send({ cmd: "clock", op: "set", ms: 754000 }); // lange Zeit, große Punkte: da wird es eng
    s.setup({ size: 1.6 });
    for (const free of [true, false]) {
      if (!free) await s.o.ev(async d => {
        const { timer } = await import(`/designs/${d}/design.js`), large = timer.large;
        timer.large = (el, ctx) => { const api = large(el, ctx); el.querySelectorAll(".free").forEach(e => { e.classList.remove("free"); Object.assign(e.style, { position: "absolute", inset: 0 }); }); return api; };
      }, design);
      for (const template of ["unten", "links"]) {
        s.setup({ template });
        await look(s, design, VIEWS[1]);
        assert.equal(await covered(), 0, `${template}, ${free ? "mit" : "ohne"} .free`);
      }
    }
  });
});

test("Keine Fehler in der Anzeige", () => assert.deepEqual(browser.errors, []));
