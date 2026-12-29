import * as THREE from "three";
import { gardenWall } from "./gardenRooms.js";
import { machineShop, observatory } from "./instrumentRooms.js";
import { campusWall } from "./campusWall.js";
import { brass, gold, group, ink, ivory, softLight, tau, teal, walnut } from "./roomKit.js";

const daylight = {
  dawn: ["#ffe4a7", "#eca1a2", "#fcd5c5", 1.68, 2.6, .96],
  day: ["#e5fcff", "#7bcfe9", "#fff9ec", 1.94, 2.25, .52],
  dusk: ["#ffd87a", "#c07588", "#ffc58b", 1.32, 2.1, 1.58],
  night: ["#4d87ab", "#13244b", "#98b4ff", 1.16, 1.2, 2.4],
};

export function buildInterior(scene, kit, furnishings, room) {
  const { box, post, ball, ring, rod, animate, random } = kit;
  const { plant, bench, pile, lamp } = furnishings;
  const { cloth } = room;
  const terrace = room.id === "commons";
  const conservatory = room.id === "greenhouse", stars = room.id === "lab";
  const library = ["archive", "registrar", "quarters"].includes(room.id);
  const workshop = ["atelier", "studio"].includes(room.id);
  const trim = workshop || stars ? ink : walnut;
  const mat = group(scene, 0, .018, .6);
  const sky = new THREE.HemisphereLight(0xfff9ee, 0xe0c4a0, 1.8);
  const sun = new THREE.DirectionalLight(0xffedcd, 2.5);
  sun.position.set(-4, 10, 4.5);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: .1, far: 26 });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .024;
  const lampLight = new THREE.PointLight(0xffac58, 1.7, 11, 1.2);
  lampLight.position.set(0, 3.35, -1);
  const rim = new THREE.DirectionalLight(0xa7eaff, 1.19);
  rim.position.set(4, 5, -6);
  scene.add(sky, sun, lampLight, rim);

  // Real openings in the wall. The terrain is several metres behind the
  // windows so it moves at a different speed when the camera turns.
  const outdoor = new THREE.Mesh(new THREE.PlaneGeometry(100, 62), new THREE.ShaderMaterial({
    uniforms: { zenith: { value: new THREE.Color() }, haze: { value: new THREE.Color() } },
    vertexShader: "varying float h; void main(){h=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform vec3 zenith, haze;
      varying float h;
      void main(){
        gl_FragColor = vec4(mix(haze,zenith,smoothstep(-2.,6.,h)),1.);
        #include <colorspace_fragment>
      }`,
  }));
  outdoor.position.set(0, 0, -13);
  scene.add(outdoor);
  for (let i = 0; !stars && i < 40; i++) {
    const x = random() * 28 - 14;
    const height = random() * 3.7 + 1;
    const lane = i % 3;
    const z = -11 + lane * 2;
    post(scene, ["#72aba3", "#46887a", "#44794e"][lane], x, -.9, z, 1.08, height * 2, "cone");
    if (lane === 2) ball(scene, i % 2 ? "#f2a494" : "#93bc4b", x, .45, z, 1.02, .78, 1, "leaf");
  }
  const clouds = group(scene);
  for (const x of stars ? [] : [-8, -4, 1, 4, 6, 9]) {
    const y = 3.2 + random() * 3;
    for (let i = -1; i <= 1; i++) ball(clouds, ivory, x + i * .65, y, -11, .84, .53 - Math.abs(i) * .27, .6, "leaf");
  }
  animate(clouds, (p, time) => { p.position.x = Math.sin(time * .12) * 1.7; });

  // Alternating seams, parquet inlay and a compass woven into the carpet.
  const boards = stars ? ["#30334d", "#373b55", "#343a52"]
    : workshop ? ["#517281", "#456675", "#486777"]
    : conservatory ? ["#dbb895", "#deac84", "#c99268"]
    : terrace ? ["#af6944", "#bc764b", "#b07040"] : ["#d59154", "#ca8047", "#d68b51", "#ce8748"];
  box(scene, trim, 0, -.15, 1.9, 30, .2, 16);
  const tile = workshop || stars || conservatory;
  for (let i = 0; i < (tile ? 16 : 32); i++) {
    const n = tile ? 8 : 3;
    for (let j = -n; j <= n; j++) {
      box(scene, boards[Math.floor(random() * boards.length)], tile ? j * 1.8 : j * 4 + (i % 2) * 2, -.05,
        i * (tile ? .9 : .45) - 4.6, tile ? 1.78 : 3.987, .1, tile ? .883 : .438);
    }
  }
  if (stars || workshop) {
    for (const [r, color] of [[3.25, trim], [3.15, gold], [3.1, cloth], [2.84, brass], [2.79, cloth]]) {
      const circle = post(mat, color, 0, 0, 0, r, .018);
      circle.position.y = .01 * (3.3 - r);
    }
  } else {
    box(mat, trim, 0, 0, 0, 5.22, .025, 6.62);
    box(mat, cloth, 0, .013, 0, 5.13, .023, 6.55);
    for (const s of [-1, 1]) {
      for (const offset of [0, .12]) {
        box(mat, gold, (2.43 - offset) * s, .026, 0, .038, .005, 6.3 - offset * 2);
        box(mat, gold, 0, .026, (3.14 - offset) * s, 4.87 - offset * 2, .005, .035);
      }
      for (let i = -19; i <= 19; i++) box(mat, ivory, i * .126, -.006, s * 3.37, .078, .014, .17);
      for (const end of [-1, 1]) box(mat, gold, 2.3 * end, .03, 3 * s, .31, .012, .31).rotation.y = Math.PI / 4;
    }
  }
  for (const r of [1.32, 1.21]) {
    const weave = ring(mat, brass, 0, .03, 0, r);
    weave.rotation.x = Math.PI / 2;
    weave.scale.z = .16;
  }
  for (let i = 0; i < 16; i++) {
    const a = i * tau / 16;
    const star = group(mat, 0, .042, 0, a);
    ball(star, gold, 0, 0, .6, .106, .008, i % 2 ? .22 : .56, "gem");
  }

  if (stars) observatory(scene, kit, furnishings);
  else if (workshop) machineShop(scene, kit, furnishings, room.id === "atelier");
  else if (conservatory || terrace) gardenWall(scene, kit, furnishings, conservatory);
  else campusWall(scene, kit, furnishings, room);

  for (const side of [-1, 1]) {
    const angle = side * -.24;
    const table = group(scene, side * 4.86, 0, 3.68, angle);
    bench(table, 0, 0, 1.83, .85, 1);
    pile(table, .37, .85, 0, library ? 6 : 3);
    if (side === 1) lamp(table, -.51, .85, 0);
    else plant(table, -.412, .85, 0, 1.05, true);
    plant(scene, side * 4.72, 0, 1.74, 1.75, !stars);
    if (conservatory || terrace) {
      for (let i = 0; i < 7; i++) {
        plant(scene, side * (4.32 + random() * 2.31), 0, random() * 3.14 - 3.83, .87 + random() * .67, i % 2 === 0);
      }
    }
  }
  for (const side of terrace || stars || room.id === "clock" ? [] : [-1, 1]) {
    const light = group(scene, side * (workshop ? 2.36 : 2.79), 7.58, -.39);
    rod(light, trim, [0, 0, 0], [0, -2.56, 0], .032);
    post(light, teal, 0, -2.52, 0, .39, .25, "taper");
    post(light, gold, 0, -2.65, 0, .402, .039);
    ball(light, "#ffedac", 0, -2.69, 0, .236, .206, .236, "sphere", true);
    const halo = softLight("#ffbe6b", 1.68, .41, true);
    halo.position.set(0, -2.8, .26);
    light.add(halo);
    animate(light, (node, t) => {
      node.rotation.z = Math.sin(t * .92 + side * 1.14) * .037;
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
  let skyPower, sunPower, lampPower, lastTime = 0, initialized = false;
  function blend(amount) {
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
    targetHaze.set(stars ? "#554978" : light[0]);
    targetSky.set(stars ? "#10183d" : light[1]);
    targetSun.set(light[2]);
    [, , , skyPower, sunPower, lampPower] = light;
    clouds.visible = phase !== "night";
    if (!initialized) blend(1);
    initialized = true;
  };
}
