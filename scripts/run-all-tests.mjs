// Ejecuta todas las suites de verificación de ISLA MEDIEVAL en orden determinista.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const suites = [
  'test/provenance-npc-economy.mjs',
  'test/ground-branches.mjs',
  'test/ground-branches-net.mjs',
  'test/tutorial-economy-land.mjs',
  'test/bank-economy.mjs',
  'test/npc-ai.mjs',
  'test/npc-contracts.mjs',
  'test/e2e.mjs',
  'test/audit-fixes.mjs',
  'test/fire-and-quantities.mjs',
  'test/death-recovery.mjs',
];

for (const suite of suites) {
  console.log(`\n▶ Ejecutando ${suite}...`);
  const res = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', suite], {
    cwd: root,
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    console.error(`\n✖ Falló ${suite} (código ${res.status ?? 1})`);
    process.exit(res.status ?? 1);
  }
}

console.log(`\n✅ Todas las suites (${suites.length}/${suites.length}) aprobadas correctamente.`);
