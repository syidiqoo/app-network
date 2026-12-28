import type { XYPosition } from '@xyflow/react';
import {
  AREA_DEFAULT_HEIGHT,
  AREA_DEFAULT_WIDTH,
  AREA_LINE_STYLES,
  AREA_LINE_WIDTHS,
  AREA_MAX_SIZE,
  AREA_MIN_SIZE,
  CABLE_MAX_WAYPOINTS,
  CABLE_TYPES,
  CORNER_STYLES,
  DEFAULT_AREA_LINE_STYLE,
  DEFAULT_AREA_LINE_WIDTH,
  DEFAULT_CORNERS,
  DEFAULT_TEXT_ALIGN,
  DEFAULT_TEXT_BOLD,
  DEFAULT_TEXT_COLOR,
  DEVICE_DEFAULT_PORTS,
  DEVICE_META,
  DEVICE_NODE_HEIGHT,
  DEVICE_NODE_WIDTH,
  DEVICE_TYPES,
  GRID_SIZE,
  HANDLE_IDS,
  ICON_DEFAULT_SIZE,
  ICON_MAX_SIZE,
  ICON_MIN_SIZE,
  MAX_DEVICE_PORTS,
  MAX_PROJECT_BYTES,
  MIN_DEVICE_PORTS,
  TEXT_ALIGNS,
  TEXT_COLORS,
  TEXT_DEFAULT_WIDTH,
  type AreaData,
  type AreaLineStyle,
  type AreaLineWidth,
  type CableData,
  type CableType,
  type CornerStyle,
  type DeviceData,
  type DeviceType,
  type DiagramSnapshot,
  type HandleId,
  type IconData,
  type NettopoEdge,
  type NettopoNode,
  type NettopoProject,
  type ProjectEdge,
  type ProjectNode,
  type TextAlign,
  type TextColor,
  type TextData,
} from './types';
import { isSafeSvgIcon, normalizeSvgIcon } from './svgIcon';

export const INVALID_FILE_MESSAGE =
  "This file can't be opened. Choose a .nettopo file downloaded from NetTopo.";

export class ProjectFileError extends Error {
  constructor(message = INVALID_FILE_MESSAGE) {
    super(message);
    this.name = 'ProjectFileError';
  }
}

let idCounter = 0;

