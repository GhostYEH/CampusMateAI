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

const WORLD_ORIENTATIONS = { observatory: 0.68, forest: 0.48, archive: 0.81, workshop: 0.66 };
const WORLD_STYLE_PREFIX = "learning-world:";
export const WORLD_LIMIT = 17;
export const WORLD_ARRIVAL_DISTANCE = 1.6;

export function classroomWorldTheme(style, hasChallenges) {
  const theme = typeof style === "string" && style.startsWith(WORLD_STYLE_PREFIX) ? style.slice(WORLD_STYLE_PREFIX.length) : "";
  if (Object.hasOwn(WORLD_NAMES, theme)) return theme;
  return hasChallenges ? "observatory" : "";
}

export function classroomWorldName(theme) {
  return WORLD_NAMES[theme];
}

export function classroomWorldLocations(scenes, theme) {
  return scenes.map((scene, index) => {
    const angle = Math.PI * (WORLD_ORIENTATIONS[theme] + 2 * index / scenes.length);
    const radius = 10.5 + (index % 2) * 2;
    return {
      id: scene.id,
      title: scene.title,
      type: scene.type,
      widgetType: scene.content?.widgetType,
      label: STATION_NAMES[scene.type] || "学习站",
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      angle,
    };
  });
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

export function nearbyWorldLocation(position, locations) {
  return locations.find(({ x, z }) => Math.hypot(x - position.x, z - position.z) <= WORLD_ARRIVAL_DISTANCE) || null;
}
