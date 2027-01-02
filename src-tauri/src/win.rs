//! Was nur Windows braucht. Alles hier auf dem Hauptthread aufrufen.

use std::{
    iter,
    ptr::null_mut,
    sync::atomic::{AtomicPtr, Ordering::Relaxed},
};
use windows_sys::{
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        Graphics::Dwm::{DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmSetWindowAttribute},
        UI::{
            Accessibility::{HWINEVENTHOOK, SetWinEventHook},
            Shell::{DefSubclassProc, SetWindowSubclass},
            WindowsAndMessaging::*,
        },
    },
    w,
};

/// Sonst hält Windows das Overlay auf dem Hauptbildschirm für ein Vollbildprogramm und schaltet
/// dauerhaft "Nicht stören" ein. Muss vor dem Anzeigen passieren.
pub fn not_fullscreen(window: HWND) {
    // SAFETY: das Fenster gehört uns, der Name ist ein fester, nullterminierter Text.
    unsafe { SetPropW(window, w!("NonRudeHWND"), 1 as _) };
}

/// Lässt ein Fenster aus Alt+Tab verschwinden. Tauri setzt die Stile bei jedem Ein- und Ausblenden neu,
/// deshalb wird jede Änderung daran abgefangen.
pub fn not_in_alt_tab(window: HWND) {
    unsafe extern "system" fn watch(
        window: HWND,
        message: u32,
        what: WPARAM,
        new: LPARAM,
        _: usize,
        _: usize,
    ) -> LRESULT {
        // SAFETY: bei dieser Nachricht zeigt new auf die Stile, und ändern ist ausdrücklich erlaubt.
        unsafe {
            if message == WM_STYLECHANGING && what as i32 == GWL_EXSTYLE {
                let style = &mut (*(new as *mut STYLESTRUCT)).styleNew;
                *style = *style & !WS_EX_APPWINDOW | WS_EX_TOOLWINDOW;
            }
            DefSubclassProc(window, message, what, new)
        }
    }
    // SAFETY: das Fenster gehört uns und diesem Thread.
    unsafe {
        SetWindowSubclass(window, Some(watch), 1, 0);
        SetWindowLongW(window, GWL_EXSTYLE, GetWindowLongW(window, GWL_EXSTYLE));
    }
}

/// Rundet die Ecken wie bei normalen Fenstern. Ohne Eintrag in Alt+Tab wären sie nur halb so rund.
pub fn round(window: HWND) {
    let how = DWMWCP_ROUND;
    // SAFETY: Zeiger und Größe gehören zu how.
    unsafe {
        DwmSetWindowAttribute(
            window,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            (&raw const how).cast(),
            size_of_val(&how) as u32,
        )
    };
}

static OVERLAY: AtomicPtr<std::ffi::c_void> = AtomicPtr::new(null_mut());

/// Hält die Anzeige über der Taskleiste. Auch die liegt immer im Vordergrund, und ein Klick darauf holt sie nach ganz oben.
pub fn stay_above_taskbar(window: HWND) {
    OVERLAY.store(window, Relaxed);
    // Eigene Änderungen zählen nicht, sonst könnte above_taskbar sich selbst immer wieder auslösen.
    let how = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS;
    // SAFETY: reordered lebt so lange wie das Programm.
    unsafe { SetWinEventHook(EVENT_OBJECT_REORDER, EVENT_OBJECT_REORDER, null_mut(), Some(reordered), 0, 0, how) };
}

/// Windows meldet, dass sich die Reihenfolge der Fenster geändert hat.
unsafe extern "system" fn reordered(_: HWINEVENTHOOK, _: u32, parent: HWND, _: i32, _: i32, _: u32, _: u32) {
    const LATER: usize = 0x6750;
    unsafe extern "system" fn later(window: HWND, _: u32, _: usize, _: u32) {
        // SAFETY: der Zeitgeber gehört zu diesem Fenster.
        unsafe { KillTimer(window, LATER) };
        above_taskbar(window);
    }
    // SAFETY: ohne Voraussetzungen. Der Desktop ist das Elternfenster aller Programmfenster.
    if parent == unsafe { GetDesktopWindow() } {
        let window = OVERLAY.load(Relaxed);
        above_taskbar(window);
        // Nach dem Startmenü fällt die Taskleiste aus einer höheren Ebene zurück, und zwar kurz nach der letzten Meldung.
        // SAFETY: das Fenster gehört uns und diesem Thread.
        unsafe { SetTimer(window, LATER, 50, Some(later)) };
    }
}

