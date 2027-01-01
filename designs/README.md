# Eigene Designs

Jeder Ordner hier ist ein Design. Neuen Ordner anlegen, Steuerseite neu laden, fertig. Der Ordnername ist zugleich der CSS-Klassenname (nur `a-z`, `0-9` und `-`).

| Datei | Inhalt |
| --- | --- |
| `design.json` | `name`, `order` (Reihenfolge) und `templates` (Vorlagen mit `key` und `name`) |
| `design.css` | Alles unter `.ordnername`, damit sich Designs nicht stören |
| `design.js` | Exportiert `points` und `timer` mit je `small(el, c)` und `large(el, c)` |

`points.small` und `points.large` bauen ihre Anzeige in `el` auf und geben `{ award(i, d) }` zurück: Gruppe `i` bekommt `d` Punkte. Dort läuft die Animation. Das Promise endet mit ihr, was in der Zwischenzeit dazukommt, folgt danach zusammengefasst.

`timer.small` und `timer.large` geben `{ tick({ s, frac, running, beat }) }` zurück: Restsekunden, Restanteil von 0 bis 1, läuft gerade, Blinktakt der letzten 10 Sekunden. `s` ist am Ende 0.

`c` enthält:
- `groups`: `name`, `color`, `points` (bei `award` schon der neue Stand)
- `texts`: `timer` und `end`
- `width`, `height`: Zeichenfläche in px. Die Breite ist 1920 bei 100 % Größe, die Höhe folgt dem Bildschirm (16:10 ergibt 1200). Deshalb an den Rändern ausrichten und keine feste Höhe annehmen.
- `template`: gewählte Vorlage, `other`: Zustand des anderen Elements (`off`, `small`, `large`)

Klassen an der Ebene: `points` oder `timer`, `small` oder `large`, `tpl-<vorlage>`, `other-<zustand>`. `var(--see)` ist die Deckkraft für den Hintergrund der großen Ansicht.

Hilfen wie `h`, `esc`, `shrink`, `odo` und `vars` liegen in `/web/kit.js`. Gruppennamen immer mit `esc()` einsetzen. Als Vorlage eignet sich `bauchbinde/`.
