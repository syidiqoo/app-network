import type { Edge, Node, XYPosition } from '@xyflow/react';

export const DEVICE_TYPES = [
  'internet',
  'modem',
  'router',
  'switch',
  'switch-poe',
  'hub',
  'access-point',
  'firewall',
  'server',
  'pc',
  'laptop',
  'smartphone',
  'printer',
  'cctv',
  'cctv-outdoor',
  'nvr',
] as const;

export type DeviceType = (typeof DEVICE_TYPES)[number];

export const DEVICE_META: Record<DeviceType, { label: string; defaultName: string }> = {
  internet: { label: 'Internet / Cloud', defaultName: 'Internet' },
  modem: { label: 'Modem', defaultName: 'Modem' },
  router: { label: 'Router', defaultName: 'Router' },
  switch: { label: 'Switch', defaultName: 'Switch' },
  'switch-poe': { label: 'Switch PoE', defaultName: 'Switch PoE' },
  hub: { label: 'Hub', defaultName: 'Hub' },
  'access-point': { label: 'Access Point', defaultName: 'Access Point' },
  firewall: { label: 'Firewall', defaultName: 'Firewall' },
  server: { label: 'Server', defaultName: 'Server' },
  pc: { label: 'PC', defaultName: 'PC' },
  laptop: { label: 'Laptop', defaultName: 'Laptop' },
  smartphone: { label: 'Smartphone', defaultName: 'Smartphone' },
  printer: { label: 'Printer', defaultName: 'Printer' },
  cctv: { label: 'CCTV Indoor', defaultName: 'CCTV Indoor' },
  'cctv-outdoor': { label: 'CCTV Outdoor', defaultName: 'CCTV Outdoor' },
  nvr: { label: 'NVR', defaultName: 'NVR' },
};

// 0 means the device has no Ethernet ports (non-Ethernet endpoint).
export const DEVICE_DEFAULT_PORTS: Record<DeviceType, number> = {
  internet: 1,
  modem: 4,
  router: 5,
  switch: 5,
  'switch-poe': 6,
  hub: 4,
  'access-point': 1,
  firewall: 4,
  server: 1,
  pc: 1,
  laptop: 1,
  smartphone: 0,
  printer: 0,
  cctv: 1,
  'cctv-outdoor': 1,
  nvr: 1,
};
export const MIN_DEVICE_PORTS = 1;
export const MAX_DEVICE_PORTS = 32;

export const CABLE_TYPES = ['utp-straight', 'utp-crossover', 'fiber', 'wireless'] as const;

export type CableType = (typeof CABLE_TYPES)[number];

export const CABLE_META: Record<
  CableType,
  { label: string; color: string; width: number; dash?: string; preview: string }
> = {
  'utp-straight': { label: 'UTP Straight', color: '#1D63D8', width: 2, preview: 'UTP Straight' },
  'utp-crossover': { label: 'UTP Crossover', color: '#D9660B', width: 2, dash: '8 6', preview: 'UTP Crossover' },
  fiber: { label: 'Fiber Optic', color: '#C49A00', width: 3, preview: 'Fiber Optic' },
  wireless: { label: 'Wireless', color: '#7A4FBF', width: 2, dash: '0.1 7', preview: 'Wireless' },
};

export const HANDLE_IDS = [
  'top',
  'top-right',
  'right',
  'bottom-right',
  'bottom',
  'bottom-left',
  'left',
  'top-left',
] as const;
export type HandleId = (typeof HANDLE_IDS)[number];

export const CORNER_STYLES = ['sharp', 'rounded', 'curved'] as const;
export type CornerStyle = (typeof CORNER_STYLES)[number];
export const DEFAULT_CORNERS: CornerStyle = 'rounded';

export type NettopoNodeType = 'device' | 'text' | 'area' | 'icon';

export type DeviceData = {
  kind: 'device';
  deviceType: DeviceType;
  name: string;
  ip: string;
  notes: string;
  portCount: number;
};

export const TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

