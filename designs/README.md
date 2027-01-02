# Eigene Designs

Jeder Ordner hier ist ein Design und steckt fertig im Programm.

Ein eigenes Design braucht keinen neuen Build: neben der `.exe` (auf macOS neben `GameShowOverlay.app`) einen Ordner `designs` anlegen, darin einen Ordner für das Design, Steuerseite neu laden, fertig. Der Ordnername ist zugleich der CSS-Klassenname (nur `a-z`, `0-9` und `-`). Liegt dort eine Datei mit gleichem Pfad wie hier, zum Beispiel `designs/bauchbinde/design.css`, gilt sie statt der eingebauten.

| Datei | Inhalt |
| --- | --- |
| `design.json` | `name`, `order` (Reihenfolge) und `templates` (Vorlagen mit `key` und `name`). Gleiche `key` wie in anderen Designs verwenden (`unten`, `oben`, `links`, `rechts`), dann bleibt die Vorlage beim Designwechsel erhalten. Mit `areas` lassen sich die Flächen einer Vorlage verschieben, siehe unten |
| `design.css` | Aussehen. Es wirkt nur, solange das Design gewählt ist, andere Designs bleiben unberührt |
| `design.js` | Exportiert `points` und `timer` mit je `small(el, c)` und `large(el, c)` |

`points.small` und `points.large` bauen ihre Anzeige in `el` auf und geben `{ award(i, d) }` zurück: Gruppe `i` bekommt `d` Punkte. Dort läuft die Animation. Das Promise endet mit ihr, was in der Zwischenzeit dazukommt, folgt danach zusammengefasst.

`timer.small` und `timer.large` geben `{ tick({ s, frac, running, beat }) }` zurück: Restsekunden, Restanteil von 0 bis 1, läuft gerade, Blinktakt der letzten 10 Sekunden. `s` ist am Ende 0.

`c` enthält:
- `groups`: `name`, `color`, `points` (bei `award` schon der neue Stand)
- `texts`: `timer` und `end`
- `width`, `height`: Zeichenfläche in px. Die Breite ist 1920 bei 100 % Größe, die Höhe folgt dem Bildschirm (16:10 ergibt 1200). Deshalb an den Rändern ausrichten und keine feste Höhe annehmen.
- `areas`: nur bei Vorlagen mit Flächen, je Name `x`, `y`, `w`, `h` in px
- `template`: gewählte Vorlage, `other`: Zustand des anderen Elements (`off`, `small`, `large`)

Klassen an der Ebene: `points` oder `timer`, `small` oder `large`, im kleinen Layout auch `tpl-<vorlage>` und `other-<zustand>`. Die kleinen Punkte bleiben neben dem großen Timer in ihrer Vorlage. Der kleine Timer bekommt neben großen Punkten keine Vorlage, sondern nur `other-large`.

Der Inhalt des großen Timers gehört in ein Element mit der Klasse `free`. Es wird automatisch so verkleinert und verschoben, dass es die kleinen Punkte nicht überdeckt. Hintergründe bleiben außerhalb. Fehlt `free`, rückt die ganze Ansicht samt Hintergrund zur Seite. `var(--see)` ist die Deckkraft für den Hintergrund der großen Ansicht.

## Flächen

Hat eine Vorlage in `design.json` ein `areas`, lassen sich ihre Flächen auf der Steuerseite verschieben und in der Größe ändern. Die Angaben dort sind der Ausgangspunkt, je links, oben, Breite und Höhe in Prozent des Bildschirms:

```json
{ "key": "unten", "name": "Unten", "areas": { "points": [3, 80, 74, 15.5], "timer": [79, 80, 18, 15.5] } }
```

Statt `points` geht auch eine Fläche je Gruppe: `group-1` bis `group-8`, immer alle acht. Die Größe aus der Einrichtung gilt dann nicht, `small` füllt einfach die Flächen aus `c.areas`. Neben großen Punkten bekommt der kleine Timer keine Fläche. Als Vorlage eignet sich `frei/`.

## Übergänge

Wechselt die Ansicht (Klein, Groß, andere Vorlage, Timer kommt dazu), wandern alle Teile mit `data-morph` von der alten an die neue Stelle. Gleicher Name heißt gleiches Teil, bei Gruppen zusätzlich über `--i` unterschieden. Üblich sind `card`, `name`, `points` und `time`, dann klappt es auch zwischen verschiedenen Designs.

Zusätze hinter dem Namen: `stretch` verzerrt das Teil auf die neue Form (für Flächen, nicht für Text), `back` legt es hinter die anderen, `soft` zählt nicht als belegter Platz. Beispiel: `data-morph="card stretch"`.

Text liegt unterwegs von selbst über Flächen.

Alles andere erscheint mit seiner eigenen CSS-`animation`. Beim Ausblenden läuft sie rückwärts, und wer mitten im Übergang zurückschaltet, kehrt ihn um. Auftritte deshalb immer mit CSS bauen, nicht mit JavaScript.

Bewegt sich ein Teil mit `data-morph` dauerhaft, muss es während des Wechsels stillhalten, sonst springt es beim Umkehren: `:root:active-view-transition .mein-design .teil { animation-play-state: paused; }`.

## Hilfen

Hilfen wie `h`, `esc`, `shrink`, `fit`, `time`, `odo` und `vars` liegen in `/web/kit.js`. Gruppennamen immer mit `esc()` einsetzen. Als Vorlage eignet sich `bauchbinde/`.