export function uid(prefix: string): string {
  idCounter = (idCounter + 1) % 1_000_000;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export function snap(value: number, enabled = true, grid = GRID_SIZE): number {
  return enabled ? Math.round(value / grid) * grid : Math.round(value);
}

export function snapPosition(position: XYPosition, enabled = true): XYPosition {
  return { x: snap(position.x, enabled), y: snap(position.y, enabled) };
}

export function makeDeviceData(
  deviceType: DeviceType,
  name = DEVICE_META[deviceType].defaultName,
): DeviceData {
  return {
    kind: 'device',
    deviceType,
    name,
    ip: '',
    notes: '',
    portCount: DEVICE_DEFAULT_PORTS[deviceType],
  };
}

const PORT_PATTERN = /^eth(\d+)$/;

export function formatPort(port: number): string {
  return `eth${port}`;
}

export function parsePortNumber(value: string): number | null {
  const match = PORT_PATTERN.exec(value.trim());
  if (!match) return null;
  const port = Number(match[1]);
  return Number.isInteger(port) && port >= 1 && port <= MAX_DEVICE_PORTS ? port : null;
}

export function devicePortCount(data: DeviceData): number {
  if (DEVICE_DEFAULT_PORTS[data.deviceType] === 0) return 0;
  const raw =
    typeof data.portCount === 'number' && Number.isFinite(data.portCount)
      ? data.portCount
      : DEVICE_DEFAULT_PORTS[data.deviceType];
  return Math.min(MAX_DEVICE_PORTS, Math.max(MIN_DEVICE_PORTS, Math.round(raw)));
}

// Map of port number -> cable currently using that port on the device (both directions).
export function usedPortsOnDevice(
  deviceId: string,
  edges: NettopoEdge[],
  excludeEdgeId?: string,
): Map<number, NettopoEdge> {
  const used = new Map<number, NettopoEdge>();
  for (const edge of edges) {
    if (edge.id === excludeEdgeId || edge.data.cableType === 'wireless') continue;
    if (edge.source === deviceId) {
      const port = parsePortNumber(edge.data.sourcePort);
      if (port !== null) used.set(port, edge);
    }
    if (edge.target === deviceId) {
      const port = parsePortNumber(edge.data.targetPort);
      if (port !== null) used.set(port, edge);
    }
  }
  return used;
}

export function highestUsedPort(deviceId: string, edges: NettopoEdge[]): number {
  let highest = 0;
  for (const port of usedPortsOnDevice(deviceId, edges).keys()) {
    if (port > highest) highest = port;
  }
  return highest;
}

export function nextFreePort(deviceId: string, data: DeviceData, edges: NettopoEdge[]): string | null {
  const total = devicePortCount(data);
  if (total === 0) return '';
  const used = usedPortsOnDevice(deviceId, edges);
  for (let port = 1; port <= total; port += 1) {
    if (!used.has(port)) return formatPort(port);
  }
  return null;
}

export function reconnectCablePorts(
  edge: NettopoEdge,
  connection: { source: string; target: string },
  nodes: NettopoNode[],
  edges: NettopoEdge[],
): { sourcePort: string; targetPort: string } | null {
  if (connection.source === connection.target) return null;
  if (edge.data.cableType === 'wireless') return { sourcePort: '', targetPort: '' };
  const otherEdges = edges.filter((item) => item.id !== edge.id);
  const pickPort = (nodeId: string, previousNodeId: string, previousPort: string): string | null => {
    if (nodeId === previousNodeId) return previousPort;
    const node = nodes.find((item) => item.id === nodeId);
    if (!node || node.data.kind !== 'device') return null;
    return nextFreePort(nodeId, node.data, otherEdges);
  };
  const sourcePort = pickPort(connection.source, edge.source, edge.data.sourcePort);
  if (sourcePort === null) return null;
  const targetPort = pickPort(connection.target, edge.target, edge.data.targetPort);
  if (targetPort === null) return null;
  return { sourcePort, targetPort };
}

export function compareNatural(a: string, b: string): number {
  const left = a.match(/\d+|\D+/g) ?? [];
  const right = b.match(/\d+|\D+/g) ?? [];
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const x = left[i];
    const y = right[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xDigit = /^\d/.test(x);
    const yDigit = /^\d/.test(y);
    if (xDigit && yDigit) {
      const diff = Number(x) - Number(y);
      if (diff !== 0) return diff;
      if (x.length !== y.length) return x.length - y.length;
      continue;
    }
    if (xDigit !== yDigit) return xDigit ? -1 : 1;
    const folded = x.toLowerCase().localeCompare(y.toLowerCase());
    if (folded !== 0) return folded;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

export function deviceDisplayName(data: DeviceData): string {
  return data.name.trim() || DEVICE_META[data.deviceType].label;
}

export function connectedDevices(deviceId: string, nodes: NettopoNode[], edges: NettopoEdge[]): NettopoNode[] {
  const ids = new Set<string>();
  for (const edge of edges) {
    if (edge.source === deviceId) ids.add(edge.target);
    if (edge.target === deviceId) ids.add(edge.source);
  }
  ids.delete(deviceId);
  return nodes
    .filter((node) => ids.has(node.id) && node.data.kind === 'device')
    .sort((a, b) => {
      const left = deviceDisplayName(a.data as DeviceData);
      const right = deviceDisplayName(b.data as DeviceData);
      return compareNatural(left, right) || compareNatural(a.id, b.id);
    });
}

export function makeDeviceNode(deviceType: DeviceType, position: XYPosition, name?: string): NettopoNode {
  return {
    id: uid('n'),
    type: 'device',
    position: snapPosition(position),
    data: makeDeviceData(deviceType, name),
  };
}

export function makeTextNode(
  text: string,
  position: XYPosition,
  width = TEXT_DEFAULT_WIDTH,
): NettopoNode {
  return {
    id: uid('n'),
    type: 'text',
    position: snapPosition(position),
    data: {
      kind: 'text',
      text,
      width,
      align: DEFAULT_TEXT_ALIGN,
      color: DEFAULT_TEXT_COLOR,
      bold: DEFAULT_TEXT_BOLD,
    },
  };
}

export function makeAreaNode(position: XYPosition, title = 'Area'): NettopoNode {
  return {
    id: uid('n'),
    type: 'area',
    position: snapPosition(position),
    className: 'area-node-wrapper',
    zIndex: -1,
    dragHandle: '.area-title',
    data: {
      kind: 'area',
      title,
      width: AREA_DEFAULT_WIDTH,
      height: AREA_DEFAULT_HEIGHT,
      lineStyle: DEFAULT_AREA_LINE_STYLE,
      lineWidth: DEFAULT_AREA_LINE_WIDTH,
    },
  };
}

export function makeIconNode(svg: string, position: XYPosition, size = ICON_DEFAULT_SIZE): NettopoNode {
  return {
    id: uid('n'),
    type: 'icon',
    position: snapPosition(position),
    data: { kind: 'icon', svg, size },
  };
}

export function makeCableEdge(
  source: string,
  target: string,
  sourceHandle: HandleId,
  targetHandle: HandleId,
  cableType: CableType,
): NettopoEdge {
  return {
    id: uid('e'),
    source,
    target,
    sourceHandle,
    targetHandle,
    type: 'cable',
    data: { cableType, label: '', sourcePort: '', targetPort: '', waypoints: [], corners: DEFAULT_CORNERS },
  };
}

export function isCornerStyle(value: unknown): value is CornerStyle {
  return typeof value === 'string' && (CORNER_STYLES as readonly string[]).includes(value);
}

function isAreaLineStyle(value: unknown): value is AreaLineStyle {
  return typeof value === 'string' && (AREA_LINE_STYLES as readonly string[]).includes(value);
}

function isAreaLineWidth(value: unknown): value is AreaLineWidth {
  return typeof value === 'number' && (AREA_LINE_WIDTHS as readonly number[]).includes(value);
}

function cloneOffset(offset: XYPosition | undefined): XYPosition | undefined {
  return offset ? { x: offset.x, y: offset.y } : undefined;
}

function cloneCableData(data: CableData): CableData {
  return {
    ...data,
    labelOffset: cloneOffset(data.labelOffset),
    sourcePortOffset: cloneOffset(data.sourcePortOffset),
    targetPortOffset: cloneOffset(data.targetPortOffset),
    waypoints: data.waypoints.map((point) => ({ x: point.x, y: point.y })),
  };
}

function uniqueName(existing: string[], base: string): string {
  if (!existing.includes(base)) return base;
  let n = 2;
  while (existing.includes(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

export function nextDeviceName(nodes: NettopoNode[], deviceType: DeviceType): string {
  const base = DEVICE_META[deviceType].defaultName;
  const names = nodes
    .filter((n) => n.data.kind === 'device')
    .map((n) => (n.data as DeviceData).name);
  return uniqueName(names, base);
}

export function nextAreaTitle(nodes: NettopoNode[]): string {
  const titles = nodes
    .filter((n) => n.data.kind === 'area')
    .map((n) => (n.data as AreaData).title);
  return uniqueName(titles, 'Area');
}

export function nextTextLabel(nodes: NettopoNode[]): string {
  const texts = nodes
    .filter((n) => n.data.kind === 'text')
    .map((n) => (n.data as TextData).text);
  return uniqueName(texts, 'Text label');
}

export function devicesInArea(area: NettopoNode, nodes: NettopoNode[]): NettopoNode[] {
  const box = area.data;
  if (box.kind !== 'area') return [];
  const right = area.position.x + box.width;
  const bottom = area.position.y + box.height;
  return nodes.filter((node) => {
    if (node.data.kind !== 'device') return false;
    const centerX = node.position.x + DEVICE_NODE_WIDTH / 2;
    const centerY = node.position.y + DEVICE_NODE_HEIGHT / 2;
    return centerX >= area.position.x && centerX <= right && centerY >= area.position.y && centerY <= bottom;
  });
}

function normalizePortCount(deviceType: DeviceType, value: unknown): number {
  const fallback = DEVICE_DEFAULT_PORTS[deviceType];
  if (fallback === 0) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(MAX_DEVICE_PORTS, Math.max(MIN_DEVICE_PORTS, Math.round(value)));
}

function normalizeOffset(value: unknown): XYPosition | undefined {
  if (!isRecord(value) || !isFiniteNumber(value.x) || !isFiniteNumber(value.y)) return undefined;
  if (Math.abs(value.x) > 100_000 || Math.abs(value.y) > 100_000) return undefined;
  return { x: value.x, y: value.y };
}

function normalizeNodeData(data: NettopoNode['data']): NettopoNode['data'] {
  if (data.kind === 'device') {
    return {
      kind: 'device',
      deviceType: data.deviceType,
      name: data.name,
      ip: data.ip,
      notes: data.notes,
      portCount: normalizePortCount(data.deviceType, data.portCount),
    };
  }
  if (data.kind === 'text') {
    return {
      kind: 'text',
      text: data.text,
      width: data.width,
      align: data.align ?? DEFAULT_TEXT_ALIGN,
      color: data.color ?? DEFAULT_TEXT_COLOR,
      bold: data.bold ?? DEFAULT_TEXT_BOLD,
    };
  }
  if (data.kind === 'icon') {
    return { kind: 'icon', svg: data.svg, size: data.size };
  }
  return {
    kind: 'area',
    title: data.title,
    width: data.width,
    height: data.height,
    lineStyle: data.lineStyle ?? DEFAULT_AREA_LINE_STYLE,
    lineWidth: data.lineWidth ?? DEFAULT_AREA_LINE_WIDTH,
  };
}

export function toProject(
  name: string,
  nodes: NettopoNode[],
  edges: NettopoEdge[],
): NettopoProject {
  const projectNodes: ProjectNode[] = nodes.map((n) => ({
    id: n.id,
    type: n.data.kind,
    position: { x: n.position.x, y: n.position.y },
    data: normalizeNodeData(n.data),
  }));
  const deviceIds = new Set(projectNodes.filter((n) => n.type === 'device').map((n) => n.id));
  const projectEdges: ProjectEdge[] = edges
    .filter((e) => deviceIds.has(e.source) && deviceIds.has(e.target))
    .map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: normalizeHandle(e.sourceHandle, 'right'),
      targetHandle: normalizeHandle(e.targetHandle, 'left'),
      type: 'cable',
      data: normalizeCable(e.data),
    }));
  return {
    format: 'nettopo',
    version: 1,
    name: name.trim() || 'Untitled topology',
    nodes: projectNodes,
    edges: projectEdges,
  };
}

function normalizeHandle(value: string | null | undefined, fallback: HandleId): HandleId {
  return (HANDLE_IDS as readonly string[]).includes(value ?? '') ? (value as HandleId) : fallback;
}

function normalizeCable(data: CableData | undefined): CableData {
  const cableType = data && (CABLE_TYPES as readonly string[]).includes(data.cableType)
    ? data.cableType
    : 'utp-straight';
  const labelOffset = normalizeOffset(data?.labelOffset);
  const sourcePortOffset = normalizeOffset(data?.sourcePortOffset);
  const targetPortOffset = normalizeOffset(data?.targetPortOffset);
  return {
    cableType,
    label: data?.label ?? '',
    sourcePort: data?.sourcePort ?? '',
    targetPort: data?.targetPort ?? '',
    ...(labelOffset ? { labelOffset } : {}),
    ...(sourcePortOffset ? { sourcePortOffset } : {}),
    ...(targetPortOffset ? { targetPortOffset } : {}),
    waypoints: Array.isArray(data?.waypoints)
      ? data.waypoints
          .slice(0, CABLE_MAX_WAYPOINTS)
          .filter((point) => isRecord(point) && isFiniteNumber(point.x) && isFiniteNumber(point.y))
          .map((point) => ({ x: point.x, y: point.y }))
      : [],
    corners: isCornerStyle(data?.corners) ? data.corners : DEFAULT_CORNERS,
  };
}

export function snapshotFromProject(project: NettopoProject): DiagramSnapshot {
  return {
    nodes: project.nodes.map((n) => ({ ...n, position: { ...n.position }, data: { ...n.data } })),
    edges: project.edges.map((e) => ({ ...e, data: cloneCableData(e.data) })),
  };
}

export function canonicalSnapshot(nodes: NettopoNode[], edges: NettopoEdge[]): DiagramSnapshot {
  return snapshotFromProject(toProject('', nodes, edges));
}

export function clampAreaSize(value: number): number {
  return Math.min(AREA_MAX_SIZE, Math.max(AREA_MIN_SIZE, Math.round(value)));
}

export function snapshotKey(snapshot: DiagramSnapshot): string {
  return JSON.stringify(snapshot);
}

export function snapshotsEqual(a: DiagramSnapshot, b: DiagramSnapshot): boolean {
  return snapshotKey(a) === snapshotKey(b);
}

export function applySnapshot(
  snapshot: DiagramSnapshot,
  selection: { nodes?: string[]; edges?: string[] } = {},
): { nodes: NettopoNode[]; edges: NettopoEdge[] } {
  const selectedNodes = new Set(selection.nodes ?? []);
  const selectedEdges = new Set(selection.edges ?? []);
  const nodes: NettopoNode[] = snapshot.nodes.map((n) => {
    const base: NettopoNode = {
      id: n.id,
      type: n.type,
      position: { ...n.position },
      data: { ...n.data },
      selected: selectedNodes.has(n.id),
    };
    if (n.type === 'area') {
      return { ...base, className: 'area-node-wrapper', zIndex: -1, dragHandle: '.area-title' };
    }
    return base;
  });
  const edges: NettopoEdge[] = snapshot.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    targetHandle: e.targetHandle,
    type: 'cable',
    data: cloneCableData(e.data),
    selected: selectedEdges.has(e.id),
  }));
  return { nodes, edges };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isShortString(value: unknown, max = 500): value is string {
  return typeof value === 'string' && value.length <= max;
}

function isTextAlign(value: unknown): value is TextAlign {
  return typeof value === 'string' && (TEXT_ALIGNS as readonly string[]).includes(value);
}

function isTextColor(value: unknown): value is TextColor {
  return TEXT_COLORS.some((option) => option.value === value);
}

function fail(): never {
  throw new ProjectFileError();
}

function validatePosition(value: unknown): XYPosition {
  if (!isRecord(value) || !isFiniteNumber(value.x) || !isFiniteNumber(value.y)) fail();
  if (Math.abs(value.x) > 1_000_000 || Math.abs(value.y) > 1_000_000) fail();
  return { x: value.x, y: value.y };
}

function validateNode(raw: unknown, ids: Set<string>): ProjectNode {
  if (!isRecord(raw)) fail();
  const { id, type, position, data } = raw;
  if (!isShortString(id, 120) || id.length === 0 || ids.has(id)) fail();
  ids.add(id);
  const pos = validatePosition(position);
  if (!isRecord(data)) fail();

  if (type === 'device') {
    if (typeof data.deviceType !== 'string' || !(DEVICE_TYPES as readonly string[]).includes(data.deviceType)) fail();
    if (!isShortString(data.name, 200) || !isShortString(data.ip, 200) || !isShortString(data.notes, 4000)) fail();
    const deviceType = data.deviceType as DeviceType;
    const portCount = data.portCount === undefined ? DEVICE_DEFAULT_PORTS[deviceType] : data.portCount;
    if (DEVICE_DEFAULT_PORTS[deviceType] === 0) {
      if (portCount !== 0) fail();
    } else if (
      !isFiniteNumber(portCount) ||
      !Number.isInteger(portCount) ||
      portCount < MIN_DEVICE_PORTS ||
      portCount > MAX_DEVICE_PORTS
    ) {
      fail();
    }
    return {
      id,
      type: 'device',
      position: pos,
      data: {
        kind: 'device',
        deviceType,
        name: data.name,
        ip: data.ip,
        notes: data.notes,
        portCount,
      },
    };
  }

  if (type === 'text') {
    if (!isShortString(data.text, 4000)) fail();
    const width = data.width === undefined ? TEXT_DEFAULT_WIDTH : data.width;
    if (!isFiniteNumber(width) || width < 80 || width > 4000) fail();
    const align = data.align === undefined ? DEFAULT_TEXT_ALIGN : data.align;
    if (!isTextAlign(align)) fail();
    const color = data.color === undefined ? DEFAULT_TEXT_COLOR : data.color;
    if (!isTextColor(color)) fail();
    const bold = data.bold === undefined ? DEFAULT_TEXT_BOLD : data.bold;
    if (typeof bold !== 'boolean') fail();
    return {
      id,
      type: 'text',
      position: pos,
      data: { kind: 'text', text: data.text, width, align, color, bold },
    };
  }

  if (type === 'area') {
    if (!isShortString(data.title, 200)) fail();
    if (
      !isFiniteNumber(data.width) ||
      !isFiniteNumber(data.height) ||
      data.width < 96 ||
      data.width > 20_000 ||
      data.height < 96 ||
      data.height > 20_000
    ) {
      fail();
    }
    const lineStyle = data.lineStyle === undefined ? DEFAULT_AREA_LINE_STYLE : data.lineStyle;
    if (!isAreaLineStyle(lineStyle)) fail();
    const lineWidth = data.lineWidth === undefined ? DEFAULT_AREA_LINE_WIDTH : data.lineWidth;
    if (!isAreaLineWidth(lineWidth)) fail();
    return {
      id,
      type: 'area',
      position: pos,
      data: { kind: 'area', title: data.title, width: data.width, height: data.height, lineStyle, lineWidth },
    };
  }

  if (type === 'icon') {
    if (!isSafeSvgIcon(data.svg)) fail();
    const size = data.size === undefined ? ICON_DEFAULT_SIZE : data.size;
    if (!isFiniteNumber(size) || size < ICON_MIN_SIZE || size > ICON_MAX_SIZE) fail();
    const icon: IconData = { kind: 'icon', svg: normalizeSvgIcon(data.svg), size };
    return { id, type: 'icon', position: pos, data: icon };
  }

  fail();
}

function validateWaypoints(value: unknown): XYPosition[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > CABLE_MAX_WAYPOINTS) fail();
  return value.map((raw) => {
    if (!isRecord(raw) || !isFiniteNumber(raw.x) || !isFiniteNumber(raw.y)) fail();
    if (Math.abs(raw.x) > 1_000_000 || Math.abs(raw.y) > 1_000_000) fail();
    return { x: raw.x, y: raw.y };
  });
}

