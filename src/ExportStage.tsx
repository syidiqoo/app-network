import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { buildCableGeometry, cableStroke, handlePoint, nearestPointOnPolyline, type Size } from './geometry';
import { AreaVisual, DeviceVisual, IconVisual, TextVisual, areaCss, textCss } from './nodes';
import {
  AREA_DEFAULT_WIDTH,
  DEVICE_NODE_WIDTH,
  TEXT_DEFAULT_WIDTH,
  type NettopoProject,
  type ProjectNode,
} from './types';

export type Crop = { x: number; y: number; width: number; height: number };

type ExportStageProps = {
  project: NettopoProject;
  crop: Crop | null;
  onCrop: (crop: Crop) => void;
  stageRef: RefObject<HTMLDivElement | null>;
};

const FALLBACK_SIZE: Size = { width: DEVICE_NODE_WIDTH, height: 104 };
const PADDING = 48;

function sameSizes(a: Record<string, Size>, b: Record<string, Size>): boolean {
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  return aKeys.every((key) => b[key] && a[key].width === b[key].width && a[key].height === b[key].height);
}

function nodeSize(node: ProjectNode, sizes: Record<string, Size>): Size {
  if (node.type === 'area') {
    return { width: (node.data as { width: number }).width, height: (node.data as { height: number }).height };
  }
  if (node.type === 'text') return { width: (node.data as { width: number }).width, height: 34 };
  return sizes[node.id] ?? FALLBACK_SIZE;
}

