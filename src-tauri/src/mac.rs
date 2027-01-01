//! Was nur macOS braucht.

use objc2_app_kit::{NSColor, NSScreenSaverWindowLevel, NSWindow, NSWindowCollectionBehavior as Behavior};
use tauri::WebviewWindow;

/// Alles hier nur auf dem Hauptthread aufrufen.
fn native(window: &WebviewWindow) -> tauri::Result<&NSWindow> {
    // SAFETY: Der Zeiger gehört zu einem offenen Fenster, und beide Fenster bleiben bis zum Programmende offen.
    Ok(unsafe { &*window.ns_window()?.cast() })
}

/// Legt ein Fenster über Menüleiste, Dock und Präsentationen im Vollbild, auf jedem Space.
pub fn raise(window: &WebviewWindow) -> tauri::Result<()> {
    let window = native(window)?;
    window.setLevel(NSScreenSaverWindowLevel);
    window.setCollectionBehavior(
        Behavior::CanJoinAllSpaces | Behavior::FullScreenAuxiliary | Behavior::Stationary | Behavior::IgnoresCycle,
    );
    // Cmd+H im Feld mit der PIN soll nicht die Anzeige ausblenden.
    window.setCanHide(false);
    Ok(())
}

/// Rundet die Ecken. Windows macht das bei randlosen Fenstern selbst.
pub fn round(window: &WebviewWindow) -> tauri::Result<()> {
    let window = native(window)?;
    window.setOpaque(false);
    window.setBackgroundColor(Some(&NSColor::clearColor()));
    if let Some(view) = window.contentView() {
        view.setWantsLayer(true);
        if let Some(layer) = view.layer() {
            layer.setCornerRadius(12.0);
            layer.setMasksToBounds(true);
        }
    }
    Ok(())
}
