// Live-Verbindung zum Programm: liefert bei jeder Änderung den ganzen Stand.

/** Restzeit in Millisekunden, zwischen zwei Nachrichten selbst weitergerechnet. */
export const leftMs = clock => clock.running ? Math.max(0, clock.left - (performance.now() - clock.at)) : clock.left;

export function connect(onState, onLink = () => {}) {
  let ws, answered, retry, run;

  function open() {
    clearTimeout(retry);
    if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); }
    answered = true;
    ws = new WebSocket(`ws://${location.host}/live`);
    ws.onmessage = ({ data }) => {
      answered = true;
      if (data === "pong") return;
      const state = JSON.parse(data);
      // Programm neu gestartet, vielleicht in neuer Version: die Seite neu laden.
      if (run && run !== state.run) { location.reload(); return; }
      run = state.run;
      state.clock.at = performance.now();
      onLink(true);
      onState(state);
    };
    ws.onclose = lost;
  }

  function lost() {
    onLink(false);
    clearTimeout(retry);
    retry = setTimeout(async () => {
      // PIN geändert: die Seite neu laden führt zur Anmeldung.
      const reply = await fetch("/api/designs").catch(() => null);
      if (reply?.status === 401) location.reload(); else open();
    }, 1000);
  }

  // Abgerissene WLAN-Verbindungen melden sich nicht von selbst.
  setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (!answered) { onLink(false); open(); return; }
    answered = false;
    ws.send("ping");
  }, 3000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) open(); });

  open();
  return command => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(command)); };
}
