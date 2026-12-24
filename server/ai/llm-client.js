// Cliente conversacional 100% server-side (nunca expone API keys al navegador).
// Soporta Google AI Studio (Gemini) y proveedores alternativos con protección de costos,
// caché, fallback automático de modelos y motor medieval inteligente de respaldo.
import { CITY_NPC_BY_ID } from '../../shared/npcs.js';
import { NPC_MERCHANT_IDS } from '../../shared/npc-economy.js';
import {
  canCallExternalAi,
  getQuotaLimits,
  recordExternalAiCall,
  recordExternalAiError,
} from './quota-guard.js';

const CACHE_TTL_MS = 60_000;
const GEMINI_TIMEOUT_MS = 12_000;
const GEMINI_DEFAULT_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_FALLBACK_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

const replyCache = new Map();
let activeGeminiModel = null;
const NPC_MERCHANT_IDS_FOR_AI = new Set(NPC_MERCHANT_IDS);

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function cacheKey(npcId, charId, text, stockSig, providerSig) {
  return `${providerSig}|${npcId}|${charId}|${norm(text).slice(0, 120)}|${stockSig}`;
}

function resolveAiRuntime() {
  const rawProvider = (process.env.NPC_AI_PROVIDER || '').toLowerCase().trim();
  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.NPC_AI_API_KEY || '').trim();
  const genericKey = (process.env.NPC_AI_API_KEY || '').trim();
  if (rawProvider === 'local') return { provider: 'local', apiKey: '', model: 'local' };
  if (rawProvider === 'openai' || rawProvider === 'ollama') {
    return {
      provider: rawProvider,
      apiKey: genericKey,
      model: (process.env.NPC_AI_MODEL || (rawProvider === 'ollama' ? 'llama3.2' : 'gpt-4o-mini')).trim(),
    };
  }
  if (rawProvider === 'gemini' || (!rawProvider && geminiKey)) {
    return {
      provider: 'gemini',
      apiKey: geminiKey,
      model: (process.env.NPC_AI_MODEL || activeGeminiModel || GEMINI_DEFAULT_MODEL).trim(),
    };
  }
  return { provider: 'local', apiKey: '', model: 'local' };
}

export function getResolvedAiConfig() {
  const cfg = resolveAiRuntime();
  return {
    provider: cfg.provider,
    model: cfg.model,
    keyConfigured: Boolean(cfg.apiKey),
  };
}

export function clearNpcReplyCacheForTests() {
  replyCache.clear();
  activeGeminiModel = null;
}

function sanitizeNpcReply(raw, npcName) {
  let txt = String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if ((txt.startsWith('"') && txt.endsWith('"')) || (txt.startsWith('«') && txt.endsWith('»'))) {
    txt = txt.slice(1, -1).trim();
  }
  if (npcName) {
    const escaped = npcName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    txt = txt.replace(new RegExp(`^${escaped}\\s*:\\s*`, 'i'), '').trim();
  }
  return txt.slice(0, 360);
}

function buildGeminiContents(recentHistory = [], userMessage = '') {
  const turns = [];
  for (const h of recentHistory.slice(-4)) {
    const text = String(h?.text || '').trim().slice(0, 260);
    if (!text) continue;
    const role = h.role === 'npc' ? 'model' : 'user';
    if (!turns.length && role === 'model') continue;
    if (turns.length && turns[turns.length - 1].role === role) {
      turns[turns.length - 1].parts[0].text += ` ${text}`;
    } else {
      turns.push({ role, parts: [{ text }] });
    }
  }
  const cleanUser = String(userMessage || '').trim().slice(0, 240);
  if (turns.length && turns[turns.length - 1].role === 'user') {
    turns[turns.length - 1].parts[0].text = cleanUser;
  } else {
    turns.push({ role: 'user', parts: [{ text: cleanUser }] });
  }
  return turns;
}

