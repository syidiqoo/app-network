import {
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  useReactFlow,
  useViewport,
  type EdgeProps,
  type XYPosition,
} from '@xyflow/react';
import { EditorInlineContext } from './editorContext';
import {
  buildCableGeometry,
  cableStroke,
  MIN_ADD_HANDLE_SEGMENT,
  nearestPointOnPolyline,
  waypointInsertIndex,
  type Rect,
} from './geometry';
import { StraightenIcon, TurnIcon } from './icons';
import {
  CABLE_MAX_WAYPOINTS,
  CABLE_META,
  CORNER_STYLES,
  DEFAULT_CORNERS,
  DEVICE_NODE_WIDTH,
  HANDLE_IDS,
  type CableLabelKey,
  type CableType,
  type CornerStyle,
  type HandleId,
  type NettopoEdge,
} from './types';

type ActiveDrag = {
  pointerId: number;
  index: number;
  waypoints: XYPosition[];
  cleanup: () => void;
};

const FALLBACK_DEVICE_BOX = { width: DEVICE_NODE_WIDTH, height: 104 };
const POPOVER_GAP = 36;
const POPOVER_ESTIMATED_HEIGHT = 186;

const CORNER_LABELS: Record<CornerStyle, string> = {
  sharp: 'Sharp corners',
  rounded: 'Rounded corners',
  curved: 'Curved corners',
};

const CORNER_PATHS: Record<CornerStyle, string> = {
  sharp: 'M 5 4 L 5 15 L 16 15',
  rounded: 'M 5 4 L 5 11 Q 5 15 9 15 L 16 15',
  curved: 'M 5 4 C 5 12 8 15 16 15',
};

export function CornerPicker({
  value,
  onChange,
}: {
  value: CornerStyle;
  onChange: (corners: CornerStyle) => void;
}) {
  return (
    <div className="corner-picker" role="group" aria-label="Corner style">
      {CORNER_STYLES.map((style) => (
        <button
          key={style}
          type="button"
          className={`corner-btn${value === style ? ' is-active' : ''}`}
          aria-pressed={value === style}
          aria-label={CORNER_LABELS[style]}
          title={CORNER_LABELS[style]}
          onClick={() => onChange(style)}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path
              d={CORNER_PATHS[style]}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      ))}
    </div>
  );
}

function asHandle(value: unknown, fallback: HandleId): HandleId {
  return typeof value === 'string' && (HANDLE_IDS as readonly string[]).includes(value)
    ? (value as HandleId)
    : fallback;
}

