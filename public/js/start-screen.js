// Controlador aditivo de la pantalla de portada inicial de Isla Primitiva.
// Integra JUGAR, CONFIGURACIÓN y SALIR (en Windows/Electron) con el flujo existente (#auth/#chars/#servers)
// y el motor de música medieval sin duplicar menús ni tocar mecánicas del mundo 3D.

export function createStartScreen({ S, audio, isHD, showOnly, onConfig, onStyle }) {
  const menu = document.querySelector('#menu');
  const home = document.querySelector('#start-home');
  const cfgBox = document.querySelector('#start-cfg');
  const btnPlay = document.querySelector('#btn-play');
  const btnCfg = document.querySelector('#btn-start-cfg');
  const btnExit = document.querySelector('#btn-exit');
  const btnSound = document.querySelector('#btn-start-sound');
  const btnBackAuth = document.querySelector('#btn-auth-back');

  let lobbyReady = false;
  let leavingTimer = null;

  const isDesktop = Boolean(window.islaDesktop?.isDesktop);
  if (btnExit) {
    btnExit.classList.toggle('hidden', !isDesktop);
    btnExit.onclick = () => {
      if (typeof window.islaDesktop?.quit === 'function') window.islaDesktop.quit();
      else window.close();
    };
  }

  function updateSoundButton() {
    if (!btnSound) return;
    const muted = Boolean(S.cfg.muted) || (S.cfg.volMusic ?? 0.45) <= 0.005;
    btnSound.textContent = muted ? '🔇 Música silenciada' : '🎵 Música medieval activa';
  }

  function setDim(dim) {
    if (menu) menu.classList.toggle('cover-dim', Boolean(dim));
  }

  function showHome() {
    if (!menu) return;
    clearTimeout(leavingTimer);
    menu.classList.remove('hidden', 'menu-leaving');
    setDim(false);
    showOnly('start-home');
    updateSoundButton();
  }

  function enterPlayFlow() {
    audio?.unlock?.();
    setDim(true);
    if (lobbyReady) showOnly('chars');
    else showOnly('auth');
    updateSoundButton();
  }

  function renderStartConfig() {
    if (!cfgBox) return;
    cfgBox.replaceChildren();

    const head = document.createElement('div');
    head.className = 'start-cfg-head';
    const title = document.createElement('h2');
    title.textContent = 'Configuración';
    title.style.margin = '0';
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = 'Volver';
    back.onclick = () => showHome();
    head.append(title, back);
    cfgBox.append(head);

    const addSlider = (label, key, min, max, step, fmt) => {
      const row = document.createElement('label');
      row.className = 'start-cfg-row';
      const name = document.createElement('span');
      name.textContent = label;
      const right = document.createElement('div');
      right.style.cssText = 'display:flex;align-items:center;gap:8px';
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(S.cfg[key] ?? min);
      const val = document.createElement('span');
      val.className = 'start-cfg-val';
      val.textContent = fmt(Number(input.value));
      input.oninput = () => {
        const n = Number(input.value);
        val.textContent = fmt(n);
        audio?.unlock?.();
        onConfig(key, n);
        updateSoundButton();
      };
      right.append(input, val);
      row.append(name, right);
      cfgBox.append(row);
    };

    const pct = v => `${Math.round(v * 100)}%`;
    addSlider('Volumen general', 'volMaster', 0, 1, 0.05, pct);
    addSlider('Música medieval', 'volMusic', 0, 1, 0.05, pct);
    addSlider('Sonidos de ambiente', 'volAmbient', 0, 1, 0.05, pct);
    addSlider('Efectos y combate', 'volSfx', 0, 1, 0.05, pct);
    addSlider('Sensibilidad ratón', 'sens', 1, 8, 1, v => String(v));

    const muteRow = document.createElement('div');
    muteRow.className = 'start-cfg-row';
    const muteLbl = document.createElement('span');
    muteLbl.textContent = 'Silenciar todo el audio';
    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.textContent = S.cfg.muted ? 'Silenciado (activar)' : 'Activo (silenciar)';
    muteBtn.onclick = () => {
      audio?.unlock?.();
      onConfig('muted', !S.cfg.muted);
      renderStartConfig();
      updateSoundButton();
    };
    muteRow.append(muteLbl, muteBtn);
    cfgBox.append(muteRow);

    const styleRow = document.createElement('div');
    styleRow.className = 'start-cfg-row';
    const styleLbl = document.createElement('span');
    styleLbl.textContent = 'Estilo visual';
    const styleBtn = document.createElement('button');
    styleBtn.type = 'button';
    styleBtn.textContent = isHD ? 'HD Medieval (cambiar a PS1)' : 'Retro PS1 (cambiar a HD)';
    styleBtn.onclick = () => onStyle(isHD ? 'ps1' : 'hd');
    styleRow.append(styleLbl, styleBtn);
    cfgBox.append(styleRow);
  }

  function openConfig() {
    audio?.unlock?.();
    setDim(true);
    renderStartConfig();
    showOnly('start-cfg');
  }

  function fadeOutMenu() {
    if (!menu || menu.classList.contains('hidden')) return;
    clearTimeout(leavingTimer);
    menu.classList.add('menu-leaving');
    leavingTimer = setTimeout(() => {
      menu.classList.add('hidden');
      menu.classList.remove('menu-leaving');
    }, 420);
  }

  if (btnPlay) btnPlay.onclick = () => enterPlayFlow();
  if (btnCfg) btnCfg.onclick = () => openConfig();
  if (btnBackAuth) btnBackAuth.onclick = () => showHome();
  if (btnSound) {
    btnSound.onclick = () => {
      audio?.unlock?.();
      onConfig('muted', !S.cfg.muted);
      updateSoundButton();
    };
  }

  // Arrancar directamente mostrando la portada cinematográfica
  showHome();

  return {
    showHome,
    enterPlayFlow,
    openConfig,
    fadeOutMenu,
    setDim,
    markLobbyReady(ready) { lobbyReady = Boolean(ready); },
    isOnHome() { return Boolean(home && !home.classList.contains('hidden')); },
    isOnConfig() { return Boolean(cfgBox && !cfgBox.classList.contains('hidden')); },
  };
}
