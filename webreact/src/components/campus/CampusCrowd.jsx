import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import { NPC_ROUTES } from "../../features/campus/campusLayout.js";

const JACKETS = ["#6d97c8", "#d9a88e", "#9dc2b0", "#9b8fc4", "#f0c96e", "#7fa68a", "#e08c74", "#c7d3dd"];
const PANTS = ["#4f5a66", "#5a5147", "#3f4a56", "#6b6257"];
const HAIRS = ["#3a2c24", "#4b382c", "#2d2622", "#5b4433"];
const SKINS = ["#f0c9a5", "#e8bb95", "#f6d7b8", "#d9a77f"];

function mulberry32(seed) {
  let value = seed;
  return () => {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function routeLength(points) {
  let total = 0;
  const segments = [];
  for (let index = 0; index < points.length; index += 1) {
    const [ax, az] = points[index];
    const [bx, bz] = points[(index + 1) % points.length];
    const length = Math.hypot(bx - ax, bz - az);
    segments.push({ ax, az, bx, bz, length, start: total });
    total += length;
  }
  return { total, segments };
}

function sampleRoute(route, distance) {
  const { total, segments } = route;
  let d = ((distance % (total * 2)) + total * 2) % (total * 2);
  let reverse = false;
  if (d > total) {
    d = total * 2 - d;
    reverse = true;
  }
  for (const segment of segments) {
    if (d <= segment.start + segment.length || segment === segments[segments.length - 1]) {
      const t = segment.length ? (d - segment.start) / segment.length : 0;
      const x = segment.ax + (segment.bx - segment.ax) * t;
      const z = segment.az + (segment.bz - segment.az) * t;
      let dx = segment.bx - segment.ax;
      let dz = segment.bz - segment.az;
      if (reverse) {
        dx *= -1;
        dz *= -1;
      }
      return { x, z, dx, dz };
    }
  }
  return { x: route.points[0][0], z: route.points[0][1], dx: 0, dz: 1 };
}

export default function CampusCrowd({ count = 60 }) {
  const torsoRef = useRef();
  const headRef = useRef();
  const hairRef = useRef();
  const legLeftRef = useRef();
  const legRightRef = useRef();
  const armLeftRef = useRef();
  const armRightRef = useRef();
  const bagRef = useRef();

  const people = useMemo(() => {    const random = mulberry32(771203);
    const routes = NPC_ROUTES.map((points) => ({ points, ...routeLength(points) }));
    return Array.from({ length: count }, (_, index) => {
      const route = routes[index % routes.length];
      return {
        route,
        offset: random() * route.total * 2,
        speed: 0.55 + random() * 0.55,
        scale: 0.88 + random() * 0.2,
        phase: random() * Math.PI * 2,
        jacket: JACKETS[Math.floor(random() * JACKETS.length)],
        pants: PANTS[Math.floor(random() * PANTS.length)],
        hair: HAIRS[Math.floor(random() * HAIRS.length)],
        skin: SKINS[Math.floor(random() * SKINS.length)],
        bag: random() > 0.35,
      };
    });
  }, [count]);

  useLayoutEffect(() => {
    const color = new THREE.Color();
    people.forEach((person, index) => {
      [
        [torsoRef.current, person.jacket],
        [headRef.current, person.skin],
        [hairRef.current, person.hair],
        [legLeftRef.current, person.pants],
        [legRightRef.current, person.pants],
        [armLeftRef.current, person.jacket],
        [armRightRef.current, person.jacket],
        [bagRef.current, person.bag ? "#c98c72" : person.jacket],
      ].forEach(([mesh, hex]) => {
        if (!mesh) return;
        color.set(hex);
        mesh.setColorAt(index, color);
      });
    });
    [
      torsoRef, headRef, hairRef, legLeftRef, legRightRef, armLeftRef, armRightRef, bagRef,
    ].forEach((ref) => {
      if (ref.current?.instanceColor) ref.current.instanceColor.needsUpdate = true;
    });
  }, [people]);

  const legGeometry = useMemo(() => {
    const geometry = new THREE.BoxGeometry(0.075, 0.55, 0.075);
    geometry.translate(0, -0.275, 0);
    return geometry;
  }, []);

  const armGeometry = useMemo(() => {
    const geometry = new THREE.BoxGeometry(0.06, 0.3, 0.06);
    geometry.translate(0, -0.15, 0);
    return geometry;
  }, []);

  const scratch = useMemo(
    () => ({
      root: new THREE.Object3D(),
      part: new THREE.Object3D(),
      matrix: new THREE.Matrix4(),
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      scale: new THREE.Vector3(),
      legQuat: new THREE.Quaternion(),
      armQuat: new THREE.Quaternion(),
      axisX: new THREE.Vector3(1, 0, 0),
    }),
    [],
  );

  const setPart = (ref, index, local, quat = null, scale = 1) => {
    const { root, part, matrix } = scratch;
    part.position.set(local[0], local[1], local[2]);
    part.quaternion.copy(quat || scratch.quaternion.identity());
    part.scale.setScalar(scale);
    part.updateMatrix();
    matrix.multiplyMatrices(root.matrix, part.matrix);
    ref.current.setMatrixAt(index, matrix);
  };

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const { root } = scratch;
    people.forEach((person, index) => {
      const distance = person.offset + t * person.speed;
      const sample = sampleRoute(person.route, distance);
      const yaw = Math.atan2(sample.dx, sample.dz);
      const bob = Math.sin(distance * 12) * 0.018;
      root.position.set(sample.x, bob, sample.z);
      root.rotation.set(0, yaw, 0);
      root.scale.setScalar(person.scale);
      root.updateMatrix();

      const swing = Math.sin(distance * 9.5) * 0.62;
      scratch.legQuat.setFromAxisAngle(scratch.axisX, swing);
      scratch.armQuat.setFromAxisAngle(scratch.axisX, -swing * 0.8);

      setPart(torsoRef, index, [0, 0.84, 0], null, 1);
      setPart(headRef, index, [0, 1.19, 0.01], null, 1);
      setPart(hairRef, index, [0, 1.24, -0.015], null, 0.98);
      setPart(legLeftRef, index, [-0.075, 0.58, 0], scratch.legQuat, 1);
      setPart(legRightRef, index, [0.075, 0.58, 0], scratch.legQuat.clone().setFromAxisAngle(scratch.axisX, -swing), 1);
      setPart(armLeftRef, index, [-0.17, 1.05, 0], scratch.armQuat, 1);
      setPart(armRightRef, index, [0.17, 1.05, 0], scratch.armQuat.clone().setFromAxisAngle(scratch.axisX, swing * 0.8), 1);
      if (person.bag) setPart(bagRef, index, [0, 0.88, -0.14], null, 1);
      else setPart(bagRef, index, [0, 0.88, -0.14], null, 0.0001);
    });

    [
      torsoRef, headRef, hairRef, legLeftRef, legRightRef, armLeftRef, armRightRef, bagRef,
    ].forEach((ref) => {
      if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    });
  });

  return (
    <group>
      <instancedMesh ref={torsoRef} args={[undefined, undefined, count]} castShadow frustumCulled={false}>
        <capsuleGeometry args={[0.115, 0.26, 3, 8]} />
        <meshStandardMaterial color="#ffffff" roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={headRef} args={[undefined, undefined, count]} castShadow frustumCulled={false}>
        <sphereGeometry args={[0.105, 10, 8]} />
        <meshStandardMaterial color="#ffffff" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={hairRef} args={[undefined, undefined, count]} castShadow frustumCulled={false}>
        <sphereGeometry args={[0.108, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65]} />
        <meshStandardMaterial color="#ffffff" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={legLeftRef} args={[legGeometry, undefined, count]} castShadow frustumCulled={false}>\n        <meshStandardMaterial color="#ffffff" roughness={0.9} />\n      </instancedMesh>
      <instancedMesh ref={legRightRef} args={[legGeometry, undefined, count]} castShadow frustumCulled={false}>\n        <meshStandardMaterial color="#ffffff" roughness={0.9} />\n      </instancedMesh>
      <instancedMesh ref={armLeftRef} args={[armGeometry, undefined, count]} castShadow frustumCulled={false}>\n        <meshStandardMaterial color="#ffffff" roughness={0.9} />\n      </instancedMesh>
      <instancedMesh ref={armRightRef} args={[armGeometry, undefined, count]} castShadow frustumCulled={false}>\n        <meshStandardMaterial color="#ffffff" roughness={0.9} />\n      </instancedMesh>
      <instancedMesh ref={bagRef} args={[undefined, undefined, count]} castShadow frustumCulled={false}>
        <boxGeometry args={[0.22, 0.27, 0.11]} />
        <meshStandardMaterial color="#ffffff" roughness={0.88} />
      </instancedMesh>
    </group>
  );
}
