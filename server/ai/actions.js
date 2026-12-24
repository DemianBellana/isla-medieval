// Validador estricto de acciones propuestas por la IA de NPCs.
// La IA NUNCA puede modificar directamente inventarios, oro, salud, propiedades, niveles ni existencias:
// solo puede proponer acciones seguras de la lista blanca, verificadas contra el estado real del servidor.
import { CITY_NPC_BY_ID, PRIEST_TASK_BY_ID } from '../../shared/npcs.js';

const ALLOWED_TYPES = new Set(['open_shop', 'open_sell', 'open_bank', 'open_priest', 'offer_task', 'offer_contract', 'reject_contract', 'counter_contract', 'suggest_item', 'walk_home', 'rest']);

export function validateNpcProposedActions(game, npcId, playerChar, perception, proposed = []) {
  if (!Array.isArray(proposed) || !proposed.length) return [];
  const def = CITY_NPC_BY_ID[npcId];
  if (!def) return [];

  const clean = [];
  for (const raw of proposed.slice(0, 12)) {
    if (clean.length >= 3) break;
    if (!raw || typeof raw !== 'object') continue;
    const type = String(raw.type ?? '');
    if (!ALLOWED_TYPES.has(type)) continue;

    if (type === 'open_shop' && !def.isBanker && !def.isPriest && def.stock.length > 0) {
      clean.push({ type: 'open_shop', label: `Ver mercadería de ${def.name}` });
    } else if (type === 'open_sell' && !def.isBanker && !def.isPriest && perception?.buyOffers?.length > 0) {
      clean.push({ type: 'open_sell', label: `Vender insumos a ${def.name}` });
    } else if (type === 'open_bank' && def.isBanker) {
      clean.push({ type: 'open_bank', label: 'Abrir operaciones del Banco Real' });
    } else if (type === 'open_priest' && def.isPriest) {
      clean.push({ type: 'open_priest', label: 'Ver encargos de la parroquia' });
    } else if (type === 'offer_task' && def.isPriest) {
      const taskId = String(raw.taskId ?? '');
      const task = PRIEST_TASK_BY_ID[taskId];
      const avail = perception?.priestInfo?.availableTasks?.some(t => t.id === taskId);
      if (task && avail) {
        clean.push({ type: 'offer_task', taskId: task.id, label: `Aceptar: ${task.title}` });
      }
    } else if (type === 'offer_contract' && perception?.contract?.status === 'available' && perception.contract.id) {
      clean.push({ type: 'offer_contract', contractId: perception.contract.id, label: `Aceptar encargo de ${perception.contract.request.qty} ${perception.contract.request.name}` });
    } else if (type === 'reject_contract' && perception?.contract?.status === 'available' && perception.contract.id) {
      clean.push({ type: 'reject_contract', contractId: perception.contract.id, label: 'Rechazar este encargo' });
    } else if (type === 'counter_contract' && perception?.contract?.status === 'active' && perception.contract.counterOffer) {
      clean.push({
        type: 'counter_contract',
        contractId: perception.contract.id,
        requestQty: perception.contract.counterOffer.request.qty,
        label: `Proponer ${perception.contract.counterOffer.request.qty} ${perception.contract.counterOffer.request.name} por ${perception.contract.counterOffer.reward.qty} ${perception.contract.counterOffer.reward.name}`,
      });
    } else if (type === 'suggest_item' && !def.isBanker && !def.isPriest) {
      const item = String(raw.item ?? '');
      const entry = perception?.stock?.find(s => s.item === item && s.available > 0);
      if (entry) {
        clean.push({
          type: 'suggest_item',
          item: entry.item,
          price: entry.price,
          available: entry.available,
          label: `Comprar ${entry.name} (${entry.price} oro · quedan ${entry.available})`,
        });
      }
    } else if (type === 'walk_home' || type === 'rest') {
      // Acción interna de comportamiento (nunca modifica estado económico del jugador)
      const rt = game.npcRuntime?.get(npcId);
      if (rt && type === 'rest') rt.state = 'rest';
    }
  }
  return clean;
}
