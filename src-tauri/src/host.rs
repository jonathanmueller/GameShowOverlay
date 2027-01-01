//! Das Symbol neben der Uhr und darüber ein randloses Feld mit QR-Code und PIN. Es schließt sich,
//! sobald man woanders hinklickt. Beendet wird über das Menü des Symbols.

use crate::{
    screens::{self, native},
    server::Hub,
};
use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{
    AppHandle, Manager, Monitor, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent, Wry,
    menu::{CheckMenuItemBuilder, Menu, MenuBuilder, SubmenuBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{Color, PageLoadEvent},
};

const LABEL: &str = "host";
const TRAY: &str = "tray";
const SCREEN: &str = "screen:";

/// Wann das Feld zuletzt zuging. Ein Klick auf das Symbol schließt es schon durch den Fokuswechsel
/// und soll es dann nicht gleich wieder öffnen.
static CLOSED: Mutex<Option<Instant>> = Mutex::new(None);
const SAME_CLICK: Duration = Duration::from_millis(400);

pub fn open(app: &AppHandle, port: u16) -> tauri::Result<()> {
    // In der Menüleiste von macOS sind Symbole einfarbig, das System färbt sie passend zu Hell und Dunkel.
    let tray = TrayIconBuilder::with_id(TRAY);
    let tray = if cfg!(target_os = "macos") {
        tray.icon_templated(tauri::include_image!("icons/menubar.png"))
    } else {
        tray.icon(app.default_window_icon().expect("Programmsymbol").clone())
    };
    tray.tooltip("GameShowOverlay")
        .menu(&menu(app)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "host" => reveal(app),
            "control" => {
                let _ = app.state::<Arc<Hub>>().open_control();
            }
            "quit" => app.exit(0),
            id => {
                let port = id.strip_prefix(SCREEN);
                if let Some(screen) = screens::all().iter().find(|s| Some(s.port.as_str()) == port) {
                    app.state::<Arc<Hub>>().choose_screen(screen);
                }
                // Auch ohne Änderung: Windows hat das Häkchen beim Klick umgeschaltet.
                let _ = update_menu(app);
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event
                && CLOSED.lock().unwrap().is_none_or(|at| at.elapsed() > SAME_CLICK)
            {
                let app = tray.app_handle();
                // Auf macOS nimmt ein Klick auf das Symbol dem Feld nicht unbedingt den Fokus, es kann noch offen sein.
                let open = app.get_webview_window(LABEL).is_some_and(|w| w.is_visible().unwrap_or(false));
                if cfg!(target_os = "macos") && open { hide(app) } else { reveal(app) }
            }
        })
        .build(app)?;

    let url = format!("http://127.0.0.1:{port}/host").parse().expect("gültige Adresse");
    let _window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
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
    // Sonst läge es unter der Anzeige, wenn es nur einen Bildschirm gibt.
    #[cfg(target_os = "macos")]
    {
        crate::mac::raise(&_window)?;
        crate::mac::round(&_window)?;
    }
    Ok(())
}

fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let mut menu = MenuBuilder::new(app).text("host", "Öffnen").text("control", "Steuerung öffnen");
    let screens = screens::all();
    if screens.len() > 1 {
        let current = app.state::<Arc<Hub>>().screen();
        let mut list = SubmenuBuilder::new(app, "Bildschirm");
        for screen in &screens {
            // Ein einzelnes & würde im Menü zum Tastenkürzel.
            let label = screen.label(&screens).replace('&', "&&");
            let item = CheckMenuItemBuilder::with_id(format!("{SCREEN}{}", screen.port), label);
            list = list.item(&item.checked(current.as_ref() == Some(screen)).build(app)?);
        }
        menu = menu.item(&list.build()?);
    }
    menu.separator().text("quit", "Beenden").build()
}

/// Nach jeder Änderung an den Bildschirmen.
pub fn update_menu(app: &AppHandle) -> tauri::Result<()> {
    match app.tray_by_id(TRAY) {
        Some(tray) => tray.set_menu(Some(menu(app)?)),
        None => Ok(()),
    }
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

/// Schließt das Feld von Hand. macOS gibt den Fokus nur so an das Programm davor zurück.
pub fn close(app: &AppHandle) {
    hide(app);
    #[cfg(target_os = "macos")]
    let _ = app.hide();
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

/// Mittig über das Symbol, am Rand der Taskleiste. Nie auf dem Bildschirm mit der Anzeige,
/// solange es noch einen anderen gibt: die PIN gehört dort nicht hin.
fn place(window: &WebviewWindow) -> tauri::Result<()> {
    let shown = window.state::<Arc<Hub>>().screen().map(|s| (s.x, s.y));
    let corner = |m: &Monitor| (native(m.position().x, m.scale_factor()), native(m.position().y, m.scale_factor()));
    let primary = window.primary_monitor()?;
    let others = window.available_monitors()?;
    let Some(screen) = primary.iter().chain(&others).find(|m| Some(corner(m)) != shown).or(primary.as_ref()) else {
        return Ok(());
    };
    let (area, scale) = (screen.work_area(), screen.scale_factor());
    let (area_x, area_y) = (native(area.position.x, scale), native(area.position.y, scale));
    // Auf einem Bildschirm mit anderer Skalierung ändert sich die Größe: erst hin, dann messen.
    if window.current_monitor()?.is_none_or(|m| m.position() != screen.position()) {
        window.set_position(screens::position(area_x, area_y))?;
    }
    let (size, own) = (window.inner_size()?, window.scale_factor()?);
    let (width, height) = (native(size.width as i32, own), native(size.height as i32, own));
    // Unsichtbare Ränder, die Windows für den Schatten mitrechnet.
    let (outer, inner) = (window.outer_position()?, window.inner_position()?);
    let (hidden_x, hidden_y) = (native(inner.x - outer.x, own), native(inner.y - outer.y, own));
    let gap = native((12.0 * scale) as i32, scale);
    let (left, top) = (area_x + gap, area_y + gap);
    let right = area_x + native(area.size.width as i32, scale) - width - gap;
    let bottom = area_y + native(area.size.height as i32, scale) - height - gap;
    let icon = window.app_handle().tray_by_id(TRAY).and_then(|tray| tray.rect().ok().flatten());
    let x = icon.map_or(right, |icon| {
        let (pos, size) = (icon.position.to_physical::<i32>(1.0), icon.size.to_physical::<i32>(1.0));
        native(pos.x, scale) + (native(size.width, scale) - width) / 2
    });
    let y = if area.position.y > screen.position().y { top } else { bottom };
    window.set_position(screens::position(x.min(right).max(left) - hidden_x, y - hidden_y))
}
