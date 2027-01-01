fn main() {
    // Beides steckt in der .exe: auch neue Dateien sollen einen Neubau auslösen.
    println!("cargo:rerun-if-changed=../web");
    println!("cargo:rerun-if-changed=../designs");
    tauri_build::build()
}
