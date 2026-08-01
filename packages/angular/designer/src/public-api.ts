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
