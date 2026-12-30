import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Billboard, ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import { getCampusClock } from "../../features/campus/campusClock.js";
import { campusEnvironment } from "../../features/campus/campusEnvironment.js";
import { MOON_DIRECTION, sampleCampusTime } from "./campusTimePalette.js";

const SKY_VERTEX = `
  varying vec3 vDirection;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vDirection = normalize(worldPosition.xyz - cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const SKY_FRAGMENT = `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uMoonColor;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uNight;
  uniform float uSunStrength;
  uniform float uTime;
  varying vec3 vDirection;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 dir = normalize(vDirection);
    float height = clamp(dir.y, -0.08, 1.0);
    vec3 sky = mix(uHorizon, uTop, smoothstep(0.0, 0.62, height));
    sky += uHorizon * 0.07 * exp(-abs(height) * 9.0);

    float sun = max(dot(dir, normalize(uSunDir)), 0.0);
    sky += uSunColor * pow(sun, 12.0) * 0.2 * uSunStrength;
    sky += uSunColor * smoothstep(0.99982, 0.99993, sun) * 1.7 * uSunStrength;

    float moon = max(dot(dir, normalize(uMoonDir)), 0.0);
    sky += uMoonColor * pow(moon, 26.0) * 0.12 * uNight;
    sky += uMoonColor * smoothstep(0.99986, 0.99995, moon) * 1.25 * uNight;

    if (uNight > 0.02 && dir.y > 0.01) {
      vec3 cell = floor(dir * 420.0);
      float seed = hash31(cell);
      float star = smoothstep(0.9962, 0.9996, seed);
      float twinkle = 0.68 + 0.32 * sin(uTime * 1.6 + seed * 42.0);
      float horizonFade = smoothstep(0.02, 0.42, dir.y);
      sky += vec3(0.94, 0.95, 0.88) * star * twinkle * uNight * (0.3 + 0.7 * horizonFade);
    }

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WARM_GLOW = new THREE.Color("#ffc06d");
const TEMP_SUN_DIR = new THREE.Vector3();

function StarField() {
  const material = useRef(null);
  const geometry = useMemo(() => {
    let seed = 7951;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const count = 1000;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      const y = 0.04 + random() * 0.95;
      const radius = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = random() * Math.PI * 2;
      positions[index * 3] = Math.cos(angle) * radius * 152;
      positions[index * 3 + 1] = y * 152;
      positions[index * 3 + 2] = Math.sin(angle) * radius * 152;
    }
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return buffer;
  }, []);

  useFrame(() => {
    if (material.current) {
      material.current.visible = campusEnvironment.night > 0;
      material.current.opacity = campusEnvironment.night * 0.88;
    }
  });

  return (
    <points geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        ref={material}
        color="#f7f2dc"
        size={2.1}
        sizeAttenuation={false}
        transparent
        opacity={0}
        depthWrite={false}
        fog={false}
        toneMapped={false}
      />
    </points>
  );
}

function Fireflies({ reducedMotion }) {  const material = useRef(null);
  const group = useRef(null);
  const geometry = useMemo(() => {
    let seed = 1459;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const count = 120;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      const clusters = [[-3, 15.2, 11], [-8, 8, 7], [-13, 19, 6], [18, 17, 7]];
      const cluster = clusters[index % clusters.length];
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * cluster[2];
      positions[index * 3] = cluster[0] + Math.cos(angle) * radius;
      positions[index * 3 + 1] = 0.35 + random() * 2.4;
      positions[index * 3 + 2] = cluster[1] + Math.sin(angle) * radius * 0.72;
    }
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return buffer;
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (material.current) {
      material.current.visible = campusEnvironment.night > 0;
      material.current.opacity = campusEnvironment.night * (0.55 + Math.sin(t * 1.35) * 0.12);
    }
    if (group.current && !reducedMotion) {
      group.current.rotation.y = Math.sin(t * 0.08) * 0.035;
      group.current.position.y = Math.sin(t * 0.6) * 0.06;
    }
  });

  return (
    <group ref={group}>
      <points geometry={geometry} frustumCulled={false}>
        <pointsMaterial
          ref={material}
          color="#ffd489"
          size={2.6}
          sizeAttenuation={false}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </points>
    </group>
  );
}

const MOON_FORWARD = new THREE.Vector3();
const MOON_RIGHT = new THREE.Vector3();
const MOON_UP = new THREE.Vector3();

