# Contributing to Mosaicoo Form

Thank you for your interest in contributing. This guide explains how to set up the
project, the conventions the code follows and how changes get merged.

By participating you agree to follow the [Code of Conduct](./CODE_OF_CONDUCT.md).
Security issues follow a separate, private process described in
[SECURITY.md](./SECURITY.md).

## Ways to contribute

- **Report a bug** with the *Bug report* issue form. Include a minimal schema and the
  steps that reproduce the problem.
- **Propose a feature** with the *Feature request* form. Describe the use case before
  the solution.
- **Improve the documentation** with the *Documentation* form or a pull request.
- **Send a pull request.** For anything larger than a small fix, open an issue first
  so the approach can be agreed before you invest time in it.

## Prerequisites

- **Node.js** `^22.22.3`, `^24.15.0` or `>=26` (required by Angular 22; the CI uses
  Node.js 24).
- **npm** 10 or later (the repository is an npm workspace with a committed lockfile).

## Setup

```bash
git clone https://github.com/mosaicoo/mosaicoo-form.git
cd mosaicoo-form
npm ci
npm run build
npm test
```

## Repository layout

| Path | Contents |
|---|---|
| `packages/core` | `@mosaicoo/form-core`: TypeScript compiled with `tsc`, tested with Vitest |
| `packages/angular` | `@mosaicoo/form-angular`: built with ng-packagr; entry points in `src/`, `designer/` and `material/` |
| `apps/playground` | Interactive examples for the renderer and the designer |
| `apps/crm` | Example application built only on the public API |
| `scripts/health-gate.mjs` | Packs the real tarballs and validates them |
| `docs/` | Project documentation, including the release procedure |

## Scripts

| Command | What it does |
|---|---|
| `npm run build` | Builds the core, then the Angular package with its three entry points |
| `npm test` | Runs the core tests (Vitest) and the Angular tests (`ng test`) once |
| `npm run test:core` | Core tests only |
| `npm run test:angular` | Angular tests only |
| `npm run lint` | Lints TypeScript, inline templates and scripts with ESLint (`npx eslint . --fix` applies safe fixes) |
| `npm run playground` | Serves the playground on port 4400 |
| `npm run crm` | Serves the CRM example on port 4401 |
| `npm run health-gate` | Packs both packages and validates the tarballs (run after `npm run build`) |

## Development guidelines

- **The core stays headless.** `packages/core` must not depend on a framework, the DOM
  or any runtime package. Rendering concerns belong to the framework packages.
- **No executable code in definitions.** Dynamic behavior goes through the expression
  language or through named providers registered by the host. Never evaluate strings
  as code.
- **Public API is explicit.** Everything consumers may use is exported from
  `packages/core/src/index.ts` or from an entry point's `public-api.ts`. Anything not
  exported there is internal and may change without notice.
- **Entry points stay isolated.** The runtime entry of `@mosaicoo/form-angular` must
  not import from `/designer` or `/material`; the health gate checks this.
- **Angular conventions**: standalone components, signals and `OnPush` change
  detection. Components must work without Zone.js.
- **TypeScript** runs in `strict` mode. Avoid `any` in public signatures.
- **Comments** explain what the code cannot: contracts, non-obvious behavior,
  compatibility constraints and justified workarounds. History belongs in Git.
- **Language**: code, comments and documentation are written in American English.

## Tests

- Core specs live next to the code as `packages/core/src/**/*.spec.ts`.
- Angular specs live under `packages/angular/src/`, because the unit-test builder only
  discovers specs inside the project's source root. Specs for the `/designer` and
  `/material` entry points also live there and import those entry points through the
  path mappings in `packages/angular/tsconfig.spec.json`.
- Every bug fix should come with a test that fails without the fix. New behavior
  needs tests for the main path and for the reverse action (removing, clearing,
  resetting).

## Commit messages

The project uses [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<optional scope>): <summary in the imperative mood>
```

Common types are `feat`, `fix`, `docs`, `test`, `refactor`, `build`, `ci` and `chore`.
Mark breaking changes with `!` after the type and a `BREAKING CHANGE:` footer that
explains the migration.

## Pull requests

1. Fork the repository and create a branch from `master`.
2. Keep the change focused; unrelated refactors go in separate pull requests.
3. Run `npm run lint`, `npm run build`, `npm test` and `npm run health-gate` locally.
4. Update the documentation and the `Unreleased` section of
   [CHANGELOG.md](./CHANGELOG.md) when behavior or public API changes.
5. Open the pull request against `master` and fill in the template.

The CI runs the same checks plus production builds of the example applications. It must pass, and a maintainer must approve, before a pull request is merged.
Fixes that also apply to the Angular 21 line are backported to `release/0.9.x` by a
maintainer after the change lands on `master`.

## Releases

Only maintainers publish releases. The procedure and the versioning policy are
described in [docs/releasing.md](./docs/releasing.md).

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](./LICENSE).