function validateEdge(raw: unknown, edgeIds: Set<string>, deviceIds: Set<string>): ProjectEdge {
  if (!isRecord(raw)) fail();
  const { id, source, target, sourceHandle, targetHandle, type, data } = raw;
  if (!isShortString(id, 120) || id.length === 0 || edgeIds.has(id)) fail();
  edgeIds.add(id);
  if (type !== 'cable') fail();
  if (!isShortString(source, 120) || !isShortString(target, 120)) fail();
  if (!deviceIds.has(source) || !deviceIds.has(target) || source === target) fail();
  if (!(HANDLE_IDS as readonly string[]).includes(sourceHandle as string)) fail();
  if (!(HANDLE_IDS as readonly string[]).includes(targetHandle as string)) fail();
  if (!isRecord(data)) fail();
  if (typeof data.cableType !== 'string' || !(CABLE_TYPES as readonly string[]).includes(data.cableType)) fail();
  if (
    !isShortString(data.label, 200) ||
    !isShortString(data.sourcePort, 200) ||
    !isShortString(data.targetPort, 200)
  ) {
    fail();
  }
  const labelOffset = validateOffset(data.labelOffset);
  const sourcePortOffset = validateOffset(data.sourcePortOffset);
  const targetPortOffset = validateOffset(data.targetPortOffset);
  if (data.corners !== undefined && !isCornerStyle(data.corners)) fail();
  return {
    id,
    source,
    target,
    sourceHandle: sourceHandle as HandleId,
    targetHandle: targetHandle as HandleId,
    type: 'cable',
    data: {
      cableType: data.cableType as CableType,
      label: data.label,
      sourcePort: data.sourcePort,
      targetPort: data.targetPort,
      ...(labelOffset ? { labelOffset } : {}),
      ...(sourcePortOffset ? { sourcePortOffset } : {}),
      ...(targetPortOffset ? { targetPortOffset } : {}),
      waypoints: validateWaypoints(data.waypoints),
      corners: isCornerStyle(data.corners) ? data.corners : DEFAULT_CORNERS,
    },
  };
}

