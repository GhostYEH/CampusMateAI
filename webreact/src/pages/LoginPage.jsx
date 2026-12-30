import { useEffect, useRef, useState } from "react";
import { classroomDestination } from "../features/hewan/entry.js";
import { useNavigate, useLocation } from "react-router-dom";
import { qrCreate, qrExchange, qrStatus } from "../data/api.js";
import { qrStatusState } from "../data/alignment.js";
import { useApp } from "../app/AppContext.jsx";
import { Icon } from "../components/Icon.jsx";
import GlassSurface from "../components/GlassSurface.jsx";
import LiquidChrome from "../components/LiquidChrome.jsx";
import TiltedCard from "../components/TiltedCard.jsx";

import { useCampusClock } from "../features/campus/campusClock.js";
import RippleDistortion from "../components/RippleDistortion.jsx";
import HeyuPortrait from "../components/campus/HeyuPortrait.jsx";
import { useGuideEnabled } from "../components/campus/useGuideEnabled.js";
import "../styles/login.css";

function GateGuide({ reduced, exploring, phase, mode }) {
  const show = useGuideEnabled();
  const animation = useRef({ activity: "greet", phase });
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer;
    function sync() {
      clearTimeout(timer);
      if (motion.matches || reduced || !show) setAwake(false);
      // Give the form priority. Only start the live guide when the visitor
      // lingers over the campus map, or taps it on a touch screen.
      else if (exploring && !navigator.connection?.saveData) timer = setTimeout(() => setAwake(true), 280);
    }
    sync();
    motion.addEventListener("change", sync);
    return () => {
      clearTimeout(timer);
      motion.removeEventListener("change", sync);
    };
  }, [reduced, exploring, show]);
  useEffect(() => {
    animation.current = { activity: exploring ? "greet" : "idle", phase,
      cue: mode === "qr" ? { motion: "Inspect" } : undefined };
  }, [exploring, mode, phase]);
  if (!show) return null;
  return <HeyuPortrait className="login-guide" state={animation} reducedMotion={!awake || reduced} />;
}

function AcademyGate({ reduced, mode }) {
  const [exploring, setExploring] = useState(false);
  const { phaseId } = useCampusClock();
  const map = `/assets/campus/map/${phaseId}.webp`;
  return <section className="login-story" aria-label="河湾学苑">
    <div className="login-brand">
      <span className="brand-mark"><Icon name="PhGraduationCap" size={24} weight="fill" /></span>
      <span><strong>CampusMate AI</strong><small>校园学习伙伴</small></span>
    </div>
    <div className="login-atlas" aria-hidden="true"
      onPointerEnter={() => setExploring(true)}
      onPointerLeave={event => { if (event.pointerType !== "touch") setExploring(false); }}>
      <div className="login-compass" />
      <div className="login-map" style={{ backgroundImage: `url("${map}")` }}>
        {!reduced && <RippleDistortion className="login-ripple" src={map} brushSize={90}
          strength={0.06} swirl={0.4} rings={3} grayscale={false} trigger="both"
          clickStrength={1.2} tint="#e2e183" tintAmount={0.04} glint={0.18} quality="low" />}
        <span className="login-beacon" />
      </div>
      <GateGuide reduced={reduced} exploring={exploring} phase={phaseId} mode={mode} />
    </div>
    <div className="login-copy">
      <h1>河湾学苑</h1>
      <p>从教学楼到玻璃花房，今天想先去哪儿？</p>
    </div>
  </section>;
}

