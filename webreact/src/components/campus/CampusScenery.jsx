import { memo } from "react";
import CampusCrowd from "./CampusCrowd.jsx";
import CampusGrounds from "./CampusGrounds.jsx";
import CampusHorizon from "./CampusHorizon.jsx";
import CampusLandscape from "./CampusLandscape.jsx";
import CampusProps from "./CampusProps.jsx";
import CampusSports from "./CampusSports.jsx";
import StaticGeometryMerge from "./StaticGeometryMerge.jsx";
import CampusVegetation from "./CampusVegetation.jsx";

/**
 * Campus world geometry. Everything here is static, procedural low-poly
 * scenery shared by the day and night palettes — the atmosphere pass only
 * changes lights and emissive intensities, never geometry.
 */
export default memo(function CampusScenery({ reducedMotion = false, onSelectArea }) {
  return (
    <group>
      <StaticGeometryMerge id="horizon"><CampusHorizon /></StaticGeometryMerge>
      <StaticGeometryMerge id="grounds"><CampusGrounds onSelectArea={onSelectArea} /></StaticGeometryMerge>
      <StaticGeometryMerge id="landscape"><CampusLandscape /></StaticGeometryMerge>
      <StaticGeometryMerge id="sports"><CampusSports /></StaticGeometryMerge>
      <CampusVegetation reducedMotion={reducedMotion} />
      <StaticGeometryMerge id="props"><CampusProps onSelectArea={onSelectArea} /></StaticGeometryMerge>
      <CampusCrowd reducedMotion={reducedMotion} />
    </group>
  );
});