export const TEXT_COLORS = [
  { label: 'Default', value: '#17232F' },
  { label: 'Blue', value: '#1D4ED8' },
  { label: 'Green', value: '#067647' },
  { label: 'Red', value: '#B42318' },
  { label: 'Orange', value: '#B54708' },
  { label: 'Purple', value: '#6941C6' },
] as const;
export type TextColor = (typeof TEXT_COLORS)[number]['value'];

export const DEFAULT_TEXT_ALIGN: TextAlign = 'left';
export const DEFAULT_TEXT_COLOR: TextColor = '#17232F';
export const DEFAULT_TEXT_BOLD = false;

export type TextData = {
  kind: 'text';
  text: string;
  width: number;
  align: TextAlign;
  color: TextColor;
  bold: boolean;
};

export const AREA_LINE_STYLES = ['solid', 'dashed', 'dotted'] as const;
export type AreaLineStyle = (typeof AREA_LINE_STYLES)[number];
export const AREA_LINE_STYLE_LABELS: Record<AreaLineStyle, string> = {
  solid: 'Solid',
  dashed: 'Dashed',
  dotted: 'Dotted',
};
export const AREA_LINE_DASH: Record<AreaLineStyle, string | undefined> = {
  solid: undefined,
  dashed: '7 5',
  dotted: '0.5 5',
};
export const AREA_LINE_WIDTHS = [1, 2, 3, 4] as const;
export type AreaLineWidth = (typeof AREA_LINE_WIDTHS)[number];
export const DEFAULT_AREA_LINE_STYLE: AreaLineStyle = 'dashed';
export const DEFAULT_AREA_LINE_WIDTH: AreaLineWidth = 1;

export type AreaData = {
  kind: 'area';
  title: string;
  width: number;
  height: number;
  lineStyle: AreaLineStyle;
  lineWidth: AreaLineWidth;
};

export type IconData = {
  kind: 'icon';
  svg: string;
  size: number;
};

export type NettopoNodeData = DeviceData | TextData | AreaData | IconData;

export type CableLabelKey = 'label' | 'sourcePort' | 'targetPort';

export type CableData = {
  cableType: CableType;
  label: string;
  sourcePort: string;
  targetPort: string;
  labelOffset?: XYPosition;
  sourcePortOffset?: XYPosition;
  targetPortOffset?: XYPosition;
  waypoints: XYPosition[];
  corners: CornerStyle;
};

export type NettopoNode = Node<NettopoNodeData, NettopoNodeType>;
export type NettopoEdge = Edge<CableData> & {
  type: 'cable';
  sourceHandle: HandleId;
  targetHandle: HandleId;
  data: CableData;
};

export type ProjectNode = {
  id: string;
  type: NettopoNodeType;
  position: XYPosition;
  data: NettopoNodeData;
};

export type ProjectEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle: HandleId;
  targetHandle: HandleId;
  type: 'cable';
  data: CableData;
};

export type NettopoProject = {
  format: 'nettopo';
  version: 1;
  name: string;
  nodes: ProjectNode[];
  edges: ProjectEdge[];
};

export type DiagramSnapshot = Pick<NettopoProject, 'nodes' | 'edges'>;

export type ExportFormat = 'jpg' | 'pdf';
export type PdfOrientation = 'portrait' | 'landscape';

export const GRID_SIZE = 16;
export const DEVICE_NODE_WIDTH = 132;
export const DEVICE_NODE_HEIGHT = 104;
export const AREA_DEFAULT_WIDTH = 320;
export const AREA_DEFAULT_HEIGHT = 208;
export const AREA_MIN_SIZE = 96;
export const AREA_MAX_SIZE = 8000;
export const TEXT_DEFAULT_WIDTH = 240;
export const ICON_DEFAULT_SIZE = 96;
export const ICON_MIN_SIZE = 32;
export const ICON_MAX_SIZE = 1024;
export const MAX_ICON_BYTES = 256 * 1024;
export const MAX_PROJECT_BYTES = 5 * 1024 * 1024;
export const CABLE_MAX_WAYPOINTS = 64;

export const NODE_TYPES = {
  device: 'device',
  text: 'text',
  area: 'area',
  icon: 'icon',
} as const;

export const EDGE_TYPES = {
  cable: 'cable',
} as const;

export const DEFAULT_EDGE_OPTIONS = { type: 'cable' as const };
