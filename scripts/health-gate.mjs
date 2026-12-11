/**
 * Pre-publish gate: validates the REAL packages (the tarballs) before publishing.
 *
 * 1. @mosaicoo/form-core: packs it, installs the tarball in a temporary project
 *    and RUNS it: import, legacy importer, engine, submit, exporter round trip.
 * 2. @mosaicoo/form-angular: packs the ng-packagr output and checks its
 *    structure: FESM2022 bundles of the three entry points, types, README,
 *    LICENSE, dependency on the matching core version, embedded --mform-*
 *    theme, unminified partial-compilation output and entry point isolation.
 *
 * Build and test results are not enough: a package is published only when it
 * also works as installed from its tarball.
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const fail = (message) => {
  console.error(`\n[health-gate] FAILED: ${message}`);
  process.exit(1);
};
const ok = (message) => console.log(`[health-gate] ✓ ${message}`);

function run(command, cwd) {
  return execSync(command, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** `npm pack --json` returns an array on npm 10 and an object or array on 11+. */
function pack(cwd) {
  const out = JSON.parse(run('npm pack --json', cwd));
  const entry = Array.isArray(out) ? out[0] : out;
  return { file: join(cwd, entry.filename), files: entry.files.map((f) => f.path) };
}

// ── 1. form-core ──────────────────────────────────────────────────────────

const corePkg = JSON.parse(readFileSync(join(root, 'packages/core/package.json'), 'utf8'));
if (!existsSync(join(root, 'packages/core/dist/index.js'))) {
  fail('packages/core/dist is missing: run npm run build:core before the gate.');
}
const core = pack(join(root, 'packages/core'));
if (!core.files.some((f) => f === 'dist/index.js')) fail('core tarball has no dist/index.js');
if (!core.files.some((f) => f === 'dist/index.d.ts')) fail('core tarball has no type declarations');
if (!core.files.some((f) => f === 'README.md')) fail('core tarball has no README');
if (!core.files.some((f) => f === 'LICENSE')) fail('core tarball has no LICENSE');
ok(`form-core packed (${core.files.length} files)`);

const sandbox = mkdtempSync(join(tmpdir(), 'mform-gate-'));
try {
  run('npm init -y', sandbox);
  run(`npm install --no-audit --no-fund "${core.file}"`, sandbox);
  writeFileSync(
    join(sandbox, 'smoke.mjs'),
    `
import { createFormEngine, createLegacyImporter, importForm, exportLegacyForm } from '@mosaicoo/form-core';
const definition = {
  display: 'form',
  components: [
    { type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } },
    { type: 'select', key: 'color', input: true, data: { values: [{ label: 'Red', value: 'red' }] } },
    { type: 'datagrid', key: 'rows', input: true, components: [
      { type: 'number', key: 'qty', label: 'Qty', input: true, validate: { required: true } },
    ] },
  ],
};
const importer = createLegacyImporter();
const { schema, warnings } = importForm(definition, [importer]);
if (warnings.length) throw new Error('unexpected warnings: ' + JSON.stringify(warnings));
const engine = createFormEngine(schema);
if (engine.submit().ok) throw new Error('required should fail');
engine.setValue('name', 'Ada');
engine.setValue('rows.0.qty', 2);
const result = engine.submit();
if (!result.ok) throw new Error('submit should pass: ' + JSON.stringify(result.errors));
if (result.data.rows[0].qty !== 2) throw new Error('row data lost');
const round = importForm(exportLegacyForm(schema), [importer]).schema;
if (JSON.stringify(round) !== JSON.stringify(schema)) throw new Error('round trip diverged');
console.log('runtime ok');
`,
  );
  const output = run('node smoke.mjs', sandbox);
  if (!output.includes('runtime ok')) fail('core smoke test did not confirm the runtime');
  ok('form-core runs from the tarball (import + engine + round trip)');
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}

// ── 2. form-angular ───────────────────────────────────────────────────────

