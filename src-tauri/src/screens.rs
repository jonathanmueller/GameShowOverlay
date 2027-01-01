//! Welche Bildschirme es gibt und auf welchem die Anzeige liegt.

use serde::{Deserialize, Serialize};
use tauri::{LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize, Position, Size};

/// Lage und Größe in der Einheit des Systems. Windows zählt überall Pixel. macOS zählt Punkte: dort hat
/// jeder Bildschirm seine eigene Skalierung, und nur Punkte gelten über alle Bildschirme hinweg.
#[derive(Clone, Debug, PartialEq)]
pub struct Screen {
    /// Anschluss laut System, z.B. `\\.\DISPLAY2`. Kann sich beim Umstecken ändern.
    pub port: String,
    pub name: String,
    pub primary: bool,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Der von Hand gewählte Bildschirm.
#[derive(Clone, Serialize, Deserialize)]
pub struct Choice {
    port: String,
    name: String,
}

impl From<&Screen> for Choice {
    fn from(screen: &Screen) -> Self {
        Self { port: screen.port.clone(), name: screen.name.clone() }
    }
}

impl Screen {
    fn number(&self) -> &str {
        self.port.trim_start_matches(|c: char| !c.is_ascii_digit())
    }

    /// Name für die Auswahl, bei gleichen Geräten mit Nummer.
    pub fn label(&self, all: &[Screen]) -> String {
        match all.iter().filter(|s| s.name == self.name).count() {
            0 | 1 => self.name.clone(),
            _ => format!("{} ({})", self.name, self.number()),
        }
    }
}

/// Rechnet Pixel von Tauri in die Einheit von [`Screen`] um.
pub fn native(pixels: i32, scale: f64) -> i32 {
    if cfg!(target_os = "macos") { (f64::from(pixels) / scale).round() as i32 } else { pixels }
}

pub fn position(x: i32, y: i32) -> Position {
    if cfg!(target_os = "macos") { LogicalPosition::new(x, y).into() } else { PhysicalPosition::new(x, y).into() }
}

pub fn size(width: u32, height: u32) -> Size {
    if cfg!(target_os = "macos") { LogicalSize::new(width, height).into() } else { PhysicalSize::new(width, height).into() }
}

/// Von links nach rechts. Auf macOS nur auf dem Hauptthread aufrufen.
pub fn all() -> Vec<Screen> {
    let mut all: Vec<_> = xcap::Monitor::all().unwrap_or_default().iter().filter_map(|m| read(m).ok()).collect();
    all.sort_by_key(|s| (s.x, s.y));
    all
}

fn read(monitor: &xcap::Monitor) -> xcap::XCapResult<Screen> {
    let mut screen = Screen {
        // Auf macOS nennt name() nur das Modell, das ist bei gleichen Geräten nicht eindeutig.
        port: if cfg!(target_os = "macos") { format!("Display {}", monitor.id()?) } else { monitor.name()? },
        name: String::new(),
        primary: monitor.is_primary()?,
        x: monitor.x()?,
        y: monitor.y()?,
        width: monitor.width()?,
        height: monitor.height()?,
    };
    screen.name = match monitor.friendly_name() {
        _ if monitor.is_builtin().unwrap_or(false) => "Laptop".into(),
        Ok(name) if !name.starts_with("Unknown Monitor") => name,
        _ => format!("Bildschirm {}", screen.number()),
    };
    Ok(screen)
}

/// Der gewählte Bildschirm, auch an einem anderen Anschluss. Fehlt er oder wurde nie gewählt, der
/// erste neben dem Hauptbildschirm.
pub fn target<'a>(screens: &'a [Screen], choice: Option<&Choice>) -> Option<&'a Screen> {
    let named = |s: &&Screen| choice.is_some_and(|c| s.name == c.name);
    let exact = |s: &&Screen| named(s) && choice.is_some_and(|c| s.port == c.port);
    (screens.iter().find(exact))
        .or_else(|| screens.iter().find(named))
        .or_else(|| screens.iter().find(|s| !s.primary))
        .or(screens.first())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn screen(port: &str, name: &str, primary: bool) -> Screen {
        Screen { port: port.into(), name: name.into(), primary, x: 0, y: 0, width: 1920, height: 1200 }
    }

    #[test]
    fn ohne_wahl_nie_der_hauptbildschirm() {
        let (laptop, epson) = (screen("1", "Laptop", true), screen("2", "EPSON", false));
        assert_eq!(target(&[laptop.clone(), epson.clone()], None), Some(&epson));
        assert_eq!(target(std::slice::from_ref(&laptop), None), Some(&laptop));
        assert_eq!(target(&[], None), None);
    }

    #[test]
    fn gewaehlter_bildschirm_wird_wiedergefunden() {
        let all = [screen("1", "Laptop", true), screen("2", "Monitor", false), screen("3", "EPSON", false)];
        let choice = Choice::from(&all[2]);
        assert_eq!(target(&all, Some(&choice)), Some(&all[2]));
        // Abgesteckt: wieder automatisch. Wieder da, aber an einem anderen Anschluss: gefunden.
        assert_eq!(target(&all[..2], Some(&choice)), Some(&all[1]));
        let moved = [all[0].clone(), all[1].clone(), screen("5", "EPSON", false)];
        assert_eq!(target(&moved, Some(&choice)), Some(&moved[2]));
        // Zwei gleiche Geräte: der Anschluss entscheidet.
        let twins = [all[0].clone(), screen("2", "EPSON", false), screen("3", "EPSON", false)];
        assert_eq!(target(&twins, Some(&choice)), Some(&twins[2]));
        assert_eq!(twins.each_ref().map(|s| s.label(&twins)), ["Laptop", "EPSON (2)", "EPSON (3)"]);
        // Auch der Hauptbildschirm darf es sein.
        assert_eq!(target(&all, Some(&Choice::from(&all[0]))), Some(&all[0]));
    }
}
