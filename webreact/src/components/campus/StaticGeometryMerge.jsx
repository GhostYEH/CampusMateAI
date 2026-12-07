import { useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Buildings are authored as hundreds of tiny meshes (frames, sills, panes,
 * trims). Merge their opaque parts into one mesh per material signature so a
 * scene of 24 buildings does not cost thousands of draw calls every frame.
 * The group keeps the original click handlers because the merged mesh is added
 * underneath the same building group.
 */
export default function StaticGeometryMerge({ children, id }) {
  const root = useRef(null);
  const gl = useThree((state) => state.gl);

  useLayoutEffect(() => {
    const group = root.current;
    if (!group) return undefined;

    group.updateWorldMatrix(true, true);
    const inverseRoot = group.matrixWorld.clone().invert();
    const buckets = new Map();
    const originals = [];

    group.traverse((object) => {
      if (!object.isMesh || object.isInstancedMesh || object.isSkinnedMesh) return;
      if (!object.visible || object.userData.noStaticMerge) return;
      if (Array.isArray(object.material)) return;
      if (!object.material || object.material.transparent || object.material.depthWrite === false) return;
      const geometry = object.geometry;
      if (!geometry?.attributes?.position || geometry.morphAttributes?.position) return;

      const attributeKey = Object.keys(geometry.attributes).sort().join(",");
      const materialKey = [
        object.material.type,
        object.material.color?.getHexString() || "",
        object.material.roughness ?? "",
        object.material.metalness ?? "",
        object.material.emissive?.getHexString() || "",
        object.material.emissiveIntensity ?? "",
        object.material.opacity,
        object.material.side,
        object.material.alphaTest,
        object.material.flatShading ? "flat" : "smooth",
        object.material.map?.uuid || "",
        object.material.emissiveMap?.uuid || "",
        attributeKey,
        object.castShadow ? "cast" : "",
        object.receiveShadow ? "receive" : "",
      ].join("|");

      let bucket = buckets.get(materialKey);
      if (!bucket) {
        bucket = {
          material: object.material,
          castShadow: object.castShadow,
          receiveShadow: object.receiveShadow,
          items: [],
        };
        buckets.set(materialKey, bucket);
      }
      bucket.items.push({
        object,
        matrix: new THREE.Matrix4().multiplyMatrices(inverseRoot, object.matrixWorld),
      });
    });

    const mergedGroup = new THREE.Group();
    mergedGroup.name = `static-merged-${id}`;

    buckets.forEach((bucket) => {
      if (bucket.items.length < 2) return;
      const geometries = [];
      for (const item of bucket.items) {
        const source = item.object.geometry;
        const geometry = source.index ? source.toNonIndexed() : source.clone();
        geometry.applyMatrix4(item.matrix);
        geometries.push(geometry);
      }
      const mergedGeometry = mergeGeometries(geometries, false);
      geometries.forEach((geometry) => geometry.dispose());
      if (!mergedGeometry) return;
      mergedGeometry.computeBoundingSphere();
      mergedGeometry.computeBoundingBox();

      const mesh = new THREE.Mesh(mergedGeometry, bucket.material);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      mesh.matrixAutoUpdate = false;
      mergedGroup.add(mesh);
      bucket.items.forEach((item) => {
        item.object.visible = false;
        originals.push(item.object);
      });
    });

    if (mergedGroup.children.length) {
      group.add(mergedGroup);
    }
    // Assets can finish mounting after the first shadow pass; rebuild once even
    // when a small model had nothing worth merging.
    gl.shadowMap.needsUpdate = true;

    return () => {
      group.remove(mergedGroup);
      mergedGroup.traverse((object) => {
        if (object.isMesh) object.geometry.dispose();
      });
      originals.forEach((object) => {
        object.visible = true;
      });
    };
  }, [gl, id]);

  return <group ref={root}>{children}</group>;
}
