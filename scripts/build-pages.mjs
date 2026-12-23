// Empaquetador estático del frontend de ISLA MEDIEVAL para Cloudflare Pages (salida en dist/).
// Copia public/, shared/ y los módulos ES requeridos de Three.js sin alterar el servidor Node.js.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dist = join(root, 'dist');
const publicDir = join(root, 'public');
const sharedDir = join(root, 'shared');
const threeBuildDir = join(root, 'node_modules', 'three', 'build');

if (!existsSync(join(threeBuildDir, 'three.module.js'))) {
  console.error('Error: falta node_modules/three/build/three.module.js. Ejecutá `npm ci` antes de `npm run build`.');
  process.exit(1);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'shared'), { recursive: true });
mkdirSync(join(dist, 'three'), { recursive: true });

cpSync(publicDir, dist, { recursive: true });
cpSync(sharedDir, join(dist, 'shared'), { recursive: true });

for (const file of ['three.module.js', 'three.core.js']) {
  const src = join(threeBuildDir, file);
  if (existsSync(src)) cpSync(src, join(dist, 'three', file));
}

// Configurar servers.json para despliegue desacoplado (Pages -> Backend Node.js externo)
const rawUrls = (process.env.PUBLIC_SERVER_URLS || '').trim();
if (rawUrls) {
  const urls = rawUrls.split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  writeFileSync(join(dist, 'servers.json'), JSON.stringify(urls, null, 2) + '\n', 'utf8');
}

// Verificar salida y calcular estadísticas reales
const required = ['index.html', 'servers.json', 'shared/data.js', 'shared/world.js', 'shared/parcels.js', 'three/three.module.js', 'three/three.core.js'];
for (const rel of required) {
  if (!existsSync(join(dist, rel))) {
    console.error(`Error: falta archivo crítico en dist/: ${rel}`);
    process.exit(1);
  }
}

let files = 0;
let totalBytes = 0;
let largest = { name: '', bytes: 0 };
function scan(dir, rel = '') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const r = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) scan(full, r);
    else {
      const sz = statSync(full).size;
      files++;
      totalBytes += sz;
      if (sz > largest.bytes) largest = { name: r, bytes: sz };
    }
  }
}
scan(dist);

const mb = (totalBytes / (1024 * 1024)).toFixed(2);
const maxMb = (largest.bytes / (1024 * 1024)).toFixed(2);
console.log(`Build estático ISLA MEDIEVAL completado en dist/ (${files} archivos, ${mb} MB; mayor: ${largest.name} ${maxMb} MB)`);
