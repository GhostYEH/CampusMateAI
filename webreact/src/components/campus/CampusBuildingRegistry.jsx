import { memo } from "react";
import {
  ActivityCenter,
  Administration,
  Cafe,
  Canteen,
  Dormitory,
  Laboratory,
  SettingsCenter,
  StudyRoom,
  TeachingHall,
} from "./CampusBuildings.jsx";
import {
  ChemistryLab,
  ComputerCenter,
  EngineeringCenter,
  InnovationLab,
  LectureHall,
  PhysicsLab,
  TeachingComplexB,
} from "./CampusBuildingsAcademic.jsx";
import {
  Auditorium,
  GrandLibrary,
  HistoryMuseum,
} from "./CampusBuildingsCulture.jsx";
import {
  DormitoryCourt,
  DormitoryTower,
  Gymnasium,
  LakesideCafe,
  Supermarket,
} from "./CampusBuildingsLiving.jsx";

import StaticGeometryMerge from "./StaticGeometryMerge.jsx";

const MODELS = {
  library: GrandLibrary,
  teaching: TeachingHall,
  study: StudyRoom,
  community: Cafe,
  profile: Dormitory,
  settings: SettingsCenter,
  admin: Administration,
  lab: Laboratory,
  canteen: Canteen,
  activity: ActivityCenter,
  "teaching-b": TeachingComplexB,
  "cs-center": ComputerCenter,
  lecture: LectureHall,
  "chem-lab": ChemistryLab,
  "physics-lab": PhysicsLab,
  engineering: EngineeringCenter,
  innovation: InnovationLab,
  history: HistoryMuseum,
  auditorium: Auditorium,
  "dorm-a": DormitoryTower,
  "dorm-b": DormitoryCourt,
  supermarket: Supermarket,
  "lakeside-cafe": LakesideCafe,
  gym: Gymnasium,
};

export const CampusBuildingModel = memo(function CampusBuildingModel({ id }) {
  const Model = MODELS[id];
  return Model ? (
    <StaticGeometryMerge id={id}>
      <Model />
    </StaticGeometryMerge>
  ) : null;
});

export function hasCampusBuildingModel(id) {
  return Boolean(MODELS[id]);
}
