import { useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Handle,
  NodeResizer,
  Position,
  type NodeProps,
  type NodeTypes,
  type OnResize,
  type OnResizeEnd,
} from '@xyflow/react';
import { DeviceGlyph } from './icons';
import { EditorInlineContext } from './editorContext';
import { svgDataUrl } from './svgIcon';
import {
  AREA_MAX_SIZE,
  AREA_MIN_SIZE,
  type AreaData,
  type DeviceData,
  type IconData,
  type NettopoNode,
  type TextData,
} from './types';

export function DeviceVisual({ data }: { data: DeviceData }) {
  return (
    <>
      <DeviceGlyph type={data.deviceType} size={48} className="device-glyph" />
      {data.name.trim() !== '' && <div className="device-name">{data.name}</div>}
      {data.ip.trim() !== '' && <div className="device-ip">{data.ip}</div>}
    </>
  );
}

export function textCss(data: Pick<TextData, 'align' | 'color' | 'bold'>): CSSProperties {
  return { textAlign: data.align, color: data.color, fontWeight: data.bold ? 700 : 500 };
}

export function TextVisual({ data, placeholder = false }: { data: TextData; placeholder?: boolean }) {
  if (data.text === '') {
    return placeholder ? <span className="text-empty">Text</span> : <span className="text-empty" aria-hidden="true">&nbsp;</span>;
  }
  return <>{data.text}</>;
}

export function areaCss(data: Pick<AreaData, 'lineStyle' | 'lineWidth'>): CSSProperties {
  return { borderStyle: data.lineStyle, borderWidth: data.lineWidth };
}

export function AreaVisual({ data }: { data: AreaData }) {
  return <div className="area-title">{data.title.trim() || 'Area'}</div>;
}

export function DeviceNode({ data, selected, isConnectable }: NodeProps<NettopoNode>) {
  if (data.kind !== 'device') return null;
  return (
    <div className={`device-node${selected ? ' is-selected' : ''}`} data-device-type={data.deviceType}>
      <DeviceVisual data={data} />
      <Handle type="source" id="top" position={Position.Top} className="device-handle" isConnectable={isConnectable} />
      <Handle type="source" id="right" position={Position.Right} className="device-handle" isConnectable={isConnectable} />
      <Handle type="source" id="bottom" position={Position.Bottom} className="device-handle" isConnectable={isConnectable} />
      <Handle type="source" id="left" position={Position.Left} className="device-handle" isConnectable={isConnectable} />
    </div>
  );
}

function estimateRows(text: string, width: number): number {
  const charsPerLine = Math.max(8, Math.floor((width - 16) / 9));
  return Math.max(
    1,
    text.split('\n').reduce((total, line) => total + Math.max(1, Math.ceil(line.length / charsPerLine)), 0),
  );
}

export function TextNode({ id, data }: NodeProps<NettopoNode>) {
  const api = useContext(EditorInlineContext);
  const [editing, setEditing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const originalRef = useRef('');
  const text = data.kind === 'text' ? data.text : '';
  const width = data.kind === 'text' ? data.width : 240;

  useEffect(() => {
    if (!editing) return;
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [editing]);

  if (data.kind !== 'text') return null;

  const css = textCss(data);
  const style = { width: data.width, ...css } as CSSProperties;

  if (editing) {
    return (
      <div className="text-node is-editing" style={style}>
        <textarea
          ref={textareaRef}
          className="text-node-editor nodrag nopan"
          aria-label="Edit text label"
          style={css}
          value={text}
          rows={estimateRows(text, width)}
          onChange={(e) => api?.setText(id, e.target.value)}
          onBlur={() => {
            api?.endFieldEdit();
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.blur();
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              api?.setText(id, originalRef.current);
              e.currentTarget.blur();
            }
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="text-node"
      style={style}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (!api) return;
        originalRef.current = text;
        api.selectNode(id);
        api.beginFieldEdit();
        setEditing(true);
      }}
    >
      <TextVisual data={data} placeholder />
    </div>
  );
}

export function AreaNode({ id, data, selected }: NodeProps<NettopoNode>) {
  const api = useContext(EditorInlineContext);
  const onResizeStart = useCallback(() => {
    api?.endFieldEdit();
    api?.beginFieldEdit();
  }, [api]);
  const onResize = useCallback<OnResize>(
    (_event, { width, height }) => api?.setAreaSize(id, width, height),
    [api, id],
  );
  const onResizeEnd = useCallback<OnResizeEnd>(
    (_event, { width, height }) => {
      api?.setAreaSize(id, width, height);
      api?.endFieldEdit();
    },
    [api, id],
  );
  if (data.kind !== 'area') return null;
  return (
    <>
      <NodeResizer
        isVisible={selected}
        minWidth={AREA_MIN_SIZE}
        minHeight={AREA_MIN_SIZE}
        maxWidth={AREA_MAX_SIZE}
        maxHeight={AREA_MAX_SIZE}
        onResizeStart={onResizeStart}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
      />
      <div className="area-node" style={{ width: data.width, height: data.height, ...areaCss(data) }}>
        <AreaVisual data={data} />
      </div>
    </>
  );
}

export function IconVisual({ data }: { data: IconData }) {
  const src = useMemo(() => svgDataUrl(data.svg), [data.svg]);
  return (
    <img
      className="icon-glyph"
      src={src}
      width={data.size}
      height={data.size}
      alt="Custom icon"
      draggable={false}
    />
  );
}

export function IconNode({ data, selected }: NodeProps<NettopoNode>) {
  if (data.kind !== 'icon') return null;
  return (
    <div className={`icon-node${selected ? ' is-selected' : ''}`} style={{ width: data.size, height: data.size }}>
      <IconVisual data={data} />
    </div>
  );
}

export const NODE_COMPONENTS = {
  device: DeviceNode,
  text: TextNode,
  area: AreaNode,
  icon: IconNode,
} as unknown as NodeTypes;
