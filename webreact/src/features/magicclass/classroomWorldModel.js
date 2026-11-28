const WORLD_NAMES = {
  observatory: "星空观测站",
  forest: "自然考察地",
  archive: "遗迹档案城",
  workshop: "工程实验港",
};

const STATION_NAMES = {
  slide: "知识站",
  interactive: "实验站",
  pbl: "工作站",
  quiz: "挑战站",
};

const STATION_ROUTES = {
  observatory: [[-10, 6], [-12, -5], [-3, -12], [8, -9], [12, 1], [8, 10], [-1, 13], [-12, 1]],
  forest: [[-8, 8], [-12, 1], [-8, -8], [0, -11], [9, -5], [13, 4], [5, 11], [-3, 13]],
  archive: [[-12, 4], [-8, -5], [-1, -12], [9, -8], [13, 2], [6, 10], [-3, 13], [-13, -3]],
  workshop: [[-11, 6], [-10, -4], [-2, -11], [8, -9], [12, 0], [10, 10], [-1, 12], [-13, -9]],
};
const WORLD_STYLE_PREFIX = "learning-world:";
export const WORLD_LIMIT = 17;
export const WORLD_ARRIVAL_DISTANCE = 1.6;
export const STATION_BUILDING_OFFSET = 4.95;

export function classroomWorldTheme(style, hasChallenges) {
  const theme = typeof style === "string" && style.startsWith(WORLD_STYLE_PREFIX) ? style.slice(WORLD_STYLE_PREFIX.length) : "";
  if (Object.hasOwn(WORLD_NAMES, theme)) return theme;
  return hasChallenges ? "observatory" : "";
}

export function classroomWorldName(theme) {
  return WORLD_NAMES[theme];
}

export function classroomWorldLocations(scenes, theme, classroomTitle = "") {
  const route = STATION_ROUTES[theme] ?? STATION_ROUTES.observatory;
  return scenes.map((scene, index) => {
    const legacyAngle = index / scenes.length * Math.PI * 2;
    const legacyRadius = 10 + (index % 3) * 2.3;
    const [x, z] = scenes.length <= route.length
      ? route[index]
      : [Math.cos(legacyAngle) * legacyRadius, Math.sin(legacyAngle) * legacyRadius];
    return {
      id: scene.id,
      title: scene.title,
      type: scene.type,
      widgetType: scene.content?.widgetType,
      exhibit: stationExhibit(theme, scene, classroomTitle, index),
      label: STATION_NAMES[scene.type] || "学习站",
      x,
      z,
      angle: Math.atan2(z, x),
    };
  });
}

function stationExhibit(theme, scene, classroomTitle, index) {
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

export function stationBuildingPosition(station) {
  return {
    x: station.x + Math.cos(station.angle) * STATION_BUILDING_OFFSET,
    z: station.z + Math.sin(station.angle) * STATION_BUILDING_OFFSET,
  };
}

export function worldPoint(x, z) {
  const radius = Math.hypot(x, z);
  const scale = radius > WORLD_LIMIT ? WORLD_LIMIT / radius : 1;
  return { x: x * scale, z: z * scale };
}

export function moveWorldAvatar(position, destination, distance) {
  const dx = destination.x - position.x;
  const dz = destination.z - position.z;
  const remaining = Math.hypot(dx, dz);
  if (remaining <= distance) return destination;
  return worldPoint(position.x + dx * distance / remaining, position.z + dz * distance / remaining);
}

export function nearbyWorldLocation(position, locations, destinationId) {
  let closest = null;
  let distance = WORLD_ARRIVAL_DISTANCE;
  for (const location of locations) {
    if (destinationId && location.id !== destinationId) continue;
    const next = Math.hypot(location.x - position.x, location.z - position.z);
    if (next > distance) continue;
    closest = location;
    distance = next;
  }
  return closest;
}
