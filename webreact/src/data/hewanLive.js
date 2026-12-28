import { readStoredSession } from "../app/auth.js";
import { BASE_URL, client } from "./http/client.js";

export function hewanSocketUrl(base = BASE_URL, origin = location.origin) {
  const url = new URL(base, origin);
  if (!["https:", "http:"].includes(url.protocol)) throw new Error("课堂服务地址无效");
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.username = "";
  url.password = "";
  url.pathname = url.pathname.replace(/\/+$/, "") + "/hewan/live";
  url.search = "";
  url.hash = "";
  return url.href;
}

// Authenticate in the first frame. Neither the lab iframe nor a URL receives a token.
export function connectHewan({ uid, onState, onStatus }, browser = window) {
  let socket, retry, heartbeat, lastReply, failures = 0;
  let stopped = false, verified = false, refreshing = false;
  const ownsSession = () => {
    const session = readStoredSession(browser.localStorage);
    return uid && (session?.uid || session?.id) === uid;
  };

  function send(command) {
    if (stopped || !verified || socket?.readyState !== 1 || !ownsSession()) return false;
    socket.send(JSON.stringify(command));
    return true;
  }

  function stop(reason) {
    if (stopped) return;
    stopped = true;
    browser.clearTimeout(retry);
    browser.clearInterval(heartbeat);
    browser.removeEventListener("storage", checkSession);
    browser.removeEventListener("pagehide", pause);
    browser.removeEventListener("pageshow", resume);
    if (socket?.readyState === 1 && verified) socket.send(JSON.stringify({ type: "exit" }));
    socket?.close();
    if (reason) onStatus(reason);
  }

  function checkSession() {
    if (!ownsSession()) stop("signed-out");
  }

  // Page reloads and back/forward cache restores can reclaim the same seat.
  function pause() {
    browser.clearTimeout(retry);
    browser.clearInterval(heartbeat);
    verified = false;
    const old = socket;
    socket = null;
    old?.close();
  }

  function resume(event) {
    if (event.persisted && !stopped && !socket) open();
  }

  function schedule() {
    if (stopped) return;
    onStatus("retrying");
    retry = browser.setTimeout(open, Math.min(1000 * 2 ** failures++, 10000));
  }

  function open() {
    if (stopped) return;
    if (!ownsSession()) return stop("signed-out");
    let current;
    try {
      current = socket = new browser.WebSocket(hewanSocketUrl(BASE_URL, browser.location.origin));
    } catch {
      return stop("unavailable");
    }
    const active = () => !stopped && current === socket;
    lastReply = Date.now();
    heartbeat = browser.setInterval(() => {
      if (!active()) return;
      if (Date.now() - lastReply > 30000) current.close();
      else send({ type: "ping" });
    }, 12000);
    current.onopen = () => {
      if (!active()) return;
      if (!ownsSession()) return stop("signed-out");
      current.send(JSON.stringify({
        type: "auth", access_token: browser.localStorage.getItem("campus_access_token"),
      }));
    };
    current.onmessage = (event) => {
      if (!active()) return;
      let state;
      try { state = JSON.parse(event.data); } catch { return; }
      if (state?.type !== "state") return;
      if (!ownsSession() || state.me?.uid !== uid) return stop("signed-out");
      lastReply = Date.now();
      failures = 0;
      refreshing = false;
      verified = true;
      onStatus("online");
      onState(state);
    };
    current.onclose = async ({ code }) => {
      if (!active()) return;
      browser.clearInterval(heartbeat);
      verified = false;
      if (code === 4009) return stop("elsewhere");
      if (code === 4403) return stop("signed-out");
      if (code === 4401) {
        if (refreshing || !ownsSession()) return stop("signed-out");
        refreshing = true;
        onStatus("retrying");
        // The shared HTTP client handles single-flight refresh and account changes.
        try {
          await client.get("/auth/me");
        } catch {
          if (!active()) return;
          if (!ownsSession()) return stop("signed-out");
          refreshing = false;
        }
      }
      if (active()) schedule();
    };
  }

  browser.addEventListener("storage", checkSession);
  browser.addEventListener("pagehide", pause);
  browser.addEventListener("pageshow", resume);
  open();
  return { send, close: () => stop() };
}
