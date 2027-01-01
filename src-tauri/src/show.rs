//! Der Stand der Show und alle Befehle, die ihn ändern. Ohne Netzwerk und Fenster, damit gut testbar.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{collections::BTreeMap, time::Instant};

const PALETTE: [&str; 8] = ["#e6194b", "#ffe119", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#42d4f4", "#f032e6"];
const MIN_GROUPS: usize = 2;
const MAX_GROUPS: usize = 8;
const MAX_POINTS: i64 = 99_999;
const MAX_CLOCK_MS: i64 = 99 * 60_000 + 59_000;
const MIN_AREA: f64 = 5.0;
const MAX_LAYOUTS: usize = 100;

/// Flächen einer Vorlage nach Namen (`points`, `timer`, `group-1` bis `group-8`), je links, oben,
/// Breite und Höhe in Prozent des Bildschirms.
pub type Areas = BTreeMap<String, [f64; 4]>;

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Off,
    Small,
    Large,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Group {
    pub id: u32,
    pub name: String,
    pub color: String,
    pub points: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Texts {
    pub timer: String,
    pub end: String,
}

impl Default for Texts {
    fn default() -> Self {
        Self { timer: "Gleich geht's los!".into(), end: "Zeit ist um!".into() }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Clock {
    pub total: i64,
    pub left: i64,
    #[serde(skip)]
    since: Option<Instant>,
}

impl Default for Clock {
    fn default() -> Self {
        Self { total: 60_000, left: 60_000, since: None }
    }
}

impl Clock {
    pub fn left(&self, now: Instant) -> i64 {
        let gone = self.since.map_or(0, |s| now.saturating_duration_since(s).as_millis() as i64);
        (self.left - gone).max(0)
    }

    pub fn running(&self, now: Instant) -> bool {
        self.since.is_some() && self.left(now) > 0
    }

    /// Schreibt die verstrichene Zeit fest und läuft danach nur weiter, wenn `run` gesetzt ist.
    fn settle(&mut self, now: Instant, left: i64, run: bool) {
        self.left = left.clamp(0, MAX_CLOCK_MS);
        self.since = (run && self.left > 0).then_some(now);
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Show {
    pub visible: bool,
    pub points: Mode,
    pub timer: Mode,
    pub design: String,
    /// Gewählte Vorlage, gilt für alle Designs. Kennt ein Design sie nicht, zeigt es seine erste.
    pub template: String,
    /// Selbst gezogene Flächen je `design/vorlage`. Was fehlt, steht in der Vorlage.
    pub areas: BTreeMap<String, Areas>,
    pub size: f64,
    pub opaque: bool,
    pub gong: bool,
    pub texts: Texts,
    pub groups: Vec<Group>,
    pub clock: Clock,
    /// Zählt, wie oft zurückgesetzt wurde: die Anzeige zeigt das ohne Vergabe-Animation.
    pub silent: u32,
}

impl Default for Show {
    fn default() -> Self {
        let mut show = Self {
            visible: true,
            points: Mode::Small,
            timer: Mode::Off,
            design: "bauchbinde".into(),
            template: String::new(),
            areas: BTreeMap::new(),
            size: 1.0,
            opaque: true,
            gong: true,
            texts: Texts::default(),
            groups: Vec::new(),
            clock: Clock::default(),
            silent: 0,
        };
        (0..4).for_each(|_| show.add_group());
        show
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ClockOp {
    Start,
    Pause,
    Reset,
    Set,
    Add,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "cmd", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Command {
    Award { group: u32, amount: i64 },
    ResetPoints,
    Show { visible: Option<bool>, points: Option<Mode>, timer: Option<Mode> },
    Clock {
        op: ClockOp,
        #[serde(default)]
        ms: i64,
    },
    Setup {
        design: Option<String>,
        template: Option<String>,
        size: Option<f64>,
        opaque: Option<bool>,
        gong: Option<bool>,
        timer_text: Option<String>,
        end_text: Option<String>,
    },
    Group { id: u32, name: Option<String>, color: Option<String> },
    AddGroup,
    RemoveGroup { id: u32 },
    Area { layout: String, name: String, rect: [f64; 4] },
    ResetAreas { layout: String },
}

impl Show {
    pub fn apply(&mut self, command: Command, now: Instant) {
        match command {
            Command::Award { group, amount } => {
                let Some(g) = self.groups.iter_mut().find(|g| g.id == group) else { return };
                g.points = g.points.saturating_add(amount).clamp(-MAX_POINTS, MAX_POINTS);
            }
            Command::ResetPoints => {
                self.groups.iter_mut().for_each(|g| g.points = 0);
                self.silent = self.silent.wrapping_add(1);
            }
            Command::Show { visible, points, timer } => {
                // Groß ist immer nur eins, das andere macht klein weiter.
                if let Some(mode) = points {
                    self.points = mode;
                    if mode == Mode::Large && self.timer == Mode::Large {
                        self.timer = Mode::Small;
                    }
                }
                if let Some(mode) = timer {
                    self.timer = mode;
                    if mode == Mode::Large && self.points == Mode::Large {
                        self.points = Mode::Small;
                    }
                }
                // Ausgeblendet lässt sich alles in Ruhe vorbereiten, eingeblendet wird nur ausdrücklich.
                self.visible = visible.unwrap_or(self.visible);
            }
            Command::Clock { op, ms } => {
                // Ein gestarteter Timer soll zu sehen sein.
                if matches!(op, ClockOp::Start) {
                    self.visible = true;
                    if self.timer == Mode::Off {
                        self.timer = Mode::Small;
                    }
                }
                self.clock(op, ms, now);
            }
            Command::Setup { design, template, size, opaque, gong, timer_text, end_text } => {
                if let Some(key) = design.filter(|k| is_key(k)) {
                    self.design = key;
                }
                if let Some(key) = template.filter(|k| is_key(k)) {
                    self.template = key;
                }
                if let Some(size) = size.filter(|s| s.is_finite()) {
                    self.size = size.clamp(0.5, 1.6);
                }
                self.opaque = opaque.unwrap_or(self.opaque);
                self.gong = gong.unwrap_or(self.gong);
                if let Some(text) = timer_text {
                    self.texts.timer = short(&text, 60);
                }
                if let Some(text) = end_text {
                    self.texts.end = short(&text, 60);
                }
            }
            Command::Group { id, name, color } => {
                let Some(g) = self.groups.iter_mut().find(|g| g.id == id) else { return };
                if let Some(name) = name {
                    g.name = short(&name, 30);
                }
                if let Some(color) = color.filter(|c| is_color(c)) {
                    g.color = color.to_lowercase();
                }
            }
            Command::AddGroup => self.add_group(),
            Command::RemoveGroup { id } => {
                if self.groups.len() > MIN_GROUPS {
                    self.groups.retain(|g| g.id != id);
                }
            }
            Command::Area { layout, name, rect } => {
                let known = self.areas.contains_key(&layout) || self.areas.len() < MAX_LAYOUTS;
                if known && is_layout(&layout) && is_area(&name) && rect.iter().all(|v| v.is_finite()) {
                    self.areas.entry(layout).or_default().insert(name, inside(rect));
                }
            }
            Command::ResetAreas { layout } => {
                self.areas.remove(&layout);
            }
        }
    }

    fn clock(&mut self, op: ClockOp, ms: i64, now: Instant) {
        let clock = &mut self.clock;
        let (left, running) = (clock.left(now), clock.running(now));
        match op {
            ClockOp::Start if !running => clock.settle(now, if left == 0 { clock.total } else { left }, true),
            ClockOp::Start => {}
            ClockOp::Pause => clock.settle(now, left, false),
            ClockOp::Reset => clock.settle(now, clock.total, false),
            ClockOp::Set => {
                clock.total = ms.clamp(1_000, MAX_CLOCK_MS);
                clock.settle(now, clock.total, false);
            }
            ClockOp::Add => {
                clock.settle(now, left.saturating_add(ms), running);
                clock.total = clock.total.max(clock.left);
            }
        }
    }

    fn add_group(&mut self) {
        if self.groups.len() >= MAX_GROUPS {
            return;
        }
        let id = self.groups.iter().map(|g| g.id).max().unwrap_or(0) + 1;
        let color = PALETTE.iter().find(|c| self.groups.iter().all(|g| g.color != **c)).unwrap_or(&PALETTE[0]);
        let name = (1..).map(|n| format!("Gruppe {n}")).find(|n| self.groups.iter().all(|g| g.name != *n)).unwrap_or_default();
        self.groups.push(Group { id, name, color: color.to_string(), points: 0 });
    }

    /// Sicht für Anzeige und Steuerseite, mit ausgerechneter Uhr.
    pub fn view(&self, now: Instant) -> Value {
        let mut view = self.saved(now);
        view["clock"]["running"] = json!(self.clock.running(now));
        view
    }

    /// Stand zum Speichern: eine laufende Uhr wird mit ihrer Restzeit angehalten abgelegt.
    pub fn saved(&self, now: Instant) -> Value {
        let mut copy = self.clone();
        copy.clock.left = self.clock.left(now);
        serde_json::to_value(copy).expect("Show ist serialisierbar")
    }
}

pub fn is_key(key: &str) -> bool {
    !key.is_empty() && key.len() <= 40 && key.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn is_layout(layout: &str) -> bool {
    layout.split_once('/').is_some_and(|(design, template)| is_key(design) && is_key(template))
}

fn is_area(name: &str) -> bool {
    let group = name.strip_prefix("group-").and_then(|n| n.parse().ok());
    name == "points" || name == "timer" || group.is_some_and(|n| (1..=MAX_GROUPS).contains(&n))
}

/// Nicht zu klein und ganz auf dem Bildschirm.
fn inside([x, y, w, h]: [f64; 4]) -> [f64; 4] {
    let (w, h) = (w.clamp(MIN_AREA, 100.0), h.clamp(MIN_AREA, 100.0));
    [x.clamp(0.0, 100.0 - w), y.clamp(0.0, 100.0 - h), w, h]
}

fn is_color(color: &str) -> bool {
    color.len() == 7 && color.starts_with('#') && color[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

fn short(text: &str, max: usize) -> String {
    text.chars().filter(|c| !c.is_control()).take(max).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn run(show: &mut Show, now: Instant, json: &str) {
        show.apply(serde_json::from_str(json).unwrap(), now);
    }

    fn points(show: &Show) -> Vec<i64> {
        show.groups.iter().map(|g| g.points).collect()
    }

    #[test]
    fn punkte_vergeben() {
        let (mut s, t) = (Show::default(), Instant::now());
        run(&mut s, t, r#"{"cmd":"award","group":1,"amount":5}"#);
        run(&mut s, t, r#"{"cmd":"award","group":2,"amount":-3}"#);
        run(&mut s, t, r#"{"cmd":"award","group":99,"amount":7}"#);
        assert_eq!(points(&s), [5, -3, 0, 0]);
        run(&mut s, t, r#"{"cmd":"award","group":1,"amount":9223372036854775807}"#);
        assert_eq!(s.groups[0].points, MAX_POINTS);
        run(&mut s, t, r#"{"cmd":"resetPoints"}"#);
        assert_eq!((points(&s), s.silent), (vec![0, 0, 0, 0], 1));
    }

    #[test]
    fn uhr_laeuft_pausiert_und_endet() {
        let (mut s, t) = (Show::default(), Instant::now());
        let at = |sec| t + Duration::from_secs(sec);
        run(&mut s, t, r#"{"cmd":"clock","op":"set","ms":30000}"#);
        run(&mut s, t, r#"{"cmd":"clock","op":"start"}"#);
        assert_eq!(s.clock.left(at(10)), 20_000);
        run(&mut s, at(10), r#"{"cmd":"clock","op":"add","ms":10000}"#);
        assert!(s.clock.running(at(10)));
        run(&mut s, at(15), r#"{"cmd":"clock","op":"pause"}"#);
        assert_eq!(s.clock.left(at(60)), 25_000);
        run(&mut s, at(60), r#"{"cmd":"clock","op":"start"}"#);
        assert_eq!(s.clock.left(at(100)), 0);
        assert!(!s.clock.running(at(100)));
        run(&mut s, at(100), r#"{"cmd":"clock","op":"start"}"#);
        assert_eq!(s.clock.left(at(100)), 30_000);
        run(&mut s, at(110), r#"{"cmd":"clock","op":"add","ms":-60000}"#);
        assert_eq!((s.clock.left(at(110)), s.clock.running(at(110))), (0, false));
    }

    #[test]
    fn nur_eine_grosse_ansicht() {
        let (mut s, t) = (Show::default(), Instant::now());
        run(&mut s, t, r#"{"cmd":"show","visible":false}"#);
        run(&mut s, t, r#"{"cmd":"show","points":"large"}"#);
        assert_eq!((s.visible, s.points), (false, Mode::Large));
        run(&mut s, t, r#"{"cmd":"show","timer":"large"}"#);
        assert_eq!((s.points, s.timer), (Mode::Small, Mode::Large));
        run(&mut s, t, r#"{"cmd":"show","points":"large"}"#);
        assert_eq!((s.points, s.timer), (Mode::Large, Mode::Small));
    }

    #[test]
    fn start_blendet_den_timer_ein() {
        let (mut s, t) = (Show::default(), Instant::now());
        run(&mut s, t, r#"{"cmd":"show","visible":false}"#);
        run(&mut s, t, r#"{"cmd":"clock","op":"set","ms":30000}"#);
        assert_eq!((s.visible, s.timer), (false, Mode::Off));
        run(&mut s, t, r#"{"cmd":"clock","op":"start"}"#);
        assert_eq!((s.visible, s.timer, s.points), (true, Mode::Small, Mode::Small));
        run(&mut s, t, r#"{"cmd":"clock","op":"pause"}"#);
        run(&mut s, t, r#"{"cmd":"show","timer":"large"}"#);
        run(&mut s, t, r#"{"cmd":"clock","op":"start"}"#);
        assert_eq!(s.timer, Mode::Large);
    }

    #[test]
    fn zwei_bis_acht_gruppen() {
        let (mut s, t) = (Show::default(), Instant::now());
        (0..10).for_each(|_| run(&mut s, t, r#"{"cmd":"addGroup"}"#));
        assert_eq!(s.groups.len(), 8);
        let colors: std::collections::HashSet<_> = s.groups.iter().map(|g| &g.color).collect();
        assert_eq!(colors.len(), 8);
        (1..=8).for_each(|id| run(&mut s, t, &format!(r#"{{"cmd":"removeGroup","id":{id}}}"#)));
        assert_eq!(s.groups.len(), 2);
    }

    #[test]
    fn eingaben_werden_geprueft() {
        let (mut s, t) = (Show::default(), Instant::now());
        run(&mut s, t, r#"{"cmd":"setup","design":"../boese","size":99,"timerText":"Los\u0000!"}"#);
        run(&mut s, t, r#"{"cmd":"group","id":1,"color":"red;}","name":"Löwen"}"#);
        assert_eq!((s.design.as_str(), s.size, s.texts.timer.as_str()), ("bauchbinde", 1.6, "Los!"));
        run(&mut s, t, r#"{"cmd":"setup","template":"links"}"#);
        run(&mut s, t, r#"{"cmd":"setup","design":"feuerwerk","template":"../boese"}"#);
        assert_eq!((s.design.as_str(), s.template.as_str()), ("feuerwerk", "links"));
        assert_eq!((s.groups[0].color.as_str(), s.groups[0].name.as_str()), ("#e6194b", "Löwen"));
    }

    #[test]
    fn flaechen_je_vorlage() {
        let (mut s, t) = (Show::default(), Instant::now());
        run(&mut s, t, r#"{"cmd":"area","layout":"frei/unten","name":"points","rect":[95,-4,20,1]}"#);
        run(&mut s, t, r#"{"cmd":"area","layout":"frei/einzeln","name":"group-8","rect":[1,2,30,40]}"#);
        for bad in [
            r#"{"cmd":"area","layout":"frei","name":"points","rect":[0,0,50,50]}"#,
            r#"{"cmd":"area","layout":"../x/y","name":"points","rect":[0,0,50,50]}"#,
            r#"{"cmd":"area","layout":"frei/unten","name":"group-9","rect":[0,0,50,50]}"#,
            r#"{"cmd":"area","layout":"frei/unten","name":"titel","rect":[0,0,50,50]}"#,
        ] {
            run(&mut s, t, bad);
        }
        assert_eq!(s.areas["frei/unten"], Areas::from([("points".into(), [80.0, 0.0, 20.0, 5.0])]));
        let back: Show = serde_json::from_value(s.saved(t)).unwrap();
        assert_eq!(back.areas, s.areas);
        run(&mut s, t, r#"{"cmd":"resetAreas","layout":"frei/unten"}"#);
        assert_eq!(s.areas.keys().collect::<Vec<_>>(), ["frei/einzeln"]);
    }

    #[test]
    fn stand_uebersteht_neustart() {
        let (mut s, t) = (Show::default(), Instant::now());
        run(&mut s, t, r#"{"cmd":"award","group":1,"amount":5}"#);
        run(&mut s, t, r#"{"cmd":"clock","op":"start"}"#);
        let later = t + Duration::from_secs(20);
        let back: Show = serde_json::from_value(s.saved(later)).unwrap();
        assert_eq!(back.groups[0].points, 5);
        assert_eq!((back.clock.left(later), back.clock.running(later)), (40_000, false));
        // Ältere oder unvollständige Datei: fehlende Felder bekommen Standardwerte.
        let old: Show = serde_json::from_str(r#"{"size":0.8}"#).unwrap();
        assert_eq!((old.size, old.groups.len()), (0.8, 4));
    }
}
