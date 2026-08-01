/**
 * Designer workspace layout.
 *
 * Panels are dockable like in professional tools: each one can sit on the
 * left, on the right, or be hidden — the canvas always keeps the center. The
 * arrangement is a plain serializable object so hosts can persist it per user
 * (the designer also remembers it locally by default).
 */

export type DockSide = 'left' | 'right' | 'hidden';

/** Panels that can be docked around the canvas. */
export type PanelId = 'palette' | 'structure' | 'properties';

export interface WorkspaceLayout {
  palette: DockSide;
  structure: DockSide;
  properties: DockSide;
  /** Width of each dock rail, in pixels. */
  leftWidth: number;
  rightWidth: number;
}

export const DEFAULT_LAYOUT: WorkspaceLayout = {
  palette: 'left',
  structure: 'left',
  properties: 'right',
  leftWidth: 240,
  rightWidth: 280,
};

export interface WorkspacePreset {
  id: string;
  label: string;
  layout: WorkspaceLayout;
}

/** Ready-made arrangements offered in the workspace menu. */
export const WORKSPACE_PRESETS: WorkspacePreset[] = [
  { id: 'default', label: 'Default (fields left, properties right)', layout: DEFAULT_LAYOUT },
  {
    id: 'authoring',
    label: 'Authoring (everything left)',
    layout: { ...DEFAULT_LAYOUT, properties: 'left', leftWidth: 300 },
  },
  {
    id: 'inspect',
    label: 'Inspect (structure + properties right)',
    layout: { ...DEFAULT_LAYOUT, structure: 'right', properties: 'right', rightWidth: 320 },
  },
  {
    id: 'canvas',
    label: 'Canvas only (panels hidden)',
    layout: { ...DEFAULT_LAYOUT, palette: 'hidden', structure: 'hidden', properties: 'hidden' },
  },
];

export const PANEL_LABELS: Record<PanelId, string> = {
  palette: 'Fields',
  structure: 'Structure',
  properties: 'Properties',
};

const STORAGE_KEY = 'mform-designer-layout';

export function loadLayout(storage: Storage | null): WorkspaceLayout {
  if (!storage) return DEFAULT_LAYOUT;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<WorkspaceLayout>;
    return { ...DEFAULT_LAYOUT, ...parsed };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function saveLayout(storage: Storage | null, layout: WorkspaceLayout): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    /* storage unavailable (private mode, SSR) — layout stays in memory */
  }
}
