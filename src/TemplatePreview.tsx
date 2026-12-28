import { deviceIconUrl } from './icons';
import { buildCableGeometry, handlePoint } from './geometry';
import { svgDataUrl } from './svgIcon';
import { AREA_LINE_DASH, CABLE_META, DEVICE_NODE_WIDTH, type NettopoProject, type ProjectNode } from './types';

const PREVIEW_DEVICE_HEIGHT = 104;
const PREVIEW_PADDING = 32;

function previewBox(node: ProjectNode): { x: number; y: number; width: number; height: number } {
  if (node.type === 'area') {
    const d = node.data as { width: number; height: number };
    return { x: node.position.x, y: node.position.y, width: d.width, height: d.height };
  }
  if (node.type === 'text') {
    const d = node.data as { width: number };
    return { x: node.position.x, y: node.position.y, width: d.width, height: 44 };
  }
  if (node.type === 'icon') {
    const d = node.data as { size: number };
    return { x: node.position.x, y: node.position.y, width: d.size, height: d.size };
  }
  return { x: node.position.x, y: node.position.y, width: DEVICE_NODE_WIDTH, height: PREVIEW_DEVICE_HEIGHT };
}

export function TemplatePreview({ project }: { project: NettopoProject }) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of project.nodes) {
    const box = previewBox(node);
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 320;
    maxY = 200;
  }
  const viewBox = `${minX - PREVIEW_PADDING} ${minY - PREVIEW_PADDING} ${
    maxX - minX + PREVIEW_PADDING * 2
  } ${maxY - minY + PREVIEW_PADDING * 2}`;

  const nodeById = new Map(project.nodes.map((n) => [n.id, n]));
  const areas = project.nodes.filter((n) => n.type === 'area');
  const texts = project.nodes.filter((n) => n.type === 'text');
  const devices = project.nodes.filter((n) => n.type === 'device');
  const icons = project.nodes.filter((n) => n.type === 'icon');

  return (
    <svg className="template-art" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      {areas.map((node) => {
        const data = node.data;
        if (data.kind !== 'area') return null;
        return (
          <rect
            key={node.id}
            x={node.position.x}
            y={node.position.y}
            width={data.width}
            height={data.height}
            rx={8}
            fill="none"
            stroke="#C3CDD6"
            strokeWidth={data.lineWidth}
            strokeDasharray={AREA_LINE_DASH[data.lineStyle]}
            strokeLinecap={data.lineStyle === 'dotted' ? 'round' : undefined}
            vectorEffect="non-scaling-stroke"
          />
        );
      })}

      {project.edges.map((edge) => {
        const source = nodeById.get(edge.source);
        const target = nodeById.get(edge.target);
        if (!source || !target) return null;
        const size = { width: DEVICE_NODE_WIDTH, height: PREVIEW_DEVICE_HEIGHT };
        const from = handlePoint(source.position, size, edge.sourceHandle);
        const to = handlePoint(target.position, size, edge.targetHandle);
        const meta = CABLE_META[edge.data.cableType];
        const geometry = buildCableGeometry(from.x, from.y, to.x, to.y, {
          sourceSide: edge.sourceHandle,
          targetSide: edge.targetHandle,
          sourceBox: { x: source.position.x, y: source.position.y, ...size },
          targetBox: { x: target.position.x, y: target.position.y, ...size },
          waypoints: edge.data.waypoints,
          corners: edge.data.corners,
        });
        return (
          <path
            key={edge.id}
            d={geometry.path}
            fill="none"
            stroke={meta.color}
            strokeWidth={Math.max(1.7, meta.width)}
            strokeDasharray={meta.dash ? (edge.data.cableType === 'wireless' ? '0.5 7' : '7 5') : undefined}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}

      {areas.map((node) => {
        const data = node.data;
        if (data.kind !== 'area') return null;
        return (
          <text
            key={`title-${node.id}`}
            x={node.position.x + 14}
            y={node.position.y + 11}
            fontSize={22}
            fontWeight={600}
            fill="#5B6B7A"
            paintOrder="stroke"
            stroke="#FFFFFF"
            strokeWidth={8}
          >
            {data.title}
          </text>
        );
      })}

      {texts.map((node) => {
        const data = node.data;
        if (data.kind !== 'text') return null;
        return (
          <text
            key={node.id}
            x={node.position.x}
            y={node.position.y + 28}
            fontSize={30}
            fontWeight={600}
            fill="#17232F"
          >
            {data.text}
          </text>
        );
      })}

      {devices.map((node) => {
        const data = node.data;
        if (data.kind !== 'device') return null;
        const cx = node.position.x + DEVICE_NODE_WIDTH / 2;
        const cy = node.position.y + PREVIEW_DEVICE_HEIGHT / 2;
        return (
          <image
            key={node.id}
            href={deviceIconUrl(data.deviceType)}
            x={cx - 34}
            y={cy - 34}
            width={68}
            height={68}
          />
        );
      })}

      {icons.map((node) => {
        const data = node.data;
        if (data.kind !== 'icon') return null;
        return (
          <image
            key={node.id}
            href={svgDataUrl(data.svg)}
            x={node.position.x}
            y={node.position.y}
            width={data.size}
            height={data.size}
          />
        );
      })}
    </svg>
  );
}
