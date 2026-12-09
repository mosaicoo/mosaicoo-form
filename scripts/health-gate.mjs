/**
 * Gate de pré-publicação: valida os pacotes REAIS (tarball) antes do publish.
 *
 * 1. @mosaicoo/form-core — empacota, instala num projeto temporário e RODA:
 *    import → importer legacy → engine → submit → exporter (round-trip).
 * 2. @mosaicoo/form-angular — empacota o dist do ng-packagr e confere a
 *    estrutura: FESM2022 presente, tipos, README, dependência no core na
 *    versão certa, tema (--mform-*) embutido e código não minificado.
 *
 * Regra da casa: NUNCA publicar pacote quebrado — saúde é validada em
 * runtime, não só em build/teste.
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const fail = (message) => {
  console.error(`\n[health-gate] FALHOU: ${message}`);
  process.exit(1);
};
const ok = (message) => console.log(`[health-gate] ✓ ${message}`);

function run(command, cwd) {
  return execSync(command, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** npm pack --json: array no npm 10, objeto/array no 11+ — normaliza. */
function pack(cwd) {
  const out = JSON.parse(run('npm pack --json', cwd));
  const entry = Array.isArray(out) ? out[0] : out;
  return { file: join(cwd, entry.filename), files: entry.files.map((f) => f.path) };
}

// ── 1. form-core ──────────────────────────────────────────────────────────

const corePkg = JSON.parse(readFileSync(join(root, 'packages/core/package.json'), 'utf8'));
if (!existsSync(join(root, 'packages/core/dist/index.js'))) {
  fail('packages/core/dist ausente — rode npm run build:core antes do gate.');
}
const core = pack(join(root, 'packages/core'));
if (!core.files.some((f) => f === 'dist/index.js')) fail('tarball do core sem dist/index.js');
if (!core.files.some((f) => f === 'dist/index.d.ts')) fail('tarball do core sem tipos');
if (!core.files.some((f) => f === 'README.md')) fail('tarball do core sem README');
if (!core.files.some((f) => f === 'LICENSE')) fail('tarball do core sem LICENSE');
ok(`form-core empacotado (${core.files.length} arquivos)`);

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
if (warnings.length) throw new Error('warnings inesperados: ' + JSON.stringify(warnings));
const engine = createFormEngine(schema);
if (engine.submit().ok) throw new Error('required deveria falhar');
engine.setValue('name', 'Ada');
engine.setValue('rows.0.qty', 2);
const result = engine.submit();
if (!result.ok) throw new Error('submit deveria passar: ' + JSON.stringify(result.errors));
if (result.data.rows[0].qty !== 2) throw new Error('dado da linha perdido');
const round = importForm(exportLegacyForm(schema), [importer]).schema;
if (JSON.stringify(round) !== JSON.stringify(schema)) throw new Error('round-trip divergiu');
console.log('runtime ok');
`,
  );
  const output = run('node smoke.mjs', sandbox);
  if (!output.includes('runtime ok')) fail('smoke do core não confirmou runtime');
  ok('form-core roda a partir do tarball (import + engine + round-trip)');
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}

// ── 2. form-angular ───────────────────────────────────────────────────────

const ngDist = join(root, 'dist/form-angular');
if (!existsSync(join(ngDist, 'package.json'))) {
  fail('dist/form-angular ausente — rode npm run build:angular antes do gate.');
}
const ngPkg = JSON.parse(readFileSync(join(ngDist, 'package.json'), 'utf8'));
const coreDep = ngPkg.dependencies?.['@mosaicoo/form-core'];
if (!coreDep) fail('form-angular sem dependência no form-core');
const wanted = corePkg.version;
if (!coreDep.includes(wanted.split('.').slice(0, 2).join('.'))) {
  fail(`dependência do core (${coreDep}) não corresponde à versão ${wanted}`);
}
const ng = pack(ngDist);
const fesmPath = ng.files.find(
  (f) =>
    f.startsWith('fesm2022/') && f.endsWith('.mjs') &&
    !f.includes('designer') && !f.includes('material'),
);
if (!fesmPath) fail('tarball do form-angular sem FESM2022');
const designerFesmPath = ng.files.find(
  (f) => f.startsWith('fesm2022/') && f.includes('designer') && f.endsWith('.mjs'),
);
if (!designerFesmPath) fail('tarball sem o entry point designer (fesm2022/*designer*.mjs)');
const materialFesmPath = ng.files.find(
  (f) => f.startsWith('fesm2022/') && f.includes('material') && f.endsWith('.mjs'),
);
if (!materialFesmPath) fail('tarball sem o entry point material (fesm2022/*material*.mjs)');
if (!ng.files.some((f) => f.startsWith('types/') && f.endsWith('.d.ts'))) {
  fail('tarball do form-angular sem tipos');
}
if (!ng.files.some((f) => f === 'README.md')) fail('tarball do form-angular sem README');
if (!ng.files.some((f) => f === 'LICENSE')) fail('tarball do form-angular sem LICENSE');

const fesm = readFileSync(join(ngDist, fesmPath), 'utf8');
if (!fesm.includes("'@mosaicoo/form-core'") && !fesm.includes('"@mosaicoo/form-core"')) {
  fail('FESM não referencia @mosaicoo/form-core como external');
}
if (!fesm.includes('--mform-')) fail('tema --mform-* não está embutido no FESM');
if (!fesm.includes('ɵɵ') && !fesm.includes('\\u0275')) {
  fail('FESM sem símbolos de partial compilation — build suspeito');
}
// Minificação escaparia/renomearia ɵ e quebraria o Linker (lição 0.1.0 do svg-engine).
// O ng-packagr 22 REMOVE comentários do FESM, então a presença de JSDoc deixou de
// servir como sinal; o invariante é código multilinha e indentado (nomes intactos).
const fesmLines = fesm.split('\n').length;
if (fesmLines < 200 || !/\n[\t ]+\S/.test(fesm)) fail('FESM parece minificado — publicar SEM minificar');
// Isolamento dos entry points: o RUNTIME não pode importar designer/material.
if (/from\s*['"][^'"]*(designer|material)[^'"]*['"]/.test(fesm)) {
  fail('FESM do runtime importa designer/material — entry points contaminados');
}
const designerFesm = readFileSync(join(ngDist, designerFesmPath), 'utf8');
if (!designerFesm.includes('@mosaicoo/form-angular')) {
  fail('FESM do designer não referencia o runtime como external');
}
const materialFesm = readFileSync(join(ngDist, materialFesmPath), 'utf8');
if (!materialFesm.includes('@angular/material/')) {
  fail('FESM do material não referencia @angular/material como external');
}
ok(`form-angular íntegro (${ng.files.length} arquivos, FESM runtime ${Math.round(fesm.length / 1024)}kB + designer ${Math.round(designerFesm.length / 1024)}kB + material ${Math.round(materialFesm.length / 1024)}kB, entries isolados)`);

// Remove os tarballs de inspeção para não poluir packs futuros.
rmSync(core.file, { force: true });
rmSync(ng.file, { force: true });

console.log('\n[health-gate] Pacotes saudáveis — liberados para publicação.');