function buildSystemPrompt(persona, perception, mem) {
  const stockTxt = perception.stock.length
    ? perception.stock.map(s => `${s.name} (${s.price} oro, stock físico: ${s.stock ?? s.available}/${s.max}, disponible: ${s.available}, reservado: ${s.reserved ?? 0})`).join('; ')
    : 'No vende artículos directamente.';
  const buyTxt = perception.buyOffers?.length
    ? `Materias primas que comprás hoy (caja real del taller: ${perception.npcGold ?? 0} oro): ` + perception.buyOffers.map(b => `${b.name} a ${b.unitPrice} oro c/u (te caben ${b.roomLeft}${b.urgent ? ', URGENTE' : ''})`).join('; ')
    : '';
  const shortageTxt = perception.shortages?.length
    ? `Faltantes reales en tu taller que frenan producción: ` + perception.shortages.map(s => `${s.name} (tenés ${s.have}, necesitás ${s.need})`).join('; ')
    : '';
  const contract = perception.contract;
  const contractTxt = contract
    ? `Encargo autoritativo: estado ${contract.status}; solicita ${contract.request.qty} ${contract.request.name} y ofrece ${contract.reward.qty} ${contract.reward.name}; vence en ${contract.remainingSec} segundos de juego.${contract.counterOffer ? ` Única contraoferta permitida: ${contract.counterOffer.request.qty} ${contract.counterOffer.request.name} por ${contract.counterOffer.reward.qty} ${contract.counterOffer.reward.name}.` : ''}`
    : 'No hay un encargo económico disponible para este jugador en este momento.';
  const provTxt = perception.provenanceHighlights?.length
    ? `Procedencia real de piezas en tu mostrador: ` + perception.provenanceHighlights.map(p => {
        const who = p.crafter ? `fabricado por ${p.crafter}` : p.originActor ? `obtenido por ${p.originActor}` : `origen ${p.originKind}`;
        return `${p.name} (${who}${p.materialsText ? `; insumos: ${p.materialsText}` : ''})`;
      }).join(' | ')
    : '';
  const relsTxt = mem.npcRelations.map(r => `${r.otherName} (${r.otherRole}): ${r.kind} (${r.score}/100) - ${r.note}`).join(' | ');
  const memsTxt = mem.playerMemories.length
    ? mem.playerMemories.map(m => `- ${m.summary}`).join('\n')
    : '- Es la primera vez que hablan en detalle.';
  const evtsTxt = mem.worldEvents.length
    ? mem.worldEvents.map(e => `- ${e.summary}`).join('\n')
    : '- El pueblo estuvo tranquilo recientemente.';

  const bankTxt = perception.bankInfo
    ? `Banco Real: depósitos totales ${perception.bankInfo.totalDeposits} oro, bóveda ${perception.bankInfo.cashPool} oro, prestable ${perception.bankInfo.lendable} oro (reserva ${perception.bankInfo.reserveRatioPct}%). Préstamos iniciales entregados: ${perception.bankInfo.starterDisbursed} oro, devueltos: ${perception.bankInfo.starterRepaid} oro.`
    : '';
  const priestTxt = perception.priestInfo
    ? `Parroquia: tareas disponibles (${perception.priestInfo.availableTasks.map(t => `${t.id}:${t.title}`).join(', ') || 'ninguna'}), activas (${perception.priestInfo.activeTasks.map(t => t.title).join(', ') || 'ninguna'}), reconocimiento del jugador: ${perception.priestInfo.playerRep}.`
    : '';
  const unknownHints = persona.unknownTopics && Object.keys(persona.unknownTopics).length
    ? `Límites de conocimiento (si preguntan por estos rubros ajenos, no inventes y derivá al vecino indicado): ${Object.entries(persona.unknownTopics).map(([k, v]) => `${k} -> ${v}`).join(' | ')}`
    : '';

  return [
    `Sos ${persona.name}, ${persona.role} de ${persona.age} años en el asentamiento medieval de Isla Primitiva.`,
    `Personalidad: ${persona.traits.join(', ')}. Estilo al hablar: ${persona.speechStyle}`,
    `Historia: ${persona.backstory}`,
    `Temas que dominás: ${persona.knows.join(', ')}.`,
    unknownHints,
    `Regla de verosimilitud: NO sos un asistente de IA moderno ni menciones prompts, modelos ni sistemas. Hablá siempre en español natural medieval/rioplatense sobrio, en 1 a 3 frases cortas y vivas.`,
    `Regla económica y de seguridad estricta: NUNCA inventes oro, precios, productos, stock, procedencias, fabricantes, faltantes, misiones ni favores, y NUNCA digas que ya entregaste oro u objetos por chat (toda compra, venta o préstamo se hace solo mediante la interfaz del juego). Usá únicamente los datos reales de abajo.`,
    `Para encargos, solo podés describir los términos exactos del encargo autoritativo. Nunca ofrezcas oro ni cambies cantidades o recompensas por tu cuenta; la contraoferta solo puede usar los términos autorizados indicados arriba.`,
    `Estado actual del mundo: ${perception.season}, ${perception.time.phase} (${String(perception.time.hour).padStart(2, '0')}:${String(perception.time.minute).padStart(2, '0')}), clima ${perception.weather.name} (${perception.weather.temp}°C). Ánimo tuyo: ${mem.state.mood}, actividad: ${mem.state.activity}. Peligros cerca: ${perception.dangers.length ? perception.dangers.map(d => d.type).join(', ') : 'ninguno'}.`,
    `Tu stock real: ${stockTxt}`,
    buyTxt,
    shortageTxt,
    contractTxt,
    provTxt,
    bankTxt,
    priestTxt,
    `Relaciones con otros vecinos: ${relsTxt}`,
    `Jugador presente: ${perception.playerInfo?.name ?? 'Viajero'} (oficio: ${perception.playerInfo?.profession ?? 'viajero'}, nivel ${perception.playerInfo?.level ?? 1}, relación: ${mem.relation.label}, confianza ${mem.relation.trust}, compras previas: ${mem.relation.trades_count}, favores: ${mem.relation.favors_done}, multa criminal: ${perception.playerInfo?.bounty ?? 0}).`,
    `Recuerdos con este jugador:\n${memsTxt}`,
    `Sucesos recientes del pueblo:\n${evtsTxt}`,
    `Respondé únicamente con el diálogo del personaje en texto plano sin comillas ni prefijo de nombre (máx. 320 caracteres).`,
  ].filter(Boolean).join('\n');
}

