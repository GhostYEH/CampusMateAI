import crypto from 'node:crypto';

function sorted(list, key) {
  return [...(list || [])].sort((a, b) => String(a?.[key] ?? '').localeCompare(String(b?.[key] ?? '')));
}

/**
 * 世界几何指纹：只保留地图骨架（区域边界、建筑 footprint、路径点、出生点、传送门、室内灰盒、
 * 路块与布景位置），刻意排除名称、任务、NPC、活动等课程内容。
 * 同一固定世界骨架下生成的不同课程，这个对象必须逐字节相等。
 */
export function worldGeometry(spec) {
  return {
    worldScale: {
      bounds: spec?.worldScale?.bounds ?? null,
      size: spec?.worldScale?.size ?? null,
      playableAreaSqM: spec?.worldScale?.playableAreaSqM ?? null,
      outdoorRegionCount: spec?.worldScale?.outdoorRegionCount ?? null,
      interiorCount: spec?.worldScale?.interiorCount ?? null,
      buildingCount: spec?.worldScale?.buildingCount ?? null,
    },
    regions: sorted(spec?.regions, 'regionId').map((region) => ({
      regionId: region.regionId,
      bounds: region.bounds,
      polygon: region.polygon,
      elevation: region.elevation,
    })),
    buildings: sorted(spec?.buildings, 'buildingId').map((building) => ({
      buildingId: building.buildingId,
      footprint: building.footprint,
      height: building.height,
      floors: building.floors,
      entrances: building.entrances,
      interiorId: building.interiorId ?? null,
    })),
    paths: sorted(spec?.paths, 'pathId').map((path) => ({
      pathId: path.pathId,
      points: path.points,
      width: path.width,
      kind: path.kind,
      from: path.from ?? null,
      to: path.to ?? null,
      surface: path.surface ?? null,
    })),
    spawnPoints: spec?.spawnPoints ?? null,
    portals: sorted(spec?.portals, 'portalId').map((portal) => ({
      portalId: portal.portalId,
      from: portal.from,
      to: portal.to,
      trigger: portal.trigger,
    })),
    interiors: sorted(spec?.interiors, 'interiorId').map((interior) => ({
      interiorId: interior.interiorId,
      bounds: interior.bounds,
      spawn: interior.spawn,
      exitPortal: interior.exitPortal,
      layoutObjects: sorted(interior.layoutObjects, 'id').map((object) => ({
        id: object.id,
        assetId: object.assetId,
        position: object.position,
        kind: object.kind,
      })),
    })),
    terrain: spec?.terrain ?? null,
    navigation: spec?.navigation ?? null,
    layoutRoadTiles: spec?.extensions?.layoutRoadTiles ?? null,
    layoutFrontages: spec?.extensions?.layoutFrontages ?? null,
    scenery: spec?.extensions?.scenery ?? null,
    worldShell: spec?.extensions?.worldShell ? {
      familyId: spec.extensions.worldShell.familyId ?? spec.extensions.worldShell.shellId ?? null,
      geometryHash: spec.extensions.worldShell.geometryHash ?? null,
      mode: spec.extensions.worldShell.mode ?? null,
      master: spec.extensions.worldShell.master === true,
    } : null,
  };
}

export function worldGeometryHash(spec) {
  return crypto.createHash('sha256').update(JSON.stringify(worldGeometry(spec))).digest('hex');
}
