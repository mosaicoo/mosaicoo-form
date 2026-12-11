# Changelog

All notable changes to `@mosaicoo/form-core` and `@mosaicoo/form-angular` are
documented in this file. Both packages share the same version number.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
the project follows [Semantic Versioning](https://semver.org/). While the major
version is `0`, a minor release may contain breaking changes; they are always listed
under **Breaking**.

## [Unreleased]

## [0.10.1] - 2026-12-10

### Added

- Both packages include the MIT `LICENSE` file in the published tarball.

## [0.10.0] - 2026-10-26

### Breaking

- Peer dependencies on `@angular/core`, `@angular/common`, `@angular/forms` and
  `@angular/material` move from `^21.0.0` to `^22.0.0`.
- Node.js `^22.22.3`, `^24.15.0` or `>=26` is required, as for Angular 22.

### Changed

- Built with Angular 22, Angular Material/CDK 22 and TypeScript 6.
- Angular 21 applications stay on the `0.9.x` line, published under the
  `angular-21` dist-tag from the `release/0.9.x` branch.

## [0.9.4] - 2026-08-04

### Fixed

- Material fields fill the width of the host layout.

## [0.9.3] - 2026-08-02

### Fixed

- The designer reads every color from `--mform-*` tokens, so host dark themes apply
  to all of its surfaces.

## [0.9.2] - 2026-08-02

### Fixed

- The `legacy` importer and exporter preserve component `attributes` through the
  round trip.

## [0.9.1] - 2026-08-01

### Fixed

- `importForm()` recognizes native schemas serialized as JSON strings.

## [0.9.0] - 2026-08-01

### Added

- Column layout responds to the width of the form (CSS container queries) instead of
  the viewport.
- Designer: keyboard nesting (`Alt+→` into the container above, `Alt+←` out of it).
- Designer: responsive preview at desktop, tablet and mobile widths.

## [0.8.0] - 2026-08-01

### Added

- Designer: drag and drop into containers and individual columns.
- Designer: every string is localizable through `[labels]`.
- Designer: resizable panel docks.

## [0.7.0] - 2026-08-01

### Added

- Accordion container.
- Locale-aware number and currency formatting (`formatNumber`, `parseNumber`).
- Designer: drag and drop from the palette and reordering on the canvas.
- Designer: reusable blocks (`[blocks]`, `(blocksChanged)`).

### Fixed

- The designer canvas uses the runtime theme, so designed and rendered forms look
  the same.

## [0.6.0] - 2026-08-01

### Added

- Conditions evaluated per row inside array containers.
- Multi-value select fields.
- Image gallery fields with thumbnails.
- Designer: dockable workspace panels with presets and persisted layout.

## [0.5.0] - 2026-08-01

### Added

- `@mosaicoo/form-angular/material` entry point with Material Design 3 field
  components (`provideMaterialForms()`).
- CRM example application.

## [0.4.0] - 2026-08-01

### Added

- Safe expression language for `calculate` and expression-based conditions.
- Asynchronous custom validators with pending state.
- Input masks.
- Form modes: `edit`, `readonly` and `disabled`.
- Host-provided file uploads (`uploadFiles`).
- Reference fields with autocomplete.
- `[submitHandler]` and the `SchemaStore` and `SubmissionHandlerFn` contracts.

## [0.3.0] - 2026-08-01

### Added

- `@mosaicoo/form-angular/designer` entry point with the visual form designer.
- Path index in the engine for constant-time field lookups.

## [0.2.0] - 2026-08-01

### Added

- Headless form engine, schema v1, schema validation and versioning
  (`validateSchema`, `migrateSchema`).
- Array containers, tabs and file fields.
- `legacy` importer and exporter for the components-tree dialect.
- Declarative dynamic options: named providers and remote sources with `refreshOn`.
- Angular renderer with wizard mode, field component registry, host message
  localization and a host HTTP adapter for remote options.

[Unreleased]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.10.1...HEAD
[0.10.1]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.9.4...v0.10.0
[0.9.4]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.9.3...v0.9.4
[0.9.3]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.9.2...v0.9.3
[0.9.2]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/mosaicoo/mosaicoo-form/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/mosaicoo/mosaicoo-form/releases/tag/v0.2.0
