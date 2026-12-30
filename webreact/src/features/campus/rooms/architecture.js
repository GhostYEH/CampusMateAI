import * as THREE from "three";
import { floorPlans } from "./floorPlans.js";
import { campusVista } from "./campusVista.js";
import { sideBays } from "./sideBays.js";
import { installFloor } from "./flooring.js";
import { hallArchitecture } from "./hallDetails.js";
import { gardenWall } from "./gardenRooms.js";
import { draftingStudio, machineShop, observatory } from "./instrumentRooms.js";
import { campusWall } from "./campusWall.js";
import { gold, group, ink, ivory, softLight, teal, walnut } from "./roomKit.js";

const daylight = {
  dawn: ["#ffe4a7", "#eca1a2", "#fcd5c5", 1.68, 2.6, .96],
  day: ["#e5fcff", "#7bcfe9", "#fff6e8", 1.54, 1.89, .43],
  dusk: ["#ffd87a", "#c07588", "#ffc58b", 1.32, 2.1, 1.58],
  night: ["#4d87ab", "#13244b", "#94b8ef", 1.02, .94, 2.07],
};

export function buildInterior(scene, kit, furnishings, room) {
  const { post, ball, rod, animate, random } = kit;
  const { plant } = furnishings;
  const terrace = room.id === "commons";
  const conservatory = room.id === "greenhouse", stars = room.id === "lab";
  const workshop = room.id === "atelier";
  const trim = workshop || stars ? ink : walnut;
  const sky = new THREE.HemisphereLight(0xfff9ee, 0xab9285, 1.8);
  const sun = new THREE.DirectionalLight(0xffedcd, 2.5);
  sun.position.set(5, 9, 3.6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: .1, far: 26 });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .017;
  sun.shadow.radius = 1.8;
  const lampLight = new THREE.PointLight(0xffac58, 1.7, 11, 1.2);
  lampLight.position.set(0, 3.35, -1);
  const rim = new THREE.DirectionalLight(0xa7eaff, 1.19);
  rim.position.set(4, 5, -6);
  scene.add(sky, sun, lampLight, rim);

  // Real openings in the wall. The terrain is several metres behind the
  // windows so it moves at a different speed when the camera turns.
  const outdoor = new THREE.Mesh(kit.plane, new THREE.ShaderMaterial({
    uniforms: { zenith: { value: new THREE.Color() }, haze: { value: new THREE.Color() } },
    vertexShader: "varying float h; void main(){h=position.y*62.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform vec3 zenith, haze;
      varying float h;
      void main(){
        gl_FragColor = vec4(mix(haze,zenith,smoothstep(-2.,6.,h)),1.);
        #include <colorspace_fragment>
      }`,
  }));
  // Only shade the sky through the openings left by the opaque room.
  outdoor.renderOrder = 1;
  outdoor.scale.set(100, 62, 1);
  outdoor.position.set(0, 0, -13);
  scene.add(outdoor);
  // The workshop has a solid wall, and the observatory has its own sky.
  const clouds = stars || workshop ? null : group(scene);
  const canopy = clouds && campusVista(scene, kit, clouds, room);
  if (clouds) {
    for (const x of [-8, -4, 1, 4, 6, 9]) {
      const y = 3.2 + random() * 3;
      for (let i = -1; i <= 1; i++) ball(clouds, ivory, x + i * .65, y, -11, .84, .53 - Math.abs(i) * .27, .6, "leaf");
    }
    animate(clouds, (p, time) => { p.position.x = Math.sin(time * .12) * 1.7; });
  }

  const sunlight = installFloor(scene, room, kit);
  if (stars) observatory(scene, kit, furnishings);
  else if (workshop) machineShop(scene, kit);
  else if (room.id === "studio") draftingStudio(scene, kit, furnishings);
  else if (conservatory || terrace) gardenWall(scene, kit, furnishings, conservatory, canopy);
  else campusWall(scene, kit, furnishings, room);
  hallArchitecture(scene, kit, room);

  sideBays(scene, kit, furnishings, room);
  if (conservatory || terrace) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < (terrace ? 3 : 6); i++) {
        plant(scene, side * (4.32 + random() * 2.31), 0, random() * 3.14 - 3.83, .87 + random() * .67, i % 2 === 0);
      }
    }
  }
  for (const [x, y, z] of floorPlans[room.id].lamps) {
    const suspension = group(scene, x, 8.2, z);
    rod(suspension, trim, [0, 0, 0], [0, y + .14 - 8.2, 0], .032);
    const light = group(suspension, 0, y + 2.69 - 8.2);
    post(light, teal, 0, -2.52, 0, .39, .25, "taper");
    post(light, gold, 0, -2.65, 0, .402, .039);
    ball(light, "#ffedac", 0, -2.69, 0, .236, .206, .236, "sphere", true);
    const halo = softLight(kit, "#ffbe6b", 1.68, .41, true);
    halo.position.set(0, -2.8, .26);
    light.add(halo);
    animate(suspension, (node, t) => {
      node.rotation.z = Math.sin(t * .92 + x * .43) * .037;
      halo.material.opacity = .28 + Math.cos(t * 1.6) * .047;
    });
  }
  // Light dust is one buffer and one draw, independent of display density.
  const dust = new THREE.BufferGeometry();
  dust.setAttribute("position", new THREE.Float32BufferAttribute(
    Array.from({ length: 110 }, () => [(random() - .5) * 13, random() * 6, random() * 8 - 4]).flat(), 3));
  const motes = new THREE.Points(dust, new THREE.PointsMaterial({ color: 0xffedb0, size: .046, transparent: true,
    opacity: .77, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(motes);
  animate(motes, (node, t) => {
    node.rotation.y = Math.sin(t * .09) * .53;
    node.position.y = Math.sin(t * .61) * .35;
    node.material.opacity = .5 + Math.sin(t) * .25;
  });
  // Interpolate actual light and sky colours as the shared campus clock
  // changes. The night-sky dome stays dark enough to read the constellations.
  const { haze, zenith } = outdoor.material.uniforms;
  const targetSky = new THREE.Color(), targetHaze = new THREE.Color(), targetSun = new THREE.Color();
  let skyPower, sunPower, lampPower, windowPower, lastTime = 0, initialized = false;
  function blend(amount) {
    sunlight.value += (windowPower - sunlight.value) * amount;
    haze.value.lerp(targetHaze, amount);
    zenith.value.lerp(targetSky, amount);
    sky.color.lerp(targetSun, amount);
    sun.color.copy(sky.color);
    sky.intensity += (skyPower - sky.intensity) * amount;
    sun.intensity += (sunPower - sun.intensity) * amount;
    lampLight.intensity += (lampPower * 6 - lampLight.intensity) * amount;
  }
  animate(outdoor, (_, time) => {
    blend(time === 0 ? 1 : 1 - Math.exp(-4.1 * Math.max(0, time - lastTime)));
    lastTime = time;
  });
  return phase => {
    const light = daylight[phase] || daylight.day;
    targetHaze.set(stars ? "#2c4557" : light[0]);
    targetSky.set(stars ? "#0c162d" : light[1]);
    targetSun.set(light[2]);
    [, , , skyPower, sunPower, lampPower] = light;
    windowPower = phase === "night" ? .09 : phase === "day" ? 1 : .67;
    if (stars) { skyPower *= .83; sunPower *= .89; lampPower *= .67; }
    if (clouds) clouds.visible = phase !== "night";
    if (!initialized) blend(1);
    initialized = true;
  };
}
