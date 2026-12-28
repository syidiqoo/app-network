import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Panel,
  ReactFlow,
  useReactFlow,
  useViewport,
  type Connection,
  type EdgeChangeset,
  type NodeChangeset,
  type OnNodeDrag,
  type ReactFlowInstance,
  type XYPosition,
} from '@xyflow/react';
import { applyEdgeChanges, applyNodeChanges } from '@xyflow/system';
import { EDGE_COMPONENTS } from './CableEdge';
import { ExportDialog } from './ExportDialog';
import { EditorInlineContext } from './editorContext';
import { SaveAsDialog, ServerProjectsDialog } from './ServerProjectsDialog';
import {
  ChevronDownIcon,
  CloudSaveIcon,
  CopyIcon,
  ExportIcon,
  FileIcon,
  FitIcon,
  HomeIcon,
  MinusIcon,
  OpenIcon,
  PanelIcon,
  PlusIcon,
  RedoIcon,
  SaveIcon,
  ServerIcon,
  UndoIcon,
} from './icons';
import { createServerProject, serverErrorMessage, updateServerProject, type AuthUser } from './serverApi';
import { handlePoint, turnCableWaypoints } from './geometry';
import {
  INVALID_FILE_MESSAGE,
  clampAreaSize,
  canonicalSnapshot,
  applySnapshot,
  deviceDisplayName,
  devicePortCount,
  duplicateData,
  makeAreaNode,
  makeCableEdge,
  makeDeviceNode,
  makeIconNode,
  makeTextNode,
  nextAreaTitle,
  nextDeviceName,
  nextFreePort,
  nextTextLabel,
  readProjectFile,
  reconnectCablePorts,
  serializeProject,
  slugify,
  snapPosition,
  snapshotFromProject,
  snapshotsEqual,
  toProject,
} from './model';
import { NODE_COMPONENTS } from './nodes';
import { Palette, type PaletteDragPayload } from './Palette';
import { PropertiesPanel, type EdgePatch, type NodePatch } from './PropertiesPanel';
import { clearAutosave, writeAutosave } from './storage';
import { ICON_FILE_MESSAGE, readIconFile } from './svgIcon';
import {
  AREA_DEFAULT_HEIGHT,
  AREA_DEFAULT_WIDTH,
  CABLE_MAX_WAYPOINTS,
  CABLE_META,
  DEVICE_NODE_WIDTH,
  DEVICE_TYPES,
  GRID_SIZE,
  HANDLE_IDS,
  ICON_DEFAULT_SIZE,
  TEXT_DEFAULT_WIDTH,
  type CableLabelKey,
  type CableType,
  type CornerStyle,
  type DeviceType,
  type DiagramSnapshot,
  type HandleId,
  type NettopoEdge,
  type NettopoNode,
  type NettopoNodeData,
  type NettopoProject,
} from './types';
import { downloadBlob } from './download';
import { UserMenu } from './UserMenu';
import { useDropdown } from './useDropdown';

const SNAP_GRID: [number, number] = [GRID_SIZE, GRID_SIZE];
const FIT_VIEW_OPTIONS = { padding: 0.2, maxZoom: 1 };
const PRO_OPTIONS = { hideAttribution: true };
const DRAG_MIME = 'application/x-nettopo';

function asHandleId(value: string | null | undefined, fallback: HandleId): HandleId {
  return (HANDLE_IDS as readonly string[]).includes(value ?? '') ? (value as HandleId) : fallback;
}

type EditorProps = {
  initialProject: NettopoProject;
  initialServerId?: string | null;
  user: AuthUser;
  onHome: () => void;
  notify: (message: string, tone?: 'info' | 'error') => void;
  onManageUsers: () => void;
  onLogout: () => void;
};

type Selection = { nodes?: string[]; edges?: string[] };

function nodeCenterOffset(
  kind: NettopoNodeData['kind'],
  iconSize = ICON_DEFAULT_SIZE,
): { width: number; height: number } {
  if (kind === 'area') return { width: AREA_DEFAULT_WIDTH, height: AREA_DEFAULT_HEIGHT };
  if (kind === 'text') return { width: TEXT_DEFAULT_WIDTH, height: 34 };
  if (kind === 'icon') return { width: iconSize, height: iconSize };
  return { width: DEVICE_NODE_WIDTH, height: 104 };
}

type Box = { x: number; y: number; width: number; height: number };

function nodeBox(node: NettopoNode): Box {
  const data = node.data;
  if (data.kind === 'area') return { x: node.position.x, y: node.position.y, width: data.width, height: data.height };
  if (data.kind === 'text') return { x: node.position.x, y: node.position.y, width: data.width, height: 34 };
  if (data.kind === 'icon') return { x: node.position.x, y: node.position.y, width: data.size, height: data.size };
  return { x: node.position.x, y: node.position.y, width: DEVICE_NODE_WIDTH, height: 104 };
}

function boxesOverlap(a: Box, b: Box, margin: number): boolean {
  return (
    a.x < b.x + b.width + margin &&
    a.x + a.width + margin > b.x &&
    a.y < b.y + b.height + margin &&
    a.y + a.height + margin > b.y
  );
}

function ZoomControls() {
  const { zoomIn, zoomOut, zoomTo, fitView } = useReactFlow();
  const { zoom } = useViewport();
  return (
    <Panel position="bottom-right" className="zoom-panel" aria-label="Zoom controls">
      <button type="button" className="zoom-btn" onClick={() => zoomOut({ duration: 140 })} aria-label="Zoom out" title="Zoom out">
        <MinusIcon size={18} />
      </button>
      <button
        type="button"
        className="zoom-value"
        onClick={() => zoomTo(1, { duration: 140 })}
        aria-label={`Zoom level ${Math.round(zoom * 100)} percent. Reset to 100 percent`}
        title="Reset zoom to 100%"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" className="zoom-btn" onClick={() => zoomIn({ duration: 140 })} aria-label="Zoom in" title="Zoom in">
        <PlusIcon size={18} />
      </button>
      <span className="zoom-divider" aria-hidden="true" />
      <button
        type="button"
        className="zoom-btn"
        onClick={() => fitView({ padding: 0.2, maxZoom: 1, duration: 180 })}
        aria-label="Fit diagram to screen"
        title="Fit diagram to screen"
      >
        <FitIcon size={18} />
      </button>
    </Panel>
  );
}

