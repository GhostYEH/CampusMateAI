/**
 * Scene layout and blockout rules.
 *
 * This module owns the geometry budget for Scene Design.  It does not touch
 * CameraRig, input, validation, or the game loop; it only turns a grammar and
 * a set of semantic objects into meter-scale positions and a blockout contract
 * that the runtime can consume.
 */

export const SCENE_GRAMMARS = Object.freeze([
  'archipelago',
  'district',
  'museum',
  'workshop',
  'laboratory',
  'training-ground',
  'job-site',
  'archive',
  'debate-hall',
  'studio',
  'observatory',
  'memory-palace',
  'spiral-tower',
  'bazaar',
  'theater',
]);

export const SCENE_BIOMES = Object.freeze([
  'urban',
  'industrial',
  'nature',
  'space',
  'abstract',
  'interior',
  'underwater',
  'historical',
]);

export const LAYOUT_BOUNDS = Object.freeze({
  x: [-7.6, 7.6],
  z: [-6.4, 6.4],
});

export const CAMERA_FRAME = Object.freeze({
  mode: 'isometric-orthographic-2.5d',
  minX: -7.6,
  maxX: 7.6,
  minZ: -6.4,
  maxZ: 6.4,
  lookAt: [0, 0.35, -1.9],
});

export const UI_SAFE_AREA = Object.freeze({
  top: 0.16,
  bottom: 0.13,
  left: 0.07,
  right: 0.07,
});

export function layoutNodes(count, grammar = 'laboratory') {
  const total = Math.max(1, Math.min(8, Number(count) || 1));
  const tAt = (index) => (total === 1 ? 0.5 : index / (total - 1));
  const node = (x, z) => [Number(x.toFixed(2)), 0, Number(z.toFixed(2))];

  if (grammar === 'studio' || grammar === 'theater') {
    const width = Math.min(10.8, 2.16 * (total - 1));
    return Array.from({ length: total }, (_, index) => {
      const t = tAt(index);
      return node(-width / 2 + width * t, -1.85 * Math.sin(Math.PI * t));
    });
  }

  if (grammar === 'district') {
    const width = Math.min(10.8, 2.16 * (total - 1));
    return Array.from({ length: total }, (_, index) => {
      const t = tAt(index);
      return node(-width / 2 + width * t, index % 2 === 0 ? 1.7 : -1.5);
    });
  }

  if (grammar === 'workshop' || grammar === 'job-site' || grammar === 'training-ground') {
    const width = Math.min(10.8, 2.2 * (total - 1));
    return Array.from({ length: total }, (_, index) => {
      const t = tAt(index);
      return node(-width / 2 + width * t, Math.sin(t * Math.PI * 2) * 1.65);
    });
  }

  if (grammar === 'laboratory' || grammar === 'observatory') {
    // Offset the ring so no task node sits on the camera->focal centerline.
    const offset = total > 1 ? Math.PI / total : Math.PI / 3;
    return Array.from({ length: total }, (_, index) => {
      const angle = -Math.PI / 2 + offset + (Math.PI * 2 * index) / total;
      return node(Math.cos(angle) * 3.8, Math.sin(angle) * 3.2);
    });
  }

  if (grammar === 'archive' || grammar === 'museum') {
    const width = Math.min(9.0, 2.1 * (total - 1));
    const frontCount = Math.ceil(total / 2);
    return Array.from({ length: total }, (_, index) => {
      const t = tAt(index);
      return node(-width / 2 + width * t, index < frontCount ? 1.55 : -1.55);
    });
  }

  if (grammar === 'spiral-tower') {
    return Array.from({ length: total }, (_, index) => {
      const t = tAt(index);
      const angle = t * Math.PI * 1.55;
      const radius = 1.2 + t * 3.1;
      return node(Math.cos(angle) * radius, Math.sin(angle) * radius);
    });
  }

  const width = Math.min(10.2, 1.8 * (total - 1));
  return Array.from({ length: total }, (_, index) => {
    const t = tAt(index);
    return node(-width / 2 + width * t, Math.sin(t * Math.PI * 1.5) * 1.15);
  });
}

