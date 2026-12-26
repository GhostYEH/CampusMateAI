import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useCampusClock } from "../../features/campus/campusClock.js";
import { buildGuideDay } from "../../features/campus/guideDay.js";
import { DEFAULT_PREFERENCES, persistPreference, readPreferences } from "../../features/settings/settingsPreferences.js";

const GuideContext = createContext(null);
const phaseReactions = {
  dawn: ["Stretch", "早安，伸个懒腰再出发吧。"],
  day: ["Cheer", "阳光正好，去校园里走走吧。"],
  dusk: ["Stargaze", "抬头看，天边的晚霞。"],
  night: ["Drowse", "夜深啦，记得休息。"],
};

export function useGuideReactions() {
  return useContext(GuideContext);
}

export function GuideFooterSlot() {
  const slot = useRef(null);
  const setFooter = useGuideReactions()?.setFooter;
  useEffect(() => {
    if (!setFooter) return;
    const watch = new IntersectionObserver(([entry]) => {
      setFooter(entry.isIntersecting ? slot.current : null);
    });
    watch.observe(slot.current.parentElement);
    return () => {
      watch.disconnect();
      setFooter(null);
    };
  }, [setFooter]);
  return setFooter ? <span ref={slot} className="heyu-footer" aria-hidden="true" /> : null;
}

// Walk mode and the sandbox share short-lived cues. Keep them local to this
// homepage so leaving and returning cannot replay an old notification.
export function GuideProvider({ children, state, onNavigate }) {
  const [cue, setCue] = useState(null);
  const [footer, setFooter] = useState(null);
  const [preferences, setPreferences] = useState(() => {
    try { return readPreferences(); } catch { return DEFAULT_PREFERENCES; }
  });
  const day = useMemo(() => buildGuideDay(state, preferences), [state, preferences]);
  function showGuide(value) {
    setPreferences(previous => ({ ...previous, showGuide: value }));
    try { persistPreference("showGuide", value); } catch { /* Keep the session choice. */ }
  }
  const { phaseId } = useCampusClock();
  const previousPhase = useRef(phaseId);
  const react = useCallback((motion, text) => {
    setCue(motion ? { motion, text } : null);
  }, []);

  useEffect(() => {
    if (phaseId === previousPhase.current) return;
    previousPhase.current = phaseId;
    react(...phaseReactions[phaseId]);
  }, [phaseId, react]);
  useEffect(() => {
    if (!cue) return;
    const timer = setTimeout(() => setCue(null), cue.motion === "Drowse" ? 4300 : 3500);
    return () => clearTimeout(timer);
  }, [cue]);

  return <GuideContext.Provider value={{ cue, react, footer, setFooter, day, preferences, showGuide, onNavigate }}>
    {children}
  </GuideContext.Provider>;
}
