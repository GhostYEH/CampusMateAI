import CampusCrowd from "./CampusCrowd.jsx";
import CampusGrounds from "./CampusGrounds.jsx";
import CampusHorizon from "./CampusHorizon.jsx";
import CampusLandscape from "./CampusLandscape.jsx";
import CampusProps from "./CampusProps.jsx";
import CampusSports from "./CampusSports.jsx";
import CampusVegetation from "./CampusVegetation.jsx";

/**
 * Campus world geometry. Everything here is static, procedural low-poly
 * scenery shared by the day and night palettes — the atmosphere pass only
 * changes lights and emissive intensities, never geometry.
 */
export default function CampusScenery({ reducedMotion = false, onSelectArea }) {
  return (
    <group>
      <CampusHorizon />
      <CampusGrounds onSelectArea={onSelectArea} />
      <CampusLandscape />
      <CampusSports />
      <CampusVegetation reducedMotion={reducedMotion} />
      <CampusProps onSelectArea={onSelectArea} />
      <CampusCrowd reducedMotion={reducedMotion} />
    </group>
  );
}