function createMoonTexture() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(46, 42, 8, 64, 64, 64);
  gradient.addColorStop(0, "#fdf9e9");
  gradient.addColorStop(0.68, "#f2ecd8");
  gradient.addColorStop(1, "#ddd5c0");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);

  const craters = [
    [42, 46, 14, 0.16],
    [78, 38, 8, 0.13],
    [72, 82, 17, 0.14],
    [36, 86, 9, 0.12],
    [94, 68, 6, 0.1],
    [56, 60, 5, 0.09],
  ];
  for (const [x, y, radius, alpha] of craters) {
    const crater = context.createRadialGradient(x - radius * 0.3, y - radius * 0.3, 1, x, y, radius);
    crater.addColorStop(0, `rgba(157, 151, 133, ${alpha * 0.55})`);
    crater.addColorStop(0.72, `rgba(167, 160, 141, ${alpha})`);
    crater.addColorStop(1, "rgba(255, 252, 238, 0)");
    context.fillStyle = crater;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function createMoonGlowTexture() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const glow = context.createRadialGradient(64, 64, 4, 64, 64, 64);
  glow.addColorStop(0, "rgba(226, 235, 255, 0.62)");
  glow.addColorStop(0.22, "rgba(210, 224, 252, 0.3)");
  glow.addColorStop(0.55, "rgba(190, 208, 246, 0.1)");
  glow.addColorStop(1, "rgba(180, 200, 240, 0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function MoonBillboard() {
  const group = useRef(null);
  const disc = useRef(null);
  const halo = useRef(null);
  const { camera } = useThree();
  const texture = useMemo(createMoonTexture, []);
  const glowTexture = useMemo(createMoonGlowTexture, []);

  useEffect(() => () => {
    texture?.dispose();
    glowTexture?.dispose();
  }, [texture, glowTexture]);

  useFrame(() => {
    if (!group.current) return;
    camera.getWorldDirection(MOON_FORWARD);
    MOON_RIGHT.crossVectors(MOON_FORWARD, camera.up).normalize();
    MOON_UP.crossVectors(MOON_RIGHT, MOON_FORWARD).normalize();
    group.current.position
      .copy(camera.position)
      .addScaledVector(MOON_FORWARD, 122)
      .addScaledVector(MOON_UP, 8.4)
      .addScaledVector(MOON_RIGHT, 5.2);
    const night = campusEnvironment.night;
    group.current.visible = night > 0.015;
    if (disc.current) disc.current.opacity = Math.min(1, night * 1.15);
    if (halo.current) halo.current.opacity = night * 0.5;
  });

  return (
    <group ref={group} visible={false}>
      <Billboard>
        <mesh>
          <circleGeometry args={[1.2, 40]} />
          <meshBasicMaterial
            ref={disc}
            map={texture}
            color="#ffffff"
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0, -0.02]}>
          <planeGeometry args={[9, 9]} />
          <meshBasicMaterial
            ref={halo}
            map={glowTexture}
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      </Billboard>
    </group>
  );
}

