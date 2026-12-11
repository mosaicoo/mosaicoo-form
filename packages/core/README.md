# @mosaicoo/form-core

Headless form engine, pure TypeScript, zero dependencies. Models a form as a
serializable schema and runs it: values, touched/dirty state, conditional
visibility, validation, repeatable rows and submission — with no DOM and no
framework, so any rendering layer can project it.

## Installation

```bash
npm install @mosaicoo/form-core
```

Ships as ES modules with TypeScript declarations and has no runtime
dependencies. It runs in browsers and in Node.js.

## Usage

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
  nested data groups, array containers (row templates), column layout, tabs,
  accordion. `validateSchema()` reports structural diagnostics and
  `migrateSchema()` upgrades documents to `CURRENT_SCHEMA_VERSION`.
- **Engine** — dot-path data access with an index for O(1) lookups, defaults,
  touched/dirty, conditional visibility chained through ancestors, per-field /
  per-container / full validation (sync and async), `clearOnHide`, snapshot and
  restore, event subscription for renderers.
- **Validation** — declarative rules (required, length, pattern, bounds,
  email) plus a registry for host-defined custom validators, which may return
  a Promise (pending state included); every message resolves through a
  replaceable `MessageResolver` (localization hook). Length rules also apply
  to arrays, so file, tag and multi-select counts become real constraints.
- **Safe expressions** — `calculate` and expression-based conditions run on a
  parsed AST with a whitelisted function set (`sum(items.*.qty)` and friends),
  row-scoped inside array containers. Nothing is ever `eval`ed, and prototype
  access is blocked. `checkExpression()` feeds authoring diagnostics.
- **Dynamic options without scripts** — `optionsSource` declares where choice
  lists come from (`remote` URL or a host-registered named `provider`,
  with `refreshOn` reactivity and a `query` for autocomplete). Stored code is
  never evaluated.
- **Formatting** — input masks (`0`/`A`/`S`, raw or masked storage) and
  locale-aware number/currency formatting (`formatNumber`/`parseNumber`).
- **Immutable editing** — `insertNode`/`removeNode`/`moveNode`/`duplicateNode`/
  `updateNode` and `generateKey` return new schemas (column-aware), which is
  what makes undo/redo in an authoring tool cheap.
- **Importers/exporters** — pluggable `FormImporter` contract; ships with a
  `legacy` importer for the components-tree dialect and a matching exporter
  with idempotent round-trip. Native-only features and host listing hints
  survive the round-trip untouched.

## Entry points

| Import | Contents |
|---|---|
| `@mosaicoo/form-core` | Everything listed above |
| `@mosaicoo/form-core/interop` | Importer and exporter contracts and the `legacy` dialect only |

Rendering layers: [`@mosaicoo/form-angular`](https://www.npmjs.com/package/@mosaicoo/form-angular).
Project repository, changelog and contribution guide:
[github.com/mosaicoo/mosaicoo-form](https://github.com/mosaicoo/mosaicoo-form).

## License

[MIT](./LICENSE) — Copyright (c) 2026 Mosaicoo.
