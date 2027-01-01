//! Das transparente Fenster über dem Beamerbild.

use crate::{
    host,
    screens::{self, Screen, native},
    server::Hub,
};
use std::{sync::Arc, time::Duration};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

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
    #[cfg(windows)]
    not_fullscreen(&window)?;
    #[cfg(target_os = "macos")]
    crate::mac::raise(&window)?;
    place(&window, screen)?;
    window.show()?;
    Ok(window)
}

pub fn place(window: &WebviewWindow, screen: &Screen) -> tauri::Result<()> {
    let (size, scale) = (window.outer_size()?, window.scale_factor()?);
    let size = (native(size.width as i32, scale), native(size.height as i32, scale));
    if corner(window)? != (screen.x, screen.y) || size != (screen.width as i32, screen.height as i32) {
        // Erst verschieben, dann Größe setzen: der Bildschirmwechsel kann die Skalierung ändern.
        window.set_position(screens::position(screen.x, screen.y))?;
        window.set_size(screens::size(screen.width, screen.height))?;
        // macOS lässt Fenster von der unteren Ecke aus nach oben wachsen.
        window.set_position(screens::position(screen.x, screen.y))?;
    }
    Ok(())
}

/// Sonst hält Windows das Overlay auf dem Hauptbildschirm für ein Vollbildprogramm und schaltet
/// dauerhaft "Nicht stören" ein. Muss vor dem Anzeigen passieren.
#[cfg(windows)]
fn not_fullscreen(window: &WebviewWindow) -> tauri::Result<()> {
    use windows_sys::{Win32::UI::WindowsAndMessaging::SetPropW, w};
    // SAFETY: das Fenster gehört uns, der Name ist ein fester, nullterminierter Text.
    unsafe { SetPropW(window.hwnd()?.0, w!("NonRudeHWND"), 1 as _) };
    Ok(())
}

/// Linke obere Ecke in der Einheit von [`Screen`].
pub fn corner(window: &WebviewWindow) -> tauri::Result<(i32, i32)> {
    let (pos, scale) = (window.outer_position()?, window.scale_factor()?);
    Ok((native(pos.x, scale), native(pos.y, scale)))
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
        let (target, hub, plugged) = (window.clone(), hub.clone(), now.0 != last.0);
        let _ = window.run_on_main_thread(move || {
            if let Some(screen) = hub.screen() {
                let _ = place(&target, &screen);
            }
            if plugged {
                let _ = host::update_menu(target.app_handle());
            }
        });
        last = now;
    }
}
