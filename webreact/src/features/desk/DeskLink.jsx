import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { readDeskEvent } from "./desk.mjs";

// Keep the MQTT client and USB permission in the existing local classroom service.
// A revision identifies an actionable menu, not a timer tick or a cursor position.
export default function DeskLink({ src, revision, enabled, cursor, leds, onInput, onStatus, pin }) {
  const [id] = useState(() => crypto.randomUUID());
  const [height, setHeight] = useState(48);
  const [timeout, setTimeoutState] = useState(false);
  const iframe = useRef(null);
  const latest = useRef(null);
  const callbacks = useRef(null);
  const origin = new URL(src).origin;

  useLayoutEffect(() => {
    callbacks.current = { onInput, onStatus };
  });
  useLayoutEffect(() => {
    const prior = latest.current;
    const rev = prior ? prior.frame.rev + Number(prior.revision !== revision || prior.frame.enabled !== enabled) : 1;
    const frame = { type: "hewan:desk-frame", id, rev, enabled, cursor: cursor % 16, leds };
    latest.current = { frame, revision };
    iframe.current.contentWindow?.postMessage(frame, origin);
  }, [cursor, enabled, id, leds, origin, revision]);

  useEffect(() => {
    const target = iframe.current.contentWindow;
    let after = 0, last = performance.now(), consumed = 0;
    function receive(event) {
      if (event.origin !== origin || event.source !== target) return;
      const { frame } = latest.current;
      const message = readDeskEvent(event.data, frame, after);
      if (!message) return;
      after = message.seq;
      last = performance.now();
      setTimeoutState(false);
      setHeight(Math.max(40, Math.min(180, message.height + 3)));
      callbacks.current.onStatus(message);
      if (!message.key || document.hidden || consumed === frame.rev) return;
      if (message.key === "P") consumed = frame.rev;
      callbacks.current.onInput(message.key, message.device);
    }
    function ping() {
      if (performance.now() - last > 3600) {
        setTimeoutState(true);
        callbacks.current.onStatus(null);
      }
      target.postMessage(latest.current.frame, origin);
    }
    pin.current = key => target.postMessage({ type: "hewan:desk-pin", id, rev: latest.current.frame.rev, key }, origin);
    window.addEventListener("message", receive);
    const timer = setInterval(ping, 850);
    ping();
    return () => {
      window.removeEventListener("message", receive);
      clearInterval(timer);
      pin.current = null;
    };
  }, [id, origin, pin]);

  return <>
    <iframe title="学习旋钮连接" ref={iframe} allow="serial" referrerPolicy="no-referrer"
      src={src} style={{ height }} hidden={timeout}
      onLoad={() => iframe.current?.contentWindow?.postMessage(latest.current?.frame, origin)} />
    {timeout && <small role="status">没有收到本机设备服务的应答。可切回网页模拟，或启动固件服务后重试。</small>}
  </>;
}
