import React from "react";
import { CanvasTexture, SRGBColorSpace } from "three";

const WIDTH = 1600;
const HEIGHT = 1040;
const EDGE = 84;
const FONT = '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
export const BOARD_WIDTH = 13.2;
export const BOARD_HEIGHT = BOARD_WIDTH * HEIGHT / WIDTH;

function font(ctx, size, bold = false) {
  ctx.font = `${bold ? 650 : 400} ${size}px ${FONT}`;
}

function lines(ctx, value, width) {
  return String(value || "").split(/\n/).flatMap((paragraph) => {
    const result = [];
    let line = "";
    for (const token of paragraph.match(/[^\s\u3000-\u9fff]+|./gu) || []) {
      const parts = ctx.measureText(token).width > width ? [...token] : [token];
      for (const part of parts) {
        if (line && ctx.measureText(line + part).width > width) {
          result.push(line.trimEnd());
          line = "";
        }
        if (line || part.trim()) line += part;
      }
    }
    if (line) result.push(line.trimEnd());
    return result;
  });
}

export function paintTeachingBoard(canvas, board, requestedPage, highlight, compact) {
  const { title, label, choices, actions, blocks } = board;
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  background.addColorStop(0, "#102d36");
  background.addColorStop(1, "#071f2b");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.strokeStyle = "#b9e0eb0f";
  ctx.lineWidth = 2;
  for (let x = EDGE; x < WIDTH; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, HEIGHT); ctx.stroke(); }
  for (let y = EDGE; y < HEIGHT; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WIDTH, y); ctx.stroke(); }

  ctx.textBaseline = "top";
  font(ctx, compact ? 43 : 31, true);
  ctx.fillStyle = "#fbd28f";
  ctx.fillRect(EDGE, 57, 34, 4);
  ctx.fillText(label, EDGE + 51, 45);
  const titleSize = compact ? 76 : 66;
  const titleStep = titleSize + 13;
  font(ctx, titleSize, true);
  ctx.fillStyle = highlight?.title ? "#ffe196" : "#f4f3e4";
  const titleLines = lines(ctx, title, WIDTH - EDGE * 2);
  const visibleTitleLines = Math.min(3, titleLines.length);
  titleLines.slice(0, visibleTitleLines).forEach((line, index) => ctx.fillText(line, EDGE, 106 + index * titleStep));
  const start = 137 + visibleTitleLines * titleStep;
  ctx.fillStyle = "#4d8995";
  ctx.fillRect(EDGE, start, WIDTH - EDGE * 2, 2);

  const optionStep = compact ? 129 : 99;
  const perPage = compact ? 4 : 6;
  const pageChoices = Math.ceil(choices.length / perPage);
  const optionRows = Math.min(perPage / 2, Math.ceil(choices.length / 2));
  const choiceY = 868 - optionRows * optionStep;
  const bodyBottom = optionRows ? choiceY - 18 : 884;
  const bodyTop = start + 37;
  const groups = [[]];
  let y = bodyTop;
  const fullTitle = titleLines.length > 3 ? [{ text: title, heading: true }, ...blocks] : blocks;
  for (const block of fullTitle.filter((item) => item.text)) {
    const size = compact ? (block.heading ? 66 : 61) : (block.heading ? 47 : 43);
    const step = compact ? 77 : 58;
    font(ctx, size, block.heading);
    for (const line of lines(ctx, block.text, WIDTH - EDGE * 2)) {
      if (y + step - 3 > bodyBottom && groups.at(-1).length) { groups.push([]); y = bodyTop; }
      groups.at(-1).push({ line, size, y, block });
      y += step;
    }
    y += block.heading ? 8 : 17;
  }
  const pages = Math.max(groups.length, pageChoices);
  const page = Math.min(pages - 1, requestedPage);
  for (const { line, size, y: top, block } of groups[Math.min(page, groups.length - 1)]) {
    font(ctx, size, block.heading);
    const focused = block.id && block.id === highlight?.id;
    ctx.fillStyle = focused ? "#ffe196" : block.heading ? "#a3e5e7" : "#f0f2ea";
    ctx.fillText(line, EDGE, top);
  }

  const regions = [];
  function key(choice, x, top, width, height, size, index) {
    ctx.beginPath();
    ctx.roundRect(x, top, width, height, 10);
    ctx.fillStyle = choice.selected ? "#d8b678" : choice.disabled ? "#133039" : "#204650";
    ctx.fill();
    ctx.strokeStyle = choice.selected ? "#ffdf9b" : "#54808a";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = choice.selected ? "#172b29" : choice.disabled ? "#93acb2" : "#eff9f7";
    font(ctx, size, true);
    const measured = lines(ctx, choice.label, width - 36);
    const shown = measured.slice(0, height > 75 ? 2 : 1);
    if (shown.length < measured.length) shown[shown.length - 1] += "…";
    shown.forEach((line, index) => ctx.fillText(line, x + 18, top + (height - shown.length * (size + 5)) / 2 + index * (size + 5) + 2, width - 36));
    const { label, disabled, selected, page } = choice;
    regions.push({ label, disabled, selected, page, index, x, y: top, width, height });
  }

  // Options remain available while reading extended explanations. Extra options get another board page.
  const optionPage = Math.min(page, Math.max(0, pageChoices - 1));
  const usable = WIDTH - EDGE * 2;
  choices.slice(optionPage * perPage, (optionPage + 1) * perPage).forEach((choice, index) => {
    const width = (usable - 20) / 2;
    key(choice, EDGE + (index % 2) * (width + 20), choiceY + Math.floor(index / 2) * optionStep,
      width, optionStep - 14, compact ? 45 : 32, optionPage * perPage + index);
  });
  const footer = pages > 1 ? [...actions, { label: "上一板", page: page - 1, disabled: page === 0 }, { label: "下一板", page: page + 1, disabled: page + 1 === pages }] : actions;
  const footerWidth = Math.min(340, (usable - (footer.length - 1) * 14) / Math.max(1, footer.length));
  footer.forEach((choice, index) => key(choice, EDGE + index * (footerWidth + 14), 904, footerWidth,
    compact ? 84 : 67, compact ? 39 : 30, choices.length + index));
  if (pages > 1) {
    ctx.textAlign = "right";
    ctx.fillStyle = "#a8cbd1";
    font(ctx, 27);
    ctx.fillText(`${page + 1} / ${pages}`, WIDTH - EDGE, 995);
  }
  return regions;
}