export function ExportStage({ project, crop, onCrop, stageRef }: ExportStageProps) {
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    let alive = true;
    const ready = typeof document !== 'undefined' && document.fonts ? document.fonts.ready : Promise.resolve();
    ready.then(() => {
      if (alive) setFontsReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const next: Record<string, Size> = {};
    stage.querySelectorAll<HTMLElement>('[data-export-node]').forEach((el) => {
      const id = el.dataset.exportNode;
      if (id) next[id] = { width: el.offsetWidth, height: el.offsetHeight };
    });
    if (Object.keys(next).length > 0 && !sameSizes(next, sizes)) {
      setSizes(next);
    }
  }, [project, fontsReady, crop, sizes, stageRef]);

  const nodesMeasured = project.nodes.every((n) => n.type !== 'device' || Boolean(sizes[n.id]));
  const showEdges = nodesMeasured && fontsReady;

  useLayoutEffect(() => {
    if (crop || !showEdges) return;
    const stage = stageRef.current;
    if (!stage) return;
    const base = stage.getBoundingClientRect();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    stage.querySelectorAll<HTMLElement>('[data-export-el]').forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      minX = Math.min(minX, rect.left - base.left);
      minY = Math.min(minY, rect.top - base.top);
      maxX = Math.max(maxX, rect.right - base.left);
      maxY = Math.max(maxY, rect.bottom - base.top);
    });
    if (!Number.isFinite(minX) || !Number.isFinite(minY) || maxX <= minX || maxY <= minY) return;
    const nextCrop: Crop = {
      x: Math.floor(minX - PADDING),
      y: Math.floor(minY - PADDING),
      width: Math.ceil(maxX - minX + PADDING * 2),
      height: Math.ceil(maxY - minY + PADDING * 2),
    };
    onCrop(nextCrop);
  }, [crop, showEdges, project, sizes, fontsReady, onCrop, stageRef]);

  const offsetX = crop?.x ?? 0;
  const offsetY = crop?.y ?? 0;
  const nodeById = new Map(project.nodes.map((n) => [n.id, n]));
  const areaNodes = project.nodes.filter((n) => n.type === 'area');
  const contentNodes = project.nodes.filter((n) => n.type !== 'area');

  // Same automatic orthogonal routing as the editor so exports match the canvas.
  const routedEdges = showEdges
    ? project.edges.flatMap((edge) => {
        const source = nodeById.get(edge.source);
        const target = nodeById.get(edge.target);
        if (!source || !target) return [];
        const sourceSize = nodeSize(source, sizes);
        const targetSize = nodeSize(target, sizes);
        const from = handlePoint(source.position, sourceSize, edge.sourceHandle);
        const to = handlePoint(target.position, targetSize, edge.targetHandle);
        return [
          {
            edge,
            geometry: buildCableGeometry(from.x, from.y, to.x, to.y, {
              sourceSide: edge.sourceHandle,
              targetSide: edge.targetHandle,
              sourceBox: { x: source.position.x, y: source.position.y, ...sourceSize },
              targetBox: { x: target.position.x, y: target.position.y, ...targetSize },
              waypoints: edge.data.waypoints,
              corners: edge.data.corners,
            }),
          },
        ];
      })
    : [];

  const style = crop
    ? { width: crop.width, height: crop.height, overflow: 'hidden' as const }
    : { width: 1, height: 1, overflow: 'hidden' as const };

  return createPortal(
    <div ref={stageRef} className="export-stage" style={style} aria-hidden="true">
      {areaNodes.map((node) => {
        const data = node.data;
        if (data.kind !== 'area') return null;
        return (
          <div
            key={node.id}
            className="area-node export-node"
            data-export-node={node.id}
            data-export-el
            style={{
              left: node.position.x - offsetX,
              top: node.position.y - offsetY,
              width: data.width || AREA_DEFAULT_WIDTH,
              height: data.height,
              ...areaCss(data),
            }}
          >
            <AreaVisual data={data} />
          </div>
        );
      })}

      {crop && routedEdges.length > 0 && (
        <svg
          className="export-edge-svg"
          width={crop.width}
          height={crop.height}
          viewBox={`0 0 ${crop.width} ${crop.height}`}
          aria-hidden="true"
        >
          <g transform={`translate(${-offsetX} ${-offsetY})`}>
            {routedEdges.map(({ edge, geometry }) => (
              <path key={edge.id} d={geometry.path} fill="none" {...cableStroke(edge.data.cableType)} />
            ))}
          </g>
        </svg>
      )}

      {project.edges.flatMap((edge) =>
        edge.data.waypoints.map((point, index) => (
          <span
            key={`${edge.id}-bend-${index}`}
            className="export-crop-marker"
            data-export-el
            style={{ left: point.x - offsetX, top: point.y - offsetY }}
          />
        )),
      )}

      {showEdges && (
        <div className="export-label-layer">
          {routedEdges.map(({ edge, geometry }) => {
            const sourcePort = edge.data.sourcePort.trim();
            const targetPort = edge.data.targetPort.trim();
            const middle = edge.data.label.trim();
            const projectLabel = (base: { x: number; y: number }, offset?: { x: number; y: number }) =>
              nearestPointOnPolyline(geometry.points, {
                x: base.x + (offset?.x ?? 0),
                y: base.y + (offset?.y ?? 0),
              });
            const sourcePoint = projectLabel(geometry.sourcePort, edge.data.sourcePortOffset);
            const middlePoint = projectLabel(geometry.middle, edge.data.labelOffset);
            const targetPoint = projectLabel(geometry.targetPort, edge.data.targetPortOffset);
            const labelTransform = (point: { x: number; y: number }) =>
              `translate(-50%, -50%) translate(${point.x - offsetX}px, ${point.y - offsetY}px)`;
            return (
              <div key={edge.id}>
                {sourcePort !== '' && (
                  <div
                    className="edge-label edge-label-port"
                    data-export-el
                    style={{ transform: labelTransform(sourcePoint) }}
                  >
                    {sourcePort}
                  </div>
                )}
                {middle !== '' && (
                  <div
                    className="edge-label edge-label-mid"
                    data-export-el
                    style={{ transform: labelTransform(middlePoint) }}
                  >
                    {middle}
                  </div>
                )}
                {targetPort !== '' && (
                  <div
                    className="edge-label edge-label-port"
                    data-export-el
                    style={{ transform: labelTransform(targetPoint) }}
                  >
                    {targetPort}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {contentNodes.map((node) => {
        const data = node.data;
        const baseStyle = { left: node.position.x - offsetX, top: node.position.y - offsetY };
        if (data.kind === 'device') {
          return (
            <div
              key={node.id}
              className="device-node export-node"
              data-export-node={node.id}
              data-export-el
              style={baseStyle}
            >
              <DeviceVisual data={data} />
            </div>
          );
        }
        if (data.kind === 'text') {
          return (
            <div
              key={node.id}
              className="text-node export-node"
              data-export-node={node.id}
              data-export-el
              style={{ ...baseStyle, width: data.width || TEXT_DEFAULT_WIDTH, ...textCss(data) }}
            >
              <TextVisual data={data} />
            </div>
          );
        }
        if (data.kind === 'icon') {
          return (
            <div
              key={node.id}
              className="icon-node export-node"
              data-export-node={node.id}
              data-export-el
              style={{ ...baseStyle, width: data.size, height: data.size }}
            >
              <IconVisual data={data} />
            </div>
          );
        }
        return null;
      })}
    </div>,
    document.body,
  );
}
