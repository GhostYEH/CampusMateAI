const WORLD_THEMES = new Set(["observatory", "forest", "archive", "workshop"]);
const WORLD_STYLE_PREFIX = "learning-world:";

export function classroomWorldTheme(style, hasChallenges) {
  const theme = typeof style === "string" && style.startsWith(WORLD_STYLE_PREFIX) ? style.slice(WORLD_STYLE_PREFIX.length) : "";
  if (WORLD_THEMES.has(theme)) return theme;
  return hasChallenges ? "observatory" : "";
}

export function classroomExhibitFor(theme, scene, classroomTitle, index) {
  if (scene.type === "quiz") return "challenge";
  if (scene.type === "pbl") return "project";
  if (scene.type === "slide" && index > 0) return "reference";
  if (scene.type !== "interactive") return "hall";
  const subject = `${classroomTitle} ${scene.title}`;
  if (theme === "workshop" && scene.content?.widgetType === "simulation" &&
      /\bRLC\b|谐振电路|串联谐振/i.test(subject)) return "resonance";
  if (theme === "workshop") return scene.content?.widgetType === "diagram" ? "comparison" : "instrument";
  if (theme === "observatory" && /双缝|干涉|衍射|折射|透镜|反射定律/.test(subject)) return "optics";
  return { observatory: "telescope", forest: "survey", archive: "archive" }[theme] || "instrument";
}
