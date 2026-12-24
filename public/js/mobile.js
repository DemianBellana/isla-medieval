// Controles táctiles. Solo se activa en teléfonos y tablets: en PC este módulo no toca nada.
const forced = new URLSearchParams(location.search).get('movil');
export const TOUCH = forced === '1' || (forced !== '0' && navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches);

const QUALITY = {
  baja: { maxH: 540, renderScale: .78, textureSize: 128, shadows: false, shadowMapSize: 512, view: 2, vegetation: .5, particles: .5, targetFps: 30 },
  media: { maxH: 720, renderScale: .9, textureSize: 192, shadows: true, shadowMapSize: 512, view: 3, vegetation: .75, particles: .75, targetFps: 45 },
  alta: { maxH: 960, renderScale: 1, textureSize: 256, shadows: true, shadowMapSize: 1024, view: 4, vegetation: 1, particles: 1, targetFps: 60 },
};
let qualityMode = 'media';
let autoRecommendation = 'media';
let adaptiveResolution = 1;
let fpsSampleAt = 0, slowFpsSamples = 0, fastFpsSamples = 0;
try {
  const saved = localStorage.getItem('movil-calidad');
  if (saved === 'auto' || Object.hasOwn(QUALITY, saved)) qualityMode = saved;
} catch {}

export const quality = () => QUALITY[qualityMode === 'auto' ? autoRecommendation : qualityMode];
export const mobileQualityMode = () => qualityMode;
export const recommendedMobileQuality = () => autoRecommendation;
export const mobileResolutionScale = () => adaptiveResolution;

export function configureMobileQuality(renderer) {
  if (!TOUCH) return;
  const memory = Number.isFinite(navigator.deviceMemory) ? navigator.deviceMemory : null;
  const cores = Number.isFinite(navigator.hardwareConcurrency) ? navigator.hardwareConcurrency : null;
  const maxTextureSize = renderer.capabilities.maxTextureSize;
  const pixelCount = (screen.width || innerWidth) * (screen.height || innerHeight) * devicePixelRatio ** 2;
  let score = 0, signals = 0;
  if (memory !== null) {
    score += memory <= 3 ? -2 : memory <= 4 ? -1 : memory >= 8 ? 2 : memory >= 6 ? 1 : 0;
    signals++;
  }
  if (cores !== null) {
    score += cores <= 4 ? -1 : cores >= 8 ? 1 : 0;
    signals++;
  }
  if (Number.isFinite(maxTextureSize)) {
    score += maxTextureSize < 8192 ? -1 : maxTextureSize >= 16384 ? 1 : 0;
    signals++;
  }
  if (pixelCount > 8000000) { score -= 2; signals++; }
  else if (pixelCount < 1800000) { score++; signals++; }
  autoRecommendation = signals === 0 ? 'media' : score <= -2 ? 'baja' : score >= 3 ? 'alta' : 'media';
}

export function setMobileQualityMode(mode) {
  if (mode !== 'auto' && !Object.hasOwn(QUALITY, mode)) throw new RangeError(`Perfil gráfico móvil inválido: ${mode}`);
  qualityMode = mode;
  adaptiveResolution = 1;
  slowFpsSamples = fastFpsSamples = 0;
  try { localStorage.setItem('movil-calidad', mode); }
  catch (error) { console.warn('No se pudo guardar la calidad gráfica móvil', error); }
  const button = document.querySelector('#m-quality');
  if (button) button.textContent = `Gráficos: ${mobileQualityLabel()}`;
}

export function observeMobilePerformance(fps, now) {
  if (!TOUCH || qualityMode !== 'auto' || now - fpsSampleAt < 3000) return null;
  fpsSampleAt = now;
  const target = quality().targetFps;
  if (fps < target * .78) {
    slowFpsSamples++;
    fastFpsSamples = 0;
  } else if (fps >= target * .98) {
    fastFpsSamples++;
    slowFpsSamples = 0;
  } else {
    slowFpsSamples = fastFpsSamples = 0;
  }
  if (slowFpsSamples >= 2 && adaptiveResolution > .65) {
    adaptiveResolution = Math.max(.65, Math.round((adaptiveResolution - .1) * 100) / 100);
    slowFpsSamples = 0;
    return `Auto: bajé la resolución interna para estabilizar el rendimiento (${Math.round(adaptiveResolution * 100)}%).`;
  }
  if (fastFpsSamples >= 6 && adaptiveResolution < 1) {
    adaptiveResolution = Math.min(1, Math.round((adaptiveResolution + .05) * 100) / 100);
    fastFpsSamples = 0;
    return `Auto: subí la resolución interna (${Math.round(adaptiveResolution * 100)}%).`;
  }
  return null;
}

