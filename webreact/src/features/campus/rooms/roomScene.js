import * as THREE from "three";
import { createStudent, loadModels, STUDENT_MODELS } from "../campusAssets.js";
import { buildInterior } from "./architecture.js";
import { addStations } from "./exhibits.js";
import { printShop } from "./printShop.js";
import { furniture } from "./furniture.js";
import { roomKit, roomResources, softLight } from "./roomKit.js";

export function disposeTree(root, shared) {
  const resources = new Set();
  root.traverse(node => {
    if (node.isInstancedMesh) resources.add(node);
    if (node.skeleton) resources.add(node.skeleton);
    if (node.shadow) resources.add(node.shadow);
    if (node.geometry) resources.add(node.geometry);
    for (const material of [node.material].flat()) {
      if (!material) continue;
      resources.add(material);
      for (const v of Object.values(material)) if (v?.isTexture) resources.add(v);
    }
  });
  for (const resource of resources) if (!shared.has(resource)) resource.dispose();
  root.removeFromParent();
}

export function buildChamber(scene, resources, room) {
  const interior = new THREE.Group();
  // This origin stays fixed, including during the camera hand-off.
  interior.matrixAutoUpdate = false;
  scene.add(interior);
  const { plate, bind } = printShop(interior);
  const kit = { ...roomKit(interior, resources), plate };
  const furnishings = furniture(kit);
  const daylight = buildInterior(interior, kit, furnishings, room);
  const stations = addStations(interior, kit, furnishings, room);
  const animate = kit.assemble(bind);
  return { interior, daylight, stations, animate };
}

function makeRing(radius, color) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - .029, radius, 50),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .85, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

// The view through a doorway and the playable room share these exact objects.
// Changing the route only switches the owner of the camera and animation loop.
export async function roomStage(signal) {
  const models = await loadModels(STUDENT_MODELS, signal);
  signal.throwIfAborted();
  const resources = roomResources();
  const scene = new THREE.Scene();
  scene.matrixAutoUpdate = false;
  scene.background = new THREE.Color("#213f43");
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 62);
  const paint = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: .78, metalness: .04,
  });
  const { student, mixer, actions } = createStudent(models, paint);
  student.scale.multiplyScalar(.76);
  student.rotation.y = -.36;
  student.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = false;
    node.receiveShadow = true;
  });
  const shadow = softLight(resources, "#29150b", 1.78, .62);
  shadow.rotation.x = -Math.PI / 2;
  // Prepare the two input markers with the rest of the room. Creating the
  // untextured shader at handoff would force a synchronous first-use link.
  const marker = makeRing(.54, "#fff1ab");
  const cursor = makeRing(.23, "#fffbd0");
  marker.visible = cursor.visible = false;
  scene.add(student, shadow, marker, cursor);
  function dispose() {
    mixer.stopAllAction();
    disposeTree(scene, resources.shared);
    for (const resource of resources.shared) resource.dispose();
  }
  return { resources, scene, camera, student, shadow, marker, cursor, mixer, actions, dispose };
}
export async function prepareRoom(room, signal) {
  const stage = await roomStage(signal);
  try {
    signal.throwIfAborted();
    const chamber = buildChamber(stage.scene, stage.resources, room);
    return { stage, chamber, room };
  } catch (error) {
    stage.dispose();
    throw error;
  }
}
