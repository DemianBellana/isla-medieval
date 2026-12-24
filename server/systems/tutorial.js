// Sistema autoritativo del Tutorial Opcional de 10 Misiones y enlace atómico con el Préstamo Inicial del Banco Real.
// Persistente por jugador en servidor (SQLite); nunca usa localStorage ni crea oro artificial.
import { TUTORIAL_MISSIONS, TUTORIAL_BY_ID, GUIDE_DIALOGUE } from '../../shared/tutorial.js';
import { BANK_CONFIG, WORLD_WEEK_SECONDS } from '../../shared/bank.js';
import { ITEMS, PIECES, itemEquipSlot } from '../../shared/data.js';
import { SPAWN } from '../../shared/world.js';

const fail = msg => { throw new Error(msg); };

const isWeaponItem = k => {
  const d = ITEMS[k];
  return Boolean(d && (d.cat === 'arma' || d.tool === 'caza' || d.tool === 'arbol' || d.dmg >= 14));
};
const isCombatWeapon = k => {
  const d = ITEMS[k];
  return Boolean(d && (d.cat === 'arma' || d.tool === 'caza'));
};
const countInvMatching = (inv, fn) => {
  let total = 0;
  for (const [k, q] of Object.entries(inv ?? {})) {
    if (q > 0 && fn(k)) total += q;
  }
  return total;
};

