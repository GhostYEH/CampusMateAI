import { Euler, MathUtils, Matrix4, Vector3, type Group, type InstancedMesh } from "three";

export const UNIT = 0.34;
export type TileKind = "forest" | "moss" | "water" | "rock" | "river" | "village" | "waterfall";
export type Tile = {
  x: number;
  z: number;
  height: number;
  elevation: number;
  delay: number;
  kind: TileKind;
  unlockOrder: number;
};

const tops = {
  forest: "forestTop", moss: "mossTop", water: "waterTop", rock: "rockTop",
  river: "riverTop", waterfall: "riverTop", village: "villageTop",
} as const;

const crowns = [
  ["treeCrown1", 0, 0.04, 0],
  ["treeCrown2", -0.12, -0.01, 0.02],
  ["treeCrown3", 0.12, 0, -0.02],
  ["treeCrown4", 0.03, 0.18, 0.01],
] as const;

type Tint = Exclude<typeof tops[TileKind], "waterTop" | "riverTop"> | "fern1" | "fern2";

export type Layer = "landTop" | "waterTop" | "riverTop" | "tileSide" | "treeTrunk" | typeof crowns[number][0]
  | "fern" | "rock1" | "rock2" | "pond" | "pondFlower"
  | "villageWall" | "villageRoof" | "wood" | "window" | "door";

interface Cell {
  tile: Tile;
  index: number;
  transform: Matrix4;
  crown?: Matrix4;
  decoration: Group | null;
  hover: number;
  dirty: boolean;
}

interface Batch {
  layer: Layer;
  mesh: InstancedMesh | null;
  parts: { cell: Cell; parent: Matrix4; local: Matrix4; tint?: Tint }[];
}