export default function CampusAtmosphere({ reducedMotion = false }) {
  const { scene, gl } = useThree();
  const ambient = useRef(null);
  const hemisphere = useRef(null);
  const keyLight = useRef(null);
  const fillLight = useRef(null);
  const rimLight = useRef(null);
  const nightLights = useRef(null);
  const libraryLight = useRef(null);
  const canteenLight = useRef(null);
  const plazaLight = useRef(null);
  const lakeLight = useRef(null);
  const sportsLight = useRef(null);
  const gymLight = useRef(null);
  const gateLight = useRef(null);
  const researchLight = useRef(null);
  const contactRef = useRef(null);
  const glowMaterials = useRef([]);
  const contactMaterials = useRef([]);
  const visual = useRef(null);
  const shadowPlaced = useRef(false);

  const skyUniforms = useMemo(() => ({
    uTop: { value: new THREE.Color("#b9d9ee") },
    uHorizon: { value: new THREE.Color("#f9f1e1") },
    uSunColor: { value: new THREE.Color("#fff3d6") },
    uMoonColor: { value: new THREE.Color("#e8e4cf") },
    uSunDir: { value: new THREE.Vector3(2, 27, 10).normalize() },
    uMoonDir: { value: MOON_DIRECTION.clone() },
    uNight: { value: 0 },
    uSunStrength: { value: 1 },
    uTime: { value: 0 },
  }), []);

  const skyGeometry = useMemo(() => new THREE.SphereGeometry(168, 48, 32), []);

  useEffect(() => {
    const glows = new Map();
    const contacts = new Map();
    const scan = () => {
      scene.traverseVisible((object) => {
        if (!object.isMesh) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (!material) continue;
          if (
            !glows.has(material.uuid) &&
            material.isMeshStandardMaterial &&
            material.emissive &&
            material.emissive.getHex() !== 0
          ) {
            glows.set(material.uuid, {
              material,
              baseIntensity: material.emissiveIntensity,
              baseColor: material.emissive.clone(),
            });
          }
          if (
            !contacts.has(material.uuid) &&
            material.opacity !== undefined &&
            material.transparent &&
            material.opacity > 0.05 &&
            material.depthWrite === false
          ) {
            contacts.set(material.uuid, { material, baseOpacity: material.opacity });
          }
        }
      });
      glowMaterials.current = [...glows.values()];
      contactMaterials.current = [...contacts.values()];
    };
    scan();
    const t1 = setTimeout(scan, 400);
    const t2 = setTimeout(scan, 1800);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [scene]);

  useFrame((state, delta) => {
    const clock = getCampusClock();
    const sample = sampleCampusTime(clock.progress);
    campusEnvironment.night = sample.night;
    campusEnvironment.progress = clock.progress;

    if (!visual.current) {
      visual.current = {
        top: sample.top.clone(),
        horizon: sample.horizon.clone(),
        sun: sample.sun.clone(),
        key: sample.key.clone(),
        ambient: sample.ambient.clone(),
        hemiSky: sample.hemiSky.clone(),
        hemiGround: sample.hemiGround.clone(),
        fill: sample.fill.clone(),
        sunPosition: sample.sunPosition.clone(),
        keyIntensity: sample.keyIntensity,
        ambientIntensity: sample.ambientIntensity,
        hemiIntensity: sample.hemiIntensity,
        fillIntensity: sample.fillIntensity,
        sunStrength: sample.sunStrength,
        night: sample.night,
        exposure: sample.exposure,
      };
    }

    const view = visual.current;
    const blend = reducedMotion ? 1 : 1 - Math.exp(-delta * 4.2);
    view.top.lerp(sample.top, blend);
    view.horizon.lerp(sample.horizon, blend);
    view.sun.lerp(sample.sun, blend);
    view.key.lerp(sample.key, blend);
    view.ambient.lerp(sample.ambient, blend);
    view.hemiSky.lerp(sample.hemiSky, blend);
    view.hemiGround.lerp(sample.hemiGround, blend);
    view.fill.lerp(sample.fill, blend);
    view.sunPosition.lerp(sample.sunPosition, blend);
    view.keyIntensity += (sample.keyIntensity - view.keyIntensity) * blend;
    view.ambientIntensity += (sample.ambientIntensity - view.ambientIntensity) * blend;
    view.hemiIntensity += (sample.hemiIntensity - view.hemiIntensity) * blend;
    view.fillIntensity += (sample.fillIntensity - view.fillIntensity) * blend;
    view.sunStrength += (sample.sunStrength - view.sunStrength) * blend;
    view.night += (sample.night - view.night) * blend;
    view.exposure += (sample.exposure - view.exposure) * blend;

    skyUniforms.uTop.value.copy(view.top);
    skyUniforms.uHorizon.value.copy(view.horizon);
    skyUniforms.uSunColor.value.copy(view.sun);
    skyUniforms.uNight.value = view.night;
    skyUniforms.uSunStrength.value = view.sunStrength;
    skyUniforms.uTime.value = state.clock.elapsedTime;
    TEMP_SUN_DIR.copy(view.sunPosition).normalize();
    skyUniforms.uSunDir.value.copy(TEMP_SUN_DIR);

    if (ambient.current) {
      ambient.current.color.copy(view.ambient);
      ambient.current.intensity = view.ambientIntensity;
    }
    if (hemisphere.current) {
      hemisphere.current.color.copy(view.hemiSky);
      hemisphere.current.groundColor.copy(view.hemiGround);
      hemisphere.current.intensity = view.hemiIntensity;
    }
    if (keyLight.current) {
      keyLight.current.color.copy(view.key);
      keyLight.current.intensity = view.keyIntensity;
      // Keep the shadow-casting sun fixed. The clock still tints the sky and
      // changes light colour, but rotating the shadow map with it made every
      // facade and road edge crawl several times per second.
      if (!shadowPlaced.current) {
        keyLight.current.position.set(2, 27, 10);
        shadowPlaced.current = true;
        gl.shadowMap.needsUpdate = true;
      }
    }
    if (fillLight.current) {
      fillLight.current.color.copy(view.fill);
      fillLight.current.intensity = view.fillIntensity;
    }
    if (rimLight.current) {
      rimLight.current.color.copy(view.sun);
      rimLight.current.intensity = view.fillIntensity * 0.9;
    }

    // Finish the exponential fade so the daytime shader drops all eight lights.
    const warmPool = sample.night === 0 && view.night < 1e-6 ? 0 : view.night;
    if (nightLights.current) nightLights.current.visible = warmPool > 0;
    if (libraryLight.current) libraryLight.current.intensity = warmPool * 15;
    if (canteenLight.current) canteenLight.current.intensity = warmPool * 10;
    if (plazaLight.current) plazaLight.current.intensity = warmPool * 9;
    if (lakeLight.current) lakeLight.current.intensity = warmPool * 11;
    if (sportsLight.current) sportsLight.current.intensity = warmPool * 14;
    if (gymLight.current) gymLight.current.intensity = warmPool * 9;
    if (gateLight.current) gateLight.current.intensity = warmPool * 8;
    if (researchLight.current) researchLight.current.intensity = warmPool * 10;

    for (const entry of glowMaterials.current) {
      entry.material.emissive.copy(entry.baseColor).lerp(WARM_GLOW, view.night * 0.62);
      entry.material.emissiveIntensity = entry.baseIntensity * (0.55 + view.night * 3);
    }
    for (const entry of contactMaterials.current) {
      entry.material.opacity = entry.baseOpacity * (1 - view.night * 0.35);
    }

    gl.toneMappingExposure = view.exposure;
  });

  return (
    <>
      <mesh geometry={skyGeometry} frustumCulled={false} renderOrder={100}>
        <shaderMaterial
          uniforms={skyUniforms}
          vertexShader={SKY_VERTEX}
          fragmentShader={SKY_FRAGMENT}
          side={THREE.BackSide}
          depthWrite={false}
          toneMapped
        />
      </mesh>

      <ambientLight ref={ambient} intensity={0.7} color="#fff9ef" />
      <hemisphereLight ref={hemisphere} args={["#e6f4ff", "#d5c8a8", 0.95]} />
      <directionalLight
        ref={keyLight}
        castShadow
        position={[2, 27, 10]}
        intensity={2.3}
        color="#fff5df"
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-48}
        shadow-camera-right={48}
        shadow-camera-top={38}
        shadow-camera-bottom={-38}
        shadow-camera-near={1}
        shadow-camera-far={180}
        shadow-bias={-0.0007}
        shadow-normalBias={0.07}
      />
      <directionalLight ref={fillLight} position={[-22, 14, -18]} intensity={0.34} color="#eaf3ff" />
      <directionalLight ref={rimLight} position={[-8, 10, 24]} intensity={0.3} color="#fff4e4" />

      <group ref={nightLights}>
        <pointLight ref={libraryLight} position={[0, 3.4, -14.5]} color="#ffc780" intensity={0} distance={18} decay={2} />
        <pointLight ref={canteenLight} position={[-18, 2.6, 10]} color="#ffd494" intensity={0} distance={13} decay={2} />
        <pointLight ref={plazaLight} position={[0, 2.6, 1.2]} color="#ffd7a1" intensity={0} distance={13} decay={2} />
        <pointLight ref={lakeLight} position={[-3, 1.8, 15.2]} color="#ffcf8c" intensity={0} distance={16} decay={2} />
        <pointLight ref={sportsLight} position={[19, 5.2, 16]} color="#fff0c8" intensity={0} distance={22} decay={2} />
        <pointLight ref={gymLight} position={[29.5, 3.4, 17.5]} color="#ffd9a0" intensity={0} distance={13} decay={2} />
        <pointLight ref={gateLight} position={[0, 3.8, 24.8]} color="#ffca84" intensity={0} distance={14} decay={2} />
        <pointLight ref={researchLight} position={[26, 3.2, -11]} color="#ffd7a6" intensity={0} distance={16} decay={2} />
      </group>

      <StarField />
      <MoonBillboard />
      <Fireflies reducedMotion={reducedMotion} />

      <group ref={contactRef}>
        <ContactShadows
          frames={1}
          position={[0, -3.0, 0]}
          scale={96}
          blur={3.2}
          opacity={0.24}
          far={7}
          resolution={768}
          color="#7d7666"
        />
      </group>
    </>
  );
}
