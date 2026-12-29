import type { GetSchemes, NodeEditor } from 'rete';
import type { MaterialViewportUpdate } from '../gpu/material-viewport';
import type { PreviewClickPayload } from './controls/preview';
import type { Modules } from './modules';
import type { ConnProps, Node } from './types';

export type Schemes = GetSchemes<Node, ConnProps>;

export type DiContainer = {
  updateControl: (id: string) => void;
  updateNode: (id: string) => void;
  updatePreview: (texture: PreviewClickPayload) => void;
  /** Debounced invalidation from node controls (warm if node id given). */
  process: (dirtyNodeId?: string) => void;
  /** Immediate pass after the graph document is loaded and laid out. */
  commitPipeline: () => Promise<void>;
  /** Atomic graph replace (import / clear) without intermediate passes. */
  editGraph: <T>(fn: () => Promise<T>) => Promise<T>;
  updateMaterial: (update: MaterialViewportUpdate) => void;
  log: (message: string, type: 'info' | 'error') => void;
  editor: NodeEditor<Schemes>;
  modules: Modules;
};
