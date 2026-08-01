/*
 * Designer entry point (`@mosaicoo/form-angular/designer`).
 *
 * Authoring lives behind this secondary entry so applications that only
 * RENDER forms never load designer code — required for federated hosts and
 * lazy loading.
 */
export { FormDesignerComponent } from './designer.component.js';
export { DesignerNodeComponent } from './designer-node.component.js';
export { InspectorComponent, type InspectorPatch } from './inspector.component.js';
export { DEFAULT_CATALOG, type CatalogEntry, type CatalogGroup } from './field-catalog.js';
export type { FormBlock } from './blocks.js';
export { DESIGNER_LABELS_EN, type DesignerLabels } from './designer-labels.js';
export { dropId, type DropTarget } from './drag-drop.js';
export {
  DEFAULT_LAYOUT,
  PANEL_LABELS,
  WORKSPACE_PRESETS,
  type DockSide,
  type PanelId,
  type WorkspaceLayout,
  type WorkspacePreset,
} from './workspace.js';
