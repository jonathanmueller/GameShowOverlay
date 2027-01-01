---
name: overlay-design
description: Designs für die Anzeige von Punkten und Timer entwerfen und ändern (Ordner `designs/`). Nutzen, wenn neue Designs oder Vorschläge gefragt sind, ein Design anders aussehen, sich anders bewegen oder eine weitere Vorlage bekommen soll, oder wenn es etwas falsch anzeigt.
---

# Overlay-Designs

Ein Design ist ein Ordner in `designs/`. Was es liefern muss (Dateien, Funktionen, Klassen, `data-morph`), steht in `designs/README.md`. Lies das zuerst, hier steht nur, was dort fehlt. Wie ein Design aussieht und sich bewegt, entscheidest du. Die Vorlagen übernimmst du mit Namen und Reihenfolge von den bestehenden Designs: Unten, Oben, Links, Rechts, davon die passenden, eigene dahinter.

Der **Check** rendert Designs unsichtbar im Hintergrund, misst sie nach und legt Bilderbögen ab. Alle Pfade gelten ab der Repo-Wurzel:

```sh
cargo build --manifest-path src-tauri/Cargo.toml                      # einmal, danach nur nach Änderungen an Rust
node .claude/skills/overlay-design/check.mjs <design> [<design> …]    # alles, etwa 40 s
node .claude/skills/overlay-design/check.mjs --part award <design>    # nur views, award, sizes oder motion
node .claude/skills/overlay-design/check.mjs --live <design>          # auf dem Bildschirm des Nutzers, mit Steuerseite
```

`--background bild.png` legt ein eigenes Bild unter die Ansichten, mehrfach möglich. `--visible` lässt den Check auf dem Bildschirm mitlaufen, nur wenn der Nutzer das möchte.

## Ablauf

1. **Entwerfen**, ein Design oder gleich mehrere. Hat der Nutzer Material zum Anlass (Bilder, Präsentation, Screenshots), sieh es dir vorher an. Lässt er die Richtung offen, baue mehrere deutlich verschiedene Ideen als echte Designs, auf der Steuerseite kann er sie umschalten und vergleichen. Fertig, wenn für jedes Design feststeht, was es in jeder Ansicht tut: Punkte klein und groß, Vergabe (auch Abzug), Timer klein und groß, letzte 10 Sekunden, Ende.

   **Bei einer Änderung** stattdessen den Check einmal vorher laufen lassen, dann ist klar, was schon vorher so war. Einen Fehler auch in den anderen Designs suchen. Haben ihn mehrere, gehört die Lösung in `web/overlay.js` oder `web/kit.js`.

2. **Bauen**, während `--live` im Hintergrund läuft. Gib dem Nutzer die Adresse der Steuerseite, die das Skript ausgibt. Jede gespeicherte Änderung in `designs/` erscheint sofort auf seinem Bildschirm.

3. **Check, bis er keine Fehler meldet.** Zu jedem Fehler nennt er ein Bild. Danach jeden Bogen ansehen, denn Folgendes misst er nicht:
   - `small.png`: Ist alles über hellem und über unruhigem Hintergrund lesbar? Passen Bewegung und Effekte zu jeder Vorlage, und bleiben sie im Bild?
   - `large.png`: Springt das Wichtigste zuerst ins Auge, auch durchsichtig? Sind die letzten 10 Sekunden und das Ende sofort zu erkennen, und passt dann jeder Text noch?
   - `award.png`: Ist in jedem Bild klar, wer wie viel bekommt oder wie es jetzt steht?
   - `transition.png`: Wandert jedes Teil an seinen Platz, und bleibt jeder Text dabei sichtbar?
   - Kleinste Schrift: Unter etwa 20 px ist ein Name aus der Entfernung kaum zu lesen.

   Fertig, wenn der Check für jedes Design fehlerfrei ist und jede dieser Fragen mit Ja beantwortet ist.

## Was jedes Design aushalten muss

- 2 bis 8 Gruppen mit frei gewählten Farben und langen Namen
- vierstellige und negative Punkte, Zeiten bis 99:59, eigene Texte für Timer und Ende
- Größe von 50 bis 160 %, 16:10 und 16:9
- jeden Hintergrund, der darunter laufen kann: hell, dunkel, Foto, Video

## Stolpersteine

- **`shrink` passt nur einmal ein.** Ändert sich der Platz oder die Länge, neu aufrufen, etwa bei einem Wechsel der Führung oder wenn sich `places(s)` ändert. Eine eigene Schrift muss vorher geladen sein, sonst misst es mit der Ersatzschrift (siehe `neujahr-basis/basis.js`).
- **Die Zeit braucht gleich breite Ziffern**, sonst wackelt sie jede Sekunde: `tabular-nums`, oder feste Breiten, wenn die Schrift das nicht kann.
- **`overflow: hidden` schneidet Unterlängen ab.** Text in der Breite mit `overflow-x: clip` begrenzen.
- **CSS nur an eigene Klassen hängen**, nicht an bloße Tags: `odo` baut seine Ziffernrollen aus `<i>` und `<b>`, eine Regel wie `.meins i` wirft sie durcheinander.
- **Gemeinsames mehrerer Designs** (Schrift, Effekte) kommt in einen Ordner ohne `design.json`, siehe `neujahr-basis/`.
