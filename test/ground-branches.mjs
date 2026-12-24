import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { biome, height, sectorNodes, BRANCHES, CAVE_ROCKS, SPAWN, TOWN_R, WATER } from '../shared/world.js';
import { NODES, ITEMS, RECIPES, FIRE } from '../shared/data.js';
import { NPC_ECONOMY } from '../shared/npc-economy.js';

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
  let worst = 0, closest = Infinity, inRock = 0;
  for (let i = -11; i <= 11; i++) for (let j = -11; j <= 11; j++) {
    const list = sectorNodes(i, j).filter(node => node.type === 'rama_seca');
    worst = Math.max(worst, list.length);
    for (const a of list) {
      for (const b of list) if (a !== b) closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
      if (CAVE_ROCKS.some(r => Math.hypot(r.x - a.x, r.z - a.z) < r.r + .9)) inRock++;
    }
  }
  ok(worst <= BRANCHES.maxPerSector && closest >= BRANCHES.minGap && inRock === 0,
    `Respeta el tope por sector (${worst}), sin montones (${closest.toFixed(1)} m) ni ramas dentro de cuevas`);
  ok(NODES.rama_seca.max === 1 && NODES.rama_seca.give.rama === 1 && !NODES.rama_seca.give.madera
    && NODES.rama_seca.tool === 'mano' && !NODES.rama_seca.needTool && NODES.rama_seca.regen >= 1800,
  'Cada rama entrega una sola rama (no madera) a mano y tiene regeneración limitada');

  db = openDb(join(dir, 'branches.db'));
  const store = new Store(db);
  const game = new Game(store, { noAnimals: true, fixedClock: true });
  const character = game.createCharacter(1501, 'RecolectorRamas', '#775533', 'carpinteria');
  const sock = { readyState: 1, send() {}, close() { this.readyState = 3; } };
  const session = game.join(sock, 1501, character.id);
  const starterWood = character.inv.madera ?? 0;
  if (starterWood) game.take(character, { madera: starterWood }, { note: 'Preparación de prueba de rama seca' });
  const coinsBefore = character.coins;
  const goldBefore = JSON.stringify([...game.store.listings.values()]);
  character.x = branch.x + 0.8;
  character.z = branch.z;
  character.y = height(character.x, character.z);
  character.energy = 100;
  session.cool.gather = 0;
  game.gather(session, { id: branch.id });
  const branchAsset = game.provInspectItem('player', character.id, 'rama')
    .find(asset => asset.originKind === 'gather' && asset.originActorName === character.name
      && asset.originBiome === biome(branch.x, branch.z));
  ok(character.equip === null && character.inv.rama === 1 && !character.inv.madera && game.gone.has(branch.id),
    'Se recoge con las manos, suma exactamente una rama, nada de madera, y agota el punto');
  ok(Boolean(branchAsset) && game.provGetAssetHistory(branchAsset.id).events.some(event => event.note === 'Recolectado (rama_seca)'),
    'La rama queda registrada en P1 con jugador, bioma y origen');

  const nodeState = store.nodes.get(branch.id);
  let duplicateRejected = false;
  try {
    character.energy = 100;
    session.cool.gather = 0;
    game.gather(session, { id: branch.id });
  } catch (error) {
    duplicateRejected = /agotado/i.test(error.message);
  }
  store.flush();
  const restarted = new Game(new Store(db), { noAnimals: true, fixedClock: true });
  ok(duplicateRejected && character.inv.rama === 1
    && nodeState?.left === 0 && nodeState.at === game.time + NODES.rama_seca.regen
    && restarted.gone.has(branch.id),
  'La extracción duplicada se rechaza y el agotamiento con su regeneración persiste al reiniciar');

  let shortRejected = false;
  session.cool.craft = 0;
  try { game.craft(session, { recipe: 'madera' }); } catch (error) { shortRejected = /Te faltan/.test(error.message); }
  ok(shortRejected && character.inv.rama === 1 && !character.inv.madera, 'Con una sola rama no se puede preparar madera');

  game.give(character, { rama: 2 }, { originKind: 'gather', actorKind: 'player', actorId: character.id, actorName: character.name, note: 'Preparación de prueba' });
  session.cool.craft = 0;
  game.craft(session, { recipe: 'madera' });
  const plank = game.provInspectItem('player', character.id, 'madera').find(asset => asset.originKind === 'craft');
  const used = game.provGetAssetHistory(branchAsset.id);
  ok(RECIPES.madera.in.rama === 2 && character.inv.rama === 1 && character.inv.madera === 1
    && used.status === 'consumed' && Boolean(plank),
  '2 ramas → 1 madera: consume la rama original y la madera queda registrada como fabricada, sin duplicar');

  game.structuresNear = () => [{ type: 'piso', x: branch.x, z: branch.z, rot: 0 }];
  game.store.remove('nodes', branch.id); game.gone.delete(branch.id);
  let coveredRejected = false;
  character.energy = 100; session.cool.gather = 0;
  try { game.gather(session, { id: branch.id }); } catch (error) { coveredRejected = /tapada/.test(error.message); }
  delete game.structuresNear;
  ok(coveredRejected && character.inv.rama === 1, 'Una rama tapada por una construcción no se puede recoger');

  ok(character.coins === coinsBefore && JSON.stringify([...game.store.listings.values()]) === goldBefore
    && !Object.values(NPC_ECONOMY).some(eco => (eco.buys ?? []).some(rule => rule.item === 'rama'))
    && ITEMS.rama.val < ITEMS.madera.val && FIRE.fuel.rama * RECIPES.madera.in.rama <= FIRE.fuel.madera,
  'No genera oro: ningún NPC compra ramas y la conversión no crea valor');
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