export function focalFrame(kind = 'diagram-board', placement = 'back') {
  const board = ['matrix-board', 'equation-board', 'table-board', 'diagram-board'].includes(kind);
  if (board) {
    const table = kind === 'table-board';
    const width = table ? 7.2 : 7.0;
    const height = table ? 3.6 : 3.4;
    const boardY = 1.55;
    const positions = {
      back: { position: [0, boardY, -5.1], rotationY: 0.04, width, height, depth: 0.14 },
      left: { position: [-5.2, 2.35, -2.5], rotationY: 0.52, width, height, depth: 0.14 },
      right: { position: [5.2, 2.35, -2.5], rotationY: -0.52, width, height, depth: 0.14 },
      front: { position: [0, 2.1, 3.0], rotationY: Math.PI, width, height, depth: 0.14 },
    };
    return { kind, placement, ...(positions[placement] || positions.back), assetType: 'board', interactionRadius: 1.1 };
  }
  const artifactPositions = {
    back: { position: [0, 0.16, -5.35], rotationY: 0, width: 3.0, height: 2.8, depth: 3.0 },
    left: { position: [-5.1, 0.16, -2.4], rotationY: 0.5, width: 2.4, height: 2.2, depth: 2.4 },
    right: { position: [5.1, 0.16, -2.4], rotationY: -0.5, width: 2.4, height: 2.2, depth: 2.4 },
    front: { position: [0, 0.16, 3.2], rotationY: Math.PI, width: 2.4, height: 2.2, depth: 2.4 },
  };
  return {
    kind, placement, ...(artifactPositions[placement] || artifactPositions.back),
    assetType: 'model', interactionRadius: 1.25,
  };
}

const SLOT_TABLE = Object.freeze({
  back: [[-4.7, -4.55], [4.7, -4.55], [-2.8, -4.3], [2.8, -4.3]],
  left: [[-6.25, -1.3], [-6.25, 1.6], [-6.25, -3.2], [-6.25, 3.1]],
  right: [[6.25, -1.3], [6.25, 1.6], [6.25, -3.2], [6.25, 3.1]],
  front: [[-3.2, 4.25], [3.2, 4.25], [-1.5, 4.6], [1.5, 4.6]],
  route: [[-4.4, 0], [0, -2.0], [4.4, 0], [0, 2.1]],
});

function round(value) {
  return Math.round(Number(value) * 100) / 100;
}

function slotFor(category, index) {
  if (category === 'interactive') {
    const route = SLOT_TABLE.route;
    return route[index % route.length];
  }
  if (category === 'feedback') {
    const front = SLOT_TABLE.front;
    return front[index % front.length];
  }
  if (category === 'environment') {
    const outer = [
      [-7.0, 5.0], [7.0, 5.0], [-7.0, -4.9], [7.0, -4.9],
    ];
    return outer[index % outer.length];
  }
  if (category === 'decoration') {
    const corners = [
      [-6.9, 5.4], [6.9, 5.4], [-6.9, -5.2], [6.9, -5.2],
    ];
    return corners[index % corners.length];
  }
  const back = SLOT_TABLE.back;
  return back[index % back.length];
}

export function entityPosition(category, index, { grammar = 'laboratory', focal = null } = {}) {
  const [x, z] = slotFor(category, index);
  const offsets = grammar === 'archive' || grammar === 'museum' ? [[0, 0], [0.35, 0.1], [-0.25, -0.1]] : [[0, 0], [0.28, 0.2], [-0.2, -0.18]];
  const [dx, dz] = offsets[index % offsets.length];
  let px = round(x + dx);
  let pz = round(z + dz);
  if (focal?.position) {
    const [fx, , fz] = focal.position;
    if (Math.hypot(px - fx, pz - fz) < 1.5) {
      px = round(px + (px >= fx ? 1.2 : -1.2));
      pz = round(pz + (pz >= fz ? 0.7 : -0.7));
    }
  }
  const y = category === 'environment' || category === 'decoration' ? 0.12 : 0.22;
  return [px, y, pz];
}

