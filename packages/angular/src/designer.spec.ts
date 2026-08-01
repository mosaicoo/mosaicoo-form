import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContainerField, FormSchema, InputField } from '@mosaicoo/form-core';
import { FormDesignerComponent } from '../designer/src/designer.component.js';
import { DEFAULT_CATALOG } from '../designer/src/field-catalog.js';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
}

/** jsdom has no DragEvent; the component only needs a cancelable event. */
function dragEvent(): DragEvent {
  return new Event('drag', { bubbles: true, cancelable: true }) as DragEvent;
}

function entry(type: string) {
  const found = DEFAULT_CATALOG.flatMap((g) => g.entries).find((e) => e.type === type);
  if (!found) throw new Error(`catalog entry ${type} missing`);
  return found;
}

describe('FormDesignerComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

  async function create(schema?: FormSchema): Promise<ComponentFixture<FormDesignerComponent>> {
    const fixture = TestBed.createComponent(FormDesignerComponent);
    if (schema) fixture.componentRef.setInput('schema', schema);
    fixture.detectChanges();
    await settle(fixture);
    return fixture;
  }

  it('adds palette fields, selects them and emits schemaChanged', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    const emitted = vi.fn();
    designer.schemaChanged.subscribe(emitted);

    designer.add(entry('text'));
    designer.add(entry('select'));
    await settle(fixture);

    expect(designer.draft().fields.map((f) => f.type)).toEqual(['text', 'select']);
    expect((designer.draft().fields[1] as InputField).options).toHaveLength(2);
    expect(emitted).toHaveBeenCalledTimes(2);
    // selection followed the inserts; canvas shows both frames
    expect(fixture.nativeElement.querySelectorAll('.dz-node').length).toBe(2);
  });

  it('nests new fields inside a selected container', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('panel'));
    designer.select([0]);
    designer.add(entry('text'));
    await settle(fixture);

    const panel = designer.draft().fields[0] as ContainerField;
    expect(panel.children).toHaveLength(1);
    expect(panel.children[0]!.type).toBe('text');
  });

  it('supports undo/redo with immutable history', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('text'));
    designer.add(entry('number'));
    expect(designer.draft().fields).toHaveLength(2);

    designer.undo();
    expect(designer.draft().fields).toHaveLength(1);
    designer.undo();
    expect(designer.draft().fields).toHaveLength(0);
    designer.redo();
    expect(designer.draft().fields).toHaveLength(1);
    expect(designer.draft().fields[0]!.type).toBe('text');
  });

  it('applies inspector patches and surfaces schema diagnostics', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('text'));
    designer.select([0]);
    designer.applyPatch({ patch: { label: 'Nome', validators: [{ type: 'required' }] } });
    await settle(fixture);

    expect(designer.draft().fields[0]).toMatchObject({ label: 'Nome' });
    expect(designer.diagnostics()).toEqual([]);

    // a broken patch (duplicate key) must surface as a diagnostic
    designer.add(entry('text'));
    designer.select([1]);
    designer.applyPatch({ patch: { key: designer.draft().fields[0]!.key } });
    await settle(fixture);
    expect(designer.diagnostics().map((d) => d.code)).toContain('duplicate-key');
  });

  it('docks panels, applies presets and persists the workspace layout', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    expect(designer.dockedPanels('left')).toEqual(['palette', 'structure']);
    expect(designer.dockedPanels('right')).toEqual(['properties']);

    designer.dock('palette', 'right');
    await settle(fixture);
    expect(designer.dockedPanels('left')).toEqual(['structure']);
    expect(designer.dockedPanels('right')).toEqual(['palette', 'properties']);

    designer.applyPreset('canvas');
    await settle(fixture);
    expect(designer.dockedPanels('left')).toEqual([]);
    expect(designer.dockedPanels('right')).toEqual([]);
    expect(designer.bodyColumns()).toBe('1fr');

    designer.resetLayout();
    expect(designer.dockedPanels('left')).toEqual(['palette', 'structure']);
    expect(localStorage.getItem('mform-designer-layout')).toContain('"palette":"left"');
  });

  it('collapses palette groups, keeping only the first open', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    const groups = designer.catalog().map((g) => g.label);
    expect(designer.isGroupOpen(groups[0]!)).toBe(true);
    expect(designer.isGroupOpen(groups[1]!)).toBe(false);

    designer.toggleGroup(groups[1]!);
    await settle(fixture);
    expect(designer.isGroupOpen(groups[1]!)).toBe(true);
    // the rendered palette only lists entries of open groups
    const rendered = fixture.nativeElement.querySelectorAll('.dz-palette-item').length;
    expect(rendered).toBe(
      designer.catalog()[0]!.entries.length + designer.catalog()[1]!.entries.length,
    );
  });

  it('edits props of custom field types through the inspector patch', async () => {
    const custom: FormSchema = {
      version: 1,
      fields: [{
        kind: 'input', key: 'quadro', type: 'kanban', dataType: 'object',
        props: { columns: ['A', 'B'] },
      }],
    };
    const fixture = await create(custom);
    const designer = fixture.componentInstance;
    designer.select([0]);
    designer.applyPatch({ patch: { props: { columns: ['Ideias', 'Feito', 'Arquivado'] } } });
    await settle(fixture);
    expect((designer.draft().fields[0] as InputField).props).toEqual({
      columns: ['Ideias', 'Feito', 'Arquivado'],
    });
    expect(designer.diagnostics()).toEqual([]);
  });

  it('reorders nodes by drag and drop, adjusting for the removal', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('text'));
    designer.add(entry('number'));
    designer.add(entry('checkbox'));
    expect(designer.draft().fields.map((f) => f.type)).toEqual(['text', 'number', 'checkbox']);

    // drag the first node to the end
    designer.startNodeDrag([0], dragEvent());
    designer.drop({ path: [3] }, dragEvent());
    await settle(fixture);
    expect(designer.draft().fields.map((f) => f.type)).toEqual(['number', 'checkbox', 'text']);
  });

  it('drops a palette entry at the hovered position', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('text'));
    designer.add(entry('checkbox'));

    designer.startEntryDrag(entry('number'), dragEvent());
    designer.drop({ path: [1] }, dragEvent());
    await settle(fixture);
    expect(designer.draft().fields.map((f) => f.type)).toEqual(['text', 'number', 'checkbox']);
  });

  it('never drops a node inside itself', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('panel'));
    designer.select([0]);
    designer.add(entry('text'));
    const before = JSON.stringify(designer.draft());

    designer.startNodeDrag([0], dragEvent());
    designer.drop({ path: [0, 0] }, dragEvent());
    await settle(fixture);
    expect(JSON.stringify(designer.draft())).toBe(before);
  });

  it('drops a field INSIDE a container', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('panel'));
    designer.select(null);

    designer.startEntryDrag(entry('text'), dragEvent());
    designer.drop({ path: [0, 0] }, dragEvent());
    await settle(fixture);

    const panel = designer.draft().fields[0] as ContainerField;
    expect(panel.children.map((c) => c.type)).toEqual(['text']);
  });

  it('drops into a column and keeps the columns map valid', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('columns'));
    designer.select(null);

    // land in the SECOND column
    designer.startEntryDrag(entry('text'), dragEvent());
    designer.drop({ path: [0, 0], column: 1 }, dragEvent());
    await settle(fixture);

    const columns = designer.draft().fields[0] as ContainerField;
    expect(columns.children).toHaveLength(1);
    expect(columns.columns).toEqual([
      { width: 6, children: [] },
      { width: 6, children: [0] },
    ]);
    expect(designer.diagnostics()).toEqual([]);

    // and a second field in the FIRST column keeps every index consistent
    designer.startEntryDrag(entry('number'), dragEvent());
    designer.drop({ path: [0, 0], column: 0 }, dragEvent());
    await settle(fixture);
    const updated = designer.draft().fields[0] as ContainerField;
    expect(updated.children.map((c) => c.type)).toEqual(['number', 'text']);
    expect(updated.columns).toEqual([
      { width: 6, children: [0] },
      { width: 6, children: [1] },
    ]);
    expect(designer.diagnostics()).toEqual([]);
  });

  it('nests and unnests the selection by keyboard', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('panel'));
    designer.select(null);
    designer.add(entry('text'));
    expect(designer.draft().fields.map((f) => f.type)).toEqual(['panel', 'text']);

    // the text sits right after a container: it can be nested into it
    designer.select([1]);
    expect(designer.canNest()).toBe(true);
    designer.nestSelected();
    await settle(fixture);
    let panel = designer.draft().fields[0] as ContainerField;
    expect(designer.draft().fields).toHaveLength(1);
    expect(panel.children.map((c) => c.type)).toEqual(['text']);
    expect(designer.selected()).toEqual([0, 0]);

    // and back out, landing right after its former container
    expect(designer.canUnnest()).toBe(true);
    designer.unnestSelected();
    await settle(fixture);
    panel = designer.draft().fields[0] as ContainerField;
    expect(panel.children).toHaveLength(0);
    expect(designer.draft().fields.map((f) => f.type)).toEqual(['panel', 'text']);
    expect(designer.canUnnest()).toBe(false); // already at root level
  });

  it('offers preview viewports that constrain the frame width', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    expect(designer.viewportWidth()).toBeNull(); // desktop = unconstrained

    designer.viewport.set('tablet');
    expect(designer.viewportWidth()).toBe(768);
    designer.viewport.set('mobile');
    expect(designer.viewportWidth()).toBe(375);

    designer.preview.set(true);
    await settle(fixture);
    const frame = fixture.nativeElement.querySelector('.dz-preview-frame') as HTMLElement;
    expect(frame.style.maxWidth).toBe('375px');
    expect(frame.classList).toContain('is-constrained');
  });

  it('translates its own texts through labels', async () => {
    const fixture = TestBed.createComponent(FormDesignerComponent);
    fixture.componentRef.setInput('labels', {
      preview: 'Pré-visualizar',
      workspace: 'Área de trabalho',
      canvasEmpty: 'Arraste um campo para começar.',
    });
    fixture.detectChanges();
    await settle(fixture);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Pré-visualizar');
    expect(text).toContain('Área de trabalho');
    expect(text).toContain('Arraste um campo para começar.');
    // untouched entries keep the English default
    expect(text).toContain('Import');
  });

  it('resizes a dock and persists the width', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    const start = designer.layout().leftWidth;

    designer.startResize('left', { clientX: 100, preventDefault: () => {}, target: {} } as unknown as PointerEvent);
    designer.onResizeMove({ clientX: 160 } as PointerEvent);
    expect(designer.layout().leftWidth).toBe(start + 60);

    // clamped to the allowed range
    designer.onResizeMove({ clientX: 2000 } as PointerEvent);
    expect(designer.layout().leftWidth).toBe(520);

    designer.endResize();
    expect(localStorage.getItem('mform-designer-layout')).toContain('"leftWidth":520');
  });

  it('saves a subtree as a reusable block and re-inserts it with fresh keys', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('panel'));
    designer.select([0]);
    designer.add(entry('text'));
    designer.select([0]);

    designer.saveAsBlock();
    await settle(fixture);
    const blockGroup = designer.catalog().find((g) => g.label === 'Blocks');
    expect(blockGroup?.entries).toHaveLength(1);

    designer.select(null);
    designer.add(blockGroup!.entries[0]!);
    await settle(fixture);
    const keys = designer.draft().fields.map((f) => f.key);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2); // keys regenerated, no collision
    expect(designer.diagnostics().filter((d) => d.code === 'duplicate-key')).toEqual([]);
  });

  it('imports a legacy definition and re-exports the edited schema', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.doImport(JSON.stringify({
      components: [
        { type: 'textfield', key: 'name', label: 'Nome', input: true },
      ],
    }));
    await settle(fixture);

    expect(designer.draft().fields[0]).toMatchObject({ kind: 'input', type: 'text', key: 'name' });
    expect(JSON.parse(designer.exportedJson())).toMatchObject({ version: 1 });
  });
});
