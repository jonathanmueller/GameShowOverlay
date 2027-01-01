# GameShowOverlay

Punkte und Timer für Spielshows, als durchsichtiges Overlay über jeder Präsentation. Gesteuert wird im Browser, von jedem Gerät im selben Netzwerk.

## Benutzen

1. GameShowOverlay starten
2. Netzwerkzugriff in der Firewall erlauben
3. QR-Code scannen oder die angezeigte Adresse im Browser öffnen

Danach läuft das Programm im Tray. Ein Klick auf das Symbol zeigt QR-Code und PIN. Dort lässt sich auch der Bildschirm wählen und das Programm beenden.

Der Spielstand wird automatisch gespeichert.

## Eigene Designs

Die Standard-Designs sind eingebaut. Eigene kommen in einen Ordner `designs` neben dem Programm, siehe [designs/README.md](designs/README.md).

## Entwickeln

Nötig sind [Rust](https://rustup.rs) samt den Build-Tools des Betriebssystems und [Node](https://nodejs.org) ab Version 22.

```sh
npm run dev         # startet die Debug-Version, nach jeder Änderung neu
npm test            # alle Tests, die der Bedienung in einem unsichtbaren Edge oder Chrome
npm run check frei  # misst das Design "frei" nach und legt Bilder davon ab
npm run build       # fertiges Programm in src-tauri/target/release/
npm run swap        # baut es und ersetzt damit das laufende Programm (nur Windows)
```

- `src-tauri/`: Programm und Webserver (Tauri)
- `web/`: Steuerseite und Anzeige
- `designs/`: mitgelieferte Designs
- `tests/`: Tests der Bedienung

## Neue Version veröffentlichen

1. `version` in `src-tauri/Cargo.toml` hochsetzen
2. In `CHANGELOG.md` einen Abschnitt mit dieser Nummer ergänzen, er wird der Text des Releases
3. Auf `main` pushen oder mergen

GitHub Actions baut das Programm und legt das Release samt Tag an. Ohne neue Versionsnummer wird nur gebaut, das Ergebnis liegt dann beim jeweiligen Lauf unter „Actions“.