function mobileQualityLabel() {
  return qualityMode === 'auto' ? `AUTO · ${autoRecommendation.toUpperCase()}` : qualityMode.toUpperCase();
}

export function initTouch({ S, canvas, isPanelOpen, applyConfig }) {
  if (!TOUCH) return;
  document.documentElement.classList.add('touch');
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/mobile.css' }));
  document.querySelector('meta[name=viewport]').content = 'width=device-width,initial-scale=1,viewport-fit=cover';
  let viewportFrame = 0;
  const updateViewportMetrics = () => {
    const viewport = window.visualViewport;
    document.documentElement.style.setProperty('--m-vv-height', `${Math.round(viewport?.height ?? innerHeight)}px`);
    document.documentElement.style.setProperty('--m-vv-top', `${Math.round(viewport?.offsetTop ?? 0)}px`);
  };
  const syncMobileViewport = () => {
    updateViewportMetrics();
    cancelAnimationFrame(viewportFrame);
    viewportFrame = requestAnimationFrame(() => applyConfig());
  };
  updateViewportMetrics();
  addEventListener('orientationchange', syncMobileViewport, { passive: true });
  window.visualViewport?.addEventListener('resize', syncMobileViewport, { passive: true });
  window.visualViewport?.addEventListener('scroll', updateViewportMetrics, { passive: true });
  document.addEventListener('fullscreenchange', syncMobileViewport);

  const zoomExempt = target => target?.closest?.('#panel, #diablo-inv, input, textarea, select, [contenteditable="true"]');
  const preventSafariGestureZoom = event => {
    if (!S.playing || isPanelOpen() || zoomExempt(event.target)) return;
    if (event.cancelable) event.preventDefault();
  };
  for (const type of ['gesturestart', 'gesturechange']) {
    document.addEventListener(type, preventSafariGestureZoom, { capture: true, passive: false });
  }

  const hud = document.querySelector('#hud');
  const root = document.createElement('div');
  root.id = 'm-root';
  root.innerHTML = '<div id="m-look"></div><div id="m-joy"><i></i></div><div id="m-act"></div><div id="m-top"></div><div id="m-more" class="hidden"></div>';
  hud.prepend(root);
  const rot = Object.assign(document.createElement('div'), { id: 'm-rotate', textContent: '↻ Girá el dispositivo para jugar en horizontal' });
  document.body.append(rot);
  const fullscreenNotice = Object.assign(document.createElement('div'), { id: 'm-fs-notice', role: 'status' });
  fullscreenNotice.setAttribute('aria-live', 'polite');
  document.body.append(fullscreenNotice);
  const qualityNotice = Object.assign(document.createElement('div'), { id: 'm-quality-notice', role: 'status' });
  qualityNotice.setAttribute('aria-live', 'polite');
  document.body.append(qualityNotice);
  let fullscreenNoticeTimer = 0;
  let qualityNoticeTimer = 0;
  function showFullscreenNotice(message) {
    fullscreenNotice.textContent = message;
    fullscreenNotice.classList.add('visible');
    clearTimeout(fullscreenNoticeTimer);
    fullscreenNoticeTimer = setTimeout(() => fullscreenNotice.classList.remove('visible'), 4500);
  }
  document.addEventListener('mobilequalityadjustment', event => {
    qualityNotice.textContent = event.detail;
    qualityNotice.classList.add('visible');
    clearTimeout(qualityNoticeTimer);
    qualityNoticeTimer = setTimeout(() => qualityNotice.classList.remove('visible'), 5000);
  });
  async function enterFullscreenAndLandscape() {
    const root = document.documentElement;
    if (!document.fullscreenElement) {
      if (typeof root.requestFullscreen !== 'function') {
        showFullscreenNotice('Este navegador no permite pantalla completa desde la página. Girá el celular para jugar.');
        return;
      }
      try {
        await root.requestFullscreen({ navigationUI: 'hide' });
      } catch (error) {
        console.error('No se pudo activar la pantalla completa', error);
        showFullscreenNotice('No se pudo activar la pantalla completa. Girá el celular para jugar.');
        return;
      }
    }

    const orientation = window.screen?.orientation;
    if (typeof orientation?.lock === 'function') {
      try {
        await orientation.lock('landscape');
      } catch (error) {
        console.warn('El navegador no permitió fijar la orientación horizontal', error);
        if (orientation.type?.startsWith('portrait')) showFullscreenNotice('Girá el celular de costado para jugar.');
      }
    } else if (orientation?.type?.startsWith('portrait')) {
      showFullscreenNotice('Girá el celular de costado para jugar.');
    }
  }
  async function toggleFullscreen() {
    if (!document.fullscreenElement) {
      await enterFullscreenAndLandscape();
      return;
    }
    try {
      await document.exitFullscreen();
      window.screen?.orientation?.unlock?.();
    } catch (error) {
      console.error('No se pudo salir de la pantalla completa', error);
      showFullscreenNotice('No se pudo salir de la pantalla completa.');
    }
  }
  const $ = s => root.querySelector(s);

  // Los botones reproducen las mismas teclas y clics de PC: no hay mecánicas nuevas.
  const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const mouse = (target, type, button) => target.dispatchEvent(new MouseEvent(type, { button, bubbles: true }));

  // arrastre genérico que sigue al mismo dedo aunque salga del área
  function drag(node, { start, move, end }) {
    let id = null;
    node.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (id !== null) return;
      id = e.pointerId;
      try { node.setPointerCapture(id); } catch {}
      start?.(e);
    });
    node.addEventListener('pointermove', e => { if (e.pointerId === id) move?.(e); });
    const stop = e => { if (e.pointerId === id) { id = null; end?.(e); } };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(t, stop);
    return () => { if (id !== null) { id = null; end?.(); } };
  }

  // ---------- joystick ----------
  const joy = $('#m-joy'), knob = joy.firstChild;
  const steer = e => {
    const r = joy.getBoundingClientRect(), R = r.width / 2;
    let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
    const len = Math.hypot(x, y), m = Math.min(1, len);
    if (len > 1) { x /= len; y /= len; }
    knob.style.transform = `translate(${x * R * .65}px,${y * R * .65}px)`;
    const k = m < .15 ? 0 : (m - .15) / .85 / m;
    S.touchMove = { f: -y * k, s: x * k, run: len > 1.25 }; // empujar más allá del borde = correr
  };
  const releaseJoy = drag(joy, { start: steer, move: steer, end: () => { S.touchMove = null; knob.style.transform = ''; } });

  // ---------- cámara ----------
  let last = null;
  const aim = {
    start: e => { last = [e.clientX, e.clientY]; },
    move: e => {
      if (!last) return;
      const k = S.cfg.sens * .0022;
      S.yaw -= (e.clientX - last[0]) * k;
      S.pitch = Math.max(-1.3, Math.min(1.2, S.pitch - (e.clientY - last[1]) * k));
      last = [e.clientX, e.clientY];
    },
  };
  drag($('#m-look'), aim);

  // ---------- acciones ----------
  const releases = [releaseJoy];
  function button(parent, id, label, h) {
    const b = Object.assign(document.createElement('button'), { type: 'button', id, textContent: label });
    parent.append(b);
    releases.push(drag(b, h));
    return b;
  }
  // mantener: atacar (también tensa el arco y se puede apuntar arrastrando) y bloquear
  const hold = (btn, label, id) => button($('#m-act'), id, label, {
    start: e => { aim.start(e); mouse(canvas, 'mousedown', btn); },
    move: aim.move,
    end: () => mouse(window, 'mouseup', btn),
  });
  const press = code => ({ start: () => key('keydown', code), end: () => setTimeout(() => key('keyup', code), 90) });
  hold(0, '⚔️', 'm-atk');
  hold(2, '🛡️', 'm-blk');
  button($('#m-act'), 'm-jmp', '⤒', press('Space'));
  button($('#m-act'), 'm-use', '✋', press('KeyE'));

  const more = $('#m-more');
  for (const [code, label] of [['KeyF', 'Alimentar / timón / revisar'], ['KeyG', 'Producto / fuego / carreta'], ['KeyH', 'Seguir'], ['KeyR', 'Girar / carga'], ['KeyN', 'Montar'], ['KeyC', 'Agacharse'], ['KeyZ', 'Sentarse'], ['KeyQ', 'Beber'], ['KeyX', 'Llenar agua'], ['KeyT', 'Comerciar'], ['Delete', 'Demoler']]) {
    button(more, '', label, press(code));
  }
  const menubar = () => document.querySelector('#menubar');
  const tap = fn => ({ start: fn });
  const top = $('#m-top');
  button(top, '', '☰', tap(() => { more.classList.add('hidden'); menubar().classList.toggle('m-open'); }));
  button(top, '', '⋯', tap(() => { menubar().classList.remove('m-open'); more.classList.toggle('hidden'); }));
  button(top, '', '👁', press('KeyV'));
  button(top, '', '💬', tap(() => document.documentElement.classList.toggle('m-chat')));
  const fullscreenButton = button(top, 'm-fullscreen', '⛶', tap(() => { void toggleFullscreen(); }));
  fullscreenButton.title = 'Pantalla completa';
  fullscreenButton.setAttribute('aria-label', 'Activar pantalla completa');
  fullscreenButton.setAttribute('aria-pressed', 'false');
  const shrinkButton = Object.assign(document.createElement('button'), {
    type: 'button',
    id: 'm-fs-exit',
    textContent: 'Achicar',
    title: 'Salir de pantalla completa',
  });
  shrinkButton.setAttribute('aria-label', 'Salir de pantalla completa');
  shrinkButton.onclick = () => { void toggleFullscreen(); };
  document.body.append(shrinkButton);
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    document.documentElement.classList.toggle('m-fullscreen', active);
    syncMobileViewport();
    fullscreenButton.textContent = active ? '⤢' : '⛶';
    fullscreenButton.title = active ? 'Salir de pantalla completa' : 'Pantalla completa';
    fullscreenButton.setAttribute('aria-label', fullscreenButton.title);
    fullscreenButton.setAttribute('aria-pressed', String(active));
  });
  document.querySelector('#serverList').addEventListener('click', () => {
    void enterFullscreenAndLandscape();
  }, true);
  const qBtn = button(top, 'm-quality', `Gráficos: ${mobileQualityLabel()}`, tap(() => {
    const names = [...Object.keys(QUALITY), 'auto'];
    setMobileQualityMode(names[(names.indexOf(qualityMode) + 1) % names.length]);
    applyConfig();
  }));
  menubar().addEventListener('click', () => menubar().classList.remove('m-open'));
  const chatToggle = button(top, 'm-chat-toggle', '💬', tap(() => {
    const isOpen = document.documentElement.classList.toggle('m-chat');
    chatToggle.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) requestAnimationFrame(() => {
      const log = document.querySelector('#log');
      log.scrollTop = log.scrollHeight;
    });
    else document.querySelector('#chatin').blur();
  }));
  chatToggle.title = 'Abrir o minimizar chat';
  chatToggle.setAttribute('aria-label', chatToggle.title);
  chatToggle.setAttribute('aria-expanded', 'false');
  document.querySelector('#chat-mobile-head').hidden = false;
  document.querySelector('#chatsend').hidden = false;
  const minimizeChat = () => {
    document.documentElement.classList.remove('m-chat');
    document.querySelector('#chatin').blur();
    chatToggle.setAttribute('aria-expanded', 'false');
  };
  releases.push(drag(document.querySelector('#chat-minimize'), { start: minimizeChat }));

  const close = Object.assign(document.createElement('button'), { type: 'button', id: 'm-close', textContent: '✕' });
  close.onclick = () => { document.activeElement?.blur(); key('keydown', 'Escape'); key('keyup', 'Escape'); };
  document.body.append(close);

  // con un panel abierto se ocultan los controles y se sueltan los dedos
  let wasOpen = false;
  setInterval(() => {
    const open = !hud.classList.contains('hidden') && isPanelOpen();
    if (open && !wasOpen) {
      releases.forEach(r => r());
      more.classList.add('hidden');
      if (document.activeElement?.id === 'chatin') document.activeElement.blur();
    }
    document.documentElement.classList.toggle('m-panel', open);
    document.documentElement.classList.toggle('m-playing', !!S.playing);
    wasOpen = open;
  }, 150);
  addEventListener('visibilitychange', () => { if (document.hidden) releases.forEach(r => r()); });

  // iOS no emite contextmenu al mantener apretado (se usa para equipar y usar desde el inventario)
  let timer = 0, native = false;
  addEventListener('contextmenu', e => { if (e.isTrusted) { native = true; clearTimeout(timer); } }, true);
  addEventListener('pointerdown', e => {
    clearTimeout(timer); native = false;
    if (!e.target.closest('#panel,#diablo-inv')) return;
    const { target, clientX, clientY } = e;
    timer = setTimeout(() => { if (!native) target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY })); }, 550);
  }, true);
  for (const t of ['pointerup', 'pointercancel', 'scroll']) addEventListener(t, () => clearTimeout(timer), true);
}
