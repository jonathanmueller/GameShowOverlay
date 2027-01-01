#![windows_subsystem = "windows"]

mod capture;
mod designs;
mod overlay;
mod server;
mod show;
mod store;

use std::sync::Arc;
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const HOST: &str = "host";

/// Muss für alle Fenster gleich sein (gemeinsames WebView2-Profil). Der erste Teil erlaubt den Gong
/// ohne vorherigen Klick, der zweite ist die Vorgabe von Tauri.
pub const BROWSER_ARGS: &str =
    "--autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

/// Das kleine Fenster auf dem Laptop mit QR-Code und PIN.
fn open_host(app: &AppHandle, port: u16) -> tauri::Result<()> {
    let url = format!("http://127.0.0.1:{port}/host").parse().expect("gültige Adresse");
    WebviewWindowBuilder::new(app, HOST, WebviewUrl::External(url))
        .title("GameShowOverlay")
        .inner_size(380.0, 600.0)
        .resizable(false)
        .maximizable(false)
        .center()
        .additional_browser_args(BROWSER_ARGS)
        .build()?;
    Ok(())
}

fn main() {
    let mut builder = tauri::Builder::default();
    // Ein zweiter Start holt nur das Fenster nach vorne. Tests laufen daneben auf eigenem Port.
    if std::env::var_os("GSO_TEST_PORT").is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window(HOST) {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }
    let app = builder
        .setup(|app| {
            let handle = app.handle().clone();
            let hub = tauri::async_runtime::block_on(server::start(handle.clone()))?;
            let port = hub.port;
            app.manage(hub);

            let monitors = handle.available_monitors()?;
            let primary = handle.primary_monitor()?.map(|m| *m.position());
            let monitor = monitors.iter().find(|m| Some(*m.position()) != primary).or(monitors.first()).ok_or("kein Bildschirm")?;
            overlay::open(&handle, &format!("http://127.0.0.1:{port}/overlay?show"), monitor)?;
            open_host(&handle, port)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Solange es kein Tray-Symbol gibt, beendet das Schließen des Fensters das Programm.
            if window.label() == HOST && matches!(event, WindowEvent::CloseRequested { .. }) {
                window.app_handle().exit(0);
            }
        })
        .build(tauri::generate_context!())
        .expect("GameShowOverlay konnte nicht starten");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            app.state::<Arc<server::Hub>>().save();
        }
    });
}
