//! Ein einziger Stand, automatisch gespeichert in %APPDATA%\GameShowOverlay\stand.json, auf macOS in
//! ~/Library/Application Support/GameShowOverlay/stand.json. Die Debug-Version hat daneben ihren eigenen in "GameShowOverlay Dev".

use crate::{screens::Choice, show::Show};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{fs, io, path::PathBuf, time::Instant};

/// Einfacher Schutz der Steuerseite: 4-stellige PIN, dazu ein Merker für angemeldete Geräte.
#[derive(Clone, Serialize, Deserialize)]
pub struct Access {
    pub pin: String,
    pub token: String,
}

impl Access {
    pub fn random() -> Self {
        Self::with_pin(format!("{:04}", getrandom::u32().unwrap_or(4711) % 10_000))
    }

    /// Neuer Merker zu jeder PIN: nach einer Änderung müssen sich alle Geräte neu anmelden.
    pub fn with_pin(pin: String) -> Self {
        Self { pin, token: format!("{:016x}", getrandom::u64().expect("Zufallszahl vom System")) }
    }
}

#[derive(Deserialize)]
struct Saved {
    show: Show,
    access: Access,
    #[serde(default)]
    screen: Option<Choice>,
}

pub struct Store {
    file: PathBuf,
}

impl Store {
    pub fn new() -> Self {
        let dir = std::env::var_os("GSO_DATA").map(PathBuf::from).unwrap_or_else(|| {
            let (home, sub) = if cfg!(target_os = "macos") { ("HOME", "Library/Application Support") } else { ("APPDATA", "") };
            let own = if cfg!(debug_assertions) { "GameShowOverlay Dev" } else { "GameShowOverlay" };
            PathBuf::from(std::env::var_os(home).unwrap_or_default()).join(sub).join(own)
        });
        Self { file: dir.join("stand.json") }
    }

    pub fn load(&self) -> (Show, Access, Option<Choice>) {
        let Ok(text) = fs::read_to_string(&self.file) else { return (Show::default(), Access::random(), None) };
        match serde_json::from_str::<Saved>(&text) {
            Ok(saved) => (saved.show, saved.access, saved.screen),
            Err(_) => {
                // Unlesbare Datei aufheben statt überschreiben.
                let _ = fs::rename(&self.file, self.file.with_extension("defekt.json"));
                (Show::default(), Access::random(), None)
            }
        }
    }

    pub fn save(&self, show: &Show, access: &Access, screen: &Option<Choice>) -> io::Result<()> {
        let text = serde_json::to_string_pretty(&json!({ "show": show.saved(Instant::now()), "access": access, "screen": screen }))?;
        if let Some(dir) = self.file.parent() {
            fs::create_dir_all(dir)?;
        }
        // Erst daneben schreiben, dann umbenennen: ein Absturz hinterlässt nie eine halbe Datei.
        let tmp = self.file.with_extension("tmp");
        fs::write(&tmp, text)?;
        fs::rename(tmp, &self.file)
    }
}