async function callGeminiModel({ apiKey, model, systemPrompt, contents, maxOutputTokens, includeTemp = true }) {
  const customEndpoint = (process.env.NPC_AI_ENDPOINT || '').trim();
  const baseUrl = (process.env.NPC_AI_GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const url = customEndpoint || `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;

  const generationConfig = { maxOutputTokens };
  if (includeTemp) generationConfig.temperature = 0.7;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), GEMINI_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig,
      }),
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function callExternalLlm(systemPrompt, userMessage, recentHistory = [], opts = {}) {
  const { provider, apiKey, model } = resolveAiRuntime();
  if (!provider || provider === 'local') return null;
  if ((provider === 'gemini' || provider === 'openai') && !apiKey) return null;

  const quota = canCallExternalAi(opts.db, opts.playerKey || 'anon');
  if (!quota.ok) return { skippedReason: quota.reason };
  const maxOutputTokens = quota.limits?.maxOutputTokens ?? getQuotaLimits().maxOutputTokens;

  try {
    if (provider === 'gemini') {
      const contents = buildGeminiContents(recentHistory, userMessage);
      const customEndpoint = (process.env.NPC_AI_ENDPOINT || '').trim();
      const candidates = customEndpoint
        ? [model]
        : [...new Set([model, ...GEMINI_FALLBACK_MODELS])];

      for (const candidate of candidates) {
        let resp = await callGeminiModel({
          apiKey,
          model: candidate,
          systemPrompt,
          contents,
          maxOutputTokens,
          includeTemp: true,
        });

        // Algunos modelos Flash-Lite nuevos rechazan parámetros custom de sampling (400): reintentar limpio.
        if (!resp.ok && resp.status === 400 && /temperature|top_?p|top_?k|generationConfig/i.test(JSON.stringify(resp.data || ''))) {
          resp = await callGeminiModel({
            apiKey,
            model: candidate,
            systemPrompt,
            contents,
            maxOutputTokens,
            includeTemp: false,
          });
        }

        if (resp.ok) {
          const parts = resp.data?.candidates?.[0]?.content?.parts || [];
          const rawText = parts.map(p => p?.text || '').join(' ').trim();
          const cleaned = sanitizeNpcReply(rawText, opts.npcName);
          if (cleaned) {
            activeGeminiModel = candidate;
            const usage = resp.data?.usageMetadata || {};
            const inputTokens = usage.promptTokenCount ?? Math.ceil((systemPrompt.length + userMessage.length) / 4);
            const outputTokens = usage.candidatesTokenCount ?? Math.ceil(cleaned.length / 4);
            recordExternalAiCall(opts.db, {
              playerKey: opts.playerKey || 'anon',
              model: candidate,
              inputTokens,
              outputTokens,
            });
            return { text: cleaned, source: 'gemini', model: candidate, inputTokens, outputTokens };
          }
          continue;
        }

        if (resp.status === 404) {
          continue; // probar siguiente modelo candidato
        }
        recordExternalAiError(resp.status);
        return null;
      }
      return null;
    }

    if (provider === 'openai' || provider === 'ollama') {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), GEMINI_TIMEOUT_MS);
      try {
        const url = process.env.NPC_AI_ENDPOINT || (provider === 'ollama' ? 'http://127.0.0.1:11434/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions');
        const headers = { 'Content-Type': 'application/json' };
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
        const messages = [
          { role: 'system', content: systemPrompt },
          ...recentHistory.slice(-4).map(h => ({ role: h.role === 'npc' ? 'assistant' : 'user', content: h.text })),
          { role: 'user', content: userMessage },
        ];
        const res = await fetch(url, {
          method: 'POST',
          signal: ctrl.signal,
          headers,
          body: JSON.stringify({ model, messages, max_tokens: maxOutputTokens, temperature: 0.7 }),
        });
        if (!res.ok) {
          recordExternalAiError(res.status);
          return null;
        }
        const data = await res.json();
        const cleaned = sanitizeNpcReply(data?.choices?.[0]?.message?.content, opts.npcName);
        if (!cleaned) return null;
        recordExternalAiCall(opts.db, {
          playerKey: opts.playerKey || 'anon',
          model,
          inputTokens: data?.usage?.prompt_tokens ?? Math.ceil((systemPrompt.length + userMessage.length) / 4),
          outputTokens: data?.usage?.completion_tokens ?? Math.ceil(cleaned.length / 4),
        });
        return { text: cleaned, source: provider, model };
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {
    recordExternalAiError(500);
    return null;
  }
  return null;
}

// Motor medieval de respaldo determinista/contextual (funciona 100% sin API externa ni latencia)
export function generateMedievalFallback(persona, perception, mem, rawText) {
  const q = norm(rawText);
  const pName = perception.playerInfo?.name ?? 'viajero';
  const rel = mem.relation;
  const knownBefore = (rel.interactions ?? 0) > 0;
  const friendlyPrefix = rel.trust >= 20 ? `${pName}, qué gusto verte de nuevo. ` : knownBefore ? `${pName}, ` : '';
  const actions = [];

  // Reacción a criminal buscado
  if ((perception.playerInfo?.bounty ?? 0) > 0 && /ayuda|trabajo|prestamo|credito|amigo/.test(q)) {
    return {
      text: `${pName}, escuché que la Guardia te anda buscando por una multa de ${perception.playerInfo.bounty} oro. Arreglá primero tus cuentas con la plaza antes de pedirme favores.`,
      actions: [],
      source: 'local',
    };
  }

  // 1) Promesas detectadas
  if (/promet|te juro|volvere|te traere|te pago|te devuelvo/.test(q)) {
    return {
      text: `${friendlyPrefix}guardo tu palabra en mi memoria. En este pueblo la palabra empeñada vale tanto como el hierro templado.`,
      actions: [],
      promiseDetected: rawText.trim().slice(0, 140),
      trustDelta: 2,
      source: 'local',
    };
  }

  // 2) Pregunta por otro NPC / comerciante
  const mentionedNpc = Object.values(CITY_NPC_BY_ID).find(n => n.id !== persona.id && (q.includes(norm(n.name)) || q.includes(norm(n.role))));
  if (mentionedNpc || /otro comerciante|vecino|que opinas/.test(q)) {
    const targetRel = mentionedNpc
      ? mem.npcRelations.find(r => r.other_npc_id === mentionedNpc.id)
      : mem.npcRelations[0];
    if (targetRel) {
      const tone = targetRel.kind === 'amistad' ? 'Es buena gente y le tengo aprecio.'
        : targetRel.kind === 'confianza' ? 'Me inspira respeto y confianza.'
        : targetRel.kind === 'rivalidad' ? 'Tenemos nuestras discusiones, aunque respeto su oficio.'
        : targetRel.kind === 'desconfianza' ? 'No termino de fiarme del todo, la verdad.'
        : 'Hacemos trato frecuente en la plaza.';
      return {
        text: `${friendlyPrefix}¿${targetRel.otherName}, ${targetRel.otherRole.toLowerCase()}? ${tone} ${targetRel.note}`,
        actions: [],
        source: 'local',
      };
    }
  }

  // 3) Preguntas fuera del dominio de la profesión (respetando ignorancia realista)
  if (/hierro|mina|veta|pico|forja|espada|armadura|lingote/.test(q) && persona.unknownTopics?.mineria) {
    return { text: `${friendlyPrefix}${persona.unknownTopics.mineria}`, actions: [], source: 'local' };
  }
  if (/pesca|pez|cana|red|salmon|trucha|muelle/.test(q) && persona.unknownTopics?.pesca) {
    return { text: `${friendlyPrefix}${persona.unknownTopics.pesca}`, actions: [], source: 'local' };
  }
  if (/semilla|trigo|zanahoria|cultiv|huerta|pan/.test(q) && persona.unknownTopics?.agricultura) {
    return { text: `${friendlyPrefix}${persona.unknownTopics.agricultura}`, actions: [], source: 'local' };
  }
  if (/banco|prestamo|interes|plazo fijo|ahorro|cuenta bancaria/.test(q) && persona.unknownTopics?.banca) {
    return { text: `${friendlyPrefix}${persona.unknownTopics.banca}`, actions: [], source: 'local' };
  }
  if (/casa|madera|tabla|carreta|balsa|cerradura/.test(q) && persona.unknownTopics?.construccion) {
    return { text: `${friendlyPrefix}${persona.unknownTopics.construccion}`, actions: [], source: 'local' };
  }

  // 4) Preguntas sobre qué pasó ayer / noticias del pueblo
  if (/que paso|novedad|noticia|ayer|pueblo|ciudad|chisme|rumor/.test(q)) {
    if (mem.worldEvents.length) {
      const latest = mem.worldEvents.slice(0, 2).map(e => e.summary).join(' También supe que ');
      return {
        text: `${friendlyPrefix}por la plaza corre esto: ${latest}. Hoy seguimos en ${perception.season.toLowerCase()}, con clima ${perception.weather.name.toLowerCase()}.`,
        actions: [],
        source: 'local',
      };
    }
    return {
      text: `${friendlyPrefix}el pueblo estuvo calmo últimamente, con este tiempo ${perception.weather.name.toLowerCase()} de ${perception.season.toLowerCase()}. Cada uno anda ocupado en su taller.`,
      actions: [],
      source: 'local',
    };
  }

  // 5) Pregunta por trabajo / encargos / ayuda
  if (/trabajo|encargo|mision|tarea|ayudar|necesit|recompensa|negoci|acepto|entrego|rechazo|trueque|intercambio|traer|traigo|a cambio|ofreces/.test(q)) {
    const contract = perception.contract;
    if (contract?.status === 'available') {
      if (/rechaz/.test(q)) {
        return {
          text: `${friendlyPrefix}de acuerdo, no te insistiré con este pedido. Si cambiás de idea, el encargo dejará de estar disponible para vos.`,
          actions: [{ type: 'reject_contract', contractId: contract.id }],
          source: 'local',
        };
      }
      return {
        text: `${friendlyPrefix}ahora necesito ${contract.request.qty} ${contract.request.name} y puedo ofrecerte ${contract.reward.qty} ${contract.reward.name}, que tengo realmente en el taller. Si te sirve, aceptalo desde aquí; no pago oro por este encargo.`,
        actions: [{ type: 'offer_contract', contractId: contract.id }],
        source: 'local',
      };
    }
    if (contract?.status === 'active') {
      const wantsCounter = /negoci|menos|mitad|cantidad|bajar|aceptas/.test(q);
      if (wantsCounter && contract.counterOffer) {
        return {
          text: `${friendlyPrefix}puedo ajustar una sola vez el trato a ${contract.counterOffer.request.qty} ${contract.counterOffer.request.name} por ${contract.counterOffer.reward.qty} ${contract.counterOffer.reward.name}. La cantidad está limitada a lo que necesito y tengo disponible.`,
          actions: [{ type: 'counter_contract', contractId: contract.id, requestQty: contract.counterOffer.request.qty }],
          source: 'local',
        };
      }
      return {
        text: `${friendlyPrefix}tu encargo sigue pendiente: traeme ${contract.request.qty} ${contract.request.name} y recibirás ${contract.reward.qty} ${contract.reward.name}. Vence en ${Math.ceil(contract.remainingSec / 60)} minutos de juego.`,
        actions: [],
        source: 'local',
      };
    }
    if (contract?.status === 'claimed') {
      return { text: `${friendlyPrefix}otro vecino ya aceptó el encargo que tengo disponible. Cuando cambien mis necesidades prepararé otro, siempre según las existencias reales.`, actions: [{ type: 'open_shop' }], source: 'local' };
    }
    if (contract?.status === 'rejected') {
      return { text: `${friendlyPrefix}ya habías rechazado este encargo. No voy a insistirte con el mismo pedido.`, actions: [], source: 'local' };
    }
    if (perception.contractHistory?.[0]?.status === 'completed') {
      return { text: `${friendlyPrefix}gracias por el encargo anterior; ya recibí esos materiales y no los necesito ahora. Mis nuevas necesidades dependerán del taller y sus existencias.`, actions: [{ type: 'open_shop' }], source: 'local' };
    }
    if (persona.id === 'npc_sacerdote' && perception.priestInfo) {
      const av = perception.priestInfo.availableTasks;
      if (av.length) {
        actions.push({ type: 'offer_task', taskId: av[0].id }, { type: 'open_priest' });
        return {
          text: `${friendlyPrefix}siempre hay manos bienvenidas en la parroquia. Ahora mismo nos vendría muy bien "${av[0].title}"${av[1] ? ` o "${av[1].title}"` : ''}. Es voluntario y la comunidad te lo agradecerá.`,
          actions,
          source: 'local',
        };
      }
      return { text: `${friendlyPrefix}por ahora ya tenés encargos en marcha o recién completados. Descansá en los bancos si lo necesitás.`, actions: [{ type: 'open_priest' }], source: 'local' };
    }
    if (persona.id === 'npc_banquero') {
      actions.push({ type: 'open_bank' });
      return {
        text: `${friendlyPrefix}en el Banco Real no repartimos oro gratis, pero podés crecer minando vetas, fundiendo lingotes o ahorrando en el fondo común (hoy hay ${perception.bankInfo?.lendable ?? 0} oro prestables).`,
        actions,
        source: 'local',
      };
    }
    if (NPC_MERCHANT_IDS_FOR_AI.has(persona.id)) {
      if (perception.buyOffers?.length) {
        const buys = perception.buyOffers.slice(0, 2).map(row => `${row.name} a ${row.unitPrice} oro`).join(' y ');
        return {
          text: `${friendlyPrefix}por ahora no tengo un encargo de trueque con recompensa física disponible. Mis necesidades y existencias cambian con el taller; sí compro ${buys} con el oro real que queda en caja (${perception.npcGold ?? 0}).`,
          actions: [{ type: 'open_sell' }],
          source: 'local',
        };
      }
      return {
        text: `${friendlyPrefix}por ahora no tengo un encargo de trueque disponible: no voy a prometer materiales ni recompensas que no estén en mi inventario.`,
        actions: [{ type: 'open_shop' }],
        source: 'local',
      };
    }
    const lowStock = perception.stock.find(s => s.available <= 2);
    if (perception.shortages?.length) {
      actions.push({ type: 'open_sell' });
      const topShort = perception.shortages.slice(0, 2).map(s => `${s.name} (tengo ${s.have}/${s.need})`).join(' y ');
      return {
        text: `${friendlyPrefix}me están faltando insumos reales para seguir produciendo: ${topShort}. Tengo ${perception.npcGold ?? 0} oro en caja para comprarle a quien me traiga mercadería.`,
        actions,
        source: 'local',
      };
    }
    actions.push({ type: 'open_shop' });
    if (perception.buyOffers?.length) actions.push({ type: 'open_sell' });
    return {
      text: `${friendlyPrefix}mi principal necesidad ahora es ${persona.needs[0]}. ${lowStock ? `Me queda poco stock de ${lowStock.name} (${lowStock.available} u.), así que toda actividad comercial ayuda.` : 'Si buscás encargos comunitarios, Padre Anselmo suele tener pedidos en la iglesia.'}`,
      actions,
      source: 'local',
    };
  }

  // 5b) Pregunta sobre procedencia / historia de una pieza o qué materias primas compra el taller
  if (/procedencia|historia|quien fabrico|quien hizo|origen|linaje/.test(q) && perception.provenanceHighlights?.length) {
    const p = perception.provenanceHighlights[0];
    const who = p.crafter ? `fabricado por ${p.crafter}` : p.originActor ? `obtenido por ${p.originActor}` : `de origen ${p.originKind}`;
    const mat = p.materialsText ? ` con ${p.materialsText}` : '';
    return {
      text: `${friendlyPrefix}cada pieza en mi mostrador tiene historia real: por ejemplo, ${p.name} fue ${who}${mat}. Podés abrir su ficha de Historia antes de comprar.`,
      actions: [{ type: 'open_shop' }],
      source: 'local',
    };
  }
  if (/venderte|te vendo|que compras|faltante|insumo|materia prima|necesitas comprar/.test(q) && perception.buyOffers?.length) {
    const list = perception.buyOffers.slice(0, 3).map(b => `${b.name} a ${b.unitPrice} oro`).join(', ');
    const shortNote = perception.shortages?.length ? ` Me urge conseguir ${perception.shortages[0].name}.` : '';
    return {
      text: `${friendlyPrefix}hoy tengo ${perception.npcGold ?? 0} oro en caja y compro ${list}.${shortNote}`,
      actions: [{ type: 'open_sell' }],
      source: 'local',
    };
  }

  // 6) Preguntas específicas por oficio con datos reales
  if (persona.id === 'npc_banquero' && /banco|oro|prestamo|inicial|ahorro|deposito|reserva|liquidez|deuda/.test(q)) {
    const b = perception.bankInfo;
    actions.push({ type: 'open_bank' });
    const pb = b?.playerBank;
    const myLine = pb?.activeDebt > 0
      ? `Tenés una deuda activa de ${pb.activeDebt} oro (podés devolver total o parcialmente cuando gustes).`
      : pb?.hasAccount
        ? `Tu cuenta disponible registra ${pb.demandBal} oro y ${pb.creditScore} puntos de crédito.`
        : 'Todavía no abriste cuenta personal conmigo.';
    return {
      text: `${friendlyPrefix}en el Banco Real cada moneda tiene respaldo real: hay ${b?.totalDeposits ?? 0} oro depositados, ${b?.cashPool ?? 0} en bóveda y ${b?.lendable ?? 0} prestables respetando la reserva del ${b?.reserveRatioPct ?? 30}%. ${myLine}`,
      actions,
      source: 'local',
    };
  }

  // Consulta por un ítem concreto de su tienda o precios/stock
  const askedItem = perception.stock.find(s => q.includes(norm(s.name)) || q.includes(norm(s.item.replace(/_/g, ' '))));
  if (askedItem || /precio|vendes|stock|comprar|mercaderia|tenes/.test(q)) {
    if (askedItem) {
      if (askedItem.available > 0) {
        actions.push({ type: 'suggest_item', item: askedItem.item });
        return {
          text: `${friendlyPrefix}sí, tengo ${askedItem.name}: hay ${askedItem.stock ?? askedItem.available} de ${askedItem.max} unidades físicas; ${askedItem.available} están disponibles y ${askedItem.reserved ?? 0} reservadas para encargos. El precio es ${askedItem.price} oro cada una.`,
          actions,
          source: 'local',
        };
      }
      if ((askedItem.stock ?? 0) > 0) {
        return {
          text: `${friendlyPrefix}tengo ${askedItem.stock} ${askedItem.name}, pero están reservadas para un encargo activo y no puedo venderlas ahora.`,
          actions: [],
          source: 'local',
        };
      }
      return {
        text: `${friendlyPrefix}de ${askedItem.name} me quedé sin existencias por ahora (0/${askedItem.max}). Volvé más tarde cuando reponga del taller.`,
        actions: [{ type: 'open_shop' }],
        source: 'local',
      };
    }
    if (perception.stock.length) {
      const avail = perception.stock.filter(s => s.available > 0).slice(0, 3);
      actions.push({ type: 'open_shop' });
      if (avail[0]) actions.push({ type: 'suggest_item', item: avail[0].item });
      return {
        text: avail.length
          ? `${friendlyPrefix}en el mostrador hoy te puedo ofrecer ${avail.map(s => `${s.name} a ${s.price} oro (${s.available} u.)`).join(', ')}.`
          : `${friendlyPrefix}hoy me vaciaron el puesto; necesito tiempo para reponer mercadería.`,
        actions,
        source: 'local',
      };
    }
  }

  // Consejo de su especialidad (ej. "¿Dónde conseguir hierro?" a Borin)
  if (persona.id === 'npc_herrero' && /hierro|oro|veta|mina|donde|conseguir|forja/.test(q)) {
    actions.push({ type: 'open_shop' });
    return {
      text: `${friendlyPrefix}si buscás hierro u oro, subí hacia las zonas montañosas y cuevas lejos de la plaza con un buen pico. Las vetas de oro son escasas y se agotan, así que cuidá cada lingote que fundas en el horno.`,
      actions,
      source: 'local',
    };
  }
  if (persona.id === 'npc_pescador' && /pesca|donde|pez|muelle|cana|red/.test(q)) {
    actions.push({ type: 'open_shop' });
    return {
      text: `${friendlyPrefix}desde este muelle del este salen buenas piezas con paciencia y buena caña; para cardúmenes grandes necesitás bote y red en aguas profundas, siempre cuidando no agotar el banco.`,
      actions,
      source: 'local',
    };
  }
  if (persona.id === 'npc_agricultor' && /semilla|cultiv|regar|trigo|zanahoria|donde/.test(q)) {
    actions.push({ type: 'open_shop' });
    return {
      text: `${friendlyPrefix}sin agua ningún brote levanta cabeza: llená tu cantimplora en la costa o el río y regá tus surcos seguido. En ${perception.season.toLowerCase()} conviene vigilar los cambios de temperatura.`,
      actions,
      source: 'local',
    };
  }
  if (persona.id === 'npc_carpintero' && /madera|casa|barco|carreta|cerradura|construir/.test(q)) {
    actions.push({ type: 'open_shop' });
    return {
      text: `${friendlyPrefix}la buena madera sobra en el bosque, pero las tablas firmes y las cerraduras requieren taller. Nunca dejes un cofre ni una puerta sin cerrojo fuera de la plaza.`,
      actions,
      source: 'local',
    };
  }

  // 7) Pregunta por preocupación / ánimo / clima / peligro
  if (/preocupad|como estas|como andas|que tal|hola|buen|clima|lluvia|tormenta|peligro|lobo/.test(q)) {
    const dangerTxt = perception.dangers.length ? 'Ando alerta porque se escucharon lobos cerca del pueblo. ' : '';
    const weatherTxt = perception.weather.storm
      ? 'Esta tormenta no da tregua y complica el trabajo afuera. '
      : perception.weather.rain
        ? 'Con esta lluvia hay que cuidar el equipo de la humedad. '
        : perception.weather.snow
          ? 'El frío de la nevada cala hasta los huesos. '
          : `Con esta ${perception.time.phase.toLowerCase()} de ${perception.season.toLowerCase()} se trabaja bien. `;
    const memTxt = rel.favors_done > 0
      ? 'Todavía recuerdo la mano que diste hace poco, te lo agradezco de verdad.'
      : rel.trades_count > 0
        ? `Ya hicimos ${rel.trades_count} trato(s) juntos y se agradece a los clientes fieles.`
        : `Estoy ocupado con mi meta de ${persona.goals[0]}.`;
    return {
      text: `${friendlyPrefix}${dangerTxt}${weatherTxt}${memTxt}`,
      actions: [],
      source: 'local',
    };
  }

  // 8) Pregunta sobre recuerdos / quién soy
  if (/acordas|recuerdas|quien soy|me conoces/.test(q)) {
    if (mem.playerMemories.length) {
      return {
        text: `${friendlyPrefix}claro que te recuerdo, ${pName}. Tengo presente esto: ${mem.playerMemories[0].summary}. Nuestra relación es de ${rel.label.toLowerCase()}.`,
        actions: [],
        source: 'local',
      };
    }
    return {
      text: `Aún nos estamos conociendo, ${pName}. Soy ${persona.name}, ${persona.role.toLowerCase()} del asentamiento; con el trato y los hechos nos iremos ganando confianza.`,
      actions: [],
      source: 'local',
    };
  }

  // Respuesta abierta en personaje
  const fallbackTopic = mem.playerMemories.length
    ? `Por cierto, aún recuerdo que ${mem.playerMemories[0].summary.toLowerCase()}.`
    : `Mi oficio es ${persona.role.toLowerCase()} y hoy ando enfocado en ${persona.needs[0]}.`;
  return {
    text: `${friendlyPrefix}te escucho, ${pName}. En ${perception.season.toLowerCase()} (${perception.weather.name.toLowerCase()}) cada vecino hace su parte. ${fallbackTopic}`,
    actions: persona.id === 'npc_banquero' ? [{ type: 'open_bank' }] : persona.id === 'npc_sacerdote' ? [{ type: 'open_priest' }] : [{ type: 'open_shop' }],
    source: 'local',
  };
}

export async function generateNpcReply(persona, perception, mem, userText, recentHistory = [], opts = {}) {
  const runtimeCfg = resolveAiRuntime();
  const providerSig = `${runtimeCfg.provider}:${runtimeCfg.model}`;
  const contract = perception.contract;
  const contractSig = contract
    ? `${contract.id}:${contract.status}:${contract.request.qty}:${contract.reward.qty}:${contract.remainingSec}`
    : `none:${perception.contractHistory?.[0]?.status ?? ''}`;
  const stockSig = `${perception.stock.map(s => `${s.item}:${s.available}`).join(',')}|${contractSig}`;
  const playerKey = String(opts.playerKey ?? perception.playerInfo?.id ?? 'anon');
  const key = cacheKey(persona.id, playerKey, userText, stockSig, providerSig);
  const cached = replyCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { ...cached.val, cached: true };
  }

  const systemPrompt = buildSystemPrompt(persona, perception, mem);
  const fb = generateMedievalFallback(persona, perception, mem, userText);
  const contractTopic = /trabajo|encargo|mision|necesit|recompensa|negoci|entreg|rechaz|acept|trueque|intercambio|traer|traigo|a cambio|ofreces/.test(norm(userText));
  const ext = contractTopic ? null : await callExternalLlm(systemPrompt, userText, recentHistory, {
    db: opts.db,
    playerKey,
    npcName: persona.name,
  });

  const result = ext && ext.text
    ? {
        text: contractTopic ? fb.text : ext.text,
        actions: fb.actions,
        promiseDetected: fb.promiseDetected,
        trustDelta: fb.trustDelta,
        source: contractTopic ? 'local' : ext.source,
        model: ext.model,
        inputTokens: ext.inputTokens,
        outputTokens: ext.outputTokens,
      }
    : { ...fb, fallbackReason: ext?.skippedReason ?? undefined };

  replyCache.set(key, { at: Date.now(), val: result });
  if (replyCache.size > 200) {
    const oldestKey = replyCache.keys().next().value;
    replyCache.delete(oldestKey);
  }
  return result;
}