const ngDist = join(root, 'dist/form-angular');
if (!existsSync(join(ngDist, 'package.json'))) {
  fail('dist/form-angular is missing: run npm run build:angular before the gate.');
}
const ngPkg = JSON.parse(readFileSync(join(ngDist, 'package.json'), 'utf8'));
const coreDep = ngPkg.dependencies?.['@mosaicoo/form-core'];
if (!coreDep) fail('form-angular does not depend on form-core');
const wanted = corePkg.version;
if (!coreDep.includes(wanted.split('.').slice(0, 2).join('.'))) {
  fail(`core dependency (${coreDep}) does not match version ${wanted}`);
}
const ng = pack(ngDist);
const fesmPath = ng.files.find(
  (f) =>
    f.startsWith('fesm2022/') && f.endsWith('.mjs') &&
    !f.includes('designer') && !f.includes('material'),
);
if (!fesmPath) fail('form-angular tarball has no FESM2022 bundle');
const designerFesmPath = ng.files.find(
  (f) => f.startsWith('fesm2022/') && f.includes('designer') && f.endsWith('.mjs'),
);
if (!designerFesmPath) fail('tarball has no designer entry point (fesm2022/*designer*.mjs)');
const materialFesmPath = ng.files.find(
  (f) => f.startsWith('fesm2022/') && f.includes('material') && f.endsWith('.mjs'),
);
if (!materialFesmPath) fail('tarball has no material entry point (fesm2022/*material*.mjs)');
if (!ng.files.some((f) => f.startsWith('types/') && f.endsWith('.d.ts'))) {
  fail('form-angular tarball has no type declarations');
}
if (!ng.files.some((f) => f === 'README.md')) fail('form-angular tarball has no README');
if (!ng.files.some((f) => f === 'LICENSE')) fail('form-angular tarball has no LICENSE');

const fesm = readFileSync(join(ngDist, fesmPath), 'utf8');
if (!fesm.includes("'@mosaicoo/form-core'") && !fesm.includes('"@mosaicoo/form-core"')) {
  fail('FESM does not reference @mosaicoo/form-core as an external');
}
if (!fesm.includes('--mform-')) fail('the --mform-* theme is not embedded in the FESM');
if (!fesm.includes('ɵɵ') && !fesm.includes('\\u0275')) {
  fail('FESM has no partial-compilation symbols: suspicious build');
}
// Minification would escape or rename the ɵ symbols and break the Angular
// Linker in consuming applications. ng-packagr strips comments from the FESM,
// so the check relies on multi-line, indented code (names left intact).
const fesmLines = fesm.split('\n').length;
if (fesmLines < 200 || !/\n[\t ]+\S/.test(fesm)) fail('FESM looks minified: publish it unminified');
// Entry point isolation: the RUNTIME bundle must not import designer/material.
if (/from\s*['"][^'"]*(designer|material)[^'"]*['"]/.test(fesm)) {
  fail('runtime FESM imports designer/material: entry points are not isolated');
}
const designerFesm = readFileSync(join(ngDist, designerFesmPath), 'utf8');
if (!designerFesm.includes('@mosaicoo/form-angular')) {
  fail('designer FESM does not reference the runtime as an external');
}
const materialFesm = readFileSync(join(ngDist, materialFesmPath), 'utf8');
if (!materialFesm.includes('@angular/material/')) {
  fail('material FESM does not reference @angular/material as an external');
}
ok(`form-angular is sound (${ng.files.length} files, FESM runtime ${Math.round(fesm.length / 1024)}kB + designer ${Math.round(designerFesm.length / 1024)}kB + material ${Math.round(materialFesm.length / 1024)}kB, entry points isolated)`);

// Remove the inspection tarballs so they do not end up in later packs.
rmSync(core.file, { force: true });
rmSync(ng.file, { force: true });

console.log('\n[health-gate] Packages are healthy and ready to publish.');
