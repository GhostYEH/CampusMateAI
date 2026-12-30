import { group } from "./rooms/roomKit.js";

// Metres along each building's local +Z. The walk trigger is deliberately
// outside the sill, leaving space for the last step up to the doors.
function facade(depth, half, height, frame, inset, tile, steps = []) {
  // Extend the last tread beneath the student's resting position. The
  // same profile places the visible stonework, footsteps and door pivot.
  const treads = steps.map(([edge, rise], i) => [Math.max(edge, .58 + (steps.length - 1 - i) * .215), rise]);
  return { depth, half, height, frame, inset, tile, steps: treads, sill: steps.reduce((sum, [, h]) => sum + h, 0) };
}

export const FACADES = {
  teaching: facade(1.28, 2.12, 4.08, "#235569", "#267592", "#e8c08d"),
  // The clock tower is 15 m behind the outer arch, facing the same way.
  court: facade(-12.61, 1.064, 2.852, "#235569", "#267592", "#e8c08d", [[.83, .09], [.4, .11], [.17, .132]]),
  library: facade(2.73, 1.17, 3.04, "#603443", "#994542", "#ffd89a", [[.95, .1], [.46, .13], [.2, .15]]),
  lab: facade(3.38, 1.23, 3.12, "#253459", "#3f61a2", "#98dadf", [[.37, .07], [.29, .06], [.18, .07]]),
  community: facade(2.46, 1.21, 2.92, "#7b332d", "#c15038", "#f8ca81", [[1.2, .17], [1.08, .1]]),
  innovation: facade(2.18, 1.24, 3.04, "#214758", "#237891", "#8bdad4", [[.61, .19]]),
  study: facade(3.975, 1.28, 3.38, "#145051", "#248073", "#cce78f", [[.16, .15]]),
  profile: facade(2.72, 1.17, 3.08, "#542f45", "#983d58", "#e9b582", [[1.23, .12], [.9, .11], [.57, .12]]),
};

// The facade shader also recognises these linear RGB triplets for the
// reflection on polished metal and the light in a window after sunset.
export const gilt = "#ffe48d";
export const bronze = "#b77035";
export const lantern = "#ffdf8d";
export const glass = "#6ebac0";

// A relief, in local XY, repeated over the lintel, on the door and in the hall.
export function crest(parent, kit, id, x, y, z, radius) {
  const { frame, inset, tile } = FACADES[id];
  const { post, box, ball, ring } = kit;
  const seal = group(parent, x, y, z);
  seal.scale.setScalar(radius);
  for (const [r, c, d] of [[1.08, bronze, 0], [1.01, gilt, .09], [.92, frame, .17], [.79, inset, .23]]) {
    post(seal, c, 0, 0, d, r, .12).rotation.x = Math.PI / 2;
  }
  const stroke = (x, y, w, h, angle = 0, c = gilt) => {
    box(seal, c, x, y, .35, w, h, .095).rotation.z = angle;
  };
  const jewel = (x, y, w, h, angle, c = gilt) => {
    ball(seal, c, x, y, .4, w, h, .13, "gem").rotation.z = angle;
  };
  if (id === "lab") {
    ball(seal, tile, 0, 0, .35, .39, .39, .24);
    const orbit = ring(seal, gilt, 0, 0, .48, .76);
    orbit.scale.y *= .34;
    orbit.rotation.z = .53;
    jewel(-.47, .48, .1, .18, 0);
    jewel(.54, -.4, .08, .16, 0);
  } else if (id === "innovation") {
    for (let i = 0; i < 4; i++) stroke(0, 0, .22, 1.47, i * Math.PI / 4);
    for (const [r, c, d] of [[.57, gilt, .45], [.33, frame, .53], [.19, tile, .59]]) {
      post(seal, c, 0, 0, d, r, .1).rotation.x = Math.PI / 2;
    }
  } else if (id === "study") {
    stroke(0, -.17, .07, .95);
    for (const side of [-1, 1]) {
      jewel(side * .27, -.09, .18, .46, -side * .86, tile);
      jewel(side * .19, .32, .12, .36, -side * .53);
    }
  } else if (id === "community") {
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      jewel(Math.sin(a) * .48, Math.cos(a) * .48, .23, .3, -a, i % 2 ? tile : gilt);
    }
    jewel(0, 0, .22, .23, 0);
  } else if (id === "profile") {
    stroke(0, -.25, .13, .78);
    stroke(.11, -.47, .29, .12);
    ring(seal, gilt, 0, .25, .38, .33).scale.set(.345, .345, .8);
    for (const side of [-1, 1]) jewel(side * .5, -.1, .11, .17, 0, tile);
  } else if (id === "library") {
    for (const side of [-1, 1]) {
      stroke(side * .325, -.07, .58, .78, side * .21);
      stroke(side * .325, -.56, .58, .06, side * .21, tile);
    }
    jewel(0, .54, .12, .2, 0, tile);
  } else {
    for (let i = 0; i < 4; i++) {
      jewel(0, 0, .112, i % 2 ? .63 : .79, i * Math.PI / 4, i % 2 ? tile : gilt);
    }
  }
  return seal;
}
