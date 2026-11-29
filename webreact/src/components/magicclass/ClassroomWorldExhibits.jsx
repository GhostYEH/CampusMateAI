import React from "react";
import { Html } from "@react-three/drei";
import { BufferAttribute, BufferGeometry } from "three";
import ClassroomWorldArchitecture from "./ClassroomWorldArchitecture.jsx";

const STEEL = "#283b43";
const ENAMEL = "#59757b";
const CERAMIC = "#dcd4b5";
const COPPER = "#c7875f";
const RUBBER = "#14292f";

const EXHIBIT_PARTS = {
  resonance: [
    { name: "信号源", detail: "提供可调频率的交流输入。在工作台改变信号频率，观察谐振峰的位置。" },
    { name: "电感线圈", detail: "感抗随频率升高而增大。用参数实验对照频率与电流曲线。" },
    { name: "电容组", detail: "容抗随频率升高而减小。与线圈串联时，两种电抗在谐振点相互抵消。" },
    { name: "电阻", detail: "理想串联 RLC 电路在谐振点的总阻抗等于电阻。用实验检查电阻改变时的电流峰值。" },
  ],
  instrument: [
    { name: "输入面板", detail: "在本节实验设置输入，逐个改变变量并保留一组对照。" },
    { name: "测量组件", detail: "按实验说明记录测量条件，将数值与读数一起比较。" },
    { name: "读数端", detail: "在实验里读出结果，再检查它是否支持你的预测。" },
  ],
  comparison: [
    { name: "对照台", detail: "先固定比较条件，再在工作台切换现象或证据。" },
    { name: "样件台", detail: "逐一对照实验中的差异，找出与任务相关的证据。" },
  ],
  telescope: [
    { name: "观测镜筒", detail: "沿观测方向检查视线与目标的相对位置。" },
    { name: "方位基座", detail: "支架用于标记观测方向。可旋转模型换一个视角，再用工作台核对记录。" },
  ],
  optics: [
    { name: "光源", detail: "找到光的传播方向。可改变实验中的波长或其他输入，再检查结果。" },
    { name: "光学组件", detail: "辨认光在这段路径中遇到的元件，查看实验中哪项设置会改变观察结果。" },
    { name: "观察屏", detail: "从源和元件的相对位置出发，到工作台核对屏上或读数区的变化。" },
  ],
  survey: [
    { name: "地形剖面", detail: "比较沙盘上的高度和坡向，再用本节实验检查你对现象的判断。" },
    { name: "采样桩", detail: "把采样位置和周围环境对应起来，避免脱离观察条件解读证据。" },
  ],
  archive: [
    { name: "展档台", detail: "展开本节材料，核对实物、时间线与文字记录。" },
    { name: "索引塔", detail: "记下证据出处，方便在任务中回查细节。" },
  ],
  challenge: [
    { name: "测验台", detail: "用前几节的观察和读数完成本节测验。" },
  ],
  reference: [
    { name: "推导台", detail: "对照课件里的例题，核查从已知条件到结论的每一步。" },
    { name: "记录桩", detail: "找出本例的条件和结论，留作后续动手活动的对照。" },
  ],
  project: [
    { name: "任务台", detail: "打开本节课件，查看目标和需要交付的成果。" },
    { name: "检查点", detail: "逐项检查任务证据，核对每个阶段是否达到要求。" },
  ],
};

const DEMONSTRATION_PARTS = {
  observatory: [{ name: "星轨仪", detail: "环面标示不同的轨道平面。旋转模型，可从侧面观察环面的倾角。" }],
  forest: [{ name: "叶脉展台", detail: "从中央主脉向两侧观察，找出支脉与叶缘相接的位置。" }],
  archive: [{ name: "展页模型", detail: "层叠的展页区分不同材料。旋转查看展页之间的排列关系。" }],
  workshop: [{ name: "线圈演示台", detail: "注意线圈沿装置轴线排列，旋转模型可看清绕组与外壳的位置。" }],
};

