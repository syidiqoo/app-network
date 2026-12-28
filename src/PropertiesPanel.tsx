import { useEffect, useState, type CSSProperties } from 'react';
import { CableSwatch, CornerPicker } from './CableEdge';
import { CloseIcon, CopyIcon, DeviceGlyph, SelectIcon, StraightenIcon, TrashIcon, TurnIcon } from './icons';
import {
  connectedDevices,
  deviceDisplayName,
  devicePortCount,
  devicesInArea,
  formatPort,
  highestUsedPort,
  parsePortNumber,
  usedPortsOnDevice,
} from './model';
import {
  AREA_LINE_DASH,
  AREA_LINE_STYLE_LABELS,
  AREA_LINE_STYLES,
  AREA_LINE_WIDTHS,
  AREA_MAX_SIZE,
  AREA_MIN_SIZE,
  CABLE_META,
  CABLE_TYPES,
  DEVICE_META,
  ICON_MAX_SIZE,
  ICON_MIN_SIZE,
  MAX_DEVICE_PORTS,
  MIN_DEVICE_PORTS,
  TEXT_ALIGNS,
  TEXT_COLORS,
  type AreaData,
  type CableData,
  type CableType,
  type CornerStyle,
  type DeviceData,
  type IconData,
  type NettopoEdge,
  type NettopoNode,
  type TextAlign,
  type TextData,
} from './types';

export type NodePatch = Partial<DeviceData> | Partial<TextData> | Partial<AreaData> | Partial<IconData>;
export type EdgePatch = Partial<CableData>;

const ALIGN_LABELS: Record<TextAlign, string> = {
  left: 'Align left',
  center: 'Align center',
  right: 'Align right',
};

const ALIGN_PATHS: Record<TextAlign, string> = {
  left: 'M3 4h14M3 8h9M3 12h14M3 16h9',
  center: 'M3 4h14M5.5 8h9M3 12h14M5.5 16h9',
  right: 'M3 4h14M8 8h9M3 12h14M8 16h9',
};

type PropertiesPanelProps = {
  nodes: NettopoNode[];
  edges: NettopoEdge[];
  selectedNodes: NettopoNode[];
  selectedEdges: NettopoEdge[];
  onBeginEdit: () => void;
  onEndEdit: () => void;
  onLiveNodePatch: (patch: NodePatch) => void;
  onLiveEdgePatch: (patch: EdgePatch) => void;
  onCableTypeChange: (type: CableType) => void;
  onTurnCable: () => void;
  onClearCableWaypoints: () => void;
  onCableCornersChange: (corners: CornerStyle) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onClearSelection: () => void;
};

type NumberFieldProps = {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onBegin: () => void;
  onCommit: (value: number) => void;
  onEnd: () => void;
};

function NumberField({ id, label, value, min, max, step = 16, onBegin, onCommit, onEnd }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(parsed)));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={step}
        value={draft}
        onFocus={onBegin}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          commit();
          onEnd();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
    </div>
  );
}

function otherDeviceName(edge: NettopoEdge, deviceId: string, nodes: NettopoNode[]): string {
  const otherId = edge.source === deviceId ? edge.target : edge.source;
  const other = nodes.find((node) => node.id === otherId);
  return other && other.data.kind === 'device' ? deviceDisplayName(other.data) : otherId;
}

type PortSelectProps = {
  id: string;
  label: string;
  field: 'sourcePort' | 'targetPort';
  device: NettopoNode | undefined;
  edge: NettopoEdge;
  nodes: NettopoNode[];
  edges: NettopoEdge[];
  onBegin: () => void;
  onEnd: () => void;
  onPatch: (port: string) => void;
};

function PortSelect({ id, label, field, device, edge, nodes, edges, onBegin, onEnd, onPatch }: PortSelectProps) {
  const current = edge.data[field];
  const deviceData = device && device.data.kind === 'device' ? device.data : null;
  const total = deviceData ? devicePortCount(deviceData) : 0;

  if (edge.data.cableType === 'wireless') {
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <select id={id} value={current} disabled>
          <option value={current}>{current.trim() !== '' ? current : 'Wireless (no port)'}</option>
        </select>
      </div>
    );
  }

  if (!device || !deviceData || total === 0) {
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <select id={id} value={current} disabled>
          {current.trim() !== '' ? (
            <option value={current}>{current}</option>
          ) : (
            <option value="">Non-Ethernet</option>
          )}
        </select>
      </div>
    );
  }

  const used = usedPortsOnDevice(device.id, edges, edge.id);
  const legacy = current.trim() !== '' && parsePortNumber(current) === null;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={current}
        onChange={(event) => {
          onBegin();
          onPatch(event.target.value);
          onEnd();
        }}
      >
        <option value="" disabled>
          Select port
        </option>
        {legacy && <option value={current}>{current} (legacy)</option>}
        {Array.from({ length: total }, (_, index) => {
          const port = index + 1;
          const usedBy = used.get(port);
          return (
            <option key={port} value={formatPort(port)} disabled={Boolean(usedBy)}>
              {formatPort(port)}
              {usedBy ? ` — used by ${otherDeviceName(usedBy, device.id, nodes)}` : ''}
            </option>
          );
        })}
      </select>
    </div>
  );
}

