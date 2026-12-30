import { academyStations } from "./academyStations.js";
import { studyStations } from "./studyStations.js";
import { postStations } from "./postOffice.js";
import { terraceStations } from "./teaTerrace.js";
import { workshopStations } from "./workshopStations.js";
import { astronomy } from "./astronomy.js";
import { registryStations } from "./registry.js";
import { group } from "./roomKit.js";

// The station index is the navigation contract, shared by mouse, touch,
// keyboard and the list shown while WebGL loads. Keep anchors in metres.
const layouts = {
  lecture: [4.46, 2.991, 3.13],
  board: [4.47, 3.137, 2.894],
  clock: [4.916, 2.759, 2.622],
  commons: [4.331, 3.183, 3.326],
  post: [4.217, 3.077, 2.853],
  lab: [4.963, 3.273, 3.162],
  atelier: [4.313, 2.929, 3.114],
  studio: [4.265, 2.776, 3.04],
  greenhouse: [4.227, 3.089, 3.156],
  archive: [3.929, 3.273, 3.088],
  quarters: [4.023, 3.09, 3.195],
  registrar: [4.057, 2.857, 3.088],
};

function exhibits(kit, furniture, { id }) {
  switch (id) {
    case "lecture":
    case "board":
    case "clock": return academyStations(kit, furniture)[id];
    case "commons": return terraceStations(kit, furniture);
    case "post": return postStations(kit, furniture);
    case "lab": return astronomy(kit, furniture);
    case "atelier":
    case "studio": return workshopStations(kit, furniture)[id];
    case "greenhouse":
    case "archive": return studyStations(id, kit, furniture);
    case "quarters":
    case "registrar": return registryStations(id, kit, furniture);
    default: throw new Error(`No exhibits for ${id}`);
  }
}

export function addStations(scene, kit, furniture, room) {
  const [middle, left, right] = layouts[room.id];
  const locations = [[-3.48, .13, .37, left], [0, -3.04, 0, middle], [3.48, .13, -.37, right]];
  return exhibits(kit, furniture, room).map((populate, i) => {
    const [x, z, yaw, height] = locations[i];
    populate(group(scene, x, 0, z, yaw));
    return [x, height, z];
  });
}