export function worldExhibitParts(exhibit, theme) {
  return (exhibit === "hall" ? DEMONSTRATION_PARTS[theme] : EXHIBIT_PARTS[exhibit]) || [];
}

function Panel({ at, size, color = STEEL, light = 0, rotation }) {
  return <mesh position={at} rotation={rotation}>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} roughness={0.49} metalness={light ? 0.1 : 0.32}
      emissive={color} emissiveIntensity={light} />
  </mesh>;
}

function Cylinder({ at, radius, height, color, rotation, sides = 32, light = 0 }) {
  return <mesh position={at} rotation={rotation}>
    <cylinderGeometry args={[radius, radius, height, sides]} />
    <meshStandardMaterial color={color} roughness={0.47} metalness={0.27} emissive={color} emissiveIntensity={light} />
  </mesh>;
}

function HardwareDeck({ color }) {
  return <>
    <Panel at={[0, 0.2, 0]} size={[6.1, 0.34, 3.9]} color={RUBBER} />
    <Panel at={[0, 0.43, 0]} size={[5.94, 0.18, 3.72]} />
    {[-2.8, 2.8].map((x) => <group key={x}>
      <Panel at={[x, 0.56, 0]} size={[0.12, 0.12, 3.6]} color={ENAMEL} />
      {[-1.64, 1.64].map((z) => <Cylinder key={z} at={[x, 0.68, z]} radius={0.092} height={0.12} color={CERAMIC} sides={8} />)}
    </group>)}
    {[-1.45, 0, 1.45].map((x) => <Panel key={x} at={[x, 0.31, 1.97]} size={[0.98, 0.13, 0.035]} color={color} light={0.5} />)}
  </>;
}

function SignalConsole({ color }) {
  const wave = React.useMemo(() => new BufferGeometry().setAttribute("position", new BufferAttribute(
    Float32Array.from(Array.from({ length: 41 }, (_, index) => {
      const t = index / 40;
      return [t * 1.72 - 0.86, Math.sin(t * Math.PI * 5) * 0.24 * Math.sin(t * Math.PI), 0];
    }).flat()), 3)), []);
  React.useEffect(() => () => wave.dispose(), [wave]);
  return <group position={[-1.66, 1.48, -0.62]}>
    <Panel at={[0, 0, 0]} size={[2.09, 1.45, 1.3]} color={CERAMIC} />
    <Panel at={[0, 0.15, 0.67]} size={[1.88, 0.93, 0.06]} color={RUBBER} />
    {[-0.6, -0.3, 0, 0.3, 0.6].map((x) => <Panel key={x} at={[x, 0.15, 0.709]} size={[0.012, 0.76, 0.008]} color={ENAMEL} />)}
    {[-0.17, 0.03, 0.23, 0.43].map((y) => <Panel key={y} at={[0, y, 0.713]} size={[1.72, 0.011, 0.008]} color={ENAMEL} />)}
    <line geometry={wave} position={[0, 0.15, 0.723]}><lineBasicMaterial color={color} /></line>
    {[-0.54, -0.16, 0.25, 0.61].map((x, index) => <Cylinder key={x} at={[x, -0.49, 0.73]}
      radius={index === 3 ? 0.116 : 0.074} height={0.16} color={index === 3 ? COPPER : STEEL} rotation={[Math.PI / 2, 0, 0]} sides={12} />)}
  </group>;
}

