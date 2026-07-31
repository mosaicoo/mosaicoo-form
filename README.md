# Mosaicoo Form

Framework-agnostic form engine: **build, validate and render dynamic forms at runtime**.

Mosaicoo Form separates the *form model* from the *rendering layer*. The core is pure
TypeScript with zero framework dependencies — schema, state, conditional logic and
validation all live there. Framework packages (Angular first) project that state into
accessible UI components themed by CSS custom properties.

## Packages

| Package | Description |
|---|---|
| `@mosaicoo/form-core` | Headless engine: schema model, form state, validation, conditional visibility, importers |
| `@mosaicoo/form-angular` | Angular renderer (`<mform-renderer>`) with its own theme (`--mform-*` tokens) and host design-system bridging |

## Design principles

- **Headless core** — every behavior (value tracking, validation, visibility) is testable
  without a DOM and reusable by any rendering layer.
- **Own schema, open doors** — Mosaicoo Form has its own clean schema. Existing form
  definitions from other ecosystems are converted through pluggable **importers**
  (`legacy` importer ships first; more formats can be added).
- **Graceful degradation** — unknown field types never break a render; they degrade to a
  placeholder and surface a structured warning.
- **Themable by tokens** — components ship with a complete standalone style driven by
  `--mform-*` CSS custom properties; a host application overrides tokens to adopt its own
  design system.
- **Accessible by default** — labelled controls, keyboard navigation, announced error
  messages, focus management on submit.

## Repository layout

```
packages/
  core/       @mosaicoo/form-core
  angular/    @mosaicoo/form-angular (planned)
apps/
  playground/ demo & integration playground (planned)
```

## Status

Early development. Current milestone: core engine (schema, state, validation) with unit
tests.
