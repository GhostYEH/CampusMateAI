export function Box({ at = [0, 0, 0], size, color, glow = false, rotation, metalness = 0 }) {
  return <mesh position={at} rotation={rotation}>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} metalness={metalness} roughness={0.65}
      emissive={glow ? color : "#000000"} emissiveIntensity={glow ? 0.52 : 0} />
  </mesh>;
}

export function Disc({ at, radius, color, sides = 32, opacity = 1 }) {
  return <mesh position={at} rotation={[-Math.PI / 2, 0, 0]}>
    <circleGeometry args={[radius, sides]} />
    <meshBasicMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
  </mesh>;
}

function Column({ at, radii, height, color, sides = 12, rotation, glow = false }) {
  return <mesh position={at} rotation={rotation}>
    <cylinderGeometry args={[...radii, height, sides]} />
    <meshStandardMaterial color={color} roughness={0.72}
      emissive={glow ? color : "#000000"} emissiveIntensity={glow ? 0.52 : 0} />
  </mesh>;
}

function Ring({ at, radius, tube = 0.075, color, rotation }) {
  return <mesh position={at} rotation={rotation}>
    <torusGeometry args={[radius, tube, 6, 32]} />
    <meshStandardMaterial color={color} metalness={0.24} roughness={0.51} />
  </mesh>;
}

const HORIZONTAL = [-Math.PI / 2, 0, 0];
const TRIM = "#e4d0a7";

export function TeachingPlinth({ colors }) {
  return <>
    <Column at={[0, 0.013, 0]} radii={[3.3, 3.42]} height={0.09} color={colors.rock} sides={28} />
    <Disc at={[0, 0.062, 0]} radius={2.95} color={colors.shore} sides={28} />
    <Ring at={[0, 0.077, 0]} radius={2.81} tube={0.038} color={TRIM} rotation={HORIZONTAL} />
    <Ring at={[0, 0.071, 0]} radius={2.24} tube={0.021} color={colors.beacon} rotation={HORIZONTAL} />
    {Array.from({ length: 8 }, (_, index) => <group key={index} rotation={[0, index * Math.PI / 4, 0]}>
      <Box at={[0, 0.085, 2.56]} size={[0.065, 0.015, 0.35]} color={index % 2 ? colors.beacon : TRIM} glow />
    </group>)}
  </>;
}
