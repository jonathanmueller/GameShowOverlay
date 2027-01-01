//! Standbild des Beamer-Bildschirms für den Flächen-Editor.

use image::{DynamicImage, codecs::jpeg::JpegEncoder, imageops::FilterType};

/// Nimmt den Monitor an der Position (x, y) auf und liefert ein verkleinertes JPEG.
pub fn monitor_jpeg(x: i32, y: i32, width: u32) -> Result<Vec<u8>, String> {
    let monitor = xcap::Monitor::all()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|m| m.x().ok() == Some(x) && m.y().ok() == Some(y))
        .ok_or("Monitor nicht gefunden")?;
    let shot = monitor.capture_image().map_err(|e| e.to_string())?;
    let small = DynamicImage::ImageRgba8(shot).resize(width, u32::MAX, FilterType::Triangle).to_rgb8();
    let mut out = Vec::new();
    JpegEncoder::new_with_quality(&mut out, 70).encode_image(&small).map_err(|e| e.to_string())?;
    Ok(out)
}
