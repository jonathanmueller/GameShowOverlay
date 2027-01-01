//! Designs: die mitgelieferten stecken im Programm. Ein Ordner `designs/` daneben ergänzt sie ohne
//! Neubau. Liegt dort eine Datei mit gleichem Pfad, gilt sie statt der eingebauten.

use crate::show::{Areas, is_key};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
};

#[derive(rust_embed::RustEmbed)]
#[folder = "../designs"]
struct Builtin;

#[derive(Deserialize, Serialize)]
pub struct Template {
    key: String,
    name: String,
    /// Hat sie Flächen, lassen die sich auf der Steuerseite verschieben.
    #[serde(default, skip_serializing_if = "Areas::is_empty")]
    areas: Areas,
}

#[derive(Deserialize, Serialize)]
pub struct Design {
    #[serde(default)]
    key: String,
    name: String,
    #[serde(default)]
    order: i32,
    templates: Vec<Template>,
}

/// Ordner für eigene Designs. Es muss ihn nicht geben, er darf auch im laufenden Betrieb dazukommen.
pub fn own_dir() -> PathBuf {
    beside(&std::env::current_exe().unwrap_or_default())
}

/// Auf macOS liegt das Programm tief in `GameShowOverlay.app`, der Ordner gehört neben die App.
fn beside(exe: &Path) -> PathBuf {
    let app = exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app"));
    app.unwrap_or(exe).with_file_name("designs")
}

pub fn list(own: &Path) -> Vec<Design> {
    let folders = fs::read_dir(own).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok());
    let builtin = Builtin::iter().filter_map(|path| Some(path.split_once('/')?.0.to_string()));
    let keys: BTreeSet<String> = folders.chain(builtin).filter(|key| is_key(key)).collect();
    let mut designs: Vec<Design> = keys
        .into_iter()
        .filter_map(|key| {
            let text = String::from_utf8(read(own, &format!("{key}/design.json"))?).ok()?;
            let design: Design = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
            Some(Design { key, ..design })
        })
        .collect();
    designs.sort_by(|a, b| (a.order, &a.name).cmp(&(b.order, &b.name)));
    designs
}

pub fn read(own: &Path, path: &str) -> Option<Vec<u8>> {
    read_own(own, path).or_else(|| Some(Builtin::get(path)?.data.into_owned()))
}

/// Liest eine eigene Datei, aber nie etwas außerhalb des Design-Ordners.
fn read_own(own: &Path, path: &str) -> Option<Vec<u8>> {
    let root = own.canonicalize().ok()?;
    let file = root.join(path).canonicalize().ok()?;
    file.starts_with(&root).then(|| fs::read(file).ok())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eigene_designs_liegen_neben_dem_programm() {
        assert_eq!(beside(Path::new("/x/game-show-overlay")), Path::new("/x/designs"));
        assert_eq!(beside(Path::new("/x/GameShowOverlay.app/Contents/MacOS/game-show-overlay")), Path::new("/x/designs"));
    }

    #[test]
    fn eigene_designs_ergaenzen_die_eingebauten() {
        let base = std::env::temp_dir().join(format!("gso-designs-{}", std::process::id()));
        let own = base.join("designs");
        let keys = || list(&own).into_iter().map(|d| d.key).collect::<Vec<_>>();
        let builtin = keys();
        assert!(builtin.contains(&"bauchbinde".into()) && !builtin.contains(&"neujahr-basis".into()));

        for (path, text) in [
            ("designs/eigenes/design.json", r#"{ "name": "Eigenes", "order": -1, "templates": [] }"#),
            ("designs/bauchbinde/design.css", "eigen"),
            ("designs/kaputt/design.json", "{"),
            ("geheim.txt", "geheim"),
        ] {
            let file = base.join(path);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(file, text).unwrap();
        }
        assert_eq!(keys()[0], "eigenes");
        assert_eq!(keys()[1..], builtin);
        assert_eq!(read(&own, "bauchbinde/design.css").unwrap(), b"eigen");
        assert!(read(&own, "bauchbinde/design.js").unwrap().len() > 100);
        for path in ["../geheim.txt", "eigenes/../../geheim.txt", "../src-tauri/Cargo.toml", "gibt/es/nicht"] {
            assert!(read(&own, path).is_none(), "{path}");
        }
        fs::remove_dir_all(base).unwrap();
    }
}
