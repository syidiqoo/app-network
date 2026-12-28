import { createContext } from 'react';
import type { XYPosition } from '@xyflow/react';
import type { CableLabelKey, CornerStyle } from './types';

export type EditorInlineApi = {
  beginFieldEdit: () => void;
  endFieldEdit: () => void;
  setText: (id: string, text: string) => void;
  setAreaSize: (id: string, width: number, height: number) => void;
  selectNode: (id: string) => void;
  canStartCable: (nodeId: string) => boolean;
  setCableWaypoints: (id: string, waypoints: XYPosition[]) => void;
  snapCablePoint: (point: XYPosition) => XYPosition;
  setCableCorners: (id: string, corners: CornerStyle) => void;
  clearCableWaypoints: (id: string) => void;
  turnCable: (id: string) => void;
  setCableLabelOffset: (id: string, key: CableLabelKey, offset: XYPosition) => void;
};

export const EditorInlineContext = createContext<EditorInlineApi | null>(null);