function validateOffset(value: unknown): XYPosition | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !isFiniteNumber(value.x) || !isFiniteNumber(value.y)) fail();
  if (Math.abs(value.x) > 100_000 || Math.abs(value.y) > 100_000) fail();
  return { x: value.x, y: value.y };
}

export function parseProject(input: unknown): NettopoProject {
  if (!isRecord(input)) fail();
  if (input.format !== 'nettopo' || input.version !== 1) fail();
  if (!isShortString(input.name, 200)) fail();
  if (!Array.isArray(input.nodes) || !Array.isArray(input.edges)) fail();
  if (input.nodes.length > 3000 || input.edges.length > 8000) fail();

  const nodeIds = new Set<string>();
  const nodes = input.nodes.map((n) => validateNode(n, nodeIds));
  const deviceIds = new Set(nodes.filter((n) => n.type === 'device').map((n) => n.id));
  const edgeIds = new Set<string>();
  const edges = input.edges.map((e) => validateEdge(e, edgeIds, deviceIds));

  // Older files can reference eth ports above the default count; raise the count so the port stays selectable.
  const requiredPorts = new Map<string, number>();
  for (const edge of edges) {
    if (edge.data.cableType === 'wireless') continue;
    const endpoints: Array<[string, string]> = [
      [edge.source, edge.data.sourcePort],
      [edge.target, edge.data.targetPort],
    ];
    for (const [deviceId, portLabel] of endpoints) {
      const port = parsePortNumber(portLabel);
      if (port !== null && port > (requiredPorts.get(deviceId) ?? 0)) requiredPorts.set(deviceId, port);
    }
  }
  const nodesWithPorts = nodes.map((node) => {
    if (node.type !== 'device' || node.data.kind !== 'device') return node;
    const required = requiredPorts.get(node.id) ?? 0;
    if (required <= node.data.portCount || DEVICE_DEFAULT_PORTS[node.data.deviceType] === 0) return node;
    return { ...node, data: { ...node.data, portCount: Math.min(MAX_DEVICE_PORTS, required) } };
  });

  return {
    format: 'nettopo',
    version: 1,
    name: input.name,
    nodes: nodesWithPorts,
    edges,
  };
}