// One batch per geometry/material pair, shared by the colour and shadow
// passes. Preserve the original tile index for picking and the wind phase.
export function buildTerrain(tiles: Tile[], unlocked: number) {
  const cells: Cell[] = [];
  const batches = new Map<Layer, Batch>();
  const translation = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
  tiles.forEach((tile, index) => {
    if (tile.unlockOrder > unlocked) return;
    const cell: Cell = { tile, index, transform: new Matrix4(), decoration: null, hover: 0, dirty: true };
    cells.push(cell);
    function add(layer: Layer, local: Matrix4, tint?: Tint, parent = cell.transform) {
      if (!batches.has(layer)) batches.set(layer, { layer, parts: [], mesh: null });
      batches.get(layer)!.parts.push({ cell, parent, local, tint });
    }

    const top = tile.height + 0.04;
    add("tileSide", translation(0, tile.height / 2, 0).multiply(new Matrix4().makeScale(1, tile.height, 1)));
    // Dry tiles differ only in colour. Keep the reflective water and
    // emissive river in their own material batches.
    const surface = tops[tile.kind];
    const cap = translation(0, tile.height + 0.02, 0);
    if (surface === "riverTop" || surface === "waterTop") add(surface, cap);
    else add("landTop", cap, surface);

    if (tile.kind === "forest") {
      const scale = index % 3 === 0 ? 1.05 : 0.82;
      const trunk = translation(0, top, 0).multiply(new Matrix4().makeScale(scale, scale, scale));
      add("treeTrunk", trunk.multiply(translation(0, 0.2, 0)));
      cell.crown = new Matrix4();
      for (const [layer, x, y, z] of crowns) add(layer, translation(x, y, z), undefined, cell.crown);
    } else if (tile.kind === "water") {
      const lily = new Matrix4().makeRotationFromEuler(new Euler(-Math.PI / 2, 0, index * 0.7));
      add("pond", lily.setPosition(-0.07, top + 0.02, 0.03));
      if (index % 2 === 0) add("pondFlower", translation(0.08, top + 0.03, -0.05));
    } else if (tile.kind === "village") {
      add("villageWall", translation(0, top + 0.1, 0));
      add("villageRoof", translation(0, top + 0.23, 0));
      add("window", translation(0.06, top + 0.12, 0.08));
      add("door", translation(-0.04, top + 0.06, 0.08));
      for (const y of [0.04, 0.1, 0.16]) {
        add("wood", new Matrix4().makeScale(0.19, 0.02, 0.01).setPosition(0, top + y, 0.08));
      }
      add("wood", new Matrix4().makeScale(0.03, 0.08, 0.03).setPosition(0.05, top + 0.28, -0.02));
    } else if (tile.kind === "rock") {
      const rock = new Matrix4().makeRotationY(index * 0.8).setPosition(0, top, 0);
      add("rock1", rock.clone().multiply(translation(0, 0.08, 0)).multiply(new Matrix4().makeScale(1, 0.72, 0.82)));
      add("rock2", rock.multiply(translation(0.08, 0.04, 0.05)).multiply(new Matrix4().makeScale(0.55, 0.55, 0.55)));
    } else if (tile.kind === "moss" && (tile.x * 7 + tile.z * 11 + 30) % 3 !== 0) {
      const fern = new Matrix4().makeRotationY(index * 0.65).setPosition(0, top, 0);
      for (let leaf = 0; leaf < 5; leaf++) {
        const angle = leaf * 1.26;
        const local = new Matrix4().makeRotationFromEuler(new Euler(0.35, -angle, 0.65))
          .setPosition(Math.cos(angle) * 0.06, 0.06, Math.sin(angle) * 0.06);
        add("fern", fern.clone().multiply(local), leaf % 2 ? "fern1" : "fern2");
      }
    }
  });

  const scratch = new Matrix4();
  const rotation = new Euler();
  const scaleVector = new Vector3();
  const layers = Array.from(batches.values());
  let initialized = false;
  let wasReduced = false;
  function update(time: number, delta: number, reduced: boolean, hovered: number) {
    let interacting = false;
    for (const cell of cells) {
      const { tile, index, transform, crown } = cell;
      const raw = reduced ? 1 : MathUtils.clamp((time - tile.delay) / 0.55, 0, 1);
      const progress = 1 - Math.pow(1 - raw, 3);
      const target = hovered === index ? 0.25 : 0;
      const hover = reduced ? target : MathUtils.damp(cell.hover, target, 10, delta);
      cell.hover = Math.abs(hover - target) < 1e-6 ? target : hover;
      if (Math.abs(cell.hover - target) > 0.001 || raw < 1) interacting = true;
      const bob = tile.elevation > 0.6 && !reduced
        ? Math.sin(time * 1.2 + tile.x * 0.5 + tile.z * 0.7) * 0.08 : 0;
      const y = -tile.height + tile.elevation + cell.hover + bob;
      const scale = Math.max(progress, 0.001);
      cell.dirty = !initialized || wasReduced !== reduced || y !== transform.elements[13] || scale !== transform.elements[5]
        || transform.elements[0] !== 0.7 + progress * 0.3;
      if (cell.dirty) {
        transform.makeScale(0.7 + progress * 0.3, scale, 0.7 + progress * 0.3).setPosition(tile.x * UNIT, y, tile.z * UNIT);
        if (cell.decoration) {
          cell.decoration.matrix.copy(transform);
          cell.decoration.matrixWorldNeedsUpdate = true;
        }
      }
      if (crown && (cell.dirty || !reduced)) {
        const s = index % 3 === 0 ? 1.05 : 0.82;
        rotation.set(reduced ? 0 : Math.cos(time * 0.7 + index) * 0.015, 0,
          reduced ? 0 : Math.sin(time * 0.85 + index * 0.7) * 0.03);
        scratch.makeRotationFromEuler(rotation).scale(scaleVector.setScalar(s));
        scratch.setPosition(0, tile.height + 0.04 + 0.4 * s, 0);
        crown.multiplyMatrices(transform, scratch);
      }
    }
    for (const { parts, mesh } of layers) {
      if (!mesh) continue;
      let changed = false;
      for (let i = 0; i < parts.length; i++) {
        const { cell, parent, local } = parts[i];
        if (initialized && !cell.dirty && (reduced || parent !== cell.crown)) continue;
        mesh.setMatrixAt(i, scratch.multiplyMatrices(parent, local));
        changed = true;
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    }
    initialized = true;
    wasReduced = reduced;
    return interacting;
  }
  return { cells, layers, update };
}