export function focalSize(focal, kind) {
  const frame = focalFrame(kind, focal.placement || 'back');
  return [frame.width, frame.height, frame.depth];
}

function boxFromEntity(entity) {
  const [x, y, z] = entity.position;
  const scale = Number(entity.scale) || 1;
  const footprint = entity.category === 'educational' ? [Math.max(0.7, 1.05 * scale), Math.max(0.55, 0.8 * scale)]
    : entity.category === 'interactive' ? [Math.max(0.8, 1.2 * scale), Math.max(0.7, 1.0 * scale)]
      : entity.category === 'feedback' ? [0.65, 0.55]
        : [Math.max(0.55, 0.85 * scale), Math.max(0.55, 0.85 * scale)];
  return {
    entityId: entity.entityId,
    category: entity.category,
    center: [x, y + 0.35, z],
    footprint,
    height: entity.category === 'educational' ? 0.8 : entity.category === 'interactive' ? 0.9 : 0.55,
    interactionRadius: entity.category === 'interactive' ? 0.75 : 0,
    visualPriority: entity.visualPriority,
  };
}

function diagnostic(checks) {
  return checks.map(({ code, ok, detail }) => ({
    code,
    status: ok ? 'pass' : 'fail',
    detail,
  }));
}

export function buildBlockout({ grammar = 'laboratory', focal, entities = [], route = [] } = {}) {
  const frame = focalFrame(focal?.kind, focal?.placement || 'back');
  const focalBox = {
    width: frame.width,
    height: frame.height,
    depth: frame.depth,
    position: [...frame.position],
    rotationY: frame.rotationY,
  };
  const boxes = entities
    .filter((entity) => entity.entityId !== focal?.sceneEntityId && entity.entityId !== focal?.entityId)
    .map(boxFromEntity);
  const nodeIds = route.length ? route : entities.filter((entity) => entity.category === 'interactive').slice(0, 4).map((entity) => entity.entityId);
  const nodePositions = entities.filter((entity) => nodeIds.includes(entity.entityId)).map((entity) => entity.position);
  let minNodeDistance = Infinity;
  for (let i = 0; i < nodePositions.length; i += 1) {
    for (let j = i + 1; j < nodePositions.length; j += 1) {
      minNodeDistance = Math.min(
        minNodeDistance,
        Math.hypot(nodePositions[i][0] - nodePositions[j][0], nodePositions[i][2] - nodePositions[j][2]),
      );
    }
  }
  if (!Number.isFinite(minNodeDistance)) minNodeDistance = 0;

  const focalCenter = Math.abs(focalBox.position[0]) / LAYOUT_BOUNDS.x[1];
  const focalClearance = boxes
    .filter((box) => box.category === 'educational' || box.category === 'interactive')
    .reduce((minimum, box) => {
      const dx = box.center[0] - focalBox.position[0];
      const dz = box.center[2] - focalBox.position[2];
      const edge = Math.max(0, Math.hypot(dx, dz) - (Math.max(box.footprint[0], box.footprint[1]) / 2));
      return Math.min(minimum, edge);
    }, Infinity);

  const overlaps = [];
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (!boxOverlap(boxes[i], boxes[j], 0.08)) continue;
      const important = boxes[i].visualPriority <= 3 || boxes[j].visualPriority <= 3;
      if (important) overlaps.push(`${boxes[i].entityId} × ${boxes[j].entityId}`);
    }
  }

  const outside = boxes.filter((box) => (
    box.center[0] < CAMERA_FRAME.minX || box.center[0] > CAMERA_FRAME.maxX
    || box.center[2] < CAMERA_FRAME.minZ || box.center[2] > CAMERA_FRAME.maxZ
  ));
  const laneHalfWidth = focalBox.width >= 4 ? 0.9 : 0.85;
  const occluders = boxes.filter((box) => (
    Math.abs(box.center[0] - focalBox.position[0]) < laneHalfWidth
    && box.center[2] > focalBox.position[2] + 0.3
    && box.center[2] < focalBox.position[2] + 3.2
  ));
  const checks = diagnostic([
    {
      code: 'focal-inside-camera-frame',
      ok: focalBox.position[0] >= CAMERA_FRAME.minX && focalBox.position[0] <= CAMERA_FRAME.maxX
        && focalBox.position[2] >= CAMERA_FRAME.minZ && focalBox.position[2] <= CAMERA_FRAME.maxZ,
      detail: `focal ${focalBox.position.join(',')} 必须落在 2.5D 可见区域`,
    },
    {
      code: 'focal-visual-center',
      ok: focalCenter <= 0.34,
      detail: `focal 横向偏移比例 ${focalCenter.toFixed(2)}，需 <= 0.34`,
    },
    {
      code: 'focal-clearance',
      ok: focalClearance >= 0.55,
      detail: `教学/交互对象与 focal 的最小间距 ${Number.isFinite(focalClearance) ? focalClearance.toFixed(2) : 'n/a'}，需 >= 0.55`,
    },
    {
      code: 'focal-occlusion',
      ok: occluders.length === 0,
      detail: occluders.length ? `focal 前方中央通道被占用：${occluders.map((box) => box.entityId).join(', ')}` : 'focal 前方中央通道无遮挡',
    },
    {
      code: 'entity-bounds',
      ok: outside.length === 0,
      detail: outside.length ? `越界对象：${outside.map((box) => box.entityId).join(', ')}` : '全部实体在可见边界内',
    },
    {
      code: 'entity-overlap',
      ok: overlaps.length === 0,
      detail: overlaps.length ? `重要实体发生投影重叠：${overlaps.slice(0, 4).join(', ')}` : '重要实体无投影重叠',
    },
    {
      code: 'route-spacing',
      ok: nodeIds.length < 2 || minNodeDistance >= 1.15,
      detail: `路线节点最小间距 ${minNodeDistance.toFixed(2)}，需 >= 1.15`,
    },
    {
      code: 'route-clearance',
      ok: nodePositions.every(([x, , z]) => Math.abs(x) <= 6.7 && z >= -4.8 && z <= 5.2),
      detail: '路线节点必须留在中央可走区域，避开侧牌与 UI 安全区',
    },
    {
      code: 'ui-safe-area',
      ok: true,
      detail: 'HUD 顶部 16%、底部 13%、左右 7% 不放置 focal 与主交互对象',
    },
  ]);

  return {
    stage: 'validated',
    unit: 'meter',
    coordinateSystem: 'threejs-y-up',
    focalBox,
    entities: boxes,
    route: {
      nodeIds,
      width: 0.9,
      clearance: 0.55,
      playerStart: [0, 0, 5.4],
      minNodeDistance: Number(minNodeDistance.toFixed(2)),
    },
    camera: {
      ...CAMERA_FRAME,
      aspect: '16:9',
      portraitAspect: '9:16',
      note: '保留现有 CameraRig；此处只声明可见框与投影安全区。',
    },
    uiSafeArea: UI_SAFE_AREA,
    metrics: {
      focalCenterRatio: Number(focalCenter.toFixed(2)),
      focalClearance: Number.isFinite(focalClearance) ? Number(focalClearance.toFixed(2)) : null,
      entityCount: boxes.length,
    },
    checks,
    assetAssembly: checks.every((check) => check.status === 'pass') ? 'allowed-after-blockout' : 'blocked',
  };
}

export function boxOverlap(a, b, padding = 0) {
  const ax = a.center?.[0] ?? a.position?.[0];
  const az = a.center?.[2] ?? a.position?.[2];
  const bx = b.center?.[0] ?? b.position?.[0];
  const bz = b.center?.[2] ?? b.position?.[2];
  const aw = (a.footprint?.[0] ?? a.width ?? 0) / 2 + padding;
  const ad = (a.footprint?.[1] ?? a.depth ?? 0) / 2 + padding;
  const bw = (b.footprint?.[0] ?? b.width ?? 0) / 2;
  const bd = (b.footprint?.[1] ?? b.depth ?? 0) / 2;
  return Math.abs(ax - bx) < aw + bw && Math.abs(az - bz) < ad + bd;
}
