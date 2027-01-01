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

Nötig ist [Rust](https://rustup.rs) samt den Build-Tools des Betriebssystems. Das fertige Programm liegt danach in `src-tauri/target/release/`. Auf macOS baut `src-tauri/macos/bundle.sh` daraus `dist/GameShowOverlay.app`.

```sh
cd src-tauri
cargo test
cargo build --release
```

- `src-tauri/`: Programm und Webserver (Tauri)
- `web/`: Steuerseite und Anzeige
- `designs/`: mitgelieferte Designs

## Neue Version veröffentlichen

1. `version` in `src-tauri/Cargo.toml` hochsetzen
2. In `CHANGELOG.md` einen Abschnitt mit dieser Nummer ergänzen, er wird der Text des Releases
3. Auf `main` pushen oder mergen

GitHub Actions baut das Programm und legt das Release samt Tag an. Ohne neue Versionsnummer wird nur gebaut, das Ergebnis liegt dann beim jeweiligen Lauf unter „Actions“.