export function PropertiesPanel({
  nodes,
  edges,
  selectedNodes,
  selectedEdges,
  onBeginEdit,
  onEndEdit,
  onLiveNodePatch,
  onLiveEdgePatch,
  onCableTypeChange,
  onTurnCable,
  onClearCableWaypoints,
  onCableCornersChange,
  onDelete,
  onDuplicate,
  onClearSelection,
}: PropertiesPanelProps) {
  const singleNode = selectedNodes.length === 1 && selectedEdges.length === 0 ? selectedNodes[0] : null;
  const singleEdge = selectedEdges.length === 1 && selectedNodes.length === 0 ? selectedEdges[0] : null;
  const textData = singleNode && singleNode.data.kind === 'text' ? singleNode.data : null;
  const areaNode = singleNode && singleNode.data.kind === 'area' ? singleNode : null;
  const areaData = areaNode && areaNode.data.kind === 'area' ? areaNode.data : null;
  const areaDevices = areaNode ? devicesInArea(areaNode, nodes) : [];
  const deviceData = singleNode && singleNode.data.kind === 'device' ? singleNode.data : null;
  const connected = deviceData && singleNode ? connectedDevices(singleNode.id, nodes, edges) : [];
  const usedPortCount = deviceData && singleNode ? usedPortsOnDevice(singleNode.id, edges).size : 0;
  const minPorts =
    deviceData && singleNode ? Math.max(MIN_DEVICE_PORTS, highestUsedPort(singleNode.id, edges)) : MIN_DEVICE_PORTS;
  const edgeSource = singleEdge ? nodes.find((node) => node.id === singleEdge.source) : undefined;
  const edgeTarget = singleEdge ? nodes.find((node) => node.id === singleEdge.target) : undefined;
  const total = selectedNodes.length + selectedEdges.length;
  const empty = total === 0;

  let heading = 'Properties';
  let chip = '';
  if (singleNode) {
    if (singleNode.data.kind === 'device') {
      heading = 'Device';
      chip = DEVICE_META[singleNode.data.deviceType].label;
    } else if (singleNode.data.kind === 'text') {
      heading = 'Text';
      chip = 'Label';
    } else if (singleNode.data.kind === 'icon') {
      heading = 'Icon';
      chip = 'SVG';
    } else {
      heading = 'Area';
      chip = 'Area box';
    }
  } else if (singleEdge) {
    heading = 'Cable';
    chip = CABLE_META[singleEdge.data.cableType].label;
  } else if (total > 0) {
    heading = 'Selection';
    chip = `${total} selected`;
  }

  const patchTextStyle = (patch: Partial<TextData>) => {
    onBeginEdit();
    onLiveNodePatch(patch);
    onEndEdit();
  };

  const patchAreaStyle = (patch: Partial<AreaData>) => {
    onBeginEdit();
    onLiveNodePatch(patch);
    onEndEdit();
  };

  return (
    <aside className={`properties${empty ? ' is-empty' : ''}`} aria-label="Properties">
      <div className="properties-header">
        <div className="properties-heading">
          <h2>{heading}</h2>
          {chip && <span className="type-chip">{chip}</span>}
        </div>
        {!empty && (
          <button type="button" className="icon-btn icon-btn-small" onClick={onClearSelection} aria-label="Deselect all">
            <CloseIcon size={18} />
          </button>
        )}
      </div>

      <div className="properties-body">
        {empty && (
          <div className="properties-empty">
            <span className="properties-empty-icon" aria-hidden="true">
              <SelectIcon size={22} />
            </span>
            <p className="properties-empty-title">Nothing selected</p>
            <p className="field-hint">
              Select a device, cable, label, or area on the canvas to edit its name, IP address, notes, and more.
            </p>
          </div>
        )}

        {singleNode && singleNode.data.kind === 'device' && (
          <>
            <div className="field">
              <label htmlFor="prop-name">Name</label>
              <input
                id="prop-name"
                type="text"
                value={singleNode.data.name}
                maxLength={80}
                placeholder="Device name"
                autoComplete="off"
                onFocus={onBeginEdit}
                onBlur={onEndEdit}
                onChange={(event) => onLiveNodePatch({ name: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="prop-ip">IP address</label>
              <input
                id="prop-ip"
                type="text"
                className="mono-input"
                value={singleNode.data.ip}
                maxLength={64}
                placeholder="e.g. 192.168.1.1"
                autoComplete="off"
                spellCheck={false}
                onFocus={onBeginEdit}
                onBlur={onEndEdit}
                onChange={(event) => onLiveNodePatch({ ip: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="prop-notes">Notes</label>
              <textarea
                id="prop-notes"
                rows={4}
                value={singleNode.data.notes}
                maxLength={1000}
                placeholder="Optional notes"
                onFocus={onBeginEdit}
                onBlur={onEndEdit}
                onChange={(event) => onLiveNodePatch({ notes: event.target.value })}
              />
            </div>
            {devicePortCount(singleNode.data) === 0 ? (
              <div className="field">
                <label htmlFor="prop-ports">Ports</label>
                <input id="prop-ports" type="text" value="Non-Ethernet" disabled readOnly />
              </div>
            ) : (
              <>
                <NumberField
                  id="prop-ports"
                  label="Ports (eth)"
                  value={singleNode.data.portCount}
                  min={minPorts}
                  max={MAX_DEVICE_PORTS}
                  step={1}
                  onBegin={onBeginEdit}
                  onCommit={(portCount) => onLiveNodePatch({ portCount })}
                  onEnd={onEndEdit}
                />
                <p className="field-hint">
                  eth1–eth{singleNode.data.portCount} available
                  {usedPortCount > 0 ? `, ${usedPortCount} in use` : ''}.
                  {minPorts > 1 ? ` Cannot go below ${minPorts} while eth${minPorts} is used.` : ''}
                </p>
              </>
            )}
            <div className="field">
              <span className="field-label">Connected devices ({connected.length})</span>
              {connected.length === 0 ? (
                <p className="field-hint">No cables connected to this device yet.</p>
              ) : (
                <ul className="area-device-list" aria-label="Connected devices">
                  {connected.map((node) => {
                    const data = node.data as DeviceData;
                    const typeLabel = DEVICE_META[data.deviceType].label;
                    const ip = data.ip.trim();
                    return (
                      <li key={node.id} className="area-device-row">
                        <DeviceGlyph type={data.deviceType} size={24} className="area-device-icon" />
                        <span className="area-device-name">{deviceDisplayName(data)}</span>
                        <span className="area-device-type">
                          {typeLabel}
                          {ip ? ` · ${ip}` : ''}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="field-hint">Other devices connected to this one, ordered by number then letter.</p>
            </div>
          </>
        )}

        {textData && (
          <>
            <div className="field">
              <label htmlFor="prop-text">Text</label>
              <textarea
                id="prop-text"
                rows={3}
                value={textData.text}
                maxLength={1000}
                placeholder="Type a label"
                onFocus={onBeginEdit}
                onBlur={onEndEdit}
                onChange={(event) => onLiveNodePatch({ text: event.target.value })}
              />
              <p className="field-hint">Tip: double-click the label on the canvas to edit it there.</p>
            </div>
            <div className="field">
              <span className="field-label">Style</span>
              <div className="text-style-picker" role="group" aria-label="Text style">
                {TEXT_ALIGNS.map((align) => (
                  <button
                    key={align}
                    type="button"
                    className={`corner-btn${textData.align === align ? ' is-active' : ''}`}
                    aria-pressed={textData.align === align}
                    aria-label={ALIGN_LABELS[align]}
                    title={ALIGN_LABELS[align]}
                    onClick={() => patchTextStyle({ align })}
                  >
                    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                      <path
                        d={ALIGN_PATHS[align]}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                ))}
                <button
                  type="button"
                  className={`corner-btn text-bold-btn${textData.bold ? ' is-active' : ''}`}
                  aria-pressed={textData.bold}
                  aria-label="Bold"
                  title="Bold"
                  onClick={() => patchTextStyle({ bold: !textData.bold })}
                >
                  <span aria-hidden="true">B</span>
                </button>
              </div>
            </div>
            <div className="field">
              <span className="field-label">Color</span>
              <div className="text-color-picker" role="group" aria-label="Text color">
                {TEXT_COLORS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`text-color-btn${textData.color === option.value ? ' is-active' : ''}`}
                    style={{ color: option.value } as CSSProperties}
                    aria-pressed={textData.color === option.value}
                    aria-label={option.label}
                    title={option.label}
                    onClick={() => patchTextStyle({ color: option.value })}
                  >
                    <span aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {singleNode && singleNode.data.kind === 'icon' && (
          <>
            <div className="field">
              <NumberField
                id="prop-size"
                label="Size (px)"
                value={singleNode.data.size}
                min={ICON_MIN_SIZE}
                max={ICON_MAX_SIZE}
                onBegin={onBeginEdit}
                onCommit={(size) => onLiveNodePatch({ size })}
                onEnd={onEndEdit}
              />
            </div>
            <p className="field-hint">Drag the icon to move it. Change the size here.</p>
          </>
        )}

        {areaData && (
          <>
            <div className="field">
              <label htmlFor="prop-title">Title</label>
              <input
                id="prop-title"
                type="text"
                value={areaData.title}
                maxLength={80}
                placeholder="e.g. LAN, Server Room"
                autoComplete="off"
                onFocus={onBeginEdit}
                onBlur={onEndEdit}
                onChange={(event) => onLiveNodePatch({ title: event.target.value })}
              />
            </div>
            <div className="field-row">
              <NumberField
                id="prop-width"
                label="Width (px)"
                value={areaData.width}
                min={AREA_MIN_SIZE}
                max={AREA_MAX_SIZE}
                onBegin={onBeginEdit}
                onCommit={(width) => onLiveNodePatch({ width })}
                onEnd={onEndEdit}
              />
              <NumberField
                id="prop-height"
                label="Height (px)"
                value={areaData.height}
                min={AREA_MIN_SIZE}
                max={AREA_MAX_SIZE}
                onBegin={onBeginEdit}
                onCommit={(height) => onLiveNodePatch({ height })}
                onEnd={onEndEdit}
              />
            </div>
            <p className="field-hint">Drag the area title to move the box, or drag its edges and corners to resize. Devices inside stay independent.</p>
            <div className="field">
              <span className="field-label">Line style</span>
              <div className="area-style-picker" role="group" aria-label="Area line style">
                {AREA_LINE_STYLES.map((style) => (
                  <button
                    key={style}
                    type="button"
                    className={`corner-btn${areaData.lineStyle === style ? ' is-active' : ''}`}
                    aria-pressed={areaData.lineStyle === style}
                    aria-label={AREA_LINE_STYLE_LABELS[style]}
                    title={AREA_LINE_STYLE_LABELS[style]}
                    onClick={() => patchAreaStyle({ lineStyle: style })}
                  >
                    <svg width="40" height="16" viewBox="0 0 40 16" aria-hidden="true" focusable="false">
                      <line
                        x1="2"
                        y1="8"
                        x2="38"
                        y2="8"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeDasharray={AREA_LINE_DASH[style]}
                        strokeLinecap={style === 'dotted' ? 'round' : undefined}
                      />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="field-label">Thickness (px)</span>
              <div className="area-width-picker" role="group" aria-label="Area line thickness">
                {AREA_LINE_WIDTHS.map((width) => (
                  <button
                    key={width}
                    type="button"
                    className={`corner-btn area-width-btn${areaData.lineWidth === width ? ' is-active' : ''}`}
                    aria-pressed={areaData.lineWidth === width}
                    aria-label={`${width} px`}
                    title={`${width} px`}
                    onClick={() => patchAreaStyle({ lineWidth: width })}
                  >
                    <span className="area-width-sample" style={{ height: width }} aria-hidden="true" />
                    <span aria-hidden="true">{width}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="field-label">Devices in this area ({areaDevices.length})</span>
              {areaDevices.length === 0 ? (
                <p className="field-hint">No devices are centered inside this area.</p>
              ) : (
                <ul className="area-device-list" aria-label="Devices in this area">
                  {areaDevices.map((device) => {
                    const deviceData = device.data;
                    if (deviceData.kind !== 'device') return null;
                    const typeLabel = DEVICE_META[deviceData.deviceType].label;
                    const name = deviceData.name.trim() || typeLabel;
                    return (
                      <li key={device.id} className="area-device-row">
                        <DeviceGlyph type={deviceData.deviceType} size={24} className="area-device-icon" />
                        <span className="area-device-name">{name}</span>
                        {name !== typeLabel && <span className="area-device-type">{typeLabel}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="field-hint">A device counts when its center is inside the box. Drag it in or resize the area to update the list.</p>
            </div>
          </>
        )}

        {singleEdge && (
          <>
            <div className="field">
              <label htmlFor="prop-cable-type">Cable type</label>
              <div className="cable-select-row">
                <CableSwatch type={singleEdge.data.cableType} width={36} />
                <select
                  id="prop-cable-type"
                  value={singleEdge.data.cableType}
                  onChange={(event) => onCableTypeChange(event.target.value as CableType)}
                >
                  {CABLE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {CABLE_META[type].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <span className="field-label">Cable path</span>
              <div className="cable-path-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={onTurnCable}
                  title="Bend a straight cable, or rotate its waypoints 90 degrees"
                >
                  <TurnIcon size={16} />
                  Turn 90°
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={onClearCableWaypoints}
                  disabled={singleEdge.data.waypoints.length === 0}
                  title="Remove all waypoints and return to the automatic route"
                >
                  <StraightenIcon size={16} />
                  Clear waypoints
                </button>
              </div>
              <p className="field-hint">
                {singleEdge.data.waypoints.length === 0
                  ? 'The route turns at right angles by itself. Drag a + handle on the cable to pin a waypoint, or use Turn 90° to add a bend.'
                  : `${singleEdge.data.waypoints.length} ${singleEdge.data.waypoints.length === 1 ? 'waypoint' : 'waypoints'}. Drag the round handles to reshape the route, double-click one to remove it, or clear them to return to the automatic route.`}
              </p>
            </div>
            <div className="field">
              <span className="field-label">Corners</span>
              <CornerPicker value={singleEdge.data.corners} onChange={onCableCornersChange} />
            </div>
            <div className="field">
              <label htmlFor="prop-cable-label">Cable label</label>
              <input
                id="prop-cable-label"
                type="text"
                value={singleEdge.data.label}
                maxLength={64}
                placeholder="e.g. Backbone"
                autoComplete="off"
                onFocus={onBeginEdit}
                onBlur={onEndEdit}
                onChange={(event) => onLiveEdgePatch({ label: event.target.value })}
              />
            </div>
            <div className="field-row">
              <PortSelect
                id="prop-source-port"
                label="Source port"
                field="sourcePort"
                device={edgeSource}
                edge={singleEdge}
                nodes={nodes}
                edges={edges}
                onBegin={onBeginEdit}
                onEnd={onEndEdit}
                onPatch={(sourcePort) => onLiveEdgePatch({ sourcePort })}
              />
              <PortSelect
                id="prop-target-port"
                label="Target port"
                field="targetPort"
                device={edgeTarget}
                edge={singleEdge}
                nodes={nodes}
                edges={edges}
                onBegin={onBeginEdit}
                onEnd={onEndEdit}
                onPatch={(targetPort) => onLiveEdgePatch({ targetPort })}
              />
            </div>
            <p className="field-hint">
              Port labels sit at both ends; the cable label sits in the middle. Drag any label on the canvas to move it.
            </p>
          </>
        )}

        {!empty && !singleNode && !singleEdge && (
          <div className="multi-summary">
            <p>
              {selectedNodes.length} {selectedNodes.length === 1 ? 'object' : 'objects'}
              {selectedEdges.length > 0
                ? ` and ${selectedEdges.length} ${selectedEdges.length === 1 ? 'cable' : 'cables'}`
                : ''}{' '}
              selected.
            </p>
            <p className="field-hint">Select one object to edit its details, or use the buttons below.</p>
          </div>
        )}
      </div>

      {!empty && (
        <div className="properties-footer">
          {singleNode && (
            <button type="button" className="btn btn-secondary btn-small" onClick={onDuplicate}>
              <CopyIcon size={16} />
              Duplicate
            </button>
          )}
          {!singleEdge && selectedNodes.length > 1 && (
            <button type="button" className="btn btn-secondary btn-small" onClick={onDuplicate}>
              <CopyIcon size={16} />
              Duplicate
            </button>
          )}
          <button type="button" className="btn btn-danger-ghost btn-small" onClick={onDelete}>
            <TrashIcon size={16} />
            {singleEdge
              ? 'Delete cable'
              : singleNode?.data.kind === 'area'
                ? 'Delete area'
                : singleNode?.data.kind === 'text'
                  ? 'Delete text'
                  : singleNode?.data.kind === 'icon'
                    ? 'Delete icon'
                    : singleNode
                      ? 'Delete device'
                      : 'Delete selected'}
          </button>
        </div>
      )}
    </aside>
  );
}
