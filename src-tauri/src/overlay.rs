//! Das transparente Fenster über dem Beamerbild.

use tauri::{AppHandle, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const LABEL: &str = "overlay";

/// Legt das Overlay deckungsgleich auf den Monitor: immer Vollbild, klickdurchlässig, ohne Fokus.
pub fn open(app: &AppHandle, url: &str, monitor: &Monitor) -> tauri::Result<WebviewWindow> {
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url.parse().expect("gültige Overlay-URL")))
        .title("GameShowOverlay: Anzeige")
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .visible(false)
        .additional_browser_args(crate::BROWSER_ARGS)
        .build()?;
    window.set_ignore_cursor_events(true)?;
    place(&window, monitor)?;
    window.show()?;
    Ok(window)
}

pub fn place(window: &WebviewWindow, monitor: &Monitor) -> tauri::Result<()> {
    let (pos, size) = (monitor.position(), monitor.size());
    // Erst verschieben, dann Größe setzen: der Monitorwechsel kann die Skalierung ändern.
    window.set_position(PhysicalPosition::new(pos.x, pos.y))?;
    window.set_size(PhysicalSize::new(size.width, size.height))?;
    Ok(())
}
