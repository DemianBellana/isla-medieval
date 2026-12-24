import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { biome, height, sectorNodes, SPAWN, TOWN_R, WATER } from '../shared/world.js';
import { NODES } from '../shared/data.js';

let passed = 0;
function ok(condition, message) {
  assert.equal(Boolean(condition), true, message);
  passed++;
  console.log(`  ✔ [${String(passed).padStart(2, '0')}] ${message}`);
}

const dir = mkdtempSync(join(tmpdir(), 'ps1-ground-branches-'));
let db;
try {
  const branches = [];
  for (let sx = -3; sx <= 3; sx++) for (let sz = -3; sz <= 3; sz++) {
    branches.push(...sectorNodes(sx, sz).filter(node => node.type === 'rama_seca'));
  }
  const branch = branches.sort((a, b) => Math.hypot(a.x - SPAWN.x, a.z - SPAWN.z) - Math.hypot(b.x - SPAWN.x, b.z - SPAWN.z))[0];
  assert.ok(branch, 'El mundo debe tener ramas disponibles en los sectores cercanos a la plaza');
  const [sx, sz] = branch.id.split(',').map(Number);
  const sector = sectorNodes(sx, sz);
  const nearTree = sector.some(node => {
    if (node.type !== 'arbol' && node.type !== 'frutal') return false;
    const distance = Math.hypot(node.x - branch.x, node.z - branch.z);
    return distance >= 2.1 && distance <= 12.5;
  });
  const clearOfOtherNodes = sector.filter(node => node.id !== branch.id)
    .every(node => Math.hypot(node.x - branch.x, node.z - branch.z) >= 1.4);
  ok(nearTree && height(branch.x, branch.z) > WATER && Math.hypot(branch.x, branch.z) >= TOWN_R
    && ['bosque', 'pantano', 'pradera', 'llanura'].includes(biome(branch.x, branch.z)),
  `La rama aparece en terreno seco, fuera del pueblo y cerca de un árbol (${biome(branch.x, branch.z)})`);
  ok(clearOfOtherNodes && sectorNodes(sx, sz).find(node => node.id === branch.id).type === 'rama_seca',
    'La aparición es determinista y mantiene espacio libre respecto de otros nodos');
  ok(NODES.rama_seca.max === 1 && NODES.rama_seca.give.madera === 1
    && NODES.rama_seca.tool === 'mano' && !NODES.rama_seca.needTool && NODES.rama_seca.regen >= 1800,
  'Cada rama entrega una sola madera a mano y tiene regeneración limitada');

  db = openDb(join(dir, 'branches.db'));
  const store = new Store(db);
  const game = new Game(store, { noAnimals: true, fixedClock: true });
  const character = game.createCharacter(1501, 'RecolectorRamas', '#775533', 'carpinteria');
  const sock = { readyState: 1, send() {}, close() { this.readyState = 3; } };
  const session = game.join(sock, 1501, character.id);
  const starterWood = character.inv.madera ?? 0;
  if (starterWood) game.take(character, { madera: starterWood }, { note: 'Preparación de prueba de rama seca' });
  const woodBefore = character.inv.madera ?? 0;
  const existingAssetIds = new Set(game.provInspectItem('player', character.id, 'madera').map(asset => asset.id));
  character.x = branch.x + 0.8;
  character.z = branch.z;
  character.y = height(character.x, character.z);
  character.energy = 100;
  session.cool.gather = 0;
  game.gather(session, { id: branch.id });
  const woodAfter = character.inv.madera ?? 0;
  const branchAssets = game.provInspectItem('player', character.id, 'madera');
  const branchAsset = branchAssets.find(asset => !existingAssetIds.has(asset.id)
    && asset.originKind === 'gather' && asset.originActorName === character.name
    && asset.originBiome === biome(branch.x, branch.z));
  const history = branchAsset && game.provGetAssetHistory(branchAsset.id);
  ok(character.equip === null && woodAfter === woodBefore + 1 && game.gone.has(branch.id),
    'Se recoge con las manos, suma exactamente una madera y agota el nodo');
  ok(Boolean(branchAsset) && history?.events.some(event => event.note === 'Recolectado (rama_seca)'),
    'La madera queda registrada en P1 con jugador, bioma y origen de rama seca');

  const nodeState = store.nodes.get(branch.id);
  let duplicateRejected = false;
  try {
    character.energy = 100;
    session.cool.gather = 0;
    game.gather(session, { id: branch.id });
  } catch (error) {
    duplicateRejected = /agotado/i.test(error.message);
  }
  game.take(character, { madera: 1 }, { note: 'Consumo registrado de rama seca' });
  const consumedHistory = game.provGetAssetHistory(branchAsset.id);
  const consumed = consumedHistory?.status === 'consumed'
    && consumedHistory.events.some(event => event.event_type === 'consumed' && event.note === 'Consumo registrado de rama seca');
  store.flush();
  const restarted = new Game(new Store(db), { noAnimals: true, fixedClock: true });
  ok(duplicateRejected && (character.inv.madera ?? 0) === woodAfter - 1
    && nodeState?.left === 0 && nodeState.at === game.time + NODES.rama_seca.regen
    && restarted.gone.has(branch.id),
  'La extracción duplicada se rechaza y el agotamiento con su regeneración persiste al reiniciar');
  ok(consumed, 'El consumo posterior de la madera queda registrado sobre el lote originado en la rama');
  const provenance = game.auditProvenance();
  ok(provenance.ok && provenance.mismatches.length === 0,
    'La recolección de ramas conserva el balance de procedencia P1');

  db.close();
  db = null;
  console.log(`\n✅ Recursos naturales de ramas: ${passed}/${passed} pruebas aprobadas.`);
} finally {
  if (db) db.close();
  rmSync(dir, { recursive: true, force: true });
}