export function CableEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  sourceHandleId,
  targetHandleId,
  data,
  selected,
  interactionWidth,
}: EdgeProps<NettopoEdge>) {
  const api = useContext(EditorInlineContext);
  const rf = useReactFlow();
  const viewport = useViewport();
  const dragRef = useRef<ActiveDrag | null>(null);
  const labelDragRef = useRef<(() => void) | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(
    () => () => {
      dragRef.current?.cleanup();
      labelDragRef.current?.();
    },
    [],
  );

  if (!data) return null;
  const meta = CABLE_META[data.cableType];
  const corners = data.corners ?? DEFAULT_CORNERS;

  const boxOf = (nodeId: string): Rect | undefined => {
    const internal = rf.getInternalNode(nodeId);
    if (!internal) return undefined;
    const position = internal.internals.positionAbsolute;
    return {
      x: position.x,
      y: position.y,
      width: internal.measured.width || FALLBACK_DEVICE_BOX.width,
      height: internal.measured.height || FALLBACK_DEVICE_BOX.height,
    };
  };
  const geometry = buildCableGeometry(sourceX, sourceY, targetX, targetY, {
    sourceSide: asHandle(sourceHandleId, asHandle(sourcePosition, 'right')),
    targetSide: asHandle(targetHandleId, asHandle(targetPosition, 'left')),
    sourceBox: boxOf(source),
    targetBox: boxOf(target),
    waypoints: data.waypoints,
    corners,
  });
  const portStyle = (x: number, y: number) => ({
    transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`,
  });

  const offsetOf = (key: CableLabelKey) => {
    const offset =
      key === 'label' ? data.labelOffset : key === 'sourcePort' ? data.sourcePortOffset : data.targetPortOffset;
    return { x: offset?.x ?? 0, y: offset?.y ?? 0 };
  };
  const baseOf = (key: CableLabelKey): XYPosition =>
    key === 'sourcePort' ? geometry.sourcePort : key === 'label' ? geometry.middle : geometry.targetPort;
  const labelStyle = (key: CableLabelKey, base: XYPosition) => {
    const offset = offsetOf(key);
    const point = nearestPointOnPolyline(geometry.points, { x: base.x + offset.x, y: base.y + offset.y });
    return portStyle(point.x, point.y);
  };

  const beginLabelDrag = (event: ReactPointerEvent<HTMLDivElement>, key: CableLabelKey) => {
    if (!api || labelDragRef.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.stopPropagation();
    event.preventDefault();
    const pointerId = event.pointerId;
    const base = baseOf(key);
    api.beginFieldEdit();
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      const pointer = rf.screenToFlowPosition({ x: moveEvent.clientX, y: moveEvent.clientY });
      const point = nearestPointOnPolyline(geometry.points, pointer);
      api.setCableLabelOffset(id, key, {
        x: Math.round(point.x - base.x),
        y: Math.round(point.y - base.y),
      });
    };
    const onFinish = (finishEvent: PointerEvent) => {
      if (finishEvent.pointerId !== pointerId) return;
      labelDragRef.current?.();
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onFinish);
      window.removeEventListener('pointercancel', onFinish);
      labelDragRef.current = null;
      api.endFieldEdit();
    };
    labelDragRef.current = cleanup;
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onFinish);
    window.addEventListener('pointercancel', onFinish);
  };

  const removeWaypoint = (index: number) => {
    if (!api) return;
    api.beginFieldEdit();
    api.setCableWaypoints(
      id,
      data.waypoints.filter((_, i) => i !== index),
    );
    api.endFieldEdit();
  };

  const addWaypointAt = (index: number, point: XYPosition) => {
    if (!api || data.waypoints.length >= CABLE_MAX_WAYPOINTS) return;
    const next = [...data.waypoints.slice(0, index), { ...point }, ...data.waypoints.slice(index)];
    api.beginFieldEdit();
    api.setCableWaypoints(id, next);
    api.endFieldEdit();
    window.setTimeout(() => {
      const handle = document.querySelector<HTMLButtonElement>(`[data-bend-edge="${id}"][data-bend-index="${index}"]`);
      handle?.focus();
    }, 0);
  };

  const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>, mode: 'move' | 'add', segmentIndex: number) => {
    if (!api || dragRef.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.stopPropagation();
    if (mode === 'add' && data.waypoints.length >= CABLE_MAX_WAYPOINTS) return;

    const current = data.waypoints;
    let bendIndex: number;
    let next: XYPosition[];
    if (mode === 'move') {
      bendIndex = segmentIndex;
      next = current;
      api.beginFieldEdit();
    } else {
      const segment = geometry.segments[segmentIndex];
      if (!segment) return;
      bendIndex = waypointInsertIndex(geometry.points, current, segmentIndex);
      // Pin the new waypoint on the cable itself so the route does not jump before the pointer moves.
      next = [...current.slice(0, bendIndex), { ...segment.midpoint }, ...current.slice(bendIndex)];
      api.beginFieldEdit();
      api.setCableWaypoints(id, next);
    }

    const pointerId = event.pointerId;
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const drag = dragRef.current;
      if (!drag) return;
      moveEvent.preventDefault();
      const point = api.snapCablePoint(rf.screenToFlowPosition({ x: moveEvent.clientX, y: moveEvent.clientY }));
      const updated = drag.waypoints.map((waypoint, i) => (i === drag.index ? point : waypoint));
      drag.waypoints = updated;
      api.setCableWaypoints(id, updated);
    };
    const onFinish = (finishEvent: PointerEvent) => {
      if (finishEvent.pointerId !== pointerId) return;
      dragRef.current?.cleanup();
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onFinish);
      window.removeEventListener('pointercancel', onFinish);
      dragRef.current = null;
      setDragging(false);
      document.body.classList.remove('is-bending-cable');
      api.endFieldEdit();
    };
    dragRef.current = { pointerId, index: bendIndex, waypoints: next, cleanup };
    setDragging(true);
    document.body.classList.add('is-bending-cable');
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onFinish);
    window.addEventListener('pointercancel', onFinish);
  };

  const handleAddKeyClick = (event: ReactMouseEvent<HTMLButtonElement>, segmentIndex: number) => {
    if (event.detail !== 0) return;
    const segment = geometry.segments[segmentIndex];
    if (segment) addWaypointAt(waypointInsertIndex(geometry.points, data.waypoints, segmentIndex), segment.midpoint);
  };

  const handleBendKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      removeWaypoint(index);
    }
  };

  const zoom = viewport.zoom || 1;
  const visibleTop = -viewport.y / zoom;
  const placeBelow = geometry.middle.y - POPOVER_GAP - POPOVER_ESTIMATED_HEIGHT / zoom < visibleTop + 8;
  const anchorY = geometry.middle.y + (placeBelow ? POPOVER_GAP : -POPOVER_GAP);
  const popoverStyle = {
    transform: `translate(-50%, ${placeBelow ? '0' : '-100%'}) translate(${geometry.middle.x}px, ${anchorY}px) scale(${
      1 / zoom
    })`,
    transformOrigin: placeBelow ? '50% 0' : '50% 100%',
  } as CSSProperties;
  const canAddWaypoint = data.waypoints.length < CABLE_MAX_WAYPOINTS;

  return (
    <>
      {selected && (
        <path
          d={geometry.path}
          fill="none"
          stroke="#0B6E6E"
          strokeOpacity={0.24}
          strokeWidth={meta.width + 9}
          strokeLinecap="round"
          className="cable-halo"
        />
      )}
      <BaseEdge
        id={id}
        path={geometry.path}
        interactionWidth={interactionWidth ?? 22}
        style={cableStroke(data.cableType)}
      />
      <EdgeLabelRenderer>
        {data.sourcePort.trim() !== '' && (
          <div
            className={`edge-label edge-label-port nopan nodrag${api ? ' edge-label-draggable' : ''}`}
            style={labelStyle('sourcePort', geometry.sourcePort)}
            title={api ? 'Drag along cable' : undefined}
            onPointerDown={(event) => beginLabelDrag(event, 'sourcePort')}
          >
            {data.sourcePort}
          </div>
        )}
        {data.label.trim() !== '' && (
          <div
            className={`edge-label edge-label-mid nopan nodrag${api ? ' edge-label-draggable' : ''}`}
            style={labelStyle('label', geometry.middle)}
            title={api ? 'Drag along cable' : undefined}
            onPointerDown={(event) => beginLabelDrag(event, 'label')}
          >
            {data.label}
          </div>
        )}
        {data.targetPort.trim() !== '' && (
          <div
            className={`edge-label edge-label-port nopan nodrag${api ? ' edge-label-draggable' : ''}`}
            style={labelStyle('targetPort', geometry.targetPort)}
            title={api ? 'Drag along cable' : undefined}
            onPointerDown={(event) => beginLabelDrag(event, 'targetPort')}
          >
            {data.targetPort}
          </div>
        )}
        {selected &&
          api &&
          canAddWaypoint &&
          geometry.segments
            .filter((segment) => segment.length >= MIN_ADD_HANDLE_SEGMENT)
            .map((segment) => (
              <button
                key={`add-${segment.index}`}
                type="button"
                className="cable-control cable-add-handle nodrag nopan"
                style={portStyle(segment.addHandle.x, segment.addHandle.y)}
                aria-label={`Add waypoint to cable, segment ${segment.index + 1}`}
                title="Drag to pin a waypoint, or click to add one"
                onPointerDown={(event) => beginDrag(event, 'add', segment.index)}
                onClick={(event) => handleAddKeyClick(event, segment.index)}
              >
                <span aria-hidden="true">+</span>
              </button>
            ))}
        {selected &&
          api &&
          data.waypoints.map((waypoint, index) => (
            <button
              key={`bend-${index}`}
              type="button"
              className="cable-control cable-bend-handle nodrag nopan"
              data-bend-edge={id}
              data-bend-index={index}
              style={portStyle(waypoint.x, waypoint.y)}
              aria-label={`Waypoint ${index + 1}. Drag to move, press Delete to remove.`}
              title="Drag to move · Double-click to remove"
              onPointerDown={(event) => beginDrag(event, 'move', index)}
              onDoubleClick={(event) => {
                event.stopPropagation();
                removeWaypoint(index);
              }}
              onKeyDown={(event) => handleBendKeyDown(event, index)}
            >
              <span className="cable-bend-dot" aria-hidden="true" />
            </button>
          ))}
        {selected && api && !dragging && (
          <div
            className="cable-popover nodrag nopan"
            style={popoverStyle}
            role="group"
            aria-label="Cable options"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <div className="cable-popover-head">
              <span className="cable-popover-title">Waypoints</span>
              <span className="cable-popover-count">
                {data.waypoints.length === 0
                  ? 'Automatic'
                  : `${data.waypoints.length} pinned`}
              </span>
            </div>
            <div className="cable-popover-actions">
              <button
                type="button"
                className="cable-chip"
                onClick={() => api.turnCable(id)}
                title="Bend a straight cable, or rotate its waypoints 90°"
              >
                <TurnIcon size={15} />
                Turn 90°
              </button>
              <button
                type="button"
                className="cable-chip"
                onClick={() => api.clearCableWaypoints(id)}
                disabled={data.waypoints.length === 0}
                title="Remove all waypoints and return to the automatic route"
              >
                <StraightenIcon size={15} />
                Clear waypoints
              </button>
            </div>
            <p className="cable-popover-hint">
              {data.waypoints.length === 0
                ? 'The route turns at right angles by itself. Drag a + handle to pin a waypoint.'
                : 'Drag the round handles to reshape the cable. Double-click one to remove it.'}
            </p>
            <div className="cable-popover-rule" />
            <div className="cable-popover-head">
              <span className="cable-popover-title">Corners</span>
            </div>
            <CornerPicker value={corners} onChange={(nextCorners) => api.setCableCorners(id, nextCorners)} />
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
}

export function CableSwatch({ type, width = 44 }: { type: CableType; width?: number }) {
  const meta = CABLE_META[type];
  return (
    <svg
      width={width}
      height={12}
      viewBox={`0 0 ${width} 12`}
      aria-hidden="true"
      className="cable-swatch"
      focusable="false"
    >
      <path
        d={`M 2 6 H ${width - 2}`}
        fill="none"
        stroke={meta.color}
        strokeWidth={meta.width}
        strokeDasharray={meta.dash}
        strokeLinecap="round"
      />
    </svg>
  );
}

export const EDGE_COMPONENTS = { cable: CableEdge };
