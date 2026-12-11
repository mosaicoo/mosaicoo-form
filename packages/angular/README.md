# @mosaicoo/form-angular

Angular renderer for [Mosaicoo Form](https://www.npmjs.com/package/@mosaicoo/form-core):
renders dynamic forms at runtime from a schema (or any definition an importer
understands), with validation, conditional visibility, repeatable rows, tabs
and wizard mode — accessible by default and themable by CSS tokens.

## Installation

```bash
npm install @mosaicoo/form-core @mosaicoo/form-angular
```

| Peer dependency | Version | Required for |
|---|---|---|
| `@angular/core`, `@angular/common` | `^22.0.0` | Always |
| `@angular/forms` | `^22.0.0` | Optional |
| `@angular/material` | `^22.0.0` | Optional, only for the `/material` entry point |

Angular 21 applications use the `0.9.x` line:
`npm install @mosaicoo/form-core@angular-21 @mosaicoo/form-angular@angular-21`.

## Usage

```ts
import { FormRendererComponent } from '@mosaicoo/form-angular';

@Component({
  imports: [FormRendererComponent],
  template: `
    <mform-renderer
      [source]="definition"
      [optionsProviders]="providers"
      [messages]="ptBr"
      (submitted)="onSubmitted($event)"
    />
  `,
})
export class MyPage {}
```

## Highlights

- **Standalone, signals, zoneless-ready** — Angular 22+, OnPush throughout.
  Angular 21 applications use the `0.9.x` line (see *Installation*).
- **Accessible by default** — linked labels, `aria-required/invalid/
  describedby`, `role=alert` errors, focus moves to the first invalid field
  on submit.
- **Wizard mode** — schemas with `display: 'wizard'` render top-level
  containers as steps; *Next* is blocked by per-step validation and submit
  jumps to the step owning the first error.
- **Dynamic options without scripts** — `[optionsProviders]` maps named
  providers to host functions (authenticated APIs, caching, per-account catalogs);
  `refreshOn` re-resolves when observed data changes.
- **Own look, host's brand** — every style reads a `--mform-*` CSS custom
  property with a built-in fallback. Define the tokens on any ancestor and
  the form adopts your design system; override `[labels]` and `[messages]`
  to localize. Layout reacts to the FORM's width (CSS container queries), so
  the same schema fits a page or a narrow drawer.
- **Live values** — calculated fields, masked inputs and locale-aware
  currency come from the engine, including inside repeatable rows.
- **Modes and submission** — `[mode]` renders `edit`, `readonly` or
  `disabled`; `[submitHandler]` receives a valid submission and its rejection
  becomes the form's error state, leaving persistence entirely to the host.

## Designer

Visual authoring ships as a **separate entry point** — apps that only render
never load it:

```ts
import { FormDesignerComponent } from '@mosaicoo/form-angular/designer';
```

```html
<mform-designer [source]="definition" (schemaChanged)="save($event)" />
```

Palette, canvas with selection, structure tree, property inspector,
undo/redo (Ctrl+Z/Y), duplicate/delete/move, live schema diagnostics,
import/export and a Preview mode with test data. The host owns persistence:
`schemaChanged` hands you the versioned schema document.

**Custom types in the palette** — register the component in the runtime and
contribute a palette entry; the Inspector edits its settings through the
`props` JSON editor, so a board, a map or a chart becomes a first-class field:

```html
<mform-designer [extraCatalog]="[{
  label: 'My components',
  entries: [{ type: 'board', label: 'Board', icon: '▤', create: (schema) => ({
    kind: 'input', key: generateKey(schema, 'board'), type: 'board',
    dataType: 'object', props: { columns: ['To do', 'Doing', 'Done'] },
  }) }],
}]" />
```

**Workspace** — panels (Fields, Structure, Properties) dock left or right or
hide, with presets and per-user persistence.

**Drag and drop** — drag palette entries onto the canvas, INTO containers and
into individual columns; reorder nodes by dragging. Drop zones highlight the
landing position and the columns map stays consistent automatically.

**Localizable** — every designer string comes from `[labels]` (partial
overrides fall back to English); translate the palette by passing your own
`[catalog]` (start from `DEFAULT_CATALOG`).

**Resizable docks** — drag the splitter between a panel rail and the canvas;
widths persist with the layout.

**Keyboard** — Ctrl+Z/Y undo/redo, Ctrl+D duplicate, Del delete, Alt+↑/↓ move,
**Alt+→ nest into the container above**, **Alt+← move out of it**, Esc clears
the selection.

**Responsive preview** — preview at desktop, tablet or mobile width. Layout
reacts to the FORM's own width (CSS container queries), so a form inside a
narrow drawer stacks its columns even on a wide screen.

**Reusable blocks** — save any subtree as a named block and drop it into other
forms (keys are regenerated). Blocks persist locally by default; bind
`[blocks]` / `(blocksChanged)` to store them wherever your platform keeps
shared assets.

The canvas renders leaves with the RUNTIME components and the runtime theme,
so what you design is exactly what your users get.

## Material Design 3 adapter

Optional entry point (requires `@angular/material`, an optional peer):

```ts
import { provideMaterialForms } from '@mosaicoo/form-angular/material';

bootstrapApplication(App, { providers: [provideMaterialForms()] });
```

Swaps text/number/select/checkbox/radio (and friends) for Material
components styled by YOUR M3 theme; unmapped types keep the accessible
built-in renderers. Individual types can still be overridden by later
`provideMosaicooForm({components})` calls.

`provideMaterialForms()` returns `EnvironmentProviders`, so it belongs in the
application (or route) providers. To scope the choice to a single component —
or to pick a field set at runtime — provide the multi-token directly:

```ts
providers: [
  { provide: MFORM_FIELD_COMPONENTS, useValue: MATERIAL_FIELD_COMPONENTS, multi: true },
]
```

Both `MATERIAL_FIELD_COMPONENTS` and the token are exported, which is also how
a host plugs in the components of its **own** design system for every mapped
type — the surest way to make embedded forms indistinguishable from the rest
of the application.

## Extending

```ts
// Register custom field components and your HTTP transport once:
bootstrapApplication(App, {
  providers: [
    provideMosaicooForm({
      components: { signature: SignatureFieldComponent }, // new or overridden types
      remoteFetcher: (url) => api.get(url),               // auth/caching stay yours
    }),
  ],
});
```

A registered component receives `field`, `engine`, `path` and `tick` as signal
inputs (plus an optional `mode`) and talks to the form exclusively through the
engine (`engine.getValue/setValue/markTouched`) — validation, conditional
visibility and events keep working with no extra wiring. Inputs are matched by
reflection, so a component that declares only part of the contract still works.

File uploads follow the same idea: register `uploadFiles` and the transport,
progress and storage stay on your side.

## Theming example

```css
:root {
  --mform-primary: #0f766e;
  --mform-radius: 2px;
  --mform-font: Georgia, serif;
}
```

## Entry points

| Import | Contents |
|---|---|
| `@mosaicoo/form-angular` | Runtime renderer, field registry and providers |
| `@mosaicoo/form-angular/designer` | Visual designer (loaded only by applications that author forms) |
| `@mosaicoo/form-angular/material` | Material Design 3 field components |

Project repository, changelog and contribution guide:
[github.com/mosaicoo/mosaicoo-form](https://github.com/mosaicoo/mosaicoo-form).

## License

[MIT](./LICENSE) — Copyright (c) 2026 Mosaicoo.
