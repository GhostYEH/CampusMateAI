import { useCallback, useEffect, useRef, useState } from "react";
import { connectHewan } from "../../data/hewanLive.js";
import { readLesson } from "./lesson.js";

function useLabLesson(frameRef, src) {
  const [lab, setLab] = useState({ status: "connecting", lesson: null });
  useEffect(() => {
    if (!src) return undefined;
    const frame = frameRef.current;
    const origin = new URL(src, location.href).origin;
    let last = Date.now(), key = "";
    function publish(status, lesson = null) {
      const fingerprint = JSON.stringify([status, lesson]);
      if (fingerprint === key) return;
      key = fingerprint;
      setLab({ status, lesson });
    }
    function subscribe() {
      frame.contentWindow?.postMessage({ type: "hewan:connect", live: true }, origin);
    }
    function loaded() {
      last = Date.now();
      publish("connecting");
      subscribe();
    }
    function receive(event) {
      const next = readLesson(event, frame.contentWindow, origin);
      if (next === undefined) return;
      last = Date.now();
      publish("ready", next);
    }
    window.addEventListener("message", receive);
    frame.addEventListener("load", loaded);
    subscribe();
    const interval = setInterval(() => {
      const silence = Date.now() - last;
      if (silence > 8500) publish("offline");
      if (silence > 5500) subscribe();
    }, 3000);
    return () => {
      window.removeEventListener("message", receive);
      frame.removeEventListener("load", loaded);
      clearInterval(interval);
    };
  }, [frameRef, src]);
  return src ? lab : { status: "unconfigured", lesson: null };
}

export function useLiveClass(uid, frameRef, src) {
  const { status: labStatus, lesson: localLesson } = useLabLesson(frameRef, src);
  const connection = useRef(null);
  const [version, setVersion] = useState(0);
  const [status, setStatus] = useState("connecting");
  const [snapshot, setSnapshot] = useState(null);
  const [notice, notify] = useState("");
  const online = status === "online";
  const room = snapshot?.room;
  const host = room?.host_uid === uid;
  const shared = room?.members.length > 1;
  const guest = shared && !host;
  const roomId = room?.id;

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => notify(""), 4500);
    return () => clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    setStatus("connecting");
    const channel = connectHewan({
      uid,
      onStatus: (next) => {
        setStatus(next);
        if (next === "signed-out" || next === "elsewhere") setSnapshot(null);
      },
      onState: (state) => {
        setSnapshot(state);
        if (state.notices.length) notify(state.notices.at(-1).message);
      },
    });
    connection.current = channel;
    return () => {
      connection.current = null;
      channel.close();
    };
  }, [uid, version]);

  const send = useCallback((command) => {
    if (connection.current?.send(command)) return true;
    notify("联机尚未恢复，请稍后重试");
    return false;
  }, []);

  // Keep personal experiments on this device. Only an approved group receives
  // the host's current public panel. No path sends a participant's input to MQTT.
  useEffect(() => {
    if (!online || !shared || !host || labStatus === "connecting") return;
    send({ type: "lesson", room_id: roomId, lesson: localLesson });
  }, [online, shared, host, roomId, localLesson, labStatus, send]);

  return {
    state: snapshot, status, online, guest, host, shared, room, notice, notify, send,
    localLesson, labStatus,
    act: (type, data = {}) => send(
      ['apply', 'withdraw', 'decide'].includes(type)
        ? { type, ...data }
        : { type, room_id: roomId, ...data },
    ),
    reconnect: () => setVersion((value) => value + 1),
  };
}