/// Legt das Fenster direkt über die oberste Taskleiste. Was noch weiter oben liegt, bleibt dort, etwa Menüs und das Feld mit der PIN.
fn above_taskbar(window: HWND) {
    // SAFETY: GetWindow verträgt auch Fenster, die es nicht mehr gibt.
    let next = |w: HWND| Some(unsafe { GetWindow(w, GW_HWNDPREV) }).filter(|w| !w.is_null());
    // Begrenzt, weil sich die Reihenfolge währenddessen ändern und im Kreis führen kann.
    let Some(bar) = iter::successors(next(window), |w| next(*w)).take(1000).filter(|w| is_taskbar(*w)).last() else {
        return;
    };
    // SAFETY: das Fenster gehört uns.
    unsafe {
        SetWindowPos(window, next(bar).unwrap_or(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)
    };
}

/// Jeder weitere Bildschirm hat seine eigene Taskleiste.
fn is_taskbar(window: HWND) -> bool {
    let mut name = [0u16; 64];
    // SAFETY: die Länge passt zum Puffer.
    let length = unsafe { GetClassNameW(window, name.as_mut_ptr(), name.len() as i32) };
    matches!(String::from_utf16_lossy(&name[..length as usize]).as_str(), "Shell_TrayWnd" | "Shell_SecondaryTrayWnd")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        mem::zeroed,
        time::{Duration, Instant},
    };

    /// Ein Fenster ganz oben im Stapel, das nie zu sehen ist.
    fn window(class: windows_sys::core::PCWSTR) -> HWND {
        let window = unsafe {
            CreateWindowExW(
                WS_EX_TOPMOST,
                class,
                w!(""),
                WS_POPUP,
                0,
                0,
                0,
                0,
                null_mut(),
                null_mut(),
                null_mut(),
                null_mut(),
            )
        };
        assert!(!window.is_null());
        unsafe { SetWindowPos(window, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE) };
        window
    }
    fn is_above(upper: HWND, lower: HWND) -> bool {
        iter::successors(Some(lower), |w| Some(unsafe { GetWindow(*w, GW_HWNDPREV) }).filter(|w| !w.is_null()))
            .any(|w| w == upper)
    }

    #[test]
    fn anzeige_bleibt_ueber_der_taskleiste_und_unter_menues() {
        unsafe {
            let bar = w!("Shell_SecondaryTrayWnd");
            RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(DefWindowProcW), lpszClassName: bar, ..zeroed() });
            let [overlay, bar, menu] = [w!("STATIC"), bar, w!("STATIC")].map(window);
            assert!(is_above(bar, overlay));
            above_taskbar(overlay);
            assert!(is_above(overlay, bar) && is_above(menu, overlay));

            // Die Taskleiste kommt erst kurz nach der Meldung nach oben, wie nach dem Startmenü.
            OVERLAY.store(overlay, Relaxed);
            reordered(null_mut(), EVENT_OBJECT_REORDER, GetDesktopWindow(), 0, 0, 0, 0);
            SetWindowPos(bar, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            assert!(is_above(bar, overlay));
            let (start, mut message) = (Instant::now(), zeroed());
            while !is_above(overlay, bar) && start.elapsed() < Duration::from_secs(5) {
                GetMessageW(&mut message, null_mut(), 0, 0);
                DispatchMessageW(&message);
            }
            assert!(is_above(overlay, bar));
            for window in [overlay, bar, menu] {
                DestroyWindow(window);
            }
        }
    }

    #[test]
    fn fenster_bleibt_aus_alt_tab_auch_wenn_tauri_die_stile_neu_setzt() {
        let window = window(w!("STATIC"));
        let hidden = || unsafe { GetWindowLongW(window, GWL_EXSTYLE) as u32 } & (WS_EX_APPWINDOW | WS_EX_TOOLWINDOW) == WS_EX_TOOLWINDOW;
        not_in_alt_tab(window);
        assert!(hidden());
        unsafe { SetWindowLongW(window, GWL_EXSTYLE, WS_EX_APPWINDOW as i32) };
        assert!(hidden());
        unsafe { DestroyWindow(window) };
    }
}
