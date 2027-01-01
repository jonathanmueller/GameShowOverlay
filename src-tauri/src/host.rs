//! Das Symbol neben der Uhr und darüber ein randloses Feld mit QR-Code und PIN. Es schließt sich,
//! sobald man woanders hinklickt. Beendet wird über das Menü des Symbols.

use crate::server::Hub;
use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{
    AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent,
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{Color, PageLoadEvent},
};

const LABEL: &str = "host";
const TRAY: &str = "tray";

/// Wann das Feld zuletzt zuging. Ein Klick auf das Symbol schließt es schon durch den Fokuswechsel
/// und soll es dann nicht gleich wieder öffnen.
static CLOSED: Mutex<Option<Instant>> = Mutex::new(None);
const SAME_CLICK: Duration = Duration::from_millis(400);

pub fn open(app: &AppHandle, port: u16) -> tauri::Result<()> {
    let menu = MenuBuilder::new(app)
        .text("host", "QR-Code und PIN")
        .text("control", "Steuerung öffnen")
        .separator()
        .text("quit", "Beenden")
        .build()?;
    TrayIconBuilder::with_id(TRAY)
        .icon(app.default_window_icon().expect("Programmsymbol").clone())
        .tooltip("GameShowOverlay")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "host" => reveal(app),
            "control" => {
                let _ = app.state::<Arc<Hub>>().open_control();
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event
                && CLOSED.lock().unwrap().is_none_or(|at| at.elapsed() > SAME_CLICK)
            {
                reveal(tray.app_handle());
            }
        })
        .build(app)?;

    let url = format!("http://127.0.0.1:{port}/host").parse().expect("gültige Adresse");
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title("GameShowOverlay")
        .inner_size(340.0, 540.0)
        .resizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .background_color(Color(0x1c, 0x1c, 0x1e, 0xff))
        .additional_browser_args(crate::BROWSER_ARGS)
        // Beim Start einmal zeigen, aber erst mit Inhalt.
        .on_page_load(|window, page| {
            if page.event() == PageLoadEvent::Finished {
                reveal(window.app_handle());
            }
        })
        .build()?;
    Ok(())
}

pub fn reveal(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else { return };
    let _ = place(&window);
    let _ = window.show();
    let _ = window.set_focus();
}

pub fn hide(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else { return };
    if window.is_visible().unwrap_or(false) {
        *CLOSED.lock().unwrap() = Some(Instant::now());
        let _ = window.hide();
    }
}

pub fn on_event(window: &Window, event: &WindowEvent) {
    if window.label() != LABEL {
        return;
    }
    match event {
        WindowEvent::Focused(false) => hide(window.app_handle()),
        // Alt+F4
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            hide(window.app_handle());
        }
        _ => {}
    }
}

/// Mittig über das Symbol, am Rand der Taskleiste. Immer auf dem Hauptbildschirm: die PIN gehört
/// nicht auf den Beamer.
fn place(window: &WebviewWindow) -> tauri::Result<()> {
    let Some(screen) = window.primary_monitor()? else { return Ok(()) };
    let (area, size) = (screen.work_area(), window.inner_size()?);
    // Unsichtbare Ränder, die Windows für den Schatten mitrechnet.
    let (outer, inner) = (window.outer_position()?, window.inner_position()?);
    let gap = (12.0 * screen.scale_factor()) as i32;
    let (left, top) = (area.position.x + gap, area.position.y + gap);
    let right = area.position.x + area.size.width as i32 - size.width as i32 - gap;
    let bottom = area.position.y + area.size.height as i32 - size.height as i32 - gap;
    let icon = window.app_handle().tray_by_id(TRAY).and_then(|tray| tray.rect().ok().flatten());
    let x = icon.map_or(right, |icon| {
        let (pos, width) = (icon.position.to_physical::<i32>(1.0), icon.size.to_physical::<i32>(1.0).width);
        pos.x + (width - size.width as i32) / 2
    });
    let y = if area.position.y > screen.position().y { top } else { bottom };
    window.set_position(PhysicalPosition::new(x.min(right).max(left) - (inner.x - outer.x), y - (inner.y - outer.y)))
}
