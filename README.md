# Mosaicoo Form

[![CI](https://github.com/mosaicoo/mosaicoo-form/actions/workflows/ci.yml/badge.svg)](https://github.com/mosaicoo/mosaicoo-form/actions/workflows/ci.yml)
[![npm: form-core](https://img.shields.io/npm/v/@mosaicoo/form-core?label=%40mosaicoo%2Fform-core)](https://www.npmjs.com/package/@mosaicoo/form-core)
[![npm: form-angular](https://img.shields.io/npm/v/@mosaicoo/form-angular?label=%40mosaicoo%2Fform-angular)](https://www.npmjs.com/package/@mosaicoo/form-angular)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Framework-agnostic form engine: **build, validate and render dynamic forms at runtime**.

Mosaicoo Form separates the *form model* from the *rendering layer*. The core is pure
TypeScript with zero runtime dependencies: schema, state, expressions, conditional
logic and validation all live there. The Angular package projects that state into
accessible UI components themed by CSS custom properties, and adds a visual designer
and a Material Design 3 adapter as optional entry points.

## Packages

| Package | Description |
|---|---|
| [`@mosaicoo/form-core`](./packages/core/README.md) | Headless engine: schema model, form state, validation, expressions, conditional visibility, importers/exporters |
| [`@mosaicoo/form-angular`](./packages/angular/README.md) | Angular renderer (`<mform-renderer>`) themed by `--mform-*` tokens, plus two optional entry points: `/designer` (visual authoring) and `/material` (Material Design 3 fields) |

Both packages share the same version number and are released together.

## Features

- **Headless core**: value tracking, validation, visibility and calculations are
  testable without a DOM and reusable by any rendering layer.
- **Versioned schema with importers**: forms are described by a versioned JSON schema
  (`migrateSchema()` upgrades older documents). Definitions in other formats are
  converted through pluggable importers; a `legacy` importer and exporter for the
  components-tree dialect ship with the core.
- **No code in definitions**: stored definitions never carry executable code. Dynamic
  behavior comes from a safe expression language (parsed, never `eval`ed) and from
  named providers registered by the host application.
- **Graceful degradation**: unknown field types never break a render; they degrade to
  a placeholder and surface a structured warning.
- **Themable by tokens or by your own components**: every style reads a `--mform-*`
  CSS custom property. A host can override the tokens, use the Material adapter, or
  register its own design-system components for any field type.
- **Accessible by default**: labelled controls, keyboard navigation, announced error
  messages and focus management on submit.

## Installation

```bash
npm install @mosaicoo/form-core @mosaicoo/form-angular
```

`@mosaicoo/form-core` alone is enough for headless use (Node.js or any framework).
The Material adapter additionally requires `@angular/material`.

## Quick start

```ts
import { Component } from '@angular/core';
import { FormRendererComponent } from '@mosaicoo/form-angular';
import type { FormSchema, SubmitResult } from '@mosaicoo/form-core';

const schema: FormSchema = {
  version: 1,
  fields: [
    { kind: 'input', key: 'name', type: 'text', label: 'Name', dataType: 'string',
      validators: [{ type: 'required' }] },
    { kind: 'input', key: 'email', type: 'email', label: 'Email', dataType: 'string' },
    { kind: 'static', key: 'send', type: 'button', label: 'Send', props: { action: 'submit' } },
  ],
};

@Component({
  selector: 'app-contact',
  imports: [FormRendererComponent],
  template: `<mform-renderer [schema]="schema" (submitted)="onSubmit($event)" />`,
})
export class ContactComponent {
  readonly schema = schema;

  onSubmit(result: SubmitResult): void {
    if (result.ok) console.log(result.data);
  }
}
```

See the package READMEs for the full API: [core](./packages/core/README.md) and
[Angular](./packages/angular/README.md).

## Requirements and compatibility

| Release line | Angular | Node.js | Branch | npm dist-tag |
|---|---|---|---|---|
| `0.10.x` | 22 | `^22.22.3`, `^24.15.0` or `>=26` | `master` | `latest` |
| `0.9.x` | 21 | any version supported by Angular 21 | `release/0.9.x` | `angular-21` |

```bash
# Angular 22 applications
npm install @mosaicoo/form-core @mosaicoo/form-angular

# Angular 21 applications
npm install @mosaicoo/form-core@angular-21 @mosaicoo/form-angular@angular-21
```

An application must run the same or a newer Angular major than the one the library
was built with, so the `0.9.x` line stays available for Angular 21 applications.
Because `^0.9.x` ranges never resolve to `0.10.0`, those applications do not receive
the Angular 22 line by accident. See [docs/releasing.md](./docs/releasing.md) for the
versioning policy.

## Repository layout

```
packages/
  core/          @mosaicoo/form-core
  angular/       @mosaicoo/form-angular
    designer/      secondary entry point: @mosaicoo/form-angular/designer
    material/      secondary entry point: @mosaicoo/form-angular/material
apps/
  playground/    interactive examples, renderer and designer (port 4400)
  crm/           example application built only on the public API (port 4401)
scripts/
  health-gate.mjs  packs the real tarballs and validates them before a release
docs/
  releasing.md   versioning policy and release procedure
```

## Local development

```bash
npm ci
npm run build        # core (tsc), then the Angular package and its entry points
npm test             # core (Vitest) and Angular unit tests
npm run lint         # ESLint for TypeScript, templates and scripts
npm run playground   # http://localhost:4400
npm run crm          # http://localhost:4401
npm run health-gate  # packs both tarballs and validates them
```

The example applications compile the package sources directly through TypeScript
path mappings, so library changes show up in them without a rebuild.
[CONTRIBUTING.md](./CONTRIBUTING.md) describes the full workflow.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a
pull request, and follow the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Security

Do not report vulnerabilities in public issues. Follow [SECURITY.md](./SECURITY.md).

## Status

Both packages are published on npm and maintained. The project follows
[Semantic Versioning](https://semver.org/); while the major version is `0`, a minor
release may contain breaking changes, which are listed in the
[changelog](./CHANGELOG.md).

## License

[MIT](./LICENSE). Copyright (c) 2026 Mosaicoo.
