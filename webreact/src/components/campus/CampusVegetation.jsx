import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";
import { BUSH_POINTS, FLOWER_POINTS, HERO_TREES, TREE_POINTS, isBlockedForPlanting, isOnRoad } from "../../features/campus/campusLayout.js";

const TREE_TONES = ["#7f9f47", "#8fae51", "#a3bd60", "#75943f", "#b0c46a"];
const PINE_TONES = ["#5f8346", "#6d9250", "#547a3e"];
const BLOSSOM_TONES = ["#efb9c4", "#f3c8cf", "#e9a9b8", "#f6d5d8"];
const WILLOW_TONES = ["#9fbf6a", "#aecb78", "#8fb35c"];

function buildInstances(ref, items, apply) {
  if (!ref.current) return;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  items.forEach((item, index) => {
    apply(dummy, item, index);
    dummy.updateMatrix();
    ref.current.setMatrixAt(index, dummy.matrix);
    if (dummy.instanceColor) {
      color.set(dummy.instanceColor);
      ref.current.setColorAt(index, color);
    }
  });
  ref.current.instanceMatrix.needsUpdate = true;
  if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  ref.current.computeBoundingSphere();
}

function getTreeKind(kind) {
  return ["broad", "pine", "blossom", "willow"].includes(kind) ? kind : "broad";
}

