import { useMemo } from "react";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";

function makeTextTexture({ title, subtitle = "", accent = "#4f6b8a", background = "#f8f2e3", width = 640, height = 280, small = false }) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  context.fillStyle = accent;
  context.fillRect(0, 0, width, 16);
  context.fillRect(0, height - 12, width, 12);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#33453f";
  context.font = `700 ${small ? 58 : 82}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  context.fillText(title, width / 2, subtitle ? height * 0.43 : height * 0.52);
  if (subtitle) {
    context.fillStyle = "#6e7d70";
    context.font = `600 ${small ? 28 : 34}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    context.fillText(subtitle, width / 2, height * 0.72);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function useTextTexture({
  title,
  subtitle = "",
  accent = "#4f6b8a",
  background = "#f8f2e3",
  width = 640,
  height = 280,
  small = false,
}) {
  return useMemo(
    () => makeTextTexture({ title, subtitle, accent, background, width, height, small }),
    [title, subtitle, accent, background, width, height, small],
  );
}

export function SignBoard({
  position,
  rotation = 0,
  title,
  subtitle = "",
  accent = "#4f6b8a",
  width = 2.4,
  height = 1.0,
  postHeight = 1.65,
  postColor = C.woodDeep,
  small = false,
}) {
  const texture = useTextTexture({ title, subtitle, accent, small });
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[-width * 0.34, width * 0.34].map((x) => (
        <mesh key={x} position={[x, postHeight / 2, 0]} castShadow>
          <boxGeometry args={[0.08, postHeight, 0.08]} />
          <meshStandardMaterial color={postColor} roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0, postHeight + height / 2 - 0.1, 0]} castShadow>
        <boxGeometry args={[width + 0.16, height + 0.16, 0.1]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.88} />
      </mesh>
      <mesh position={[0, postHeight + height / 2 - 0.1, 0.061]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial map={texture} roughness={0.72} />
      </mesh>
      <mesh position={[0, postHeight + height / 2 - 0.1, -0.061]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial map={texture} roughness={0.72} />
      </mesh>
    </group>
  );
}

export function DirectionSign({ position, rotation = 0, label }) {
  return (
    <SignBoard
      position={position}
      rotation={rotation}
      title={label}
      accent="#7b8c7b"
      width={1.9}
      height={0.52}
      postHeight={1.55}
      small
    />
  );
}

export function ZoneSign({ position, rotation = 0, zone }) {
  return (
    <SignBoard
      position={position}
      rotation={rotation}
      title={zone.name}
      subtitle={zone.english}
      accent={zone.color}
      width={2.5}
      height={1.05}
      postHeight={1.8}
      postColor={C.stoneDeep}
    />
  );
}

export function posterTexture(seed = 0) {
  const colors = ["#f3e7c9", "#f6d9c4", "#dce8dd", "#e3ddf0", "#f8e3a9"];
  const canvas = document.createElement("canvas");
  canvas.width = 260;
  canvas.height = 360;
  const context = canvas.getContext("2d");
  context.fillStyle = colors[seed % colors.length];
  context.fillRect(0, 0, 260, 360);
  context.fillStyle = "rgba(255,255,255,.72)";
  context.fillRect(18, 18, 224, 74);
  context.fillStyle = "#46594f";
  context.font = '700 28px "Microsoft YaHei", sans-serif';
  context.fillText(["社团招新", "讲座预告", "失物招领", "读书会", "运动联赛"][seed % 5], 30, 62);
  context.fillStyle = "#7a897e";
  for (let index = 0; index < 7; index += 1) {
    context.fillRect(30, 120 + index * 24, 140 + ((seed + index) % 4) * 18, 7);
  }
  context.fillStyle = ["#e08c74", "#6f9eae", "#9b8fc4"][seed % 3];
  context.fillRect(30, 312, 92, 22);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
