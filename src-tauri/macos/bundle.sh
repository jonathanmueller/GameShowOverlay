#!/bin/bash
# Baut dist/GameShowOverlay.app und packt sie als dist/GameShowOverlay-macos-<Architektur>.zip.
# Braucht nur Rust und die Command Line Tools von Xcode.
set -euo pipefail
cd "$(dirname "$0")/.."

target=$(rustc -vV | sed -n 's/^host: //p')
cargo build --release --locked --target "$target"

dist=../dist
app=$dist/GameShowOverlay.app
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "${CARGO_TARGET_DIR:-target}/$target/release/game-show-overlay" "$app/Contents/MacOS/"

plist=$app/Contents/Info.plist
cp macos/Info.plist "$plist"
version=$(plutil -extract version raw tauri.conf.json)
plutil -replace CFBundleShortVersionString -string "$version" "$plist"
plutil -replace CFBundleVersion -string "$version" "$plist"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
icons=$work/icon.iconset
mkdir "$icons"
# Nur große Bilder: kleine legt macOS 26 und neuer auf eine weiße Kachel, große verkleinert es sauber selbst.
sips -z 128 128 icons/icon.png --out "$icons/icon_128x128.png" >/dev/null
cp icons/icon.png "$icons/icon_128x128@2x.png"
cp icons/icon.png "$icons/icon_256x256.png"
iconutil -c icns "$icons" -o "$app/Contents/Resources/icon.icns"

# Ohne Apple-Zertifikat: lokale Signatur, ohne die das Programm auf Apple-Chips nicht startet.
codesign --force --sign "${CODESIGN_IDENTITY:--}" "$app"
codesign --verify --strict "$app"

zip=$dist/GameShowOverlay-macos-${target%%-*}.zip
rm -f "$zip"
ditto -c -k --keepParent "$app" "$zip"
echo "$zip"
