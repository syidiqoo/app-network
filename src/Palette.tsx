import type { DragEvent } from 'react';
import { CableSwatch } from './CableEdge';
import { AreaIcon, DeviceGlyph, ImageIcon, TextIcon } from './icons';
import {
  CABLE_META,
  CABLE_TYPES,
  DEVICE_META,
  DEVICE_TYPES,
  type CableType,
  type DeviceType,
} from './types';

export type PaletteDragPayload =
  | { kind: 'device'; deviceType: DeviceType }
  | { kind: 'text' }
  | { kind: 'area' };

type PaletteProps = {
  activeCable: CableType;
  onActiveCableChange: (type: CableType) => void;
  onAddDevice: (type: DeviceType) => void;
  onAddText: () => void;
  onAddArea: () => void;
  onAddIcon: () => void;
  onItemDragStart: (event: DragEvent<HTMLElement>, payload: PaletteDragPayload) => void;
  className?: string;
};

export function Palette({
  activeCable,
  onActiveCableChange,
  onAddDevice,
  onAddText,
  onAddArea,
  onAddIcon,
  onItemDragStart,
  className = '',
}: PaletteProps) {
  return (
    <aside className={`palette${className ? ` ${className}` : ''}`} aria-label="Diagram tools">
      <section className="palette-section" aria-labelledby="palette-devices">
        <h2 id="palette-devices" className="palette-title">
          Devices
        </h2>
        <div className="palette-device-grid">
          {DEVICE_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              className="palette-device"
              draggable
              title="Drag to the canvas or click to add"
              aria-label={`Add ${DEVICE_META[type].label} to canvas`}
              onDragStart={(event) => onItemDragStart(event, { kind: 'device', deviceType: type })}
              onClick={() => onAddDevice(type)}
            >
              <DeviceGlyph type={type} size={26} />
              <span>{DEVICE_META[type].label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="palette-section" aria-labelledby="palette-cables">
        <h2 id="palette-cables" className="palette-title">
          Cables
        </h2>
        <div className="cable-options" role="radiogroup" aria-label="Cable type">
          {CABLE_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={activeCable === type}
              aria-label={`${CABLE_META[type].label} cable`}
              className={`cable-option${activeCable === type ? ' is-active' : ''}`}
              onClick={() => onActiveCableChange(type)}
            >
              <CableSwatch type={type} width={38} />
              <span>{CABLE_META[type].label}</span>
            </button>
          ))}
        </div>
        <p className="palette-hint">Pick a cable, then drag from a device&apos;s edge dot to another device.</p>
      </section>

      <section className="palette-section" aria-labelledby="palette-labels">
        <h2 id="palette-labels" className="palette-title">
          Labels, areas &amp; icons
        </h2>
        <div className="palette-add-grid">
          <button
            type="button"
            className="palette-add"
            draggable
            title="Drag to the canvas or click to add"
            aria-label="Add text label"
            onDragStart={(event) => onItemDragStart(event, { kind: 'text' })}
            onClick={onAddText}
          >
            <TextIcon size={18} />
            <span>Text</span>
          </button>
          <button
            type="button"
            className="palette-add"
            draggable
            title="Drag to the canvas or click to add"
            aria-label="Add area box"
            onDragStart={(event) => onItemDragStart(event, { kind: 'area' })}
            onClick={onAddArea}
          >
            <AreaIcon size={18} />
            <span>Area</span>
          </button>
          <button
            type="button"
            className="palette-add"
            title="Add an SVG icon from a file"
            aria-label="Add SVG icon"
            onClick={onAddIcon}
          >
            <ImageIcon size={18} />
            <span>Icon</span>
          </button>
        </div>
      </section>
    </aside>
  );
}
