import React from "react";
import { Circle, G, Line, Rect } from "react-native-svg";
import { getBoardTemplate } from "./BoardTemplates";
import type { BoardCamera, BoardTemplateKey } from "./ClassroomTypes";

type Props = { templateKey: BoardTemplateKey; camera: BoardCamera; viewport: { width: number; height: number } };

function values(from: number, to: number, step: number, max = 240): number[] {
  const result: number[] = [];
  let current = Math.floor(from / step) * step;
  while (current <= to && result.length < max) { result.push(current); current += step; }
  return result;
}

export function BoardTemplateLayer({ templateKey, camera, viewport }: Props) {
  const template = getBoardTemplate(templateKey);
  const left = -camera.x / camera.zoom;
  const top = -camera.y / camera.zoom;
  const right = left + viewport.width / camera.zoom;
  const bottom = top + viewport.height / camera.zoom;
  const pad = template.spacing * 2;
  const xs = values(left - pad, right + pad, template.spacing);
  const ys = values(top - pad, bottom + pad, template.spacing);

  if (templateKey === "blank") return <Rect x={left - pad} y={top - pad} width={right - left + pad * 2} height={bottom - top + pad * 2} fill={template.background} />;

  if (templateKey === "dots") {
    return <G>{xs.flatMap((x) => ys.map((y) => <Circle key={`${x}:${y}`} cx={x} cy={y} r={1.35 / camera.zoom} fill={template.lineColor} />))}</G>;
  }

  if (templateKey === "ruled") {
    return <G>{ys.map((y) => <Line key={y} x1={left - pad} y1={y} x2={right + pad} y2={y} stroke={template.lineColor} strokeWidth={1 / camera.zoom} />)}</G>;
  }

  if (templateKey === "music_staff") {
    const group = template.spacing * 9;
    const starts = values(top - group, bottom + group, group);
    return <G>{starts.flatMap((start) => Array.from({ length: 5 }, (_, index) => <Line key={`${start}:${index}`} x1={left - pad} y1={start + index * template.spacing} x2={right + pad} y2={start + index * template.spacing} stroke={template.majorLineColor} strokeWidth={1.1 / camera.zoom} />))}</G>;
  }

  if (templateKey === "primary_writing" || templateKey === "kindergarten") {
    const group = template.spacing;
    const starts = values(top - group, bottom + group, group);
    return (
      <G>{starts.flatMap((start) => [
        <Line key={`${start}:top`} x1={left - pad} y1={start} x2={right + pad} y2={start} stroke={template.lineColor} strokeWidth={1 / camera.zoom} />,
        <Line key={`${start}:mid`} x1={left - pad} y1={start + group / 2} x2={right + pad} y2={start + group / 2} stroke={template.lineColor} strokeWidth={1 / camera.zoom} strokeDasharray={`${5 / camera.zoom},${5 / camera.zoom}`} />,
        <Line key={`${start}:base`} x1={left - pad} y1={start + group} x2={right + pad} y2={start + group} stroke={template.majorLineColor} strokeWidth={1.2 / camera.zoom} />,
      ])}</G>
    );
  }

  const majorEvery = templateKey === "graph" ? 5 : templateKey === "math_squares" ? 4 : 0;
  return (
    <G>
      {xs.map((x, index) => <Line key={`x:${x}`} x1={x} y1={top - pad} x2={x} y2={bottom + pad} stroke={majorEvery && index % majorEvery === 0 ? template.majorLineColor : template.lineColor} strokeWidth={(majorEvery && index % majorEvery === 0 ? 1.4 : 0.8) / camera.zoom} />)}
      {ys.map((y, index) => <Line key={`y:${y}`} x1={left - pad} y1={y} x2={right + pad} y2={y} stroke={majorEvery && index % majorEvery === 0 ? template.majorLineColor : template.lineColor} strokeWidth={(majorEvery && index % majorEvery === 0 ? 1.4 : 0.8) / camera.zoom} />)}
      {templateKey === "cartesian_plane" && <>
        <Line x1={left - pad} y1={0} x2={right + pad} y2={0} stroke={template.majorLineColor} strokeWidth={2 / camera.zoom} />
        <Line x1={0} y1={top - pad} x2={0} y2={bottom + pad} stroke={template.majorLineColor} strokeWidth={2 / camera.zoom} />
      </>}
    </G>
  );
}