function Coil({ color }) {
  return <group position={[0.41, 1.36, -0.17]}>
    <Cylinder at={[0, 0, 0]} radius={0.51} height={1.47} color={RUBBER} rotation={[0, 0, Math.PI / 2]} />
    {Array.from({ length: 11 }, (_, index) => <mesh key={index} position={[index * 0.125 - 0.63, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
      <torusGeometry args={[0.55, 0.039, 8, 32]} /><meshStandardMaterial color={COPPER} metalness={0.57} roughness={0.36} />
    </mesh>)}
    {[-0.73, 0.73].map((x) => <group key={x}>
      <Cylinder at={[x, 0, 0]} radius={0.7} height={0.11} color={ENAMEL} rotation={[0, 0, Math.PI / 2]} />
      <Panel at={[x, -0.48, 0]} size={[0.24, 0.65, 1.19]} />
      <Cylinder at={[x, 0.68, 0]} radius={0.11} height={0.18} color={color} light={0.46} />
    </group>)}
  </group>;
}

function CapacitorBank({ color }) {
  return <group position={[1.97, 0.55, 0.75]}>
    <Panel at={[0, 0.1, 0]} size={[1.34, 0.22, 1.47]} color={ENAMEL} />
    {[-0.31, 0.31].map((x) => <group key={x}>
      <Cylinder at={[x, 0.83, 0]} radius={0.25} height={1.31} color={x > 0 ? ENAMEL : CERAMIC} />
      {[0.27, 1.37, 1.53].map((y) => <Cylinder key={y} at={[x, y, 0]} radius={y > 1.5 ? 0.092 : 0.272}
        height={0.072} color={y > 1.5 ? COPPER : RUBBER} />)}
      <Panel at={[x, 0.88, 0.251]} size={[0.21, 0.4, 0.014]} color={x > 0 ? CERAMIC : ENAMEL} />
    </group>)}
    <Panel at={[0, 1.6, 0]} size={[0.8, 0.07, 0.085]} color={color} light={0.26} />
  </group>;
}

function InstrumentDeck({ color, Part, resonance }) {
  return <>
    <HardwareDeck color={color} />
    <Part index={0} tip={[-1.66, 2.65, 0.18]}><SignalConsole color={color} /></Part>
    <Part index={1} tip={[0.41, 2.53, 0.3]}><Coil color={color} /></Part>
    <Part index={2} tip={[1.97, 2.46, 1.04]}><CapacitorBank color={color} /></Part>
    {resonance ? <Part index={3} tip={[-0.2, 1.25, 1.55]}>
      <Panel at={[-0.22, 0.8, 1.19]} size={[1.22, 0.37, 0.35]} color={CERAMIC} />
      <Panel at={[-0.22, 1, 1.19]} size={[0.5, 0.023, 0.12]} color={RUBBER} />
      {[-0.96, 0.51].map((x) => <Panel key={x} at={[x, 0.78, 1.19]} size={[0.28, 0.11, 0.13]} color={COPPER} />)}
    </Part> : null}
    {[-0.72, 0, 0.72].map((z) => <Panel key={z} at={[0, 0.59, z]} size={[4.86, 0.026, 0.026]} color={COPPER} light={0.16} />)}
    <Panel at={[0, 0.58, 1.45]} size={[3.1, 0.035, 0.06]} color={color} light={0.54} />
  </>;
}

function ScopeDeck({ color, Part }) {
  return <>
    <HardwareDeck color={color} />
    <Part index={1} tip={[-1.55, 1.89, 1.3]}>
      <Cylinder at={[0, 0.71, 0]} radius={1.48} height={0.28} color={ENAMEL} />
      <Cylinder at={[0, 0.94, 0]} radius={1.02} height={0.25} color={CERAMIC} />
      {[-1, 1].map((x) => <Panel key={x} at={[x, 1.5, 0]} size={[0.27, 1.19, 0.58]} color={COPPER} />)}
      {Array.from({ length: 12 }, (_, index) => {
        const angle = index * Math.PI / 6;
        return <Panel key={angle} at={[Math.sin(angle) * 1.32, 0.862, Math.cos(angle) * 1.32]}
          size={[0.07, 0.034, 0.15]} color={color} rotation={[0, angle, 0]} light={0.4} />;
      })}
    </Part>
    <Part index={0} tip={[0.6, 3.77, 0.58]}>
      <group position={[0, 2.2, 0]} rotation={[Math.PI * 0.33, 0, -0.23]}>
        <Cylinder at={[0, 0, 0]} radius={0.66} height={2.72} color={ENAMEL} />
        {[-1.39, -0.48, 0.58, 1.37].map((y) => <Cylinder key={y} at={[0, y, 0]} radius={0.74} height={0.13} color={CERAMIC} />)}
        <Cylinder at={[0, 1.46, 0]} radius={0.56} height={0.065} color={color} light={0.76} />
        <Cylinder at={[0, 1.5, 0]} radius={0.32} height={0.033} color={RUBBER} />
        <Panel at={[0.68, 0.1, 0.12]} size={[0.12, 1.7, 0.18]} color={COPPER} />
      </group>
    </Part>
  </>;
}

function OpticsDeck({ color, Part }) {
  const horizontal = [0, 0, Math.PI / 2];
  return <>
    <HardwareDeck color={color} />
    {[-0.54, 0.54].map((z) => <Panel key={z} at={[0, 0.63, z]} size={[5.44, 0.19, 0.19]} color={CERAMIC} />)}
    {[-1.95, 0, 1.86].map((x) => <Panel key={x} at={[x, 0.8, 0]} size={[0.86, 0.23, 1.43]} color={ENAMEL} />)}
    <Part index={0} tip={[-2.02, 2.34, 0.61]}>
      <Panel at={[-2.06, 1.21, 0]} size={[0.59, 0.88, 0.58]} color={STEEL} />
      <Cylinder at={[-1.98, 1.7, 0]} radius={0.29} height={1.05} color={CERAMIC} rotation={horizontal} />
      <Cylinder at={[-1.44, 1.7, 0]} radius={0.16} height={0.075} color={color} rotation={horizontal} light={0.88} />
    </Part>
    <Part index={1} tip={[0, 2.71, 0.55]}>
      {[-0.36, 0.36].map((z) => <Panel key={z} at={[0, 1.35, z]} size={[0.24, 1.08, 0.18]} color={COPPER} />)}
      <Cylinder at={[0, 1.7, 0]} radius={0.59} height={0.2} color={ENAMEL} rotation={horizontal} />
      <Cylinder at={[0.121, 1.7, 0]} radius={0.42} height={0.045} color="#526c87" rotation={horizontal} />
      {[-0.12, 0.12].map((z) => <Panel key={z} at={[0.153, 1.7, z]} size={[0.027, 0.54, 0.046]} color={color} light={0.61} />)}
    </Part>
    <Part index={2} tip={[2.05, 2.93, 0.56]}>
      <Panel at={[1.91, 1.67, 0]} size={[0.24, 2.16, 2.14]} color={STEEL} />
      <Panel at={[1.764, 1.73, 0]} size={[0.055, 1.75, 1.84]} color="#233d50" />
      {Array.from({ length: 9 }, (_, index) => <Panel key={index} at={[1.729, 1.72, (index - 4) * 0.18]}
        size={[0.018, 0.87, 0.027]} color={color} light={0.15 + (1 - Math.abs(index - 4) / 4) * 0.5} />)}
    </Part>
    <Panel at={[-0.71, 1.7, 0]} size={[1.36, 0.024, 0.024]} color={color} light={0.72} />
    <Panel at={[0.91, 1.7, 0]} size={[1.62, 0.024, 0.024]} color={color} light={0.51} />
  </>;
}

function SampleDeck({ color, Part, landscape }) {
  return <>
    <HardwareDeck color={color} />
    <Part index={0} tip={[-0.65, 2.18, 0.44]}>
      <Panel at={[-0.56, 0.71, 0.02]} size={[3.84, 0.36, 2.85]} color={CERAMIC} />
      {(landscape ? [2.61, 2.02, 1.48, 0.95] : [2.34, 1.89, 1.37]).map((width, index) =>
        <Panel key={width} at={[-0.77 - index * 0.13, 0.95 + index * (landscape ? 0.22 : 0.11), -index * 0.16]}
          size={[width, landscape ? 0.28 : 0.082, width * 0.78]} rotation={[0, index * 0.19, 0]}
          color={(landscape ? ["#476359", "#658268", "#8b9f72", "#b6b886"] : [COPPER, ENAMEL, CERAMIC])[index]} />)}
      {landscape && <Panel at={[-0.35, 0.897, 0.76]} size={[3.17, 0.075, 0.21]} rotation={[0, -0.33, 0]} color="#5ac6c3" light={0.32} />}
    </Part>
    <Part index={1} tip={[1.83, 2.56, 0.91]}>
      {[-0.48, 0.38, 1.1].map((z, index) => <group key={z}>
        <Cylinder at={[1.78, 1.04 + index * 0.14, z]} radius={0.11} height={0.9 + index * 0.28} color={COPPER} sides={8} />
        <Panel at={[1.78, 1.49 + index * 0.28, z]} size={[0.51, 0.21, 0.22]} color={index === 1 ? color : ENAMEL} light={0.27} />
      </group>)}
    </Part>
  </>;
}

function Checkpoint({ color, Part }) {
  return <>
    <HardwareDeck color={color} />
    <Part index={0} tip={[0, 3.62, 0.52]}>
      <Panel at={[0, 0.72, 0.42]} size={[2.58, 0.23, 1.52]} color={CERAMIC} />
      {[-1, 1].map((x) => <group key={x} rotation={[0, 0, x * 0.24]}>
        <Panel at={[x * 1.64, 1.83, -0.55]} size={[0.3, 2.81, 0.38]} color={ENAMEL} />
        <Panel at={[x * 1.64, 1.91, -0.32]} size={[0.084, 2.44, 0.028]} color={color} light={0.62} />
      </group>)}
      <Panel at={[0, 1.66, 0.37]} size={[1.87, 1.76, 0.88]} color={ENAMEL} />
      <Panel at={[0, 1.93, 0.83]} size={[1.58, 0.92, 0.06]} color={RUBBER} />
      {[-0.24, 0, 0.24].map((x) => <Panel key={x} at={[x, 1.93, 0.872]} size={[0.14, 0.14, 0.022]} rotation={[0, 0, Math.PI / 4]} color={color} light={0.8} />)}
      <Panel at={[0, 3.3, -0.54]} size={[2.66, 0.26, 0.48]} color={ENAMEL} />
    </Part>
  </>;
}

const MODELS = {
  resonance: InstrumentDeck, instrument: InstrumentDeck, comparison: SampleDeck, telescope: ScopeDeck,
  survey: SampleDeck, optics: OpticsDeck, archive: SampleDeck, challenge: Checkpoint, reference: SampleDeck, project: SampleDeck,
};

function ExhibitPart({ index, tip, selected, onSelect, parts, color, children }) {
  const part = parts[index];
  const choose = (event) => { event.stopPropagation(); onSelect(index); };
  return <group onClick={choose}>
    {children}
    {part ? <Html position={tip} center zIndexRange={[9, 7]}>
      <button type="button" className="classroom-world__hotspot" aria-label={part.name}
        aria-pressed={selected === index} style={{ "--part-color": color }} onClick={choose}>{index + 1}</button>
    </Html> : null}
  </group>;
}

export default function ClassroomWorldExhibit({ exhibit, scene, theme, color, selected, onSelect }) {
  const parts = worldExhibitParts(exhibit, theme);
  if (exhibit === "hall") {
    return <ExhibitPart index={0} tip={[0.6, 2.95, 0.8]} selected={selected} onSelect={onSelect} parts={parts} color={color}>
      <ClassroomWorldArchitecture theme={theme} station={scene} color={color} />
    </ExhibitPart>;
  }
  const Model = MODELS[exhibit];
  if (!Model) return null;
  // A component factory would remount every mesh while opening or inspecting a part.
  return <ExhibitPartsContext.Provider value={{ selected, onSelect, parts, color }}>
    <Model color={color} Part={ContextPart} landscape={exhibit === "survey"} resonance={exhibit === "resonance"} />
  </ExhibitPartsContext.Provider>;
}

const ExhibitPartsContext = React.createContext(null);

function ContextPart(props) {
  return <ExhibitPart {...React.useContext(ExhibitPartsContext)} {...props} />;
}
