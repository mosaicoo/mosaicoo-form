# Versioning and releases

This document describes how Mosaicoo Form is versioned and how maintainers publish
it. Publishing is restricted to maintainers.

## Versioning policy

- The project follows [Semantic Versioning](https://semver.org/).
- `@mosaicoo/form-core` and `@mosaicoo/form-angular` are versioned in lockstep: every
  release publishes both packages with the same version, and `form-angular` depends on
  the matching `form-core` range.
- While the major version is `0`:
  - a **minor** release (`0.X.0`) may contain breaking changes, including a new
    Angular major in the peer dependencies;
  - a **patch** release (`0.X.Y`) contains only backward-compatible fixes and
    additions.
- Every breaking change is listed under **Breaking** in [CHANGELOG.md](../CHANGELOG.md)
  with its migration path.
- The public API is what the entry points export (`packages/core/src/index.ts`,
  `packages/core/src/interop/index.ts` and each `public-api.ts` of
  `packages/angular`). Everything else is internal.

## Release lines

| Line | Angular | Branch | npm dist-tag | Status |
|---|---|---|---|---|
| `0.10.x` | 22 | `master` | `latest` | Active development |
| `0.9.x` | 21 | `release/0.9.x` | `angular-21` | Fixes only |

An Angular library must be built with the same or an older Angular major than the
application that consumes it. A maintenance branch therefore keeps a previous Angular
major available after `master` moves forward:

- `master` has no `publishConfig.tag`, so its releases go to `latest`.
- `release/0.9.x` sets `publishConfig.tag` to `angular-21` in both `package.json`
  files, so its releases never move `latest`.
- Fixes land on `master` first and are cherry-picked to the maintenance branch
  through a pull request.
- **Never merge a maintenance branch into `master`.** The merge would bring its
  `publishConfig.tag` along and the next release of `master` would be published
  under the wrong dist-tag.

## Release procedure

1. **Prepare the version** on a branch created from the release line (`master` or
   `release/0.9.x`):
   - set the new `version` in `packages/core/package.json` and
     `packages/angular/package.json`;
   - update the `@mosaicoo/form-core` dependency range in
     `packages/angular/package.json` to the new version;
   - run `npm install --package-lock-only` to update the lockfile;
   - move the `Unreleased` entries of `CHANGELOG.md` to a section for the new
     version.
2. **Validate locally**: `npm ci`, `npm run build`, `npm test` and
   `npm run health-gate`.
3. **Merge** the pull request after the CI passes.
4. **Tag** the merge commit with an annotated tag and push only that tag:

   ```bash
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin vX.Y.Z
   ```

5. **Publish**: the tag starts the [release workflow](../.github/workflows/release.yml).
   The job runs in the `npm-release` environment, so a maintainer approves it before
   it starts. It first verifies that the tag points to a commit of `master` or a
   `release/**` branch, that the tag matches both package versions, and that
   `publishConfig.tag` matches the line (absent on `master`, present on maintenance
   branches). It then installs with `npm ci`, builds, runs the tests and the health
   gate, and publishes `@mosaicoo/form-core` followed by `@mosaicoo/form-angular`.
   Publishing uses npm Trusted Publishing (OIDC), so no npm token is stored in the
   repository.
6. **Verify** the result on npm:

   ```bash
   npm view @mosaicoo/form-core dist-tags
   npm view @mosaicoo/form-angular dist-tags
   ```

   If a version was published under the wrong dist-tag, a maintainer with publish
   rights corrects it with `npm dist-tag add <package>@<version> <tag>`.
7. **Announce** the release by creating a GitHub Release for the tag with the
   changelog section as its notes.

## Health gate

`scripts/health-gate.mjs` runs in the CI and before every publish. It validates the
real tarballs produced by `npm pack`, not the source tree:

- **form-core**: the tarball contains the compiled code, type declarations, README
  and LICENSE; it is installed in a temporary project and exercised from there
  (import, legacy importer, engine, submit and export round trip).
- **form-angular**: the tarball contains the FESM2022 bundles of the three entry
  points, type declarations, README and LICENSE; the dependency on `form-core`
  matches the released version; the bundles keep Angular's partial compilation
  output unminified; the runtime bundle does not import the `/designer` or
  `/material` entry points.

A release is published only when the gate passes.
