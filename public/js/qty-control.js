// Selector universal de cantidades para crafteo, cocina, fundición y comercio NPC.
// Estética medieval, compatible con mouse y táctil, con protección anti doble clic.

let _cssInjected = false;
function ensureCss() {
  if (_cssInjected || typeof document === 'undefined') return;
  _cssInjected = true;
  const st = document.createElement('style');
  st.id = 'qty-control-css';
  st.textContent = `
    .qty-box{display:flex;flex-direction:column;gap:6px;margin:6px 0;padding:8px;border:1px solid rgba(196,158,92,.35);border-radius:6px;background:rgba(22,17,12,.72)}
    .qty-box.compact{margin:0;padding:4px 6px;gap:4px;background:rgba(20,15,10,.55)}
    .qty-meta{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:11px;color:#d8cbb0}
    .qty-meta b{color:#f3d284}
    .qty-row{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
    .qty-step{min-width:28px;min-height:28px;padding:0 7px;border:1px solid #8a6c3e;border-radius:4px;background:#2b2117;color:#f2e2c0;font-weight:700;cursor:pointer;font-size:13px;line-height:1}
    .qty-step:hover:not(:disabled){background:#3f3020;border-color:#c8a05a}
    .qty-step:disabled{opacity:.4;cursor:not-allowed}
    .qty-input{width:46px;height:28px;text-align:center;border:1px solid #8a6c3e;border-radius:4px;background:#16110c;color:#fff4dc;font-weight:700;font-size:13px;padding:0 2px}
    .qty-max{min-height:28px;padding:0 8px;border:1px solid #9c7b44;border-radius:4px;background:#3a2b1a;color:#f6d98c;font-size:11px;font-weight:700;cursor:pointer}
    .qty-max:hover:not(:disabled){background:#523c22}
    .qty-max:disabled{opacity:.4;cursor:not-allowed}
    .qty-primary{min-height:30px;padding:4px 10px;border:1px solid #c99d4f;border-radius:4px;background:linear-gradient(180deg,#7a5526,#523615);color:#fff5de;font-weight:700;font-size:12px;cursor:pointer}
    .qty-primary:hover:not(:disabled){filter:brightness(1.12)}
    .qty-primary:disabled{opacity:.42;cursor:not-allowed}
    .qty-all{min-height:30px;padding:4px 9px;border:1px solid #7d6238;border-radius:4px;background:#2e2419;color:#ead7b0;font-weight:600;font-size:11px;cursor:pointer}
    .qty-all:hover:not(:disabled){background:#443422;color:#fff}
    .qty-all:disabled{opacity:.4;cursor:not-allowed}
  `;
  document.head.appendChild(st);
}

const savedQty = new Map();

export function makeUniqueOpId(prefix = 'op') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Crea un selector universal de cantidad con [-], input editable, [+], [Máx], botón acción principal y [Todo].
 */
export function createQtyControl({
  el,
  key,
  verb = 'Fabricar',
  max = 0,
  disabled = false,
  compact = false,
  summaryFn = null,
  onSubmit,
}) {
  ensureCss();
  const safeMax = Math.max(0, Math.min(50, Math.floor(max || 0)));
  const prev = savedQty.get(key) ?? 1;
  let qty = safeMax > 0 ? Math.max(1, Math.min(safeMax, prev)) : 1;
  savedQty.set(key, qty);

  let busy = false;
  const metaEl = summaryFn ? el('div', { className: 'qty-meta' }) : null;
  const minusBtn = el('button', { type: 'button', className: 'qty-step', textContent: '−', title: 'Restar 1' });
  const input = el('input', {
    type: 'number',
    className: 'qty-input',
    min: '1',
    max: String(Math.max(1, safeMax)),
    value: String(qty),
    inputMode: 'numeric',
  });
  const plusBtn = el('button', { type: 'button', className: 'qty-step', textContent: '+', title: 'Sumar 1' });
  const maxBtn = el('button', { type: 'button', className: 'qty-max', textContent: 'Máx', title: `Seleccionar máximo (${safeMax})` });
  const mainBtn = el('button', { type: 'button', className: 'qty-primary' });
  const allBtn = el('button', { type: 'button', className: 'qty-all', textContent: `${verb} todo` });

  const sync = () => {
    const canAct = !disabled && !busy && safeMax >= 1;
    if (safeMax >= 1) qty = Math.max(1, Math.min(safeMax, qty));
    else qty = 1;
    savedQty.set(key, qty);
    input.value = String(qty);
    input.disabled = !canAct;
    minusBtn.disabled = !canAct || qty <= 1;
    plusBtn.disabled = !canAct || qty >= safeMax;
    maxBtn.disabled = !canAct || safeMax <= 1 || qty === safeMax;
    mainBtn.disabled = !canAct;
    mainBtn.textContent = `${verb} ${qty}`;
    allBtn.disabled = !canAct || safeMax <= 1;
    allBtn.textContent = safeMax > 1 ? `${verb} todo (${safeMax})` : `${verb} todo`;
    if (metaEl && summaryFn) {
      metaEl.innerHTML = '';
      const parts = summaryFn(qty, safeMax);
      for (const p of parts) {
        if (!p) continue;
        metaEl.append(el('span', {}, p.label + ': ', el('b', { textContent: String(p.value) })));
      }
    }
  };

  const trigger = targetQty => {
    if (disabled || busy || safeMax < 1) return;
    const clamped = Math.max(1, Math.min(safeMax, Math.floor(targetQty)));
    busy = true;
    sync();
    try {
      onSubmit(clamped, makeUniqueOpId(key.replace(/[^a-z0-9]/gi, '').slice(0, 10) || 'qty'));
    } finally {
      setTimeout(() => { busy = false; sync(); }, 450);
    }
  };

  minusBtn.onclick = () => { qty = Math.max(1, qty - 1); sync(); };
  plusBtn.onclick = () => { qty = Math.min(Math.max(1, safeMax), qty + 1); sync(); };
  maxBtn.onclick = () => { qty = Math.max(1, safeMax); sync(); };
  input.oninput = () => {
    const v = parseInt(input.value, 10);
    if (Number.isFinite(v)) { qty = Math.max(1, Math.min(Math.max(1, safeMax), v)); sync(); }
  };
  mainBtn.onclick = () => trigger(qty);
  allBtn.onclick = () => trigger(safeMax);

  sync();

  const row = el('div', { className: 'qty-row' }, minusBtn, input, plusBtn, maxBtn, mainBtn, safeMax > 1 ? allBtn : null);
  return el('div', { className: `qty-box${compact ? ' compact' : ''}` }, metaEl, row);
}
