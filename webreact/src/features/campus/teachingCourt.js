import { Group } from "three";
import { brass, gold, group, ink, ivory, roomKit, softLight, teal, walnut } from "./rooms/roomKit.js";
import { furniture } from "./rooms/furniture.js";

// The hall, clock and covered reading desks are part of the garden itself.
// Reuse the twin spires, arched windows and moving pennants of the library.
export function teachingCourt(models) {
  const school = new Group();
  school.position.set(0, 0, -22);
  const facade = models.library.scene.clone();
  // Picking should walk up to the teaching gate, not the cloned library.
  delete facade.userData.place;
  facade.position.set(0, 0, 0);
  facade.rotation.y = 0;
  facade.scale.setScalar(.62);
  school.add(facade);

  const trim = group(school);
  const kit = roomKit(trim);
  const { box, post, ball, ring } = kit;

  // Fit the academy's clock hands to the centre of the pediment.
  const gable = group(trim);
  gable.scale.copy(facade.scale);
  const dial = group(gable, 0, 8.8, 3.15);
  for (const [radius, depth, color] of [[1.52, 0, ink], [1.43, .1, brass], [1.34, .2, ivory]]) {
    post(dial, color, 0, 0, depth, radius, .12, "post", color === ivory).rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 12; i++) {
    const tick = group(dial);
    tick.rotation.z = i * Math.PI / 6;
    box(tick, ink, 0, 1.14, .27, .085, i % 3 ? .16 : .24, .03);
  }
  for (const [i, name] of ["Hour", "Minute"].entries()) {
    const hand = models.scriptorium.scene.getObjectByName(name).clone();
    hand.position.set(0, 8.8, 3.56 + i * .14);
    hand.scale.setScalar(1.28);
    facade.add(hand);
  }

  // A second arcade continues the stone arch into the courtyard. Keep the
  // desks in metre units, independent of the scale of the distant facade.
  const { shelf, bench, lamp, pile, plant } = furniture(kit);
  const arch = group(trim, 0, 0, 10);
  const warmth = softLight(kit, "#ffab3e", 1.3, .5, true);
  for (const side of [-1, 1]) {
    const bay = group(arch, 2.32 * side);
    box(bay, ivory, side * .9, -.044, .37, 3.52, .17, 2.52);
    post(bay, ivory, 0, 1.52, 0, .235, 3.04);
    for (const y of [2.33, 2.4]) post(bay, brass, 0, y, 0, .26, .044);
    ball(bay, teal, 0, 2.68, .34, .14, .14, .055);
    box(bay, gold, 0, 2.68, .39, .105, .105, .032).rotation.z = Math.PI / 4;
    box(bay, ink, side * 1.11, 3.61, .08, 2.5, .3, 1.57);
    box(bay, brass, side * 1.11, 3.48, .08, 2.54, .066, 1.62);
    box(bay, teal, side * 1.11, 3.89, 0, 2.6, .37, 1.86).rotation.x = .27;
    for (const y of [.36, 2.7]) {
      box(bay, ivory, 0, y, 0, .64, .3, .64);
      box(bay, brass, 0, y + .13, 0, .66, .075, .66);
    }
    box(bay, walnut, 0, .15, 0, .72, .3, .72);
    const desk = group(bay, side * .21, 0, .73, -side * .13);
    bench(desk, 0, 0, 1.9, 1.06, .94);
    box(bay, walnut, side * 1.18, 3.27, -.04, 1.78, .35, .87);
    box(bay, brass, side * 1.18, 3.13, .4, 1.79, .04, .043);
    post(bay, ivory, 0, 3.1, 0, .25, .75);
    pile(desk, -side * .57, 1.06, .06, side > 0 ? 2 : 3);
    lamp(desk, 0, 1.06, -.19);
    const halo = warmth.clone();
    halo.position.set(0, 1.57, .19);
    desk.add(halo);
    plant(desk, .53 * side, 1.06, -.06, .81, true);
    shelf(bay, side * 1.16, -.17, 1.65, 5, -side * .19);
  }
  ring(arch, ivory, 0, 2.72, 0, 2.32, "arc");
  ring(arch, brass, 0, 2.72, .05, 2.5, "arc");
  for (let i = -5; i <= 5; i++) {
    const block = group(arch, 0, 2.72);
    block.rotation.z = i * Math.PI / 12;
    box(block, ivory, 0, 2.46, 0, .668, .43, .32);
  }
  kit.assemble();
  return { school, deskLights: warmth.material };
}
