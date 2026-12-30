import { useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Buildings and scenery are authored as hundreds of tiny meshes (frames, sills, panes,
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
    const ownedMaterials = [];

    group.traverseVisible((object) => {
      if (!object.isMesh || object.isInstancedMesh || object.isSkinnedMesh) return;
      // Water, fountain jets and moving props keep their own hierarchy.
      for (let node = object; node !== group; node = node.parent) {
        if (node.userData.noStaticMerge) return;
      }
      if (Array.isArray(object.material)) return;
      if (!object.material || object.material.transparent || object.material.depthWrite === false) return;
      if (!object.material.isMeshStandardMaterial && !object.material.isMeshBasicMaterial) return;
      const geometry = object.geometry;
      if (!geometry?.attributes?.position || geometry.morphAttributes?.position) return;

      const attributeKey = Object.keys(geometry.attributes).sort().join(",");
      const materialKey = [
        object.material.type,
        object.material.vertexColors || geometry.hasAttribute("color") ? object.material.color.toArray().join(",") : "",
        object.material.vertexColors,
        object.material.toneMapped,
        object.material.depthTest,
        object.renderOrder,
        object.material.roughness ?? "",
        object.material.metalness ?? "",
        object.material.emissive?.toArray().join(",") || "",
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
      const indexed = bucket.items.every(({ object }) => object.geometry.index);
      const vertexColors = !bucket.material.vertexColors && !bucket.items[0].object.geometry.hasAttribute("color")
        && bucket.items.some(({ object }) => !object.material.color.equals(bucket.material.color));
      for (const item of bucket.items) {
        const source = item.object.geometry;
        // Cloning the primitive would build a second box/sphere before copying its attributes.
        const geometry = !indexed && source.index ? source.toNonIndexed() : new THREE.BufferGeometry().copy(source);
        if (vertexColors) {
          // Three stores these colours in linear space. Keep the full floats
          // to avoid quantizing subtle differences between adjacent trims.
          const colors = new Float32Array(geometry.attributes.position.count * 3);
          for (let i = 0; i < colors.length; i += 3) item.object.material.color.toArray(colors, i);
          geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        }
        geometry.applyMatrix4(item.matrix);
        geometries.push(geometry);
      }
      const mergedGeometry = mergeGeometries(geometries, false);
      geometries.forEach((geometry) => geometry.dispose());
      if (!mergedGeometry) return;
      mergedGeometry.computeBoundingSphere();
      mergedGeometry.computeBoundingBox();

      const material = vertexColors ? bucket.material.clone() : bucket.material;
      if (vertexColors) {
        material.color.set(0xffffff);
        material.vertexColors = true;
      }
      const mesh = new THREE.Mesh(mergedGeometry, material);
      mesh.renderOrder = bucket.items[0].object.renderOrder;
      if (vertexColors) ownedMaterials.push(material);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      mesh.matrixAutoUpdate = false;
      mergedGroup.add(mesh);
      bucket.items.forEach(({ object }) => {
        // Three's raycaster still visits invisible meshes. Only the merged
        // geometry should participate in hits and per-frame transforms.
        originals.push({ object, mask: object.layers.mask, local: object.matrixAutoUpdate, world: object.matrixWorldAutoUpdate });
        object.visible = false;
        object.layers.disableAll();
        object.matrixAutoUpdate = object.matrixWorldAutoUpdate = false;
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
      ownedMaterials.forEach(material => material.dispose());
      originals.forEach(({ object, mask, local, world }) => {
        object.visible = true;
        object.layers.mask = mask;
        object.matrixAutoUpdate = local;
        object.matrixWorldAutoUpdate = world;
        object.matrixWorldNeedsUpdate = true;
      });
    };
  }, [gl, id]);

  return <group ref={root}>{children}</group>;
}
