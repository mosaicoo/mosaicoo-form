/**
 * Every visible string of the designer, so hosts can localize the authoring
 * experience the same way they already localize the runtime. Override
 * partially — unset entries fall back to English.
 *
 * The palette itself is DATA: translate `DEFAULT_CATALOG` (or supply your own
 * groups) and pass it through the `[catalog]` input.
 */
export interface DesignerLabels {
  undo: string;
  redo: string;
  moveUp: string;
  moveDown: string;
  nest: string;
  unnest: string;
  duplicate: string;
  delete: string;
  saveBlock: string;
  viewport: string;
  workspace: string;
  panels: string;
  presets: string;
  resetLayout: string;
  moveLeft: string;
  moveRight: string;
  hidePanel: string;
  import: string;
  export: string;
  preview: string;
  design: string;
  cancel: string;
  close: string;
  importTitle: string;
  importPlaceholder: string;
  importError: string;
  exportTitle: string;
  canvasEmpty: string;
  selectField: string;
  testData: string;
  panelFields: string;
  panelStructure: string;
  panelProperties: string;
  noFields: string;
}

export const DESIGNER_LABELS_EN: DesignerLabels = {
  undo: 'Undo (Ctrl+Z)',
  redo: 'Redo (Ctrl+Y)',
  moveUp: 'Move up (Alt+↑)',
  moveDown: 'Move down (Alt+↓)',
  nest: 'Nest into the container above (Alt+→)',
  unnest: 'Move out of the container (Alt+←)',
  duplicate: 'Duplicate (Ctrl+D)',
  delete: 'Delete (Del)',
  saveBlock: 'Save as reusable block',
  viewport: 'Preview width',
  workspace: 'Workspace',
  panels: 'Panels',
  presets: 'Presets',
  resetLayout: 'Reset layout',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  hidePanel: 'Hide panel',
  import: 'Import',
  export: 'Export',
  preview: 'Preview',
  design: 'Design',
  cancel: 'Cancel',
  close: 'Close',
  importTitle: 'Import definition (native schema or supported formats)',
  importPlaceholder: '{"version":1,"fields":[…]} or a legacy definition',
  importError: 'Could not import: ',
  exportTitle: 'Schema JSON',
  canvasEmpty: 'Click a field in the palette — or drag it here — to start building.',
  selectField: 'Select a field to edit its properties.',
  testData: 'Test data',
  panelFields: 'Fields',
  panelStructure: 'Structure',
  panelProperties: 'Properties',
  noFields: 'no fields yet',
};
