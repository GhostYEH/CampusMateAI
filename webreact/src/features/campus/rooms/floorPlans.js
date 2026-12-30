// Metres on the floor, with +Z towards the entrance. The label and its
// clickable object keep the same origin. Offset is the distance from that
// origin to the middle of the footprint (e.g. a desk in front of a board).
function station(x, z, yaw, height, width, depth, offset = 0) {
  return { x, z, yaw, height, width, depth, offset };
}

function bay(kind, x, z, yaw) {
  return { kind, x, z, yaw };
}

// Keep the three links in reading order. Furniture, footprints, approach
// points and baked shadows all use these transforms, including in the view
// through the open door. Pendant mounts are [x, height above floor, z].
export const floorPlans = {
  lecture: {
    yaw: -.145, pitch: .411,
    stations: [
      station(-3.74, -.93, .56, 2.99, 1.9, .8),
      station(0, -3.04, 0, 4.46, 3.4, 1.2, .53),
      station(3.38, .74, -.24, 3.13, 1.36, .91),
    ],
    bays: [bay("benches", -4.31, 2.72, .14), bay("benches", 4.65, 3.68, -.21)],
    lamps: [[-3.42, 4.68, -1.96], [2.91, 5.07, .35]],
  },
  board: {
    yaw: -.29, pitch: .493,
    stations: [
      station(-3.29, 1.58, .35, 3.14, 1.79, .82),
      station(-.25, -2.97, .03, 4.47, 3.79, 1),
      station(3.57, -1.59, -.87, 2.89, 1.48, .94),
    ],
    bays: [bay("writing", -4.62, 3.85, .18), bay("dispatch", 3.92, 1.86, -.91)],
    lamps: [[-2.86, 5.16, 1.19], [3.61, 4.34, -1.7]],
  },
  clock: {
    yaw: .078, pitch: .362,
    stations: [
      station(-3.46, -.76, .67, 2.76, 1.78, .88),
      station(0, -3.06, 0, 4.92, 3.92, 1.18, -.37),
      station(3.48, .93, -.63, 2.62, 1.95, 1),
    ],
    bays: [bay("exam", -3.95, 2.21, .08), bay("exam", 4.23, 3.83, -.09)],
    lamps: [],
  },
  commons: {
    yaw: .224, pitch: .373,
    stations: [
      station(-3.08, .61, .9, 3.18, 1.43, 1.48),
      station(.93, -2.55, -.23, 4.33, 3.94, 1.34, .55),
      station(3.87, .22, -.47, 3.33, 2.34, 1.31),
    ],
    bays: [bay("tea", -3.47, 3.44, .91), bay("tea", 4.13, 3.3, -.68), bay("planter", -3.68, -1.6, .34)],
    lamps: [],
  },
  post: {
    yaw: -.282, pitch: .385,
    stations: [
      station(-3.57, -.28, .53, 3.08, 1.63, .98),
      station(.02, -2.87, 0, 4.22, 3.96, 1.31, .59),
      station(3.18, 1.63, -.61, 2.85, 1.78, 1.05),
    ],
    bays: [bay("sorting", -4.05, 1.94, 1.02), bay("parcels", 4.31, 3.91, -.41)],
    lamps: [[-2.84, 4.82, -.74]],
  },
  lab: {
    yaw: .29, pitch: .505,
    stations: [
      station(-3.76, -.89, .61, 3.27, 1.97, .99),
      station(.26, -2.37, .22, 4.96, 2.48, 2.38, .21),
      station(3.06, 1.31, -.51, 3.16, 1.52, 1.52),
    ],
    bays: [bay("console", -3.7, 2.08, .88), bay("charts", 4.19, 3.97, -.28)],
    lamps: [],
  },
  atelier: {
    yaw: .149, pitch: .415,
    stations: [
      station(-3.17, 1.29, .86, 2.93, 1.92, 1.15),
      station(.68, -2.17, -.181, 4.31, 3.88, 1.65),
      station(3.87, -.34, -.58, 3.11, 1.95, 1),
    ],
    bays: [bay("parts", -4.73, 3.75, .27), bay("console", 3.97, 2.09, -1.05)],
    lamps: [[-3.06, 5.02, .87], [2.36, 4.58, -1.22]],
  },
  studio: {
    yaw: -.222, pitch: .442,
    stations: [
      station(-3.74, -.28, .26, 2.78, 1.86, .99),
      station(-.83, -2.4, .225, 4.27, 3.62, 1.62),
      station(3.23, .86, -.83, 3.04, 1.67, .89),
    ],
    bays: [bay("charts", -3.76, 2.33, .86), bay("writing", 4.36, 3.17, -.42)],
    lamps: [[-2.32, 4.37, -1.53], [3.54, 4.91, .18]],
  },
  greenhouse: {
    yaw: -.175, pitch: .365,
    stations: [
      station(-3.4, 1.02, .54, 3.09, 1.85, .85),
      station(-.85, -2.48, .18, 4.23, 3.68, 1.48),
      station(3.59, -1.48, -.67, 3.16, 2, 1),
    ],
    bays: [bay("planter", -4.29, 3.48, .18), bay("planter", 3.69, 1.02, -1.12), bay("pots", 4.53, 3.74, -.26)],
    lamps: [],
  },
  archive: {
    yaw: .245, pitch: .416,
    stations: [
      station(-3.41, -1.35, .97, 3.27, 1.65, .91),
      station(.43, -3, 0, 3.93, 3.79, 1.48, .55),
      station(3.56, 1.29, -.51, 3.09, 1.94, .98),
    ],
    bays: [bay("armchair", -3.68, 1.64, .84), bay("cart", 4.53, 3.71, -.31)],
    lamps: [[.88, 4.72, -1.88]],
  },
  quarters: {
    yaw: -.16, pitch: .469,
    stations: [
      station(-3.5, 1.04, .52, 3.09, 2.09, 1.01),
      station(-.96, -3.08, 0, 4.02, 2.71, 2.2, .25),
      station(3.42, -1.97, -.78, 3.2, 1.85, .89),
    ],
    bays: [bay("pots", -4.62, 3.19, .23), bay("armchair", 3.74, 1.39, -.92)],
    lamps: [],
  },
  registrar: {
    yaw: .224, pitch: .428,
    stations: [
      station(-3.18, 1.47, .4, 2.86, 1.69, .84),
      station(0, -3.01, 0, 4.06, 4.15, 1.32, .45),
      station(3.63, -.92, -.72, 3.09, 1.82, 1.02),
    ],
    bays: [bay("cart", -4.83, 3.29, .61), bay("sorting", 3.89, 2.06, -1.08)],
    lamps: [[-3.04, 4.65, .27], [3.23, 4.76, -.8]],
  },
};