export default function ClassroomTeachingBoard({ canvas, regions, onRegion, accent }) {
  const texture = React.useMemo(() => {
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }, [canvas]);
  React.useLayoutEffect(() => { texture.needsUpdate = true; }, [regions, texture]);
  React.useEffect(() => () => texture.dispose(), [texture]);
  const findRegion = (uv) => {
    if (!uv) return undefined;
    const x = uv.x * WIDTH;
    const y = (1 - uv.y) * HEIGHT;
    return regions.find((item) => x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height);
  };
  const pointer = (event) => {
    const region = findRegion(event.uv);
    event.nativeEvent.target.style.cursor = region && !region.disabled ? "pointer" : "grab";
  };
  return <>
    <mesh position={[0, 0, -0.13]} castShadow receiveShadow>
      <boxGeometry args={[BOARD_WIDTH + 0.34, BOARD_HEIGHT + 0.34, 0.4]} />
      <meshStandardMaterial color="#2b3847" roughness={0.33} metalness={0.63} />
    </mesh>
    <mesh position={[0, -BOARD_HEIGHT / 2 - 0.23, 0.13]}>
      <boxGeometry args={[BOARD_WIDTH + 0.45, 0.13, 0.67]} />
      <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.18} metalness={0.44} roughness={0.45} />
    </mesh>
    <mesh position={[0, 0, 0.08]} onPointerMove={pointer} onPointerOut={(event) => { event.nativeEvent.target.style.cursor = ""; }} onClick={(event) => {
      if (event.delta > 5) return;
      const region = findRegion(event.uv);
      if (!region || region.disabled) return;
      event.stopPropagation();
      onRegion(region);
    }}>
      <planeGeometry args={[BOARD_WIDTH, BOARD_HEIGHT]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  </>;
}
