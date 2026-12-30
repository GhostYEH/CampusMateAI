import { academyStations } from "./academyStations.js";
import { studyStations } from "./studyStations.js";
import { postStations } from "./postOffice.js";
import { terraceStations } from "./teaTerrace.js";
import { workshopStations } from "./workshopStations.js";
import { astronomy } from "./astronomy.js";
import { registryStations } from "./registry.js";
import { group } from "./roomKit.js";
import { floorPlans } from "./floorPlans.js";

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
  const { stations } = floorPlans[room.id];
  return exhibits(kit, furniture, room).map((populate, i) => {
    const { x, z, yaw, height } = stations[i];
    populate(group(scene, x, 0, z, yaw));
    return [x, height, z];
  });
}
