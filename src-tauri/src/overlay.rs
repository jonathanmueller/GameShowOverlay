//! Das transparente Fenster über dem Beamerbild.

use crate::{host, screens::Screen, server::Hub};
use std::{sync::Arc, time::Duration};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const LABEL: &str = "overlay";

/// Legt das Overlay deckungsgleich auf den Bildschirm: immer Vollbild, klickdurchlässig, ohne Fokus.
pub fn open(app: &AppHandle, url: &str, screen: &Screen) -> tauri::Result<WebviewWindow> {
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
    place(&window, screen)?;
    window.show()?;
    Ok(window)
}

pub fn place(window: &WebviewWindow, screen: &Screen) -> tauri::Result<()> {
    let (pos, size) = (PhysicalPosition::new(screen.x, screen.y), PhysicalSize::new(screen.width, screen.height));
    if window.outer_position()? != pos || window.outer_size()? != size {
        // Erst verschieben, dann Größe setzen: der Bildschirmwechsel kann die Skalierung ändern.
        window.set_position(pos)?;
        window.set_size(size)?;
    }
    Ok(())
}

/// Hält das Overlay auf seinem Bildschirm, auch wenn der erst später angesteckt oder umgestellt wird.
pub async fn follow(window: WebviewWindow, hub: Arc<Hub>) {
    let look = || {
        let screens = window.available_monitors().unwrap_or_default();
        let screens: Vec<_> = screens.iter().map(|m| (*m.position(), *m.size())).collect();
        (screens, window.outer_position().ok(), window.outer_size().ok())
    };
    let mut last = look();
    loop {
        tokio::time::sleep(Duration::from_secs(1)).await;
        // Meistens hat sich nichts geändert, dann bleibt es bei diesem billigen Vergleich.
        let now = look();
        if now == last {
            continue;
        }
        if let Some(screen) = hub.screen() {
            let _ = place(&window, &screen);
        }
        if now.0 != last.0 {
            let _ = host::update_menu(window.app_handle());
        }
        last = now;
    }
}
