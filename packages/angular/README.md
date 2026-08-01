# @mosaicoo/form-angular

Angular renderer for [Mosaicoo Form](https://www.npmjs.com/package/@mosaicoo/form-core):
renders dynamic forms at runtime from a schema (or any definition an importer
understands), with validation, conditional visibility, repeatable rows, tabs
and wizard mode — accessible by default and themable by CSS tokens.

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

- **Standalone, signals, zoneless-ready** — Angular 21+, OnPush throughout.
- **Accessible by default** — linked labels, `aria-required/invalid/
  describedby`, `role=alert` errors, focus moves to the first invalid field
  on submit.
- **Wizard mode** — schemas with `display: 'wizard'` render top-level
  containers as steps; *Next* is blocked by per-step validation and submit
  jumps to the step owning the first error.
- **Dynamic options without scripts** — `[optionsProviders]` maps named
  providers to host functions (authenticated APIs, caching, tenant catalogs);
  `refreshOn` re-resolves when observed data changes.
- **Own look, host's brand** — every style reads a `--mform-*` CSS custom
  property with a built-in fallback. Define the tokens on any ancestor and
  the form adopts your design system; override `[labels]` and `[messages]`
  to localize.

## Theming example

```css
:root {
  --mform-primary: #0f766e;
  --mform-radius: 2px;
  --mform-font: Georgia, serif;
}
```
