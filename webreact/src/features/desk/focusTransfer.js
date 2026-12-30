import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { focusDraft } from "./desk.mjs";

// Only an opaque handle enters history. Reload, back navigation or a new account
// cannot silently replay an earlier student's learning goal.
let pending;
export function bringToStudy(navigate, session, text, task) {
  const draft = focusDraft(text, task);
  const owner = session?.uid || session?.id;
  if (!owner || !draft.goal) return;
  const handle = crypto.getRandomValues(new Uint32Array(4)).join("-");
  pending = { handle, owner, draft };
  navigate("/study", { state: { focusHandle: handle } });
}

export function useFocusDraft(session) {
  const handle = useLocation().state?.focusHandle;
  const [draft] = useState(() => pending && pending.handle === handle && pending.owner === (session?.uid || session?.id)
    ? pending.draft : null);
  useEffect(() => { pending = undefined; }, []);
  return draft;
}