export const tutorialSystem = {
  ensureTutorial(c) {
    if (!c.tutorial || typeof c.tutorial !== 'object') {
      c.tutorial = {
        status: 'unoffered', // 'unoffered' | 'declined' | 'active' | 'paused' | 'completed'
        step: 0,             // 1..10 cuando está activo o pausado
        progress: {},        // objectiveId -> count
        completed: [],       // ids de misiones completadas
        startedAt: null,
        finishedAt: null,
        starterLoanStatus: null, // 'granted' | 'no_funds' | 'already_claimed'
        welcomed: false,
      };
    }
    c.tutorial.progress ??= {};
    if (!Array.isArray(c.tutorial.completed)) c.tutorial.completed = [];
    return c.tutorial;
  },

  tutorialSummary(c) {
    const tut = this.ensureTutorial(c);
    this.tickBank?.();
    const cur = tut.step >= 1 && tut.step <= TUTORIAL_MISSIONS.length ? TUTORIAL_BY_ID[tut.step] : null;
    const starterRow = this.store?.db?.prepare(`
      SELECT s.loan_id, s.principal, s.repaid_amount, s.status, s.initial_interest_cents, s.initial_debt_cents,
             s.repaid_principal_cents, s.repaid_interest_cents, s.last_interest_world_time, s.weeks_processed,
             l.principal_cents, l.interest_cents, l.weekly_rate, l.world_time_start
      FROM bank_starter_loans s
      LEFT JOIN bank_loans l ON l.id = s.loan_id
      WHERE s.account_id = ?
    `).get(c.account) ?? null;
    const worldNow = Number(this.time) || 0;
    const nextWT = starterRow ? (Number(starterRow.last_interest_world_time) || 0) + WORLD_WEEK_SECONDS : 0;
    const principalCents = starterRow?.status === 'paid' ? 0 : (starterRow?.principal_cents ?? 0);
    const interestCents = starterRow?.status === 'paid' ? 0 : (starterRow?.interest_cents ?? 0);
    return {
      status: tut.status,
      step: tut.step,
      total: TUTORIAL_MISSIONS.length,
      completed: tut.completed,
      progress: tut.progress,
      starterLoanStatus: tut.starterLoanStatus,
      starterLoan: starterRow ? {
        loanId: starterRow.loan_id,
        principal: starterRow.principal,
        initialInterestCents: starterRow.initial_interest_cents ?? 1500,
        initialDebtCents: starterRow.initial_debt_cents ?? 11500,
        weeklyRate: starterRow.weekly_rate ?? BANK_CONFIG.starterWeeklyRate,
        principalRemainingCents: principalCents,
        interestRemainingCents: interestCents,
        currentDebtCents: principalCents + interestCents,
        repaid: starterRow.repaid_amount,
        repaidPrincipalCents: starterRow.repaid_principal_cents ?? 0,
        repaidInterestCents: starterRow.repaid_interest_cents ?? 0,
        remaining: Math.ceil((principalCents + interestCents) / 100),
        weeksProcessed: starterRow.weeks_processed ?? 0,
        lastInterestWorldTime: starterRow.last_interest_world_time ?? 0,
        nextInterestWorldTime: nextWT,
        secondsToNextWeek: starterRow.status === 'active' ? Math.max(0, Math.ceil(nextWT - worldNow)) : 0,
        status: starterRow.status,
      } : null,
      currentMission: cur ? {
        id: cur.id,
        title: cur.title,
        desc: cur.desc,
        guideNpc: cur.guideNpc,
        reward: cur.reward,
        objectives: cur.objectives.map(o => ({
          id: o.id,
          label: o.label,
          cur: Math.min(o.target, tut.progress[o.id] ?? 0),
          target: o.target,
          done: (tut.progress[o.id] ?? 0) >= o.target,
        })),
      } : null,
      missions: TUTORIAL_MISSIONS.map(m => ({
        id: m.id,
        title: m.title,
        desc: m.desc,
        reward: m.reward,
        state: tut.completed.includes(m.id) ? 'done'
          : (tut.status === 'active' || tut.status === 'paused') && tut.step === m.id ? 'active'
          : 'locked',
        objectives: m.objectives.map(o => ({
          id: o.id,
          label: o.label,
          cur: tut.completed.includes(m.id) ? o.target : Math.min(o.target, tut.progress[o.id] ?? 0),
          target: o.target,
          done: tut.completed.includes(m.id) || (tut.progress[o.id] ?? 0) >= o.target,
        })),
      })),
    };
  },

  _setObjMin(tut, objId, value, target) {
    const prev = tut.progress[objId] ?? 0;
    const next = Math.min(target, Math.max(prev, value));
    if (next > prev) {
      tut.progress[objId] = next;
      return true;
    }
    return false;
  },

  _addObj(tut, objId, delta, target) {
    if (!delta || delta <= 0) return false;
    const prev = tut.progress[objId] ?? 0;
    if (prev >= target) return false;
    tut.progress[objId] = Math.min(target, prev + delta);
    return tut.progress[objId] > prev;
  },

  _syncStateObjectives(c) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return false;
    const cur = TUTORIAL_BY_ID[tut.step];
    if (!cur) return false;
    const inv = c.inv ?? {};
    const gear = this.ensureGear ? this.ensureGear(c) : (c.gear ?? {});
    let changed = false;

    if (cur.id === 1) {
      if (Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z) > SPAWN.r + 2) {
        changed = this._setObjMin(tut, 'leave_town', 1, 1) || changed;
      }
    } else if (cur.id === 2) {
      if (countInvMatching(inv, k => k === 'hacha' || k.startsWith('hacha_')) > 0) {
        changed = this._setObjMin(tut, 'craft_hacha', 1, 1) || changed;
      }
      if (countInvMatching(inv, k => k === 'pico' || k.startsWith('pico_')) > 0) {
        changed = this._setObjMin(tut, 'craft_pico', 1, 1) || changed;
      }
    } else if (cur.id === 3) {
      const foodCount = countInvMatching(inv, k => (ITEMS[k]?.food ?? 0) > 0);
      if (foodCount > 0) changed = this._setObjMin(tut, 'get_food', foodCount, 3) || changed;
    } else if (cur.id === 4) {
      const wood = inv.madera ?? 0;
      const fiber = (inv.fibra ?? 0) + (inv.cuerda ?? 0) * 2;
      const hide = (inv.piel ?? 0) + (inv.cuero ?? 0);
      if (wood > 0) changed = this._setObjMin(tut, 'have_wood', wood, 8) || changed;
      if (fiber > 0) changed = this._setObjMin(tut, 'have_fiber', fiber, 8) || changed;
      if (hide > 0) changed = this._setObjMin(tut, 'get_hide', hide, 4) || changed;
    } else if (cur.id === 5) {
      const hasChest = countInvMatching(inv, k => itemEquipSlot(k) === 'chest') > 0 || Boolean(gear.chest);
      const hasLegs = countInvMatching(inv, k => itemEquipSlot(k) === 'legs') > 0 || Boolean(gear.legs);
      if (hasChest) changed = this._setObjMin(tut, 'craft_chest', 1, 1) || changed;
      if (hasLegs) changed = this._setObjMin(tut, 'craft_legs', 1, 1) || changed;
      if (gear.chest && gear.legs) changed = this._setObjMin(tut, 'equip_clothes', 1, 1) || changed;
    } else if (cur.id === 6) {
      const hasBoots = countInvMatching(inv, k => itemEquipSlot(k) === 'feet') > 0 || Boolean(gear.feet);
      const hasHelm = countInvMatching(inv, k => itemEquipSlot(k) === 'head') > 0 || Boolean(gear.head);
      if (hasBoots) changed = this._setObjMin(tut, 'have_boots', 1, 1) || changed;
      if (hasHelm) changed = this._setObjMin(tut, 'have_helm', 1, 1) || changed;
      if (gear.feet && gear.head) changed = this._setObjMin(tut, 'equip_boots_helm', 1, 1) || changed;
    } else if (cur.id === 7) {
      const hasShield = countInvMatching(inv, k => itemEquipSlot(k) === 'offHand') > 0 || Boolean(gear.offHand);
      const hasWeapon = countInvMatching(inv, isCombatWeapon) > 0 || (gear.mainHand && isWeaponItem(gear.mainHand));
      if (hasShield) changed = this._setObjMin(tut, 'have_shield', 1, 1) || changed;
      if (hasWeapon) changed = this._setObjMin(tut, 'have_weapon', 1, 1) || changed;
      if (gear.offHand && gear.mainHand && isWeaponItem(gear.mainHand)) {
        changed = this._setObjMin(tut, 'equip_combat', 1, 1) || changed;
      }
    }
    return changed;
  },

  _checkTutorialCompletion(c) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return false;
    let completedAny = false;
    const sess = this.online?.get(c.id);

    // Ciclo controlado: permite avanzar si al pasar de misión ya cumple objetivos de estado
    for (let guard = 0; guard < 4; guard++) {
      const cur = TUTORIAL_BY_ID[tut.step];
      if (!cur) break;
      const allDone = cur.objectives.every(o => (tut.progress[o.id] ?? 0) >= o.target);
      if (!allDone) break;
      if (tut.completed.includes(cur.id)) {
        if (tut.step < TUTORIAL_MISSIONS.length) tut.step++;
        else { tut.status = 'completed'; tut.finishedAt = Date.now(); }
        break;
      }

      tut.completed.push(cur.id);
      completedAny = true;

      // Recompensa moderada en XP y materiales básicos (CERO oro artificial)
      const rw = cur.reward ?? {};
      if (rw.xp > 0 && this.grantXp) {
        this.grantXp(c, rw.xp, `misión ${cur.id}: ${cur.title}`, 'tutorial');
      }
      const rewardLabels = [];
      if (rw.items) {
        for (const [k, q] of Object.entries(rw.items)) {
          if (!ITEMS[k] || q <= 0) continue;
          c.inv[k] = (c.inv[k] ?? 0) + q;
          this.provMint?.('player', c.id, k, q, {
            holderName: c.name,
            originKind: 'tutorial_reward',
            actorKind: 'npc',
            actorId: 'npc_guia',
            actorName: 'Maese Aldric',
            note: `Recompensa Misión ${cur.id}: ${cur.title}`,
          });
          rewardLabels.push(`${q} ${ITEMS[k].n}`);
        }
      }
      const rwTxt = [rw.xp ? `+${rw.xp} XP` : '', ...rewardLabels].filter(Boolean).join(', ');
      if (sess) {
        this.note(sess, `Misión ${cur.id}/10 completada: ${cur.title}${rwTxt ? ` (${rwTxt})` : ''}`);
      }

      this.recordNpcInteractionEvent?.('npc_guia', c, {
        kind: 'tutorial',
        summary: `${c.name} completó la Misión ${cur.id}: ${cur.title}`,
        importance: cur.id === 10 ? 5 : 3,
        trustDelta: cur.id === 10 ? 8 : 3,
      });

      if (cur.id >= TUTORIAL_MISSIONS.length) {
        tut.status = 'completed';
        tut.finishedAt = Date.now();
        if (sess) this.note(sess, GUIDE_DIALOGUE.farewell);
        break;
      } else {
        tut.step = cur.id + 1;
        const nextM = TUTORIAL_BY_ID[tut.step];
        if (sess && nextM) {
          this.note(sess, `Nueva misión (${nextM.id}/10): ${nextM.title}`);
        }
        this._syncStateObjectives(c);
      }
    }

    return completedAny;
  },

  _commitTutorialChange(c, changed) {
    const completed = this._checkTutorialCompletion(c);
    if (changed || completed) {
      this.store.save('characters', c);
      this.invChanged(c);
    }
    return changed || completed;
  },

  onTutorialGather(c, got = {}) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return;
    let changed = false;
    if (tut.step === 1) {
      const wood = (got.madera ?? 0) + (got.rama ?? 0);
      if (wood) changed = this._addObj(tut, 'gather_wood', wood, 10) || changed;
      if (got.piedra) changed = this._addObj(tut, 'gather_stone', got.piedra, 10) || changed;
    }
    if (tut.step === 3) {
      const foodGot = Object.entries(got).reduce((sum, [k, q]) => sum + ((ITEMS[k]?.food ?? 0) > 0 ? q : 0), 0);
      if (foodGot > 0) changed = this._addObj(tut, 'get_food', foodGot, 3) || changed;
    }
    if (tut.step === 4) {
      if (got.madera) changed = this._addObj(tut, 'have_wood', got.madera, 8) || changed;
      if (got.fibra) changed = this._addObj(tut, 'have_fiber', got.fibra, 8) || changed;
      if (got.piel || got.cuero) changed = this._addObj(tut, 'get_hide', (got.piel ?? 0) + (got.cuero ?? 0), 4) || changed;
    }
    changed = this._syncStateObjectives(c) || changed;
    this._commitTutorialChange(c, changed);
  },

  onTutorialItemGain(c, got = {}) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return;
    let changed = false;
    if (tut.step === 3) {
      const foodGot = Object.entries(got).reduce((sum, [k, q]) => sum + ((ITEMS[k]?.food ?? 0) > 0 ? q : 0), 0);
      if (foodGot > 0) changed = this._addObj(tut, 'get_food', foodGot, 3) || changed;
    }
    if (tut.step === 4) {
      if (got.madera) changed = this._addObj(tut, 'have_wood', got.madera, 8) || changed;
      if (got.fibra || got.cuerda) changed = this._addObj(tut, 'have_fiber', (got.fibra ?? 0) + (got.cuerda ?? 0) * 2, 8) || changed;
      if (got.piel || got.cuero) changed = this._addObj(tut, 'get_hide', (got.piel ?? 0) + (got.cuero ?? 0), 4) || changed;
    }
    changed = this._syncStateObjectives(c) || changed;
    this._commitTutorialChange(c, changed);
  },

  onTutorialCraft(c, recipe, out = {}) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return;
    let changed = false;
    if (tut.step === 2) {
      if (recipe === 'hacha' || recipe.startsWith('hacha_')) changed = this._setObjMin(tut, 'craft_hacha', 1, 1) || changed;
      if (recipe === 'pico' || recipe.startsWith('pico_')) changed = this._setObjMin(tut, 'craft_pico', 1, 1) || changed;
    }
    if (tut.step === 3 && (ITEMS[recipe]?.food ?? 0) > 0) {
      changed = this._addObj(tut, 'get_food', out[recipe] ?? 1, 3) || changed;
    }
    if (tut.step === 4) {
      if (recipe === 'cuerda' || recipe === 'fibra') changed = this._addObj(tut, 'have_fiber', 2, 8) || changed;
      if (recipe === 'cuero') changed = this._addObj(tut, 'get_hide', out.cuero ?? 1, 4) || changed;
    }
    if (tut.step === 5) {
      if (itemEquipSlot(recipe) === 'chest') changed = this._setObjMin(tut, 'craft_chest', 1, 1) || changed;
      if (itemEquipSlot(recipe) === 'legs') changed = this._setObjMin(tut, 'craft_legs', 1, 1) || changed;
    }
    if (tut.step === 6) {
      if (itemEquipSlot(recipe) === 'feet') changed = this._setObjMin(tut, 'have_boots', 1, 1) || changed;
      if (itemEquipSlot(recipe) === 'head') changed = this._setObjMin(tut, 'have_helm', 1, 1) || changed;
    }
    if (tut.step === 7) {
      if (itemEquipSlot(recipe) === 'offHand') changed = this._setObjMin(tut, 'have_shield', 1, 1) || changed;
      if (isCombatWeapon(recipe)) changed = this._setObjMin(tut, 'have_weapon', 1, 1) || changed;
    }
    changed = this._syncStateObjectives(c) || changed;
    this._commitTutorialChange(c, changed);
  },

  onTutorialEat(c, item, def) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return;
    if (!(def?.food > 0)) return;
    let changed = false;
    if (tut.step === 3) {
      changed = this._setObjMin(tut, 'eat_food', 1, 1) || changed;
    }
    this._commitTutorialChange(c, changed);
  },

  onTutorialEquip(c) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return;
    const changed = this._syncStateObjectives(c);
    this._commitTutorialChange(c, changed);
  },

  onTutorialHuntWild(c, animal, got = {}) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return;
    if (!animal || animal.owner) return; // Solo fauna silvestre, nunca animales domesticados
    let changed = false;
    if (tut.step === 8) {
      changed = this._addObj(tut, 'hunt_wild', 1, 1) || changed;
    }
    if (tut.step === 3 || tut.step === 4) {
      this.onTutorialItemGain(c, got);
      return;
    }
    this._commitTutorialChange(c, changed);
  },

  onTutorialBuild(c, piece) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return;
    const p = PIECES[piece];
    if (!p || p.dock || p.dockAcc) return;
    let changed = false;
    if (tut.step === 9) {
      changed = this._addObj(tut, 'build_shelter', 1, 3) || changed;
    }
    this._commitTutorialChange(c, changed);
  },

  onTutorialTrade(c, side) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active' || tut.step !== 10) return;
    let changed = false;
    if (side === 'sell') changed = this._setObjMin(tut, 'trade_sell', 1, 1) || changed;
    if (side === 'buy') changed = this._setObjMin(tut, 'trade_buy', 1, 1) || changed;
    this._commitTutorialChange(c, changed);
  },

  onTutorialEvent(c, ev) {
    const tut = this.ensureTutorial(c);
    if (tut.status !== 'active') return;
    let changed = false;
    if (ev === 'leave_town' && tut.step === 1) changed = this._setObjMin(tut, 'leave_town', 1, 1) || changed;
    else if (ev === 'open_inv' && tut.step === 1) changed = this._setObjMin(tut, 'open_inv', 1, 1) || changed;
    else if (ev === 'use_block' && tut.step === 7) changed = this._setObjMin(tut, 'use_block', 1, 1) || changed;
    else if (ev === 'check_bank' && tut.step === 10) changed = this._setObjMin(tut, 'check_bank', 1, 1) || changed;
    else if (ev === 'check_land' && tut.step === 10) changed = this._setObjMin(tut, 'check_land', 1, 1) || changed;
    this._commitTutorialChange(c, changed);
  },

  _checkGuideProximity(c) {
    const rt = this.npcRuntime?.get('npc_guia');
    if (rt && Math.hypot(c.x - rt.x, c.z - rt.z) > 7.5) {
      fail('Acercate a Maese Aldric en la Plaza Central');
    }
  },

  sendGuidePanel(sess, extraMessage = null) {
    const c = sess.c;
    const rt = this.npcRuntime?.get('npc_guia');
    const summary = this.tutorialSummary(c);
    const metrics = this.bankMetrics ? this.bankMetrics() : { lendable: 0 };
    const canClaimPendingLoan = summary.status !== 'unoffered' && summary.status !== 'declined' && !summary.starterLoan && (metrics.lendable ?? 0) >= BANK_CONFIG.starterLoanAmount;

    let dialogue = GUIDE_DIALOGUE.welcome;
    if (extraMessage) dialogue = extraMessage;
    else if (summary.status === 'completed') dialogue = GUIDE_DIALOGUE.farewell;
    else if (summary.status === 'declined') dialogue = GUIDE_DIALOGUE.declined;
    else if (summary.status === 'active' && summary.currentMission) {
      dialogue = `Misión ${summary.currentMission.id}/10 — ${summary.currentMission.title}: ${summary.currentMission.desc}`;
    } else if (summary.status === 'paused') {
      dialogue = 'Tu entrenamiento está en pausa. Podés retomarlo cuando quieras sin perder tu progreso, o seguir explorando libremente.';
    }

    this.send(sess, {
      t: 'panel',
      kind: 'guide',
      npc: {
        id: 'npc_guia',
        name: 'Maese Aldric',
        role: 'Guía de Colonos',
        greeting: dialogue,
        state: rt?.state === 'greet' ? 'Atendiendo' : 'En la Plaza Central',
      },
      ai: this.getNpcAiSummary?.('npc_guia', c.id) ?? null,
      tutorial: summary,
      bankLendable: metrics.lendable ?? 0,
      starterAmount: BANK_CONFIG.starterLoanAmount,
      canClaimPendingLoan,
    });
  },

  tutorialOp(sess, m = {}) {
    const c = sess.c;
    const op = String(m.op ?? 'open');
    const tut = this.ensureTutorial(c);

    if (op === 'open') {
      if (!m._skipProximity) this._checkGuideProximity(c);
      return this.sendGuidePanel(sess);
    }

    if (op === 'accept') {
      if (!m._skipProximity) this._checkGuideProximity(c);
      if (tut.status === 'completed') {
        fail('Ya completaste las 10 misiones del entrenamiento inicial. Ahora el mundo es completamente tuyo.');
      }
      const wasActive = tut.status === 'active';
      tut.status = 'active';
      if (!tut.step || tut.step < 1) tut.step = 1;
      if (!tut.startedAt) tut.startedAt = Date.now();

      // Solicitar préstamo inicial único de 100 oro (0% interés) estrictamente desde el fondo real del banco global
      const loanRes = this.tryIssueStarterLoan(c);
      let msg = GUIDE_DIALOGUE.acceptedLoanOk;
      if (loanRes.ok) {
        tut.starterLoanStatus = 'granted';
        this.note(sess, 'Préstamo inicial acreditado: +100 monedas de oro del Banco Real (deuda inicial: 115,00 oro · 15% inicial + 5% compuesto semanal del mundo).');
        this.note(sess, 'Comenzaste el entrenamiento: Misión 1 — Sobrevivir en la naturaleza.');
      } else if (loanRes.reason === 'no_funds') {
        tut.starterLoanStatus = 'no_funds';
        msg = GUIDE_DIALOGUE.acceptedNoFunds;
        this.note(sess, 'El Banco Real no dispone temporalmente de 100 oro prestables (no se crea oro artificial). Podés hacer el entrenamiento igual y reclamar el préstamo cuando haya fondos.');
      } else {
        tut.starterLoanStatus = 'already_claimed';
        msg = wasActive ? null : GUIDE_DIALOGUE.acceptedAlreadyLoaned;
        if (!wasActive) this.note(sess, 'Entrenamiento activo (tu cuenta ya recibió anteriormente su único préstamo inicial de 100 oro).');
      }

      this._syncStateObjectives(c);
      this._checkTutorialCompletion(c);
      this.store.save('characters', c);
      this.store.flush();
      this.recordNpcInteractionEvent?.('npc_guia', c, {
        kind: 'tutorial',
        summary: `${c.name} aceptó el entrenamiento inicial de colonos`,
        importance: 3,
        trustDelta: 4,
      });
      this.invChanged(c);
      return this.sendGuidePanel(sess, msg);
    }

    if (op === 'event') {
      const ev = String(m.event ?? '');
      if (ev === 'open_inv' || ev === 'check_land') {
        this.onTutorialEvent(c, ev);
      }
      return;
    }

    if (op === 'decline') {
      if (!m._skipProximity) this._checkGuideProximity(c);
      if (tut.status === 'active' || tut.status === 'completed') {
        fail('Ya iniciaste o completaste el entrenamiento');
      }
      tut.status = 'declined';
      this.store.save('characters', c);
      this.store.flush();
      this.recordNpcInteractionEvent?.('npc_guia', c, {
        kind: 'tutorial',
        summary: `${c.name} prefirió explorar libremente antes de entrenar`,
        importance: 2,
        trustDelta: 1,
      });
      this.invChanged(c);
      this.note(sess, '🧭 Elegiste explorar libremente. Podés volver con Maese Aldric en la plaza cuando quieras.');
      return this.sendGuidePanel(sess, GUIDE_DIALOGUE.declined);
    }

    if (op === 'pause') {
      if (tut.status !== 'active') fail('No tenés el entrenamiento activo en este momento');
      tut.status = 'paused';
      this.store.save('characters', c);
      this.store.flush();
      this.invChanged(c);
      this.note(sess, '⏸ Entrenamiento pausado sin perder tu progreso.');
      return this.sendGuidePanel(sess);
    }

    if (op === 'resume') {
      if (tut.status !== 'paused') fail('Tu entrenamiento no está pausado');
      tut.status = 'active';
      this._syncStateObjectives(c);
      this._checkTutorialCompletion(c);
      this.store.save('characters', c);
      this.store.flush();
      this.invChanged(c);
      this.note(sess, `▶ Retomaste el entrenamiento en la Misión ${tut.step}/10.`);
      return this.sendGuidePanel(sess);
    }

    if (op === 'claimPendingLoan') {
      if (!m._skipProximity) this._checkGuideProximity(c);
      if (tut.status === 'unoffered' || tut.status === 'declined') {
        fail('Primero aceptá el entrenamiento con Maese Aldric para solicitar el préstamo inicial');
      }
      const loanRes = this.tryIssueStarterLoan(c);
      if (!loanRes.ok) {
        if (loanRes.reason === 'already_claimed') fail('Tu cuenta ya recibió su único préstamo inicial de 100 monedas de oro');
        fail(`El Banco Real aún no dispone de ${BANK_CONFIG.starterLoanAmount} oro prestables (disponible: ${loanRes.lendable ?? 0} oro). No se crea dinero ficticio.`);
      }
      tut.starterLoanStatus = 'granted';
      this.store.save('characters', c);
      this.store.flush();
      this.invChanged(c);
      this.note(sess, 'Recibiste tu préstamo inicial pendiente de 100 monedas de oro (deuda inicial: 115,00 oro · 5% compuesto semanal del mundo).');
      return this.sendGuidePanel(sess, GUIDE_DIALOGUE.acceptedLoanOk);
    }

    fail('Acción de entrenamiento inválida');
  },
};
