// Reglas compartidas y configurables del Banco Real de Isla Primitiva y su economía global.
// Ninguna tasa ni límite crea oro ficticio: los intereses de ahorristas se pagan únicamente
// desde ingresos reales del banco (intereses de préstamos y reservas acumuladas).

import { DAY_SECONDS, WEEK_SECONDS } from './season.js';

export const BANK_CONFIG = {
  reserveRatio: 0.30,            // 30% reserva obligatoria mínima de liquidez (configurable)
  demandAnnualRate: 0.015,       // 1.5% anual real en cuenta disponible
  termPlans: {
    plazo_7d:  { id: 'plazo_7d',  label: 'Plazo fijo 7 días reales',  days: 7,  annualRate: 0.035, earlyPenalty: 0.04 },
    plazo_30d: { id: 'plazo_30d', label: 'Plazo fijo 30 días reales', days: 30, annualRate: 0.050, earlyPenalty: 0.06 },
    plazo_90d: { id: 'plazo_90d', label: 'Plazo fijo 90 días reales', days: 90, annualRate: 0.075, earlyPenalty: 0.08 },
  },
  loanPlans: {
    corto:  { id: 'corto',  label: 'Préstamo corto (7 días reales)',  days: 7,  rate: 0.08 },
    medio:  { id: 'medio',  label: 'Préstamo estándar (14 días reales)', days: 14, rate: 0.10 },
    largo:  { id: 'largo',  label: 'Préstamo comercial (30 días reales)', days: 30, rate: 0.14 },
  },
  moraRate: 0.05,                // +5% interés por mora al vencer sin pago (según condiciones aceptadas)
  defaultLockDays: 7,            // días de restricción de nuevos préstamos tras incumplimiento
  revenueToInterestShare: 0.75,  // 75% de intereses cobrados -> fondo de intereses; 25% -> reserva del banco
  maxActiveLoans: 1,
  maxSingleBorrowerShare: 0.50,  // un solo jugador no puede acaparar más del 50% del cupo prestable
  minDeposit: 1,
  minLoan: 20,
  starterLoanAmount: 100,        // capital inicial único por cuenta al aceptar el tutorial (financiado por el fondo global)
  starterInitialRate: 0.15,      // 15% de interés inicial aplicado una sola vez (deuda inicial = 115,00)
  starterWeeklyRate: 0.05,       // +5% compuesto por cada semana completa del calendario del mundo sobre la deuda pendiente
  starterLoanRate: 0.15,         // alias de tasa inicial para compatibilidad con vistas existentes
  // Límites de crédito progresivos según historial crediticio (reputación económica)
  creditTiers: [
    { minScore: 0,   maxLoan: 250,  label: 'Nuevo cliente' },
    { minScore: 20,  maxLoan: 600,  label: 'Cliente cumplido' },
    { minScore: 50,  maxLoan: 1500, label: 'Mercader confiable' },
    { minScore: 100, maxLoan: 3500, label: 'Gran prestamista' },
  ],
};

export const DAY_MS = 86_400_000;
export const YEAR_MS = 365 * DAY_MS;
export const WORLD_DAY_SECONDS = DAY_SECONDS;
export const WORLD_WEEK_SECONDS = WEEK_SECONDS;

export function fmtGold2(cents) {
  const n = Math.max(0, Math.round(Number(cents) || 0)) / 100;
  return n.toFixed(2).replace('.', ',');
}

export function fmtWorldDuration(seconds) {
  const s = Math.max(0, Math.ceil(Number(seconds) || 0));
  const gameDays = Math.floor(s / WORLD_DAY_SECONDS);
  const remDay = s % WORLD_DAY_SECONDS;
  const gameHours = Math.floor((remDay / WORLD_DAY_SECONDS) * 24);
  const realHours = Math.floor(s / 3600);
  const realMins = Math.floor((s % 3600) / 60);
  if (gameDays > 0) return `${gameDays}d ${gameHours}h del mundo (${realHours}h ${realMins}m reales)`;
  if (gameHours > 0) return `${gameHours}h del mundo (${realHours}h ${realMins}m reales)`;
  return `${Math.max(1, realMins)}m reales`;
}

// Aplica N semanas completas de interés compuesto semanal (5%) en centésimos exactos.
// Evolución verificada para 100 capital + 15% inicial (115,00):
// S0: 115,00 | S1: 120,75 | S2: 126,79 | S3: 133,13 | S4: 139,79
export function compoundStarterWeekly(debtCents, weeks, weeklyRate = BANK_CONFIG.starterWeeklyRate) {
  let cur = Math.max(0, Math.round(Number(debtCents) || 0));
  const steps = Math.max(0, Math.floor(Number(weeks) || 0));
  const mult = 1 + (Number(weeklyRate) || 0);
  const history = [];
  for (let i = 1; i <= steps; i++) {
    if (cur <= 0) break;
    const next = Math.round(cur * mult);
    const added = Math.max(0, next - cur);
    cur = next;
    history.push({ step: i, addedCents: added, debtAfterCents: cur });
  }
  return { debtCents: cur, addedTotalCents: history.reduce((s, h) => s + h.addedCents, 0), history };
}

export function creditTierFor(score = 0) {
  let best = BANK_CONFIG.creditTiers[0];
  for (const t of BANK_CONFIG.creditTiers) if (score >= t.minScore) best = t;
  return best;
}

export function calcProratedInterest(principal, annualRate, elapsedMs) {
  if (principal <= 0 || annualRate <= 0 || elapsedMs <= 0) return 0;
  return Math.floor(principal * annualRate * (elapsedMs / YEAR_MS));
}

export function calcTermInterest(principal, planId) {
  const plan = BANK_CONFIG.termPlans[planId];
  if (!plan || principal <= 0) return 0;
  return Math.max(1, Math.floor(principal * plan.annualRate * (plan.days / 365)));
}

export function calcBankLiquidity(totalDeposits, cashPool, reserveRatio = BANK_CONFIG.reserveRatio, committedUpcoming = 0) {
  const requiredReserve = Math.ceil(totalDeposits * reserveRatio);
  const protectedCash = Math.max(requiredReserve, committedUpcoming);
  const lendable = Math.max(0, cashPool - protectedCash);
  const withdrawable = Math.max(0, cashPool);
  return { totalDeposits, cashPool, requiredReserve, protectedCash, lendable, withdrawable };
}
