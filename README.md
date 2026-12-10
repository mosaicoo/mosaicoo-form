# Mosaicoo Form

Framework-agnostic form engine: **build, validate and render dynamic forms at runtime**.

Mosaicoo Form separates the *form model* from the *rendering layer*. The core is pure
TypeScript with zero framework dependencies — schema, state, expressions, conditional
logic and validation all live there. Framework packages (Angular first) project that
state into accessible UI components themed by CSS custom properties.

## Packages

| Package | Description |
|---|---|
| `@mosaicoo/form-core` | Headless engine: schema model, form state, validation, expressions, conditional visibility, importers/exporters |
| `@mosaicoo/form-angular` | Angular renderer (`<mform-renderer>`) themed by `--mform-*` tokens, plus two extra entry points: `/designer` (visual authoring) and `/material` (Material Design 3 fields) |

Both packages are published on npm under the same version and released together.

## Design principles

- **Headless core** — every behavior (value tracking, validation, visibility,
  calculations) is testable without a DOM and reusable by any rendering layer.
- **Own schema, open doors** — Mosaicoo Form has its own clean, versioned schema.
  Existing form definitions from other ecosystems are converted through pluggable
  **importers** (a `legacy` importer ships first; more formats can be added).
- **No code in definitions** — stored definitions never carry executable code. Dynamic
  behavior comes from a safe expression language (parsed, never `eval`ed) and from
  named providers the host registers.
- **Graceful degradation** — unknown field types never break a render; they degrade to
  a placeholder and surface a structured warning.
- **Themable by tokens, or by your own components** — components ship with a complete
  standalone style driven by `--mform-*` CSS custom properties; a host can override the
  tokens, adopt the Material adapter, or register its own design-system components for
  any field type.
- **Accessible by default** — labelled controls, keyboard navigation, announced error
  messages, focus management on submit.

## Repository layout

```
packages/
  core/         @mosaicoo/form-core
  angular/      @mosaicoo/form-angular
    designer/     secondary entry point: @mosaicoo/form-angular/designer
    material/     secondary entry point: @mosaicoo/form-angular/material
apps/
  playground/   demo & integration playground (port 4400)
  crm/          real-estate CRM: a pure consumer used as a validation case (port 4500)
scripts/
  health-gate.mjs  packs the real tarballs and runs them before a release
```

## Scripts

| Command | What it does |
|---|---|
| `npm run build` | Builds core (tsc) then the Angular package with its three entry points |
| `npm run test` | Core (vitest) + Angular unit tests |
| `npm run playground` | Serves the playground on port 4400 |
| `npm run health-gate` | Packs both tarballs and validates them: the core runs from the tarball in a sandbox, and the Angular bundles are checked for structure and entry-point isolation |

## Releasing

Versions are bumped in both `package.json` files, committed, then tagged `vX.Y.Z`.
The tag triggers the release workflow, which builds, tests, runs the health gate and
publishes to npm through Trusted Publishing (OIDC) — core first, then Angular.

## Status

Actively developed and published. The engine, interop, renderer, extension surface,
visual designer, professional features (expressions, masks, async validation, files,
locale-aware numbers) and the Material adapter are all in place, covered by the test
suites of both packages.

## License

[MIT](./LICENSE) — Copyright (c) 2026 Mosaicoo.
