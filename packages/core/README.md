# @mosaicoo/form-core

Headless form engine, pure TypeScript, zero dependencies. Models a form as a
serializable schema and runs it: values, touched/dirty state, conditional
visibility, validation, repeatable rows and submission — with no DOM and no
framework, so any rendering layer can project it.

```ts
import { createFormEngine, createLegacyImporter, importForm } from '@mosaicoo/form-core';

const { schema, warnings } = importForm(definition, [createLegacyImporter()]);
const engine = createFormEngine(schema, { initialData: { name: 'Ada' } });

engine.setValue('email', 'ada@lovelace.dev');
engine.isVisible('proCode');          // conditional visibility from data
engine.addRow('phones');              // repeatable rows (array containers)
const result = engine.submit();       // { ok, data, errors }
```

## What's inside

- **Schema v1** — `input` / `container` / `static` nodes; layout containers,
  nested data groups, array containers (row templates), column layout, tabs.
- **Engine** — dot-path data access, defaults, touched/dirty, conditional
  visibility chained through ancestors, per-field / per-container / full
  validation, `clearOnHide`, event subscription for renderers.
- **Validation** — declarative rules (required, length, pattern, bounds,
  email) plus a registry for host-defined custom validators; every message
  resolves through a replaceable `MessageResolver` (localization hook).
- **Dynamic options without scripts** — `optionsSource` declares where choice
  lists come from (`remote` URL or a host-registered named `provider`,
  with `refreshOn` reactivity). Stored code is never evaluated.
- **Importers/exporters** — pluggable `FormImporter` contract; ships with a
  `legacy` importer for the components-tree dialect and a matching exporter
  with idempotent round-trip.

Rendering layers: [`@mosaicoo/form-angular`](https://www.npmjs.com/package/@mosaicoo/form-angular).