export default function CampusVegetation() {
  const trunkRef = useRef();
  const broadRef = useRef();
  const pineRef = useRef();
  const blossomRef = useRef();
  const willowRef = useRef();
  const bushRef = useRef();
  const flowerRef = useRef();
  const grassRef = useRef();

  const groups = useMemo(() => {
    const broad = [];
    const pine = [];
    const blossom = [];
    const willow = [];
    for (const tree of TREE_POINTS) {
      const kind = getTreeKind(tree.kind);
      if (kind === "pine") pine.push(tree);
      else if (kind === "blossom") blossom.push(tree);
      else if (kind === "willow") willow.push(tree);
      else broad.push(tree);
    }
    return { broad, pine, blossom, willow };
  }, []);

  const counts = useMemo(
    () => ({
      trunks: TREE_POINTS.length,
      broad: groups.broad.length * 3,
      pine: groups.pine.length * 3,
      blossom: groups.blossom.length * 3,
      willow: groups.willow.length * 3,
      bushes: BUSH_POINTS.length,
      flowers: FLOWER_POINTS.length,
      grass: 90,
    }),
    [groups],
  );

  useLayoutEffect(() => {
    buildInstances(trunkRef, TREE_POINTS, (dummy, tree) => {
      dummy.position.set(tree.x, 0.7 * tree.scale, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.set(tree.scale, tree.scale, tree.scale);
      dummy.instanceColor = "#8b6644";
    });

    buildInstances(broadRef, groups.broad, (dummy, tree, index) => {
      const blob = index % 3;
      const offsets = [
        [0, 1.75, 0, 1.15],
        [0.55, 1.42, 0.28, 0.8],
        [-0.48, 1.38, -0.22, 0.78],
      ];
      const [ox, oy, oz, scale] = offsets[blob];
      dummy.position.set(tree.x + ox * tree.scale, oy * tree.scale, tree.z + oz * tree.scale);
      dummy.rotation.set(0, tree.rotation + blob * 0.6, 0);
      dummy.scale.set(scale * tree.scale, (scale * 0.92) * tree.scale, scale * tree.scale);
      dummy.instanceColor = TREE_TONES[(tree.tone + blob) % TREE_TONES.length];
    });

    buildInstances(pineRef, groups.pine, (dummy, tree, index) => {
      const layer = index % 3;
      dummy.position.set(
        tree.x,
        (1.35 + layer * 0.62) * tree.scale,
        tree.z,
      );
      dummy.rotation.set(0, tree.rotation, 0);
      const width = (1.1 - layer * 0.24) * tree.scale;
      dummy.scale.set(width, (1.4 - layer * 0.18) * tree.scale, width);
      dummy.instanceColor = PINE_TONES[(tree.tone + layer) % PINE_TONES.length];
    });

    buildInstances(blossomRef, groups.blossom, (dummy, tree, index) => {
      const blob = index % 3;
      const offsets = [
        [0, 1.6, 0, 1.15],
        [0.48, 1.32, 0.2, 0.75],
        [-0.35, 1.32, -0.3, 0.72],
      ];
      const [ox, oy, oz, scale] = offsets[blob];
      dummy.position.set(tree.x + ox * tree.scale, oy * tree.scale, tree.z + oz * tree.scale);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.set(scale * tree.scale, scale * 0.85 * tree.scale, scale * tree.scale);
      dummy.instanceColor = BLOSSOM_TONES[(tree.tone + blob) % BLOSSOM_TONES.length];
    });

    buildInstances(willowRef, groups.willow, (dummy, tree, index) => {
      const blob = index % 3;
      const offsets = [
        [0, 1.85, 0, 1.25],
        [0.4, 1.25, 0.1, 0.9],
        [-0.35, 1.1, -0.2, 0.85],
      ];
      const [ox, oy, oz, scale] = offsets[blob];
      dummy.position.set(tree.x + ox * tree.scale, oy * tree.scale, tree.z + oz * tree.scale);
      dummy.rotation.set(0, tree.rotation, blob === 0 ? 0 : 0.3);
      dummy.scale.set(scale * tree.scale, scale * 0.55 * tree.scale, scale * tree.scale);
      dummy.instanceColor = WILLOW_TONES[(tree.tone + blob) % WILLOW_TONES.length];
    });

    buildInstances(bushRef, BUSH_POINTS, (dummy, bush) => {
      dummy.position.set(bush.x, 0.3 * bush.scale, bush.z);
      dummy.rotation.set(0, bush.tone * 1.3, 0);
      dummy.scale.set(bush.scale * 1.25, bush.scale * 0.9, bush.scale * 1.25);
      dummy.instanceColor = TREE_TONES[bush.tone % TREE_TONES.length];
    });

    buildInstances(flowerRef, FLOWER_POINTS, (dummy, flower) => {
      dummy.position.set(flower.x, 0.16 + flower.scale * 0.06, flower.z);
      dummy.rotation.set(0, flower.scale * 2, 0);
      dummy.scale.setScalar(flower.scale);
      dummy.instanceColor = C[flower.color] || C.flower;
    });

    // Simple grass tufts add texture to broad lawns without another texture atlas.
    const grassItems = [];
    let seed = 9;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let grassAttempts = 0;
    while (grassItems.length < 90 && grassAttempts < 420) {
      grassAttempts += 1;
      const angle = random() * Math.PI * 2;
      const radius = 8 + Math.sqrt(random()) * 28;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius * 0.7;
      if (isOnRoad(x, z, 0.45) || isBlockedForPlanting(x, z, 0.35)) continue;
      grassItems.push({
        x,
        z,
        scale: 0.7 + random() * 0.8,
        instanceColor: grassItems.length % 3 ? "#8fae50" : "#a9c264",
      });
    }
    buildInstances(grassRef, grassItems, (dummy, tuft) => {
      dummy.position.set(tuft.x, 0.12, tuft.z);
      dummy.rotation.set(0, tuft.scale * 3, 0);
      dummy.scale.set(tuft.scale, tuft.scale, tuft.scale);
      dummy.instanceColor = tuft.instanceColor;
    });
  }, [groups]);

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, counts.trunks]} castShadow receiveShadow>
        <cylinderGeometry args={[0.075, 0.13, 1.4, 6]} />
        <meshStandardMaterial color="#ffffff" roughness={0.95} flatShading />
      </instancedMesh>
      <instancedMesh ref={broadRef} args={[undefined, undefined, counts.broad]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.9, 1]} />
        <meshStandardMaterial color="#ffffff" roughness={0.92} flatShading />
      </instancedMesh>
      <instancedMesh ref={pineRef} args={[undefined, undefined, counts.pine]} castShadow receiveShadow>
        <coneGeometry args={[0.75, 1.4, 7]} />
        <meshStandardMaterial color="#ffffff" roughness={0.94} flatShading />
      </instancedMesh>
      <instancedMesh ref={blossomRef} args={[undefined, undefined, counts.blossom]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.9, 1]} />
        <meshStandardMaterial color="#ffffff" roughness={0.9} flatShading />
      </instancedMesh>
      <instancedMesh ref={willowRef} args={[undefined, undefined, counts.willow]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.9, 1]} />
        <meshStandardMaterial color="#ffffff" roughness={0.94} flatShading />
      </instancedMesh>
      <instancedMesh ref={bushRef} args={[undefined, undefined, counts.bushes]} receiveShadow>
        <icosahedronGeometry args={[0.5, 1]} />
        <meshStandardMaterial color="#ffffff" roughness={0.95} flatShading />
      </instancedMesh>
      <instancedMesh ref={flowerRef} args={[undefined, undefined, counts.flowers]}>
        <icosahedronGeometry args={[0.08, 0]} />
        <meshStandardMaterial color="#ffffff" roughness={0.85} flatShading />
      </instancedMesh>
      <instancedMesh ref={grassRef} args={[undefined, undefined, counts.grass]}>
        <coneGeometry args={[0.1, 0.34, 4]} />
        <meshStandardMaterial color="#ffffff" roughness={0.95} flatShading />
      </instancedMesh>

      {HERO_TREES.map((tree, index) => (
        <HeroTree key={`${tree.x}-${tree.z}`} tree={tree} index={index} />
      ))}
    </group>
  );
}

