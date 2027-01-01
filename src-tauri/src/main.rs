#![windows_subsystem = "windows"]

mod capture;
mod designs;
mod host;
mod overlay;
mod server;
mod show;
mod store;

use std::sync::Arc;
use tauri::{Manager, RunEvent};

/// Muss für alle Fenster gleich sein (gemeinsames WebView2-Profil). Der erste Teil erlaubt den Gong
/// ohne vorherigen Klick, der zweite ist die Vorgabe von Tauri.
pub const BROWSER_ARGS: &str =
    "--autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

fn main() {
    let mut builder = tauri::Builder::default();
    // Ein zweiter Start holt nur das Fenster nach vorne. Tests laufen daneben auf eigenem Port.
    if std::env::var_os("GSO_TEST_PORT").is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| host::reveal(app)));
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
            host::open(&handle, port)?;
            Ok(())
        })
        .on_window_event(host::on_event)
        .build(tauri::generate_context!())
        .expect("GameShowOverlay konnte nicht starten");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            app.state::<Arc<server::Hub>>().save();
        }
    });
}
