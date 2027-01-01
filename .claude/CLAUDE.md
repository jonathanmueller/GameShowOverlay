# GameShowOverlay

Aufbau, Build und Release stehen in `README.md`, der Aufbau von Designs in `designs/README.md`.

- **Debug liest `web/` und `designs/` von der Platte, Release hat sie eingebaut.** In der fertigen `.exe` erscheint eine Änderung dort erst nach `cargo build --release`.
- **Nach Änderungen an `web/`, `designs/` oder `src-tauri/` die Tests laufen lassen** (`npm test`). Neues Verhalten bekommt dort einen Test.
- **Eigene Probeläufe laufen neben dem Programm des Nutzers**, mit `GSO_TEST_PORT` (eigener Port, nur lokal), `GSO_DATA` (eigener Spielstand), `WEBVIEW2_USER_DATA_FOLDER` (eigenes Browserprofil) und `GSO_HIDDEN=1` (ohne Fenster und Tray-Symbol).
- **Eine laufende `.exe` blockiert ihren eigenen Build** (`Zugriff verweigert`, `os error 5`). `npm run swap` baut trotzdem und tauscht das Programm des Nutzers aus.