function HeroTree({ tree, index }) {
  const group = useRef();
  const phase = index * 1.3;
  useFrame(({ clock }) => {
    if (!group.current) return;
    const t = clock.elapsedTime;
    group.current.rotation.z = Math.sin(t * 0.6 + phase) * 0.014;
    group.current.rotation.x = Math.cos(t * 0.5 + phase) * 0.01;
  });
  const isBlossom = tree.kind === "blossom";
  const isWillow = tree.kind === "willow";
  const isPine = tree.kind === "pine";
  const color = isBlossom ? C.blossom : isWillow ? "#9fbf6a" : isPine ? "#62864a" : C.foliage[1];

  return (
    <group ref={group} position={[tree.x, 0, tree.z]} scale={tree.scale}>
      <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.11, 0.2, 1.8, 7]} />
        <meshStandardMaterial color={C.trunk} roughness={0.95} />
      </mesh>
      {isPine ? (
        <>
          {[0, 1, 2].map((layer) => (
            <mesh key={layer} position={[0, 1.75 + layer * 0.55, 0]} castShadow>
              <coneGeometry args={[1.0 - layer * 0.2, 1.3 - layer * 0.15, 7]} />
              <meshStandardMaterial color={layer % 2 ? C.foliage[3] : color} flatShading roughness={0.94} />
            </mesh>
          ))}
        </>
      ) : (
        <>
          <mesh position={[0, 2.2, 0]} castShadow>
            <icosahedronGeometry args={[1.2, 1]} />
            <meshStandardMaterial color={color} flatShading roughness={0.9} />
          </mesh>
          <mesh position={[0.65, 1.9, 0.3]} castShadow>
            <icosahedronGeometry args={[0.78, 1]} />
            <meshStandardMaterial color={isBlossom ? C.flowerPink : C.foliage[2]} flatShading roughness={0.9} />
          </mesh>
          <mesh position={[-0.6, 1.8, -0.25]} castShadow>
            <icosahedronGeometry args={[0.74, 1]} />
            <meshStandardMaterial color={isWillow ? "#b2cd81" : C.foliage[0]} flatShading roughness={0.9} />
          </mesh>
          {isWillow && [0, 1, 2, 3].map((drop) => (
            <mesh key={drop} position={[Math.cos(drop * 1.7) * 0.9, 1.15, Math.sin(drop * 1.7) * 0.9]} castShadow>
              <coneGeometry args={[0.18, 1.2, 5]} />
              <meshStandardMaterial color="#93b862" flatShading roughness={0.94} />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
}
