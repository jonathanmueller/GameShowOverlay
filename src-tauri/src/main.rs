#![windows_subsystem = "windows"]

mod capture;
mod designs;
mod host;
#[cfg(target_os = "macos")]
mod mac;
mod overlay;
mod screens;
mod server;
mod show;
mod store;
#[cfg(windows)]
mod win;

use std::sync::Arc;
use tauri::{Manager, RunEvent};

/// Muss für alle Fenster gleich sein (gemeinsames WebView2-Profil). Der erste Teil erlaubt den Gong
/// ohne vorherigen Klick, der zweite ist die Vorgabe von Tauri.
pub const BROWSER_ARGS: &str =
    "--autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

fn main() {
    let mut builder = tauri::Builder::default();
    // Ein zweiter Start holt nur das Fenster nach vorne. Tests und die Debug-Version laufen daneben auf eigenem Port.
    if !cfg!(debug_assertions) && std::env::var_os("GSO_TEST_PORT").is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| host::reveal(app)));
    }
    let app = builder
        .setup(|app| {
            // Nur ein Symbol in der Menüleiste, keins im Dock. Sonst käme die Anzeige nicht über fremde Vollbilder.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            let handle = app.handle().clone();
            let hub = tauri::async_runtime::block_on(server::start(handle.clone()))?;
            let port = hub.port;
            app.manage(hub.clone());

            // GSO_HIDDEN: nur der Server, ohne Anzeige und Tray-Symbol, für Prüfläufe im Hintergrund.
            if std::env::var_os("GSO_HIDDEN").is_some() {
                return Ok(());
            }
            let screen = hub.screen().ok_or("kein Bildschirm")?;
            let window = overlay::open(&handle, &format!("http://127.0.0.1:{port}/overlay?show"), &screen)?;
            tauri::async_runtime::spawn(overlay::follow(window, hub));
            host::open(&handle, port)?;
            Ok(())
        })
        .on_window_event(host::on_event)
        .build(tauri::generate_context!())
        .expect("GameShowOverlay konnte nicht starten");

    app.run(|app, event| match event {
        RunEvent::Exit => app.state::<Arc<server::Hub>>().save(),
        // macOS startet eine laufende App kein zweites Mal, sondern meldet sich hier.
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => host::reveal(app),
        _ => {}
    });
}