export function Editor({
  initialProject,
  initialServerId = null,
  user,
  onHome,
  notify,
  onManageUsers,
  onLogout,
}: EditorProps) {
  const fileMenu = useDropdown<HTMLDivElement>();
  const initialDiagram = useMemo(() => applySnapshot(snapshotFromProject(initialProject)), [initialProject]);

  const [projectName, setProjectName] = useState(initialProject.name || 'Untitled topology');
  const [serverId, setServerIdState] = useState<string | null>(initialServerId);
  const [nodes, setNodes] = useState<NettopoNode[]>(initialDiagram.nodes);
  const [edges, setEdges] = useState<NettopoEdge[]>(initialDiagram.edges);
  const [activeCable, setActiveCable] = useState<CableType>('utp-straight');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [serverBusy, setServerBusy] = useState(false);
  const [flowKey, setFlowKey] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024,
  );
  const [, setHistoryVersion] = useState(0);

  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const nameRef = useRef(projectName);
  const serverIdRef = useRef<string | null>(initialServerId);
  const historyRef = useRef<{ past: DiagramSnapshot[]; future: DiagramSnapshot[] }>({ past: [], future: [] });
  const dragStartRef = useRef<DiagramSnapshot | null>(null);
  const fieldStartRef = useRef<DiagramSnapshot | null>(null);
  const clipboardRef = useRef<DiagramSnapshot | null>(null);
  const warnedAutosaveRef = useRef(false);
  const rfRef = useRef<ReactFlowInstance<NettopoNode, NettopoEdge> | null>(null);
  const reconnectingEdgeRef = useRef<string | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const iconInputRef = useRef<HTMLInputElement>(null);

  const bumpHistory = useCallback(() => setHistoryVersion((v) => v + 1), []);

  const setServerId = useCallback((next: string | null) => {
    serverIdRef.current = next;
    setServerIdState(next);
  }, []);

  const setDiagramState = useCallback((nextNodes: NettopoNode[], nextEdges: NettopoEdge[]) => {
    nodesRef.current = nextNodes;
    edgesRef.current = nextEdges;
    setNodes(nextNodes);
    setEdges(nextEdges);
  }, []);

  const applySnap = useCallback(
    (snapshot: DiagramSnapshot, selection: Selection = {}) => {
      const next = applySnapshot(snapshot, selection);
      setDiagramState(next.nodes, next.edges);
    },
    [setDiagramState],
  );

  const beginFieldEdit = useCallback(() => {
    if (!fieldStartRef.current) {
      fieldStartRef.current = canonicalSnapshot(nodesRef.current, edgesRef.current);
    }
  }, []);

  const endFieldEdit = useCallback(() => {
    const start = fieldStartRef.current;
    fieldStartRef.current = null;
    if (!start) return;
    const after = canonicalSnapshot(nodesRef.current, edgesRef.current);
    if (!snapshotsEqual(start, after)) {
      historyRef.current.past.push(start);
      historyRef.current.future = [];
      bumpHistory();
    }
  }, [bumpHistory]);

  const commitDiagram = useCallback(
    (nextNodes: NettopoNode[], nextEdges: NettopoEdge[], selection: Selection = {}) => {
      endFieldEdit();
      const before = canonicalSnapshot(nodesRef.current, edgesRef.current);
      const after = canonicalSnapshot(nextNodes, nextEdges);
      if (snapshotsEqual(before, after)) return false;
      historyRef.current.past.push(before);
      historyRef.current.future = [];
      bumpHistory();
      applySnap(after, selection);
      return true;
    },
    [applySnap, bumpHistory, endFieldEdit],
  );

  const undo = useCallback(() => {
    endFieldEdit();
    const previous = historyRef.current.past.pop();
    if (!previous) return;
    const current = canonicalSnapshot(nodesRef.current, edgesRef.current);
    historyRef.current.future.push(current);
    applySnap(previous, {});
    bumpHistory();
  }, [applySnap, bumpHistory, endFieldEdit]);

  const redo = useCallback(() => {
    endFieldEdit();
    const next = historyRef.current.future.pop();
    if (!next) return;
    const current = canonicalSnapshot(nodesRef.current, edgesRef.current);
    historyRef.current.past.push(current);
    applySnap(next, {});
    bumpHistory();
  }, [applySnap, bumpHistory, endFieldEdit]);

  const addNode = useCallback(
    (node: NettopoNode) => {
      endFieldEdit();
      const nextNodes: NettopoNode[] = [
        ...nodesRef.current.map((n) => ({ ...n, selected: false })),
        { ...node, selected: true },
      ];
      const nextEdges = edgesRef.current.map((e) => ({ ...e, selected: false }));
      commitDiagram(nextNodes, nextEdges, { nodes: [node.id] });
      if (typeof window !== 'undefined' && window.innerWidth < 1024) setPaletteOpen(false);
    },
    [commitDiagram, endFieldEdit],
  );

  const handleNodesChange = useCallback((changes: NodeChangeset<NettopoNode>) => {
    const next = applyNodeChanges(nodesRef.current, changes);
    nodesRef.current = next;
    setNodes(next);
  }, []);

  const handleEdgesChange = useCallback((changes: EdgeChangeset<NettopoEdge>) => {
    const next = applyEdgeChanges(edgesRef.current, changes);
    edgesRef.current = next;
    setEdges(next);
  }, []);

  const handleDragStart = useCallback(() => {
    endFieldEdit();
    if (!dragStartRef.current) {
      dragStartRef.current = canonicalSnapshot(nodesRef.current, edgesRef.current);
    }
  }, [endFieldEdit]);

  const finishDrag = useCallback(
    (dragged: NettopoNode[]) => {
      const start = dragStartRef.current;
      dragStartRef.current = null;
      if (!start) return;
      const moved = new Map<string, { x: number; y: number }>();
      for (const node of dragged) {
        moved.set(node.id, snapEnabled ? snapPosition(node.position, true) : { x: Math.round(node.position.x), y: Math.round(node.position.y) });
      }
      const nextNodes = nodesRef.current.map((node) => {
        const pos = moved.get(node.id);
        return pos ? { ...node, position: pos } : node;
      });
      const after = canonicalSnapshot(nextNodes, edgesRef.current);
      if (snapshotsEqual(start, after)) return;
      historyRef.current.past.push(start);
      historyRef.current.future = [];
      bumpHistory();
      const selection: Selection = {
        nodes: nextNodes.filter((n) => n.selected).map((n) => n.id),
        edges: edgesRef.current.filter((e) => e.selected).map((e) => e.id),
      };
      applySnap(after, selection);
    },
    [applySnap, bumpHistory, snapEnabled],
  );

  const handleNodeDragStop = useCallback<OnNodeDrag<NettopoNode>>(
    (_event, node, dragged) => {
      finishDrag(dragged.length > 0 ? dragged : [node]);
    },
    [finishDrag],
  );

  const handleSelectionDragStop = useCallback(
    (_event: unknown, dragged: NettopoNode[]) => {
      finishDrag(dragged);
    },
    [finishDrag],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      endFieldEdit();
      const { source, target } = connection;
      if (!source || !target || source === target) return;
      const pickPort = (nodeId: string): string | null => {
        const node = nodesRef.current.find((n) => n.id === nodeId);
        if (!node || node.data.kind !== 'device') return '';
        const port = nextFreePort(node.id, node.data, edgesRef.current);
        if (port === null) {
          notify(
            `All ${devicePortCount(node.data)} ports on "${deviceDisplayName(node.data)}" are in use. Increase its ports first.`,
            'error',
          );
          return null;
        }
        return port;
      };
      const wireless = activeCable === 'wireless';
      const sourcePort = wireless ? '' : pickPort(source);
      if (sourcePort === null) return;
      const targetPort = wireless ? '' : pickPort(target);
      if (targetPort === null) return;
      const edge = makeCableEdge(
        source,
        target,
        asHandleId(connection.sourceHandle, 'right'),
        asHandleId(connection.targetHandle, 'left'),
        activeCable,
      );
      edge.data.sourcePort = sourcePort;
      edge.data.targetPort = targetPort;
      const nextNodes = nodesRef.current.map((n) => ({ ...n, selected: false }));
      const nextEdges: NettopoEdge[] = [
        ...edgesRef.current.map((e) => ({ ...e, selected: false })),
        { ...edge, selected: true },
      ];
      commitDiagram(nextNodes, nextEdges, { edges: [edge.id] });
    },
    [activeCable, commitDiagram, endFieldEdit, notify],
  );

  const isValidConnection = useCallback(
    (connection: Connection | NettopoEdge) => {
      const { source, target } = connection;
      if (!source || !target || source === target) return false;
      const reconnectId = reconnectingEdgeRef.current;
      const reconnectEdge = reconnectId ? edgesRef.current.find((edge) => edge.id === reconnectId) : undefined;
      const cableType = reconnectEdge?.data.cableType ?? activeCable;
      if (cableType === 'wireless') return true;
      const edges = reconnectEdge
        ? edgesRef.current.filter((edge) => edge.id !== reconnectEdge.id)
        : edgesRef.current;
      const hasFreePort = (nodeId: string) => {
        const node = nodesRef.current.find((item) => item.id === nodeId);
        return node?.data.kind === 'device' && nextFreePort(node.id, node.data, edges) !== null;
      };
      return hasFreePort(source) && hasFreePort(target);
    },
    [activeCable],
  );

  const handleReconnect = useCallback(
    (oldEdge: NettopoEdge, connection: Connection) => {
      const { source, target } = connection;
      if (!source || !target || source === target) return;
      const current = edgesRef.current.find((edge) => edge.id === oldEdge.id);
      if (!current) return;
      const ports = reconnectCablePorts(current, { source, target }, nodesRef.current, edgesRef.current);
      if (!ports) {
        notify('Cannot reconnect this cable because a device has no free ports. Increase its ports first.', 'error');
        return;
      }
      const nextEdges = edgesRef.current.map((edge) =>
        edge.id === current.id
          ? {
              ...edge,
              source,
              target,
              sourceHandle: asHandleId(connection.sourceHandle, 'right'),
              targetHandle: asHandleId(connection.targetHandle, 'left'),
              data: { ...edge.data, ...ports },
            }
          : edge,
      );
      commitDiagram(nodesRef.current, nextEdges, { edges: [current.id] });
    },
    [commitDiagram, notify],
  );

  const captureSelection = useCallback((): DiagramSnapshot | null => {
    const selectedNodeIds = new Set(nodesRef.current.filter((n) => n.selected).map((n) => n.id));
    const selectedEdgeIds = new Set(edgesRef.current.filter((e) => e.selected).map((e) => e.id));
    if (selectedNodeIds.size === 0 && selectedEdgeIds.size === 0) return null;
    const chosenEdges = edgesRef.current.filter(
      (e) => selectedEdgeIds.has(e.id) || (selectedNodeIds.has(e.source) && selectedNodeIds.has(e.target)),
    );
    for (const edge of chosenEdges) {
      selectedNodeIds.add(edge.source);
      selectedNodeIds.add(edge.target);
    }
    const chosenNodes = nodesRef.current.filter((n) => selectedNodeIds.has(n.id));
    if (chosenNodes.length === 0) return null;
    return canonicalSnapshot(chosenNodes, chosenEdges);
  }, []);

  const pasteSnapshot = useCallback(
    (clip: DiagramSnapshot) => {
      if (!clip || clip.nodes.length === 0) return;
      endFieldEdit();
      const clipState = applySnapshot(clip, { nodes: clip.nodes.map((n) => n.id) });
      const duplicated = duplicateData(
        clipState.nodes,
        clipState.edges,
        clip.nodes.map((n) => n.id),
        [],
      );
      const nextNodes: NettopoNode[] = [
        ...nodesRef.current.map((n) => ({ ...n, selected: false })),
        ...duplicated.nodes,
      ];
      const nextEdges: NettopoEdge[] = [
        ...edgesRef.current.map((e) => ({ ...e, selected: false })),
        ...duplicated.edges,
      ];
      if (commitDiagram(nextNodes, nextEdges, { nodes: duplicated.selectedNodeIds })) {
        clipboardRef.current = canonicalSnapshot(duplicated.nodes, duplicated.edges);
      }
    },
    [commitDiagram, endFieldEdit],
  );

  const copySelection = useCallback(() => {
    const clip = captureSelection();
    if (clip) clipboardRef.current = clip;
  }, [captureSelection]);

  const pasteClipboard = useCallback(() => {
    if (clipboardRef.current) pasteSnapshot(clipboardRef.current);
  }, [pasteSnapshot]);

  const duplicateSelection = useCallback(() => {
    const clip = captureSelection();
    if (clip) pasteSnapshot(clip);
  }, [captureSelection, pasteSnapshot]);

  const deleteSelection = useCallback(() => {
    endFieldEdit();
    const nodeIds = new Set(nodesRef.current.filter((n) => n.selected).map((n) => n.id));
    const edgeIds = new Set(edgesRef.current.filter((e) => e.selected).map((e) => e.id));
    if (nodeIds.size === 0 && edgeIds.size === 0) return;
    const nextNodes = nodesRef.current.filter((n) => !nodeIds.has(n.id));
    const nextEdges = edgesRef.current.filter(
      (e) => !edgeIds.has(e.id) && !nodeIds.has(e.source) && !nodeIds.has(e.target),
    );
    commitDiagram(nextNodes, nextEdges, {});
  }, [commitDiagram, endFieldEdit]);

  const clearSelection = useCallback(() => {
    const hasSelected = nodesRef.current.some((n) => n.selected) || edgesRef.current.some((e) => e.selected);
    if (!hasSelected) return;
    setDiagramState(
      nodesRef.current.map((n) => (n.selected ? { ...n, selected: false } : n)),
      edgesRef.current.map((e) => (e.selected ? { ...e, selected: false } : e)),
    );
  }, [setDiagramState]);

  const setTextLive = useCallback(
    (id: string, text: string) => {
      const next = nodesRef.current.map((node) =>
        node.id === id && node.data.kind === 'text'
          ? { ...node, data: { ...node.data, text } }
          : node,
      );
      setDiagramState(next, edgesRef.current);
    },
    [setDiagramState],
  );

  const setAreaSize = useCallback(
    (id: string, width: number, height: number) => {
      const next = nodesRef.current.map((node) =>
        node.id === id && node.data.kind === 'area'
          ? {
              ...node,
              data: {
                ...node.data,
                width: clampAreaSize(width),
                height: clampAreaSize(height),
              },
            }
          : node,
      );
      setDiagramState(next, edgesRef.current);
    },
    [setDiagramState],
  );

  const selectOnlyNode = useCallback(
    (id: string) => {
      setDiagramState(
        nodesRef.current.map((n) => ({ ...n, selected: n.id === id })),
        edgesRef.current.map((e) => ({ ...e, selected: false })),
      );
    },
    [setDiagramState],
  );

  const setCableWaypoints = useCallback(
    (id: string, waypoints: XYPosition[]) => {
      const next = edgesRef.current.map((edge) =>
        edge.id === id
          ? { ...edge, data: { ...edge.data, waypoints: waypoints.map((point) => ({ x: point.x, y: point.y })) } }
          : edge,
      );
      setDiagramState(nodesRef.current, next);
    },
    [setDiagramState],
  );

  const snapCablePoint = useCallback(
    (point: XYPosition) => {
      const snapped = snapPosition(point, snapEnabled);
      return { x: Math.round(snapped.x), y: Math.round(snapped.y) };
    },
    [snapEnabled],
  );

  const setCableLabelOffset = useCallback(
    (id: string, key: CableLabelKey, offset: XYPosition) => {
      const value = { x: Math.round(offset.x), y: Math.round(offset.y) };
      const next = edgesRef.current.map((edge) => {
        if (edge.id !== id) return edge;
        const patch =
          key === 'label'
            ? { labelOffset: value }
            : key === 'sourcePort'
              ? { sourcePortOffset: value }
              : { targetPortOffset: value };
        return { ...edge, data: { ...edge.data, ...patch } };
      });
      setDiagramState(nodesRef.current, next);
    },
    [setDiagramState],
  );

  const liveNodePatch = useCallback(
    (patch: NodePatch) => {
      const target = nodesRef.current.find((n) => n.selected);
      if (!target) return;
      const next = nodesRef.current.map((node) =>
        node.id === target.id ? { ...node, data: { ...node.data, ...patch } as NettopoNodeData } : node,
      );
      setDiagramState(next, edgesRef.current);
    },
    [setDiagramState],
  );

  const liveEdgePatch = useCallback(
    (patch: EdgePatch) => {
      const target = edgesRef.current.find((e) => e.selected);
      if (!target) return;
      const next = edgesRef.current.map((edge) =>
        edge.id === target.id ? { ...edge, data: { ...edge.data, ...patch } } : edge,
      );
      setDiagramState(nodesRef.current, next);
    },
    [setDiagramState],
  );

  const changeCableType = useCallback(
    (cableType: CableType) => {
      const target = edgesRef.current.find((e) => e.selected);
      if (!target || target.data.cableType === cableType) return;
      const nextEdges = edgesRef.current.map((edge) =>
        edge.id === target.id
          ? {
              ...edge,
              data:
                cableType === 'wireless'
                  ? {
                      ...edge.data,
                      cableType,
                      sourcePort: '',
                      targetPort: '',
                      sourcePortOffset: undefined,
                      targetPortOffset: undefined,
                    }
                  : { ...edge.data, cableType },
            }
          : edge,
      );
      commitDiagram(nodesRef.current, nextEdges, { edges: [target.id] });
    },
    [commitDiagram],
  );

  const cableEndpoint = useCallback((node: NettopoNode, handle: HandleId): XYPosition => {
    const internal = rfRef.current?.getInternalNode(node.id);
    const size =
      internal?.measured.width && internal.measured.height
        ? { width: internal.measured.width, height: internal.measured.height }
        : nodeCenterOffset('device');
    return handlePoint(internal?.internals.positionAbsolute ?? node.position, size, handle);
  }, []);

  const turnCable = useCallback(
    (id: string) => {
      const target = edgesRef.current.find((e) => e.id === id);
      if (!target) return;
      if (target.data.waypoints.length >= CABLE_MAX_WAYPOINTS) {
        notify(`A cable can have up to ${CABLE_MAX_WAYPOINTS} waypoints.`, 'error');
        return;
      }
      const sourceNode = nodesRef.current.find((n) => n.id === target.source);
      const destNode = nodesRef.current.find((n) => n.id === target.target);
      if (!sourceNode || !destNode) return;
      const waypoints = turnCableWaypoints(
        cableEndpoint(sourceNode, target.sourceHandle),
        cableEndpoint(destNode, target.targetHandle),
        target.data.waypoints,
      );
      const nextEdges = edgesRef.current.map((edge) =>
        edge.id === target.id ? { ...edge, data: { ...edge.data, waypoints } } : edge,
      );
      commitDiagram(nodesRef.current, nextEdges, { edges: [target.id] });
    },
    [cableEndpoint, commitDiagram, notify],
  );

  const clearCableWaypoints = useCallback(
    (id: string) => {
      const target = edgesRef.current.find((e) => e.id === id);
      if (!target || target.data.waypoints.length === 0) return;
      const nextEdges = edgesRef.current.map((edge) =>
        edge.id === target.id ? { ...edge, data: { ...edge.data, waypoints: [] } } : edge,
      );
      commitDiagram(nodesRef.current, nextEdges, { edges: [target.id] });
    },
    [commitDiagram],
  );

  const setCableCorners = useCallback(
    (id: string, corners: CornerStyle) => {
      const target = edgesRef.current.find((e) => e.id === id);
      if (!target || (target.data.corners ?? 'rounded') === corners) return;
      const nextEdges = edgesRef.current.map((edge) =>
        edge.id === target.id ? { ...edge, data: { ...edge.data, corners } } : edge,
      );
      commitDiagram(nodesRef.current, nextEdges, { edges: [target.id] });
    },
    [commitDiagram],
  );

  const selectedEdgeId = useCallback(() => edgesRef.current.find((e) => e.selected)?.id, []);
  const turnSelectedCable = useCallback(() => {
    const id = selectedEdgeId();
    if (id) turnCable(id);
  }, [selectedEdgeId, turnCable]);
  const clearSelectedCableWaypoints = useCallback(() => {
    const id = selectedEdgeId();
    if (id) clearCableWaypoints(id);
  }, [clearCableWaypoints, selectedEdgeId]);
  const changeSelectedCableCorners = useCallback(
    (corners: CornerStyle) => {
      const id = selectedEdgeId();
      if (id) setCableCorners(id, corners);
    },
    [selectedEdgeId, setCableCorners],
  );

  const fullDeviceIds = useMemo(() => {
    const full = new Set<string>();
    if (activeCable === 'wireless') return full;
    for (const node of nodes) {
      if (node.data.kind === 'device' && nextFreePort(node.id, node.data, edges) === null) full.add(node.id);
    }
    return full;
  }, [activeCable, edges, nodes]);
  const canStartCable = useCallback((nodeId: string) => !fullDeviceIds.has(nodeId), [fullDeviceIds]);

  const inlineApi = useMemo(
    () => ({
      beginFieldEdit,
      endFieldEdit,
      setText: setTextLive,
      setAreaSize,
      selectNode: selectOnlyNode,
      canStartCable,
      setCableWaypoints,
      snapCablePoint,
      setCableCorners,
      clearCableWaypoints,
      turnCable,
      setCableLabelOffset,
    }),
    [
      beginFieldEdit,
      endFieldEdit,
      setTextLive,
      setAreaSize,
      selectOnlyNode,
      canStartCable,
      setCableWaypoints,
      snapCablePoint,
      setCableCorners,
      clearCableWaypoints,
      turnCable,
      setCableLabelOffset,
    ],
  );

  const loadProject = useCallback(
    (project: NettopoProject, nextServerId: string | null = null) => {
      fieldStartRef.current = null;
      dragStartRef.current = null;
      reconnectingEdgeRef.current = null;
      historyRef.current = { past: [], future: [] };
      clipboardRef.current = null;
      const nextName = project.name.trim() || 'Untitled topology';
      nameRef.current = nextName;
      setProjectName(nextName);
      setServerId(nextServerId);
      applySnap(snapshotFromProject(project), {});
      setFlowKey((k) => k + 1);
      bumpHistory();
      if (project.nodes.length > 0 || project.edges.length > 0) {
        writeAutosave({ ...project, name: nextName }, nextServerId);
      } else {
        clearAutosave();
      }
    },
    [applySnap, bumpHistory, setServerId],
  );

  const handleDownload = useCallback(() => {
    endFieldEdit();
    const project = toProject(nameRef.current, nodesRef.current, edgesRef.current);
    const blob = new Blob([serializeProject(project)], { type: 'application/json' });
    downloadBlob(blob, `${slugify(project.name)}.nettopo`);
    notify('Project downloaded.');
  }, [endFieldEdit, notify]);

  const handleServerSave = useCallback(async () => {
    if (serverBusy) return;
    endFieldEdit();
    const project = toProject(nameRef.current, nodesRef.current, edgesRef.current);
    const existingId = serverIdRef.current;
    setServerBusy(true);
    try {
      const meta = existingId
        ? await updateServerProject(existingId, project)
        : await createServerProject(project);
      nameRef.current = meta.name;
      setProjectName(meta.name);
      setServerId(meta.id);
      writeAutosave({ ...project, name: meta.name }, meta.id);
      notify('Project saved to server.');
    } catch (error) {
      notify(serverErrorMessage(error), 'error');
    } finally {
      setServerBusy(false);
    }
  }, [endFieldEdit, notify, serverBusy, setServerId]);

  const handleSaveAs = useCallback(
    async (nextName: string) => {
      endFieldEdit();
      const project = toProject(nextName, nodesRef.current, edgesRef.current);
      const meta = await createServerProject(project);
      nameRef.current = meta.name;
      setProjectName(meta.name);
      setServerId(meta.id);
      writeAutosave({ ...project, name: meta.name }, meta.id);
      setSaveAsOpen(false);
      notify(`Saved as "${meta.name}" to server.`);
    },
    [endFieldEdit, notify, setServerId],
  );

  const handleServerOpen = useCallback(
    (project: NettopoProject, id: string) => {
      loadProject(project, id);
      setServerOpen(false);
      notify('Project opened from server.');
    },
    [loadProject, notify],
  );

  const handleServerDeleted = useCallback(
    (id: string) => {
      if (serverIdRef.current === id) {
        setServerId(null);
        const project = toProject(nameRef.current, nodesRef.current, edgesRef.current);
        if (project.nodes.length > 0 || project.edges.length > 0) writeAutosave(project, null);
        else clearAutosave();
        notify('Project deleted from server. The local copy stays open.');
        return;
      }
      notify('Project deleted from server.');
    },
    [notify, setServerId],
  );

  const handleExportClick = useCallback(() => {
    endFieldEdit();
    const project = toProject(nameRef.current, nodesRef.current, edgesRef.current);
    if (project.nodes.length === 0) {
      notify('Add a device before exporting.');
      return;
    }
    setExportOpen(true);
  }, [endFieldEdit, notify]);

  const handleFileChosen = useCallback(
    async (file: File) => {
      try {
        const project = await readProjectFile(file);
        loadProject(project);
      } catch {
        notify(INVALID_FILE_MESSAGE, 'error');
      }
    },
    [loadProject, notify],
  );

  const handleHome = useCallback(() => {
    endFieldEdit();
    const project = toProject(nameRef.current, nodesRef.current, edgesRef.current);
    if (project.nodes.length > 0 || project.edges.length > 0) writeAutosave(project, serverIdRef.current);
    else clearAutosave();
    onHome();
  }, [endFieldEdit, onHome]);

  const handleOpenClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const project = toProject(nameRef.current, nodesRef.current, edgesRef.current);
      const saved =
        project.nodes.length > 0 || project.edges.length > 0
          ? writeAutosave(project, serverIdRef.current)
          : (clearAutosave(), true);
      if (!saved && !warnedAutosaveRef.current) {
        warnedAutosaveRef.current = true;
        notify('Autosave is unavailable in this browser. Download your project to keep it.', 'error');
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [projectName, nodes, edges, notify, serverId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (exportOpen || serverOpen || saveAsOpen) return;
      const target = event.target as HTMLElement | null;
      const editable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable),
      );
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && key === 's') {
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        if (event.shiftKey) setSaveAsOpen(true);
        else void handleServerSave();
        return;
      }
      if (mod && key === 'o') {
        event.preventDefault();
        handleOpenClick();
        return;
      }
      if (editable) return;

      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'c') {
        event.preventDefault();
        copySelection();
        return;
      }
      if (mod && key === 'v') {
        event.preventDefault();
        pasteClipboard();
        return;
      }
      if (mod && key === 'd') {
        event.preventDefault();
        duplicateSelection();
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteSelection();
        return;
      }
      if (event.key === 'Escape') {
        clearSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    clearSelection,
    copySelection,
    deleteSelection,
    duplicateSelection,
    exportOpen,
    handleOpenClick,
    handleServerSave,
    pasteClipboard,
    redo,
    saveAsOpen,
    serverOpen,
    undo,
  ]);

  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const selectedEdges = useMemo(() => edges.filter((e) => e.selected), [edges]);
  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;
  const isEmpty = nodes.length === 0 && edges.length === 0;
  const exportProject = useMemo(() => toProject(projectName, nodes, edges), [projectName, nodes, edges]);

  const connectionLineStyle = useMemo<CSSProperties>(() => {
    const meta = CABLE_META[activeCable];
    return {
      stroke: meta.color,
      strokeWidth: meta.width,
      strokeDasharray: meta.dash,
      strokeLinecap: 'round',
    };
  }, [activeCable]);

  const centerInCanvas = useCallback((kind: NettopoNodeData['kind']) => {
    const rect = canvasWrapRef.current?.getBoundingClientRect();
    const rf = rfRef.current;
    const base = rect && rf
      ? rf.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
      : { x: 320, y: 220 };
    const offset = nodeCenterOffset(kind);
    const start = { x: base.x - offset.width / 2, y: base.y - offset.height / 2 };
    const existing = nodesRef.current.map(nodeBox);
    const step = 48;
    const slots: Array<{ x: number; y: number }> = [{ x: 0, y: 0 }];
    for (let ring = 1; ring <= 8; ring++) {
      for (let i = ring; i >= -ring; i--) {
        for (let j = -ring; j <= ring; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) === ring) slots.push({ x: i, y: j });
        }
      }
    }
    for (const slot of slots) {
      const position = snapPosition(
        { x: start.x + slot.x * step, y: start.y + slot.y * step },
        snapEnabled,
      );
      const box = { x: position.x, y: position.y, ...offset };
      if (!existing.some((other) => boxesOverlap(box, other, 16))) return position;
    }
    const n = nodesRef.current.length;
    return snapPosition(
      { x: start.x + (n % 5) * 32, y: start.y + Math.floor(n / 5) * 32 },
      snapEnabled,
    );
  }, [snapEnabled]);

  const handleAddDevice = useCallback(
    (deviceType: DeviceType) => {
      const name = nextDeviceName(nodesRef.current, deviceType);
      addNode(makeDeviceNode(deviceType, centerInCanvas('device'), name));
    },
    [addNode, centerInCanvas],
  );

  const handleAddText = useCallback(() => {
    addNode(makeTextNode(nextTextLabel(nodesRef.current), centerInCanvas('text')));
  }, [addNode, centerInCanvas]);

  const handleAddArea = useCallback(() => {
    addNode(makeAreaNode(centerInCanvas('area'), nextAreaTitle(nodesRef.current)));
  }, [addNode, centerInCanvas]);

  const handleAddIcon = useCallback(() => {
    iconInputRef.current?.click();
  }, []);

  const handleIconChosen = useCallback(
    async (file: File) => {
      try {
        const svg = await readIconFile(file);
        addNode(makeIconNode(svg, centerInCanvas('icon')));
      } catch {
        notify(ICON_FILE_MESSAGE, 'error');
      }
    },
    [addNode, centerInCanvas, notify],
  );

  const handleItemDragStart = useCallback((event: DragEvent<HTMLElement>, payload: PaletteDragPayload) => {
    event.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
    event.dataTransfer.setData('text/plain', 'nettopo');
    event.dataTransfer.effectAllowed = 'copy';
  }, []);

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const raw = event.dataTransfer.getData(DRAG_MIME);
      const rf = rfRef.current;
      if (!raw || !rf) return;
      let payload: unknown;
      try {
        payload = JSON.parse(raw);
      } catch {
        return;
      }
      if (typeof payload !== 'object' || payload === null) return;
      const point = rf.screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const kind = (payload as { kind?: unknown }).kind;

      if (kind === 'device') {
        const deviceType = (payload as { deviceType?: unknown }).deviceType;
        if (typeof deviceType !== 'string' || !(DEVICE_TYPES as readonly string[]).includes(deviceType)) return;
        const type = deviceType as DeviceType;
        const position = snapPosition(
          { x: point.x - DEVICE_NODE_WIDTH / 2, y: point.y - 52 },
          snapEnabled,
        );
        addNode(makeDeviceNode(type, position, nextDeviceName(nodesRef.current, type)));
        return;
      }
      if (kind === 'text') {
        const position = snapPosition(
          { x: point.x - TEXT_DEFAULT_WIDTH / 2, y: point.y - 17 },
          snapEnabled,
        );
        addNode(makeTextNode(nextTextLabel(nodesRef.current), position));
        return;
      }
      if (kind === 'area') {
        const position = snapPosition(
          { x: point.x - AREA_DEFAULT_WIDTH / 2, y: point.y - AREA_DEFAULT_HEIGHT / 2 },
          snapEnabled,
        );
        addNode(makeAreaNode(position, nextAreaTitle(nodesRef.current)));
      }
    },
    [addNode, snapEnabled],
  );

  const handleNodeDoubleClick = useCallback((_event: ReactMouseEvent, node: NettopoNode) => {
    if (node.data.kind === 'text') return;
    const fieldId =
      node.data.kind === 'device' ? 'prop-name' : node.data.kind === 'icon' ? 'prop-size' : 'prop-title';
    window.setTimeout(() => {
      const field = document.getElementById(fieldId) as HTMLInputElement | HTMLTextAreaElement | null;
      field?.focus();
      field?.select();
    }, 30);
  }, []);

  const handleEdgeDoubleClick = useCallback(() => {
    window.setTimeout(() => {
      const field = document.getElementById('prop-cable-label') as HTMLInputElement | null;
      field?.focus();
      field?.select();
    }, 30);
  }, []);

  return (
    <EditorInlineContext.Provider value={inlineApi}>
      <div className="editor">
        <header className="editor-toolbar">
          <div className="toolbar-left">
            <div className="menu-wrap" ref={fileMenu.ref}>
              <button
                type="button"
                className="btn btn-ghost file-menu-btn"
                aria-label="File menu"
                aria-haspopup="menu"
                aria-expanded={fileMenu.open}
                onClick={() => fileMenu.setOpen((open) => !open)}
              >
                <FileIcon size={17} />
                <span>File</span>
                <ChevronDownIcon size={14} />
              </button>
              {fileMenu.open && (
                <div className="menu-dropdown file-menu-dropdown" role="menu" aria-label="File">
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    onClick={() => {
                      fileMenu.setOpen(false);
                      handleHome();
                    }}
                  >
                    <HomeIcon size={16} />
                    New project
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    aria-label="Open"
                    onClick={() => {
                      fileMenu.setOpen(false);
                      handleOpenClick();
                    }}
                  >
                    <OpenIcon size={16} />
                    Open
                    <span className="menu-shortcut">Ctrl+O</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    onClick={() => {
                      fileMenu.setOpen(false);
                      setServerOpen(true);
                    }}
                  >
                    <ServerIcon size={16} />
                    Open from server
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    onClick={() => {
                      fileMenu.setOpen(false);
                      handleDownload();
                    }}
                  >
                    <SaveIcon size={16} />
                    Download
                  </button>
                  <div className="menu-separator" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    aria-label="Save"
                    disabled={serverBusy}
                    onClick={() => {
                      fileMenu.setOpen(false);
                      void handleServerSave();
                    }}
                  >
                    <CloudSaveIcon size={16} />
                    Save
                    <span className="menu-shortcut">Ctrl+S</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    aria-label="Save as"
                    disabled={serverBusy}
                    onClick={() => {
                      fileMenu.setOpen(false);
                      setSaveAsOpen(true);
                    }}
                  >
                    <CopyIcon size={16} />
                    Save as
                    <span className="menu-shortcut">Ctrl+Shift+S</span>
                  </button>
                  <div className="menu-separator" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    onClick={() => {
                      fileMenu.setOpen(false);
                      handleExportClick();
                    }}
                  >
                    <ExportIcon size={16} />
                    Export
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="toolbar-center">
            <input
              className="project-name-input"
              type="text"
              value={projectName}
              maxLength={80}
              placeholder="Untitled topology"
              aria-label="Project name"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                nameRef.current = event.target.value;
                setProjectName(event.target.value);
              }}
              onBlur={() => {
                if (projectName.trim() === '') {
                  nameRef.current = 'Untitled topology';
                  setProjectName('Untitled topology');
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
            />
            <div className="toolbar-group" role="group" aria-label="History">
              <button
                type="button"
                className="icon-btn"
                disabled={!canUndo}
                onClick={undo}
                aria-label="Undo"
                title="Undo (Ctrl+Z)"
              >
                <UndoIcon />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={!canRedo}
                onClick={redo}
                aria-label="Redo"
                title="Redo (Ctrl+Shift+Z)"
              >
                <RedoIcon />
              </button>
            </div>
          </div>
          <div className="toolbar-right">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setPaletteOpen((open) => !open)}
              aria-label={paletteOpen ? 'Hide device panel' : 'Show device panel'}
              aria-expanded={paletteOpen}
              title="Devices and cables"
            >
              <PanelIcon />
            </button>
            <UserMenu user={user} onManageUsers={onManageUsers} onLogout={onLogout} />
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".nettopo"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void handleFileChosen(file);
            }}
          />
          <input
            ref={iconInputRef}
            type="file"
            accept=".svg,image/svg+xml"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void handleIconChosen(file);
            }}
          />
        </header>

        <div className="editor-body">
          <Palette
            activeCable={activeCable}
            onActiveCableChange={setActiveCable}
            onAddDevice={handleAddDevice}
            onAddText={handleAddText}
            onAddArea={handleAddArea}
            onAddIcon={handleAddIcon}
            onItemDragStart={handleItemDragStart}
            className={paletteOpen ? 'is-open' : ''}
          />

          <div className="canvas-column">
            <div className="canvas-wrap" ref={canvasWrapRef} onDragOver={handleDragOver} onDrop={handleDrop}>
              <ReactFlow<NettopoNode, NettopoEdge>
                key={flowKey}
                nodes={nodes}
                edges={edges}
                nodeTypes={NODE_COMPONENTS}
                edgeTypes={EDGE_COMPONENTS}
                onNodesChange={handleNodesChange}
                onEdgesChange={handleEdgesChange}
                onConnect={handleConnect}
                onConnectStart={() => setIsConnecting(true)}
                onConnectEnd={() => setIsConnecting(false)}
                onReconnect={handleReconnect}
                onReconnectStart={(_event, edge) => {
                  reconnectingEdgeRef.current = edge.id;
                }}
                onReconnectEnd={() => {
                  reconnectingEdgeRef.current = null;
                }}
                reconnectRadius={12}
                onInit={(instance) => {
                  rfRef.current = instance;
                }}
                onNodeDragStart={handleDragStart}
                onSelectionDragStart={handleDragStart}
                onNodeDragStop={handleNodeDragStop}
                onSelectionDragStop={handleSelectionDragStop}
                onNodeDoubleClick={handleNodeDoubleClick}
                onEdgeDoubleClick={handleEdgeDoubleClick}
                connectionMode={ConnectionMode.Loose}
                connectionLineStyle={connectionLineStyle}
                connectionRadius={26}
                isValidConnection={isValidConnection}
                deleteKeyCode={null}
                elevateNodesOnSelect={false}
                elevateEdgesOnSelect={false}
                snapToGrid={snapEnabled}
                snapGrid={SNAP_GRID}
                fitView
                fitViewOptions={FIT_VIEW_OPTIONS}
                minZoom={0.2}
                maxZoom={2.5}
                zoomOnDoubleClick={false}
                proOptions={PRO_OPTIONS}
                className={`${isConnecting ? 'is-connecting' : ''}${selectedEdges.length > 0 ? ' is-edge-selected' : ''}`.trim()}
              >
                <Background variant={BackgroundVariant.Lines} gap={GRID_SIZE} color="#D3DAE1" lineWidth={1} />
                <Panel position="bottom-left" className="snap-panel">
                  <label className="snap-toggle">
                    <input
                      type="checkbox"
                      checked={snapEnabled}
                      onChange={(event) => setSnapEnabled(event.target.checked)}
                    />
                    <span>Snap to grid</span>
                  </label>
                </Panel>
                <ZoomControls />
              </ReactFlow>
              {isEmpty && (
                <div className="empty-canvas" aria-hidden="true">
                  Drag a device from the left panel onto the canvas.
                </div>
              )}
            </div>
          </div>

          <PropertiesPanel
            nodes={nodes}
            edges={edges}
            selectedNodes={selectedNodes}
            selectedEdges={selectedEdges}
            onBeginEdit={beginFieldEdit}
            onEndEdit={endFieldEdit}
            onLiveNodePatch={liveNodePatch}
            onLiveEdgePatch={liveEdgePatch}
            onCableTypeChange={changeCableType}
            onTurnCable={turnSelectedCable}
            onClearCableWaypoints={clearSelectedCableWaypoints}
            onCableCornersChange={changeSelectedCableCorners}
            onDelete={deleteSelection}
            onDuplicate={duplicateSelection}
            onClearSelection={clearSelection}
          />
        </div>

        {exportOpen && (
          <ExportDialog
            project={exportProject}
            onClose={() => setExportOpen(false)}
            onExported={() => {
              setExportOpen(false);
              notify('Diagram exported.');
            }}
          />
        )}

        {serverOpen && (
          <ServerProjectsDialog
            activeId={serverId}
            onClose={() => setServerOpen(false)}
            onOpen={handleServerOpen}
            onDeleted={handleServerDeleted}
          />
        )}

        {saveAsOpen && (
          <SaveAsDialog
            initialName={projectName}
            onClose={() => setSaveAsOpen(false)}
            onSave={handleSaveAs}
          />
        )}
      </div>
    </EditorInlineContext.Provider>
  );
}
