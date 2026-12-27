// Only consecutive usable camera samples count. The durations and feedback
// options follow Android's ClassroomAttentionReminderPolicy, not its model.
export const DELAY = 20_000;
export const COOLDOWN = 120_000;
export const SNOOZE = { notes: 300_000, mistake: 600_000 };

export function createReminder() {
  let last = -Infinity;
  let since = null;
  let previous = null;
  let seen = false;
  let quietUntil = 0;

  function interrupt() {
    since = previous = null;
    last = -Infinity;
  }

  function sample(signal, now) {
    if (now - last > 1200 || now <= last || previous !== signal) since = null;
    last = now;
    previous = signal;
    if (signal === "front") {
      since ??= now;
      if (now - since >= 2000) seen = true;
      return false;
    }
    // A camera pointed at an empty chair must never start a reminder cycle.
    if (!seen || now < quietUntil || (signal !== "away" && signal !== "missing")) {
      since = null;
      return false;
    }
    since ??= now;
    if (now - since < DELAY) return false;
    quietUntil = now + COOLDOWN;
    interrupt();
    return true;
  }

  return {
    sample, interrupt,
    resetView() {
      interrupt();
      seen = false;
    },
  };
}

export function validLesson(data) {
  return data?.type === "hewan:state" &&
    ["rev", "activity", "actions"].every(k => Number.isSafeInteger(data[k]) && data[k] >= 0) &&
    ["title", "task", "device"].every(k => typeof data[k] === "string" && data[k].length <= 120) &&
    ["ready", "passed", "reviewable"].every(k => typeof data[k] === "boolean");
}
