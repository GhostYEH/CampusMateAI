const limits = {
  title: 120, task: 120, mode: 40, progress: 80, context: 240, detail: 240, feedback: 180,
};
const validText = (value, max) => typeof value === "string" && [...value].length <= max;
const counter = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 2147483647;

// undefined = ignore this sender/frame. null = the trusted lab is between lessons.
export function readLesson(event, frame, origin) {
  if (!frame || event.source !== frame || event.origin !== origin || event.data?.type !== "hewan:lesson") return;
  const raw = event.data.lesson;
  if (raw === null) return null;
  if (!counter(raw?.rev) || !counter(raw.actions) || typeof raw.passed !== "boolean") return;
  if (!Array.isArray(raw.choices) || raw.choices.length > 12 ||
      raw.choices.some((choice) => !validText(choice, 120) || !choice.trim())) return;
  const view = { rev: raw.rev, actions: raw.actions, passed: raw.passed, choices: raw.choices };
  for (const [key, max] of Object.entries(limits)) {
    if (!validText(raw[key], max)) return;
    view[key] = raw[key];
  }
  if (view.title.trim()) return view;
}