export function parseProjectText(text: string): NettopoProject {
  if (typeof text !== 'string' || text.length > MAX_PROJECT_BYTES) fail();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    fail();
  }
  return parseProject(data);
}

export function serializeProject(project: NettopoProject): string {
  return JSON.stringify(project, null, 2);
}

export async function readProjectFile(file: File): Promise<NettopoProject> {
  if (!file.name.toLowerCase().endsWith('.nettopo') || file.size > MAX_PROJECT_BYTES) {
    throw new ProjectFileError();
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new ProjectFileError();
  }
  return parseProjectText(text);
}

export function projectFromDiagram(name: string, nodes: NettopoNode[], edges: NettopoEdge[]): NettopoProject {
  return toProject(name, nodes, edges);
}

export function slugify(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'nettopo-project';
}

export function duplicateData(nodes: NettopoNode[], edges: NettopoEdge[], nodeIds: string[], edgeIds: string[]): {
  nodes: NettopoNode[];
  edges: NettopoEdge[];
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
} {
  const nodeSet = new Set(nodeIds);
  const edgeSet = new Set(edgeIds);
  const idMap = new Map<string, string>();
  const newNodes: NettopoNode[] = [];
  for (const node of nodes) {
    if (!nodeSet.has(node.id)) continue;
    const newId = uid('n');
    idMap.set(node.id, newId);
    const copy: NettopoNode = {
      ...node,
      id: newId,
      position: { x: node.position.x + 32, y: node.position.y + 32 },
      data: { ...node.data },
      selected: true,
    };
    newNodes.push(copy);
  }
  const newEdges: NettopoEdge[] = [];
  for (const edge of edges) {
    const from = idMap.get(edge.source);
    const to = idMap.get(edge.target);
    const shouldCopy = edgeSet.has(edge.id) || (from !== undefined && to !== undefined);
    if (!shouldCopy || !from || !to) continue;
    newEdges.push({
      ...edge,
      id: uid('e'),
      source: from,
      target: to,
      data: cloneCableData(edge.data),
      selected: false,
    });
  }
  return {
    nodes: newNodes,
    edges: newEdges,
    selectedNodeIds: newNodes.map((n) => n.id),
    selectedEdgeIds: newEdges.map((e) => e.id),
  };
}
