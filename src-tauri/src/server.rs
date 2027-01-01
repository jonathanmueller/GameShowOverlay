//! Webserver im lokalen Netz: Steuerseite, Anzeige und Live-Verbindung.

use crate::{
    capture, designs, host, overlay,
    screens::{self, Choice, Screen},
    show::{Command, Show},
    store::{Access, Store},
};
use axum::{
    Json, Router,
    extract::{
        ConnectInfo, Path as UrlPath, Query, Request, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::{HeaderMap, StatusCode, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime},
};
use tauri::{AppHandle, Manager};
use tokio::{
    net::TcpListener,
    sync::{oneshot, watch},
};

const PORTS: std::ops::Range<u16> = 8480..8490;
const COOKIE: &str = "gso";
const MAX_TRIES: u32 = 5;
const LOCK: Duration = Duration::from_secs(5);

#[derive(rust_embed::RustEmbed)]
#[folder = "../web"]
struct Web;

pub struct Hub {
    app: AppHandle,
    store: Store,
    /// Ordner für eigene Designs neben dem Programm.
    designs: PathBuf,
    pub port: u16,
    /// Kennung dieses Programmstarts: offene Seiten laden sich nach einem Neustart selbst neu.
    run: String,
    show: Mutex<Show>,
    access: Mutex<Access>,
    /// Von Hand gewählter Bildschirm für die Anzeige.
    screen: Mutex<Option<Choice>>,
    /// Zählt Änderungen hoch; alle Verbindungen und das Speichern hängen daran.
    rev: watch::Sender<u64>,
    tries: Mutex<HashMap<IpAddr, (u32, Instant)>>,
    shot: tokio::sync::Mutex<Option<(Instant, Vec<u8>)>>,
}

type Shared = State<Arc<Hub>>;

impl Hub {
    fn view(&self) -> String {
        let mut view = self.show.lock().unwrap().view(Instant::now());
        view["run"] = json!(self.run);
        view.to_string()
    }

    fn apply(&self, command: Command) {
        self.show.lock().unwrap().apply(command, Instant::now());
        self.rev.send_modify(|n| *n += 1);
    }

    fn token(&self) -> String {
        self.access.lock().unwrap().token.clone()
    }

    pub fn save(&self) {
        let (show, access) = (self.show.lock().unwrap().clone(), self.access.lock().unwrap().clone());
        let screen = self.screen.lock().unwrap().clone();
        if let Err(error) = self.store.save(&show, &access, &screen) {
            eprintln!("Speichern fehlgeschlagen: {error}");
        }
    }

    /// Auf diesem Bildschirm liegt die Anzeige.
    pub fn screen(&self) -> Option<Screen> {
        screens::target(&screens::all(), self.screen.lock().unwrap().as_ref()).cloned()
    }

    pub fn choose_screen(&self, screen: &Screen) {
        *self.screen.lock().unwrap() = Some(Choice::from(screen));
        if let Some(window) = self.app.get_webview_window(overlay::LABEL) {
            let _ = overlay::place(&window, screen);
        }
        let _ = host::update_menu(&self.app);
        self.rev.send_modify(|n| *n += 1);
    }

    /// Öffnet die Steuerseite im Browser dieses PCs.
    pub fn open_control(&self) -> std::io::Result<()> {
        let opener = if cfg!(target_os = "macos") { "open" } else { "explorer" };
        std::process::Command::new(opener).arg(format!("http://localhost:{}/", self.port)).spawn().map(drop)
    }

    /// Prüft eine PIN. Nach fünf Fehlversuchen ist das Gerät kurz gesperrt.
    fn try_pin(&self, ip: IpAddr, pin: &str) -> Result<String, String> {
        let mut tries = self.tries.lock().unwrap();
        tries.retain(|_, (_, last)| last.elapsed() < LOCK);
        let count = tries.get(&ip).map_or(0, |(n, _)| *n);
        if count >= MAX_TRIES {
            return Err("Zu viele Versuche, kurz warten".into());
        }
        let access = self.access.lock().unwrap();
        if pin.trim() == access.pin {
            tries.remove(&ip);
            return Ok(access.token.clone());
        }
        tries.insert(ip, (count + 1, Instant::now()));
        Err("Falsche PIN".into())
    }
}

/// Öffnet den Port und startet den Server im Hintergrund.
pub async fn start(app: AppHandle) -> std::io::Result<Arc<Hub>> {
    // GSO_TEST_PORT: eigener Port nur auf diesem PC, damit Tests niemandem in die Quere kommen.
    let test = std::env::var("GSO_TEST_PORT").ok().and_then(|p| p.parse::<u16>().ok());
    let ip = if test.is_some() { Ipv4Addr::LOCALHOST } else { Ipv4Addr::UNSPECIFIED };
    let ports = test.map_or(PORTS, |port| port..port + 1);
    let mut bound = None;
    for port in ports.clone() {
        match TcpListener::bind((ip, port)).await {
            Ok(listener) => {
                bound = Some((listener, port));
                break;
            }
            Err(error) if port + 1 == ports.end => return Err(error),
            Err(_) => {}
        }
    }
    let (listener, port) = bound.expect("Port gefunden oder Fehler gemeldet");

    let store = Store::new();
    let (show, access, screen) = store.load();
    let hub = Arc::new(Hub {
        app,
        store,
        designs: designs::own_dir(),
        port,
        run: SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_millis().to_string(),
        show: Mutex::new(show),
        access: Mutex::new(access),
        screen: Mutex::new(screen),
        rev: watch::channel(0).0,
        tries: Mutex::default(),
        shot: tokio::sync::Mutex::new(None),
    });
    hub.save();

    let router = Router::new()
        .route("/", get(|| page("control.html")))
        .route("/overlay", get(|| page("overlay.html")))
        .route("/host", get(|| page("host.html")))
        .route("/favicon.ico", get(|| page("icons/192.png")))
        .route("/app.webmanifest", get(manifest))
        .route("/web/{*path}", get(|UrlPath(path): UrlPath<String>| async move { asset(&path) }))
        .route("/designs/{*path}", get(design_file))
        .route("/live", get(live))
        .route("/api/designs", get(design_list))
        .route("/api/shot", get(shot))
        .route("/api/host", get(host_info))
        .route("/api/host/qr", get(host_qr))
        .route("/api/host/pin", post(host_pin))
        .route("/api/host/open", post(host_open))
        .route("/api/host/close", post(host_close))
        .route("/api/host/size", post(host_size))
        .route("/api/host/screen", post(host_screen))
        .route("/api/host/quit", post(host_quit))
        .layer(middleware::from_fn_with_state(hub.clone(), guard))
        .with_state(hub.clone())
        .into_make_service_with_connect_info::<SocketAddr>();
    tauri::async_runtime::spawn(async move { axum::serve(listener, router).await });
    tauri::async_runtime::spawn(autosave(hub.clone()));
    Ok(hub)
}

async fn autosave(hub: Arc<Hub>) {
    let mut rev = hub.rev.subscribe();
    while rev.changed().await.is_ok() {
        tokio::time::sleep(Duration::from_millis(300)).await;
        rev.borrow_and_update();
        let hub = hub.clone();
        let _ = tokio::task::spawn_blocking(move || hub.save()).await;
    }
}

/// Lässt diesen PC immer durch, andere Geräte nur mit PIN.
async fn guard(State(hub): Shared, ConnectInfo(addr): ConnectInfo<SocketAddr>, request: Request, next: Next) -> Response {
    let ip = addr.ip().to_canonical();
    let headers = request.headers();
    // Fremde Webseiten im selben Browser dürfen nicht mitsteuern.
    let text = |name| headers.get(name).and_then(|v| v.to_str().ok());
    if let Some(origin) = text(header::ORIGIN)
        && origin.strip_prefix("http://") != text(header::HOST)
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    let path = request.uri().path();
    if ip.is_loopback() {
        return fresh(next.run(request).await);
    }
    if path.starts_with("/host") || path.starts_with("/api/host") {
        return StatusCode::FORBIDDEN.into_response();
    }
    if cookie(headers).is_some_and(|c| c == hub.token()) {
        return fresh(next.run(request).await);
    }
    // Das Symbol für den Home-Bildschirm holt iOS ohne Anmeldung.
    if path.starts_with("/web/icons/") || path == "/favicon.ico" {
        return next.run(request).await;
    }
    if path != "/" {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let pin = request.uri().query().and_then(|q| q.split('&').find_map(|p| p.strip_prefix("pin=")));
    match pin.map(|pin| hub.try_pin(ip, pin)) {
        Some(Ok(token)) => {
            let cookie = format!("{COOKIE}={token}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax");
            (StatusCode::SEE_OTHER, [(header::LOCATION, "/".to_string()), (header::SET_COOKIE, cookie)]).into_response()
        }
        other => {
            let html = String::from_utf8_lossy(&Web::get("login.html").expect("login.html").data).into_owned();
            fresh(Html(html.replace("{{fehler}}", &other.and_then(Result::err).unwrap_or_default())).into_response())
        }
    }
}

fn cookie(headers: &HeaderMap) -> Option<&str> {
    let all = headers.get(header::COOKIE)?.to_str().ok()?;
    all.split(';').find_map(|c| c.trim().strip_prefix(COOKIE)?.strip_prefix('='))
}

/// Nichts zwischenspeichern: geänderte Designs und neue Programmversionen gelten sofort.
fn fresh(mut response: Response) -> Response {
    response.headers_mut().insert(header::CACHE_CONTROL, header::HeaderValue::from_static("no-store"));
    response
}

async fn page(name: &str) -> Response {
    asset(name)
}

fn asset(path: &str) -> Response {
    match Web::get(path) {
        Some(file) => ([(header::CONTENT_TYPE, mime(path))], file.data.into_owned()).into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

fn mime(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "mp3" => "audio/mpeg",
        _ => "application/octet-stream",
    }
}

/// Für „Zum Home-Bildschirm“. Die PIN steckt in der Startadresse, weil iOS der App eigene Cookies gibt.
async fn manifest(State(hub): Shared) -> Response {
    let pin = hub.access.lock().unwrap().pin.clone();
    let icon = |size: u32, purpose: &str| json!({ "src": format!("/web/icons/{size}.png"), "sizes": format!("{size}x{size}"), "type": "image/png", "purpose": purpose });
    let manifest = json!({
        "name": "GameShowOverlay", "short_name": "GameShow", "lang": "de",
        "id": "/", "scope": "/", "start_url": format!("/?pin={pin}"), "display": "standalone",
        "background_color": "#000000", "theme_color": "#000000",
        "icons": [icon(192, "any"), icon(512, "any"), icon(512, "maskable")],
    });
    ([(header::CONTENT_TYPE, "application/manifest+json")], manifest.to_string()).into_response()
}

async fn design_list(State(hub): Shared) -> Json<Vec<designs::Design>> {
    Json(designs::list(&hub.designs))
}

async fn design_file(State(hub): Shared, UrlPath(path): UrlPath<String>) -> Response {
    match designs::read(&hub.designs, &path) {
        Some(bytes) => ([(header::CONTENT_TYPE, mime(&path))], bytes).into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn live(upgrade: WebSocketUpgrade, State(hub): Shared, ConnectInfo(addr): ConnectInfo<SocketAddr>) -> Response {
    let remote = !addr.ip().to_canonical().is_loopback();
    upgrade.max_message_size(16 * 1024).on_upgrade(move |socket| session(socket, hub, remote))
}

/// Eine Verbindung: schickt bei jeder Änderung den ganzen Stand und nimmt Befehle an.
async fn session(mut socket: WebSocket, hub: Arc<Hub>, remote: bool) {
    let token = hub.token();
    let mut rev = hub.rev.subscribe();
    loop {
        rev.borrow_and_update();
        // PIN geändert: andere Geräte müssen sich neu anmelden.
        if remote && hub.token() != token {
            return;
        }
        if socket.send(Message::Text(hub.view().into())).await.is_err() {
            return;
        }
        loop {
            tokio::select! {
                changed = rev.changed() => match changed {
                    Ok(()) => break,
                    Err(_) => return,
                },
                message = socket.recv() => match message {
                    Some(Ok(Message::Text(text))) if text.as_str() == "ping" => {
                        if socket.send(Message::Text("pong".into())).await.is_err() {
                            return;
                        }
                    }
                    Some(Ok(Message::Text(text))) => match serde_json::from_str(&text) {
                        Ok(command) => hub.apply(command),
                        Err(error) => eprintln!("Unbekannter Befehl {text}: {error}"),
                    },
                    Some(Ok(_)) => {}
                    Some(Err(_)) | None => return,
                },
            }
        }
    }
}

/// Standbild des Beamers ohne Overlay. Höchstens eins gleichzeitig, kurz wiederverwendet.
async fn shot(State(hub): Shared) -> Response {
    let mut last = hub.shot.lock().await;
    if last.as_ref().is_none_or(|(at, _)| at.elapsed() > Duration::from_millis(700)) {
        let Some(window) = hub.app.get_webview_window(overlay::LABEL) else { return StatusCode::NOT_FOUND.into_response() };
        let (x, y) = overlay::corner(&window).unwrap_or_default();
        let _ = window.set_content_protected(true);
        tokio::time::sleep(Duration::from_millis(60)).await;
        let jpeg = tokio::task::spawn_blocking(move || capture::monitor_jpeg(x, y, 1280)).await;
        let _ = window.set_content_protected(false);
        match jpeg {
            Ok(Ok(bytes)) => *last = Some((Instant::now(), bytes)),
            other => return (StatusCode::INTERNAL_SERVER_ERROR, format!("{other:?}")).into_response(),
        }
    }
    let bytes = last.as_ref().map(|(_, bytes)| bytes.clone()).unwrap_or_default();
    ([(header::CONTENT_TYPE, "image/jpeg")], bytes).into_response()
}

/// Adressen dieses PCs im lokalen Netz, die wahrscheinlichste zuerst.
fn addresses() -> Vec<Ipv4Addr> {
    let main = local_ip_address::local_ip().ok();
    let mut list: Vec<Ipv4Addr> = local_ip_address::list_afinet_netifas()
        .unwrap_or_default()
        .into_iter()
        .filter(|(name, _)| !["vEthernet", "VirtualBox", "VMware", "Loopback"].iter().any(|v| name.contains(v)))
        .filter_map(|(_, ip)| match ip {
            IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_link_local() => Some(ip),
            _ => None,
        })
        .collect();
    list.sort_by_key(|ip| (Some(IpAddr::V4(*ip)) != main, !ip.is_private()));
    list.dedup();
    list
}

fn computer_name() -> Option<String> {
    if !cfg!(target_os = "macos") {
        return std::env::var("COMPUTERNAME").ok();
    }
    let output = std::process::Command::new("scutil").args(["--get", "LocalHostName"]).output().ok()?;
    Some(String::from_utf8(output.stdout).ok()?.trim().to_string()).filter(|name| !name.is_empty())
}

/// Alle Wege zur Steuerseite. `name.local` bleibt auch in einem anderen WLAN gleich.
fn hosts() -> Vec<String> {
    let mut hosts: Vec<String> = addresses().iter().map(Ipv4Addr::to_string).collect();
    if let Some(name) = computer_name()
        && !hosts.is_empty()
    {
        hosts.push(format!("{}.local", name.to_lowercase()));
    }
    hosts
}

/// Führt etwas auf dem Hauptthread aus. macOS kennt die Bildschirme nur dort.
async fn on_main<T: Send + 'static>(hub: &Arc<Hub>, run: impl FnOnce(&Hub) -> T + Send + 'static) -> Option<T> {
    let (send, receive) = oneshot::channel();
    let inner = hub.clone();
    let _ = hub.app.run_on_main_thread(move || {
        let _ = send.send(run(&inner));
    });
    receive.await.ok()
}

async fn host_info(State(hub): Shared) -> Json<Value> {
    let pin = hub.access.lock().unwrap().pin.clone();
    let screens = on_main(&hub, |hub| {
        let (all, current) = (screens::all(), hub.screen());
        let view = |s: &Screen| json!({ "port": s.port, "name": s.label(&all), "current": current.as_ref() == Some(s) });
        all.iter().map(view).collect::<Vec<_>>()
    });
    Json(json!({ "pin": pin, "port": hub.port, "hosts": hosts(), "screens": screens.await.unwrap_or_default() }))
}

#[derive(Deserialize)]
struct QrQuery {
    host: String,
}

async fn host_qr(State(hub): Shared, Query(query): Query<QrQuery>) -> Response {
    let pin = hub.access.lock().unwrap().pin.clone();
    let url = format!("http://{}:{}/?pin={pin}", query.host, hub.port);
    match qrcode::QrCode::new(url) {
        Ok(code) => {
            let svg = code.render::<qrcode::render::svg::Color>().min_dimensions(240, 240).build();
            ([(header::CONTENT_TYPE, "image/svg+xml")], svg).into_response()
        }
        Err(error) => (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()).into_response(),
    }
}

#[derive(Deserialize)]
struct NewPin {
    pin: String,
}

async fn host_pin(State(hub): Shared, Json(new): Json<NewPin>) -> StatusCode {
    if new.pin.len() != 4 || !new.pin.bytes().all(|b| b.is_ascii_digit()) {
        return StatusCode::BAD_REQUEST;
    }
    *hub.access.lock().unwrap() = Access::with_pin(new.pin);
    hub.rev.send_modify(|n| *n += 1);
    StatusCode::NO_CONTENT
}

#[derive(Deserialize)]
struct NewScreen {
    port: String,
}

async fn host_screen(State(hub): Shared, Json(new): Json<NewScreen>) -> StatusCode {
    let found = on_main(&hub, move |hub| {
        let screen = screens::all().into_iter().find(|s| s.port == new.port);
        screen.map(|screen| hub.choose_screen(&screen)).is_some()
    });
    if found.await == Some(true) { StatusCode::NO_CONTENT } else { StatusCode::NOT_FOUND }
}

#[derive(Deserialize)]
struct NewSize {
    height: f64,
}

async fn host_size(State(hub): Shared, Json(new): Json<NewSize>) {
    on_main(&hub, move |hub| host::fit(&hub.app, new.height)).await;
}

async fn host_quit(State(hub): Shared) {
    hub.app.exit(0);
}

async fn host_close(State(hub): Shared) {
    host::close(&hub.app);
}

async fn host_open(State(hub): Shared) -> StatusCode {
    match hub.open_control() {
        Ok(()) => StatusCode::NO_CONTENT,
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR,
    }
}
