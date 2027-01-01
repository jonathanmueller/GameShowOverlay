//! Designs: je ein Ordner in `designs/` neben der .exe. Neue Ordner werden ohne Neubau gefunden.

use crate::show::is_key;
use serde::{Deserialize, Serialize};
use std::{fs, path::{Path, PathBuf}};

#[derive(Deserialize, Serialize)]
pub struct Template {
    key: String,
    name: String,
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

/// Sucht `designs/` neben der .exe und in den Ordnern darüber (beim Entwickeln liegt die .exe in target/).
pub fn find_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    exe.ancestors().skip(1).map(|dir| dir.join("designs")).find(|dir| dir.is_dir())
}

pub fn list(dir: &Path) -> Vec<Design> {
    let Ok(entries) = fs::read_dir(dir) else { return Vec::new() };
    let mut designs: Vec<Design> = entries
        .flatten()
        .filter_map(|entry| {
            let key = entry.file_name().into_string().ok().filter(|k| is_key(k))?;
            let text = fs::read_to_string(entry.path().join("design.json")).ok()?;
            let design: Design = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
            Some(Design { key, ..design })
        })
        .collect();
    designs.sort_by(|a, b| (a.order, &a.name).cmp(&(b.order, &b.name)));
    designs
}

/// Liest eine Datei eines Designs, aber nie etwas außerhalb des Design-Ordners.
pub fn read(dir: &Path, path: &str) -> Option<Vec<u8>> {
    let root = dir.canonicalize().ok()?;
    let file = root.join(path).canonicalize().ok()?;
    file.starts_with(&root).then(|| fs::read(file).ok())?
}