export default function LoginPage() {
  const { session, login, applyQrLoginResult, tryTrustedLogin, reduceMotion } = useApp();
  const navigate = useNavigate();
  const destination = classroomDestination(useLocation().state?.from?.pathname);
  const [mode, setMode] = useState("account");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const [qr, setQr] = useState({ state: "idle", image: "", session: null, error: "" });
  const pollRef = useRef();
  const qrEpoch = useRef(0);

  function stopQrPolling() {
    qrEpoch.current += 1;
    clearTimeout(pollRef.current);
    pollRef.current = undefined;
  }

  useEffect(() => {
    let active = true;
    if (session) {
      navigate(destination, { replace: true });
      return undefined;
    }
    tryTrustedLogin().then((ok) => {
      if (active && ok) navigate(destination, { replace: true });
      if (active) setChecking(false);
    });
    return () => {
      active = false;
      stopQrPolling();
    };
  }, [session, navigate, tryTrustedLogin, destination]);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username.trim(), password);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err.message || "登录失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  async function generateQr() {
    stopQrPolling();
    const mine = qrEpoch.current;
    setQr({ state: "generating", image: "", session: null, error: "" });
    try {
      const [data, { default: QRCode }] = await Promise.all([qrCreate(), import("qrcode")]);
      if (mine !== qrEpoch.current) return;
      const image = await QRCode.toDataURL(data.qr_payload, {
        width: 220,
        margin: 1,
        color: { dark: "#17232d", light: "#fff" },
      });
      if (mine !== qrEpoch.current) return;
      const sessionData = { session_id: data.session_id, browser_token: data.browser_token };
      setQr({ state: "pending", image, session: sessionData, error: "" });
      const poll = async () => {
        if (mine !== qrEpoch.current) return;
        try {
          const status = await qrStatus(sessionData.session_id, sessionData.browser_token);
          if (mine !== qrEpoch.current) return;
          const next = qrStatusState(status.status);
          if (next.state === "confirmed") {
            setQr((current) => ({ ...current, state: "confirmed" }));
            try {
              const tokenPair = await qrExchange(sessionData.session_id, sessionData.browser_token);
              if (mine !== qrEpoch.current) return;
              applyQrLoginResult(tokenPair);
              navigate(destination, { replace: true });
            } catch (exchangeError) {
              if (mine !== qrEpoch.current) return;
              setQr((current) => ({ ...current, state: "error", error: exchangeError?.response?.data?.detail || exchangeError?.message || "二维码登录失败，请重新生成" }));
            }
            return;
          }
          if (next.state !== "pending") {
            setQr((current) => ({ ...current, ...next }));
            if (["expired", "cancelled", "error"].includes(next.state)) return;
          }
        } catch {
          // Keep polling through transient status errors.
        }
        if (mine === qrEpoch.current) pollRef.current = setTimeout(poll, 1000);
      };
      pollRef.current = setTimeout(poll, 1000);
    } catch (err) {
      if (mine !== qrEpoch.current) return;
      setQr({ state: "error", image: "", session: null, error: err.message || "生成二维码失败" });
    }
  }

  if (checking) {
    return <main className="login-page login-checking"><div className="login-panel"><span className="loading-orb" /><p>正在检查登录状态…</p></div></main>;
  }

  return (
    <main className="login-page" data-motion={reduceMotion ? "reduced" : "full"} data-entry={mode}>
      <AcademyGate reduced={reduceMotion} mode={mode} />

      <TiltedCard className="login-panel-tilted" containerHeight="auto" containerWidth="calc(100% - 64px)" imageHeight="auto" imageWidth="100%" rotateAmplitude={20} scaleOnHover={1.2} showMobileWarning={false} showTooltip={false}>
        <section className="login-panel">
          {!reduceMotion && <LiquidChrome className="login-panel-liquid" baseColor={[0.1, 0.1, 0.1]} speed={1} amplitude={0.6} interactive={true} aria-hidden="true" />}
          <div className="login-panel-content">
            <div className="login-panel-head">
              <span className="eyebrow"><Icon name="PhGraduationCap" size={17} /> 学苑通行证</span>
              <h2>登录 CampusMate</h2>
              <p>进入校园，查看课程、消息与待办。</p>
            </div>
            <GlassSurface className="login-mode-glass" width="100%" height={48} borderRadius={12} brightness={70} opacity={0.84} blur={8} displace={15} backgroundOpacity={0.16} saturation={1.25} distortionScale={-150} redOffset={5} greenOffset={15} blueOffset={25} mixBlendMode="screen">
              <div className="login-mode-switch">
                <button type="button" aria-pressed={mode === "account"} className={mode === "account" ? "active" : ""} onClick={() => { stopQrPolling(); setQr({ state: "idle", image: "", session: null, error: "" }); setMode("account"); }}><Icon name="PhUser" />账号登录</button>
                <button type="button" aria-pressed={mode === "qr"} className={mode === "qr" ? "active" : ""} onClick={() => { setMode("qr"); if (qr.state === "idle") generateQr(); }}><Icon name="PhQrCode" />扫码登录</button>
              </div>
            </GlassSurface>
            {mode === "account" ? (
              <form onSubmit={submit} className="login-form">
                <label>学号或用户名<GlassSurface className="login-input-glass" width="100%" height={44} borderRadius={10} brightness={82} opacity={0.88} blur={7} displace={10} backgroundOpacity={0.2} saturation={1.2} distortionScale={-105} redOffset={3} greenOffset={10} blueOffset={17} mixBlendMode="screen"><div className="input-wrap"><Icon name="PhUser" /><input required value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="请输入学号或用户名" /></div></GlassSurface></label>
                <label>密码<GlassSurface className="login-input-glass" width="100%" height={44} borderRadius={10} brightness={82} opacity={0.88} blur={7} displace={10} backgroundOpacity={0.2} saturation={1.2} distortionScale={-105} redOffset={3} greenOffset={10} blueOffset={17} mixBlendMode="screen"><div className="input-wrap"><Icon name="PhLock" /><input required value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="请输入密码" /><button type="button" className="icon-button" aria-label={showPassword ? "隐藏密码" : "显示密码"} onClick={() => setShowPassword((value) => !value)}><Icon name={showPassword ? "PhEyeSlash" : "PhEye"} /></button></div></GlassSurface></label>
                {error && <div className="alert-error" role="alert"><Icon name="PhWarningCircle" />{error}</div>}
                <GlassSurface className="login-button-glass" width="100%" height={46} borderRadius={11} brightness={62} opacity={0.9} blur={7} displace={12} backgroundOpacity={0.12} saturation={1.2} distortionScale={-120} redOffset={4} greenOffset={12} blueOffset={20} mixBlendMode="screen"><button className="button button-primary login-submit" disabled={loading}>{loading ? "正在登录…" : "登录"}{!loading && <Icon name="PhArrowRight" />}</button></GlassSurface>
              </form>
            ) : (
              <div className="qr-login-zone"><div className="qr-frame">
                {qr.image && <img className={qr.state === "scanned" || qr.state === "confirmed" ? "dim" : ""} src={qr.image} alt="CampusMate 登录二维码" />}
                {["generating", "confirmed"].includes(qr.state) && <div className="qr-overlay"><span className="loading-orb" /><p>{qr.state === "confirmed" ? "正在登录…" : "正在生成二维码…"}</p></div>}
                {qr.state === "scanned" && <div className="qr-overlay qr-ok"><Icon name="PhCheckCircle" size={42} weight="fill" /><p>扫描成功</p><small>请在手机上确认登录</small></div>}
                {["expired", "cancelled", "error"].includes(qr.state) && <div className="qr-overlay qr-warn"><Icon name={qr.state === "error" ? "PhWarningCircle" : "PhClock"} size={38} /><p>{qr.error || (qr.state === "expired" ? "二维码已过期" : "已取消本次登录")}</p><button className="button button-secondary" onClick={generateQr}><Icon name="PhArrowClockwise" />重新生成</button></div>}
              </div><p className="qr-hint">{qr.state === "scanned" ? "请在手机上确认登录" : qr.state === "confirmed" ? "正在登录，请稍候…" : "打开 CampusMate 手机端，在「我的」右上角点击扫一扫"}</p></div>
            )}
            <div className="login-foot-actions">请使用学校统一身份账号登录</div>
          </div>
        </section>
      </TiltedCard>
    </main>
  );
}
