import { createSexPicker } from './sex-picker.js';
import { stature } from './character/camera.js';
import { createPortrait } from './portrait.js';
import * as THREE from 'three';
import { SPAWN, TOWN_R, WORLD_HALF, WATER, height, waterDepth, validateDockSpot, sectorNodes, sectorOf, sectorKey, CHURCH_BENCHES } from '/shared/world.js';
import { ITEMS, NODES, PIECES, ANIMALS, PROFESSIONS, BOATS, FIRE } from '/shared/data.js';
import { step, floorAt } from '/shared/movement.js';
import { boatBuoyancy, deckToWorld, helmPos } from '/shared/boats.js';
import * as M from './models.js';
import { updateFireRig } from './fire-fx.js';
import { disposeOwned } from './perf-utils.js';
import { buildBoatMesh, buildCartMesh, CART_WHEEL_R, CART_FOLLOW_WALK, CART_FOLLOW_MOUNT } from './vehicles.js';
import { createRetro } from './retro.js';
import { createCameraController } from './character/camera.js';
import { WorldView } from './world-view.js';
import { createUI, el, $ } from './ui.js';
import { createFishingController } from './fishing.js';
import { createNetView, netHud } from './nets.js';
import { FISH_HOLD } from '/shared/fishing.js';
import { TIME_CONFIG, unpackWeather, dayPhaseInfo, climate } from '/shared/season.js';
import { createWeather } from './weather.js';
import { setDaylight } from './character/materials.js';
import { createWardrobe } from './character/wardrobe.js';
import { createDiabloInventory } from './inventory-diablo.js';
import { createAudioBridge, AUDIO_DEFAULTS } from './audio/bridge.js';
import { createCombatFX } from './combat-fx.js';
import { createAnimalBars } from './animal-bars.js';
import { createStartScreen } from './start-screen.js';
import { createCelestialClock } from './celestial-clock.js';
import {
  TOUCH, quality, mobileQualityMode, recommendedMobileQuality, mobileResolutionScale,
  configureMobileQuality, setMobileQualityMode, observeMobilePerformance, initTouch,
} from './mobile.js';
import { createParcelHighlight } from './parcel-highlight.js';
import { buildCityWorkshops, createNpcView } from './npcs.js';

const stored = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const S = {
  cfg: { scale: 1, shadows: 1, res: 240, view: 3, jitter: 120, affine: .7, dither: 1, wide: 0, sens: 3, camMin: 0, camMax: 7.5, camZoomSpeed: .6, camHeight: .32, ...AUDIO_DEFAULTS, ...stored('cfg2', {}) },
  id: null, me: null, pos: { x: 0, y: 3, z: 0, vy: 0, ground: true }, yaw: 0, pitch: -0.2, third: true, blocking: false,
  boat: null, cart: null, mount: null,
  status: { energy: 100 }, structures: new Map(), players: new Map(), animals: new Map(), bags: new Map(), boats: new Map(), carts: new Map(), parcels: new Map(),
  keys: new Set(), pending: [], seq: 0, time: 0, day: TIME_CONFIG.DAY_SECONDS, weather: null, playing: false, dead: false, sitting: false, placing: null, placeValid: true, placeReason: '', rot: 0, anim: 0,
};

// ---------- render ----------
const canvas = $('#game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: M.HD && !TOUCH, powerPreference: 'high-performance' });
if (TOUCH) {
  configureMobileQuality(renderer);
  M.setMobileTextureQuality(quality().textureSize);
}
const scene = new THREE.Scene();
scene.background = new THREE.Color('#8fb8d8');
scene.fog = new THREE.Fog('#8fb8d8', 40, 190);
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
const hemi = new THREE.HemisphereLight('#dceaff', '#6e5c46', 1.6);
const sun = new THREE.DirectionalLight('#ffe9c0', 1.8);
const fillLight = new THREE.DirectionalLight('#b8d4f4', 0.45);
fillLight.position.set(-60, 45, -70);
scene.add(hemi, sun, fillLight);
if (M.HD) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(TOUCH ? 1024 : 2048, TOUCH ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 260 });
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .05;
  scene.add(sun.target);
}
// cielo con degradado y resplandor del sol
const skyUniforms = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, glow: { value: 1 } };
const dome = new THREE.Mesh(new THREE.SphereGeometry(450, 24, 12), new THREE.ShaderMaterial({
  uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 top, horizon, sunDir; uniform float glow; varying vec3 vDir;
    void main(){
      vec3 c = mix(horizon, top, pow(clamp(vDir.y, 0.0, 1.0), 0.55));
      float s = max(dot(normalize(vDir), sunDir), 0.0);
      c += vec3(1.0, 0.82, 0.55) * (pow(s, 600.0) * 4.0 + pow(s, 8.0) * 0.35) * glow;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
if (M.HD) scene.add(dome);
// Luna y cielo estrellado (aparecen suavemente durante la noche)
const moonMat = new THREE.MeshBasicMaterial({ color: '#e8eef8', fog: false, transparent: true, opacity: 0 });
const moon = new THREE.Mesh(new THREE.SphereGeometry(16, 16, 12), moonMat);
const starGeo = new THREE.BufferGeometry();
const starPos = new Float32Array(700 * 3);
for (let i = 0; i < 700; i++) {
  const th = Math.random() * Math.PI * 2;
  const ph = Math.acos(0.08 + Math.random() * 0.92);
  const r = 410;
  starPos[i * 3] = Math.sin(ph) * Math.cos(th) * r;
  starPos[i * 3 + 1] = Math.cos(ph) * r;
  starPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const starsMat = new THREE.PointsMaterial({ color: '#eef4ff', size: 2.1, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
const stars = new THREE.Points(starGeo, starsMat);
stars.frustumCulled = moon.frustumCulled = false;
scene.add(stars, moon);
let baseFogFar = 190;
const world = new WorldView(scene);
const weather = createWeather(scene);
const celestialClock = createCelestialClock();
const retro = createRetro(renderer);
const fp = M.createFirstPerson();
const cam = createCameraController(S.cfg);
let combatFx;
function applyConfig() {
  const ratio = M.HD || S.cfg.wide ? innerWidth / innerHeight : 4 / 3;
  const profile = TOUCH ? quality() : null;
  const baseHeight = Math.min(innerHeight * devicePixelRatio, TOUCH ? profile.maxH : 1080) * S.cfg.scale;
  const h = M.HD
    ? Math.round(TOUCH ? baseHeight * profile.renderScale * mobileResolutionScale() : baseHeight)
    : TOUCH ? Math.round(Math.min(S.cfg.res, profile.maxH) * profile.renderScale * mobileResolutionScale()) : S.cfg.res;
  const w = Math.round(h * ratio);
  const boxW = Math.min(innerWidth, innerHeight * ratio), boxH = boxW / ratio;   // 4:3 con bandas negras
  for (const node of [canvas, $('#labels')]) node.style.cssText = `position:fixed;left:${(innerWidth - boxW) / 2}px;top:${(innerHeight - boxH) / 2}px;width:${boxW}px;height:${boxH}px`;
  renderer.setSize(w, h, false);
  retro.setSize(w, h);
  retro.uniforms.dither.value = S.cfg.dither;
  M.affine.value = S.cfg.affine;
  if (TOUCH) {
    M.setMobileTextureQuality(profile.textureSize);
    const shadows = M.HD && !!S.cfg.shadows && profile.shadows;
    renderer.shadowMap.enabled = shadows;
    sun.castShadow = shadows;
    if (M.HD) {
      const mapSize = Math.min(profile.shadowMapSize, renderer.capabilities.maxTextureSize);
      if (sun.shadow.mapSize.x !== mapSize || sun.shadow.mapSize.y !== mapSize) {
        sun.shadow.mapSize.set(mapSize, mapSize);
        sun.shadow.needsUpdate = true;
      }
    }
    world.setMobileVegetation(profile.vegetation);
    weather.setMobileParticleScale(profile.particles);
    combatFx?.setMobileParticleScale(profile.particles);
  } else {
    sun.castShadow = M.HD && !!S.cfg.shadows;
  }
  camera.aspect = w / h; camera.updateProjectionMatrix();
  fp.setAspect(w / h);
  const view = TOUCH ? Math.max(1, Math.min(5, S.cfg.view + profile.view - 3)) : S.cfg.view;
  world.radius = view;
  M.jitter.value = S.cfg.jitter;
  baseFogFar = M.HD ? 75 * view + 40 : 32 * view + 20;
  scene.fog.far = baseFogFar; scene.fog.near = baseFogFar * (M.HD ? 0.1 : 0.18);
}
addEventListener('resize', applyConfig);
applyConfig();

const portrait = createPortrait();
const preview = createSexPicker();
const me = M.humanoid('#b5533c');
scene.add(me);
let ghost = null, ghostMat = null;

// ---------- red ----------
const audio = createAudioBridge(S);
combatFx = createCombatFX(scene);
if (TOUCH) combatFx.setMobileParticleScale(quality().particles);
const animalBars = createAnimalBars($('#labels'));
const workshops = buildCityWorkshops(scene);
const npcView = createNpcView(scene, $('#labels'));
const parcelHighlight = createParcelHighlight(scene, {
  onInspect: id => send({ t: 'parcelOp', op: 'inspect', id }),
});
addEventListener('pointerdown', () => audio.unlock(), { passive: true });
addEventListener('keydown', () => audio.unlock(), { passive: true });
let ws, token = stored('token', null), charId = null, serverUrl = null, retry = 0;
const send = m => {
  if (ws?.readyState !== 1) return false;
  audio.onSend(m, S.playing ? target() : null);
  ws.send(JSON.stringify(m));
  return true;
};
const ui = createUI(S, send, {
  isHD: M.HD,
  place(type) {
    if (ghost) scene.remove(ghost);
    if (ghostMat) { ghostMat.dispose(); ghostMat = null; }
    S.placing = type;
    ghost = M.structure(type);
    ghostMat = new THREE.MeshBasicMaterial({ color: '#44ff66', transparent: true, opacity: .62, depthWrite: false });
    ghost.traverse(o => {
      if (o.isMesh) { o.material = ghostMat; o.renderOrder = 5; o.castShadow = false; }
      else if (o.isLight) { o.visible = false; o.intensity = 0; }
    });
    scene.add(ghost);
    ui.note(`${PIECES[type].n} — Verde=válido / Rojo=inválido · R rota · Clic coloca · Esc cancela`);
  },
  style(v) { try { localStorage.setItem('estilo', v); } catch {} location.reload(); },
  config(k, v) { S.cfg[k] = v; store('cfg2', S.cfg); applyConfig(); audio.applyConfig(S.cfg); },
  wardrobe: () => { diabloInv.close(false); wardrobe.toggle(); },
  inventory: () => diabloInv.toggle(),
  onPanelOpen: () => diabloInv.close(false),
  highlightParcel: id => parcelHighlight.pin(id),
  clearParcelHighlight: () => parcelHighlight.clearPin(),
  isParcelPinned: id => parcelHighlight.pinnedId === id,
  getParcelAuto: () => parcelHighlight.autoNearby,
  setParcelAuto: v => parcelHighlight.setAutoNearby(v),
  quit() { leaveGame(); showOnly('chars'); },
  isMobile: TOUCH,
  mobileQualityMode,
  recommendedMobileQuality,
  setMobileQualityMode(mode) { setMobileQualityMode(mode); applyConfig(); },
});
const fishing = createFishingController(scene, send, ui.note);
const netView = createNetView(scene);
let netState = null;
const wardrobe = createWardrobe(S, send, look => { M.setEquipment(me, { look }); fp.setAppearance({ look }); });
const diabloInv = createDiabloInventory(S, send, {
  bindTooltip: ui.bindTooltip,
  hideTooltip: ui.hideTooltip,
  onInspectProvenance: item => send({ t: 'provenanceOp', op: 'inspect', item }),
  onClose(restore) {
    ui.closeProvenance();
    if (!TOUCH && restore && S.playing && !S.dead) canvas.requestPointerLock?.()?.catch?.(() => {});
  },
  onToggleOpen(isOpen) {
    if (isOpen) { ui.close(); wardrobe.close(); S.keys.clear(); S.blocking = false; }
  },
});

function showOnly(id) {
  for (const s of ['start-home', 'start-cfg', 'auth', 'chars', 'servers', 'connecting']) $('#' + s)?.classList.toggle('hidden', s !== id);
}
const startScreen = createStartScreen({
  S, audio, isHD: M.HD, showOnly,
  onConfig(k, v) { S.cfg[k] = v; store('cfg2', S.cfg); applyConfig(); audio.applyConfig(S.cfg); },
  onStyle(v) { try { localStorage.setItem('estilo', v); } catch {} location.reload(); },
});
audio.unlock();
let defaultServerUrl = location.origin;
const serverUrlsReady = fetch('/servers.json')
  .then(r => (r.ok ? r.json() : ['']))
  .then(urls => {
    const first = Array.isArray(urls) && urls[0] ? String(urls[0]).trim().replace(/\/+$/, '') : '';
    if (first) defaultServerUrl = first;
    return urls;
  })
  .catch(() => ['']);

function connect(url, first) {
  if (ws) { ws.onclose = null; ws.close(); }
  serverUrl = url;
  ws = new WebSocket(url.replace(/^http/, 'ws') + '/ws');
  ws.onopen = () => { retry = 0; first ? send(first) : token && send({ t: 'resume', token }); };
  ws.onmessage = e => { try { const m = JSON.parse(e.data); handlers[m.t]?.(m); audio.onMessage(m.t, m); } catch {} };
  ws.onclose = e => {
    if (e.code === 4001) { leaveGame(false); showOnly('auth'); return; }
    if (S.playing) { // reconexión automática
      ui.note('Conexión perdida. Reconectando…');
      setTimeout(() => connect(serverUrl), Math.min(8000, 1000 * ++retry));
    } else $('#msg').textContent = 'No se pudo conectar con el servidor';
  };
}

$('#cprof').replaceChildren(...PROFESSIONS.map(p => el('option', { value: p, textContent: 'Oficio: ' + p })));
$('#auth').onsubmit = e => {
  e.preventDefault();
  $('#msg').textContent = '';
  const m = { t: e.submitter.value, name: $('#user').value, pass: $('#pass').value };
  serverUrlsReady.then(() => connect(defaultServerUrl, m));
};
$('#create').onsubmit = e => { e.preventDefault(); $('#msg').textContent = ''; send({ t: 'createChar', name: $('#cname').value, color: $('#ccolor').value, profession: $('#cprof').value, sex: preview.sex }); };
$('#logout').onclick = () => { token = null; store('token', null); location.reload(); };
$('#back').onclick = () => showOnly('chars');
$('#respawn').onclick = () => send({ t: 'respawn' });

// La lista de servidores sale de servers.json; cada uno informa su estado por /api/status
async function serverList() {
  showOnly('servers');
  let urls = [''];
  try { urls = await (await fetch('/servers.json')).json(); } catch {}
  $('#serverList').replaceChildren();
  for (const u of urls) {
    const url = u || location.origin;
    const b = el('button', { textContent: url + ' …', disabled: true });
    $('#serverList').append(b);
    fetch(url + '/api/status').then(r => r.json()).then(s => {
      b.textContent = `${s.name} — ${s.online}/${s.max} jugadores`;
      b.disabled = false;
      b.onclick = () => {
        showOnly('connecting');
        if (url === serverUrl && ws.readyState === 1) send({ t: 'join', id: charId });
        else connect(url);          // otro servidor = otra cuenta: hay que iniciar sesión allí
      };
    }).catch(() => (b.textContent = url + ' — sin respuesta'));
  }
}

function resetWorld() {
  for (const map of [S.players, S.animals, S.bags, S.structures, S.boats, S.carts]) { for (const v of map.values()) { scene.remove(v.mesh); v.label?.remove(); } map.clear(); }
  for (const id of [...world.obstacles.keys()]) world.removeObstacle(id);
  animalBars.clear();
  npcView.clearLabels();
  S.pending.length = 0; S.keys.clear(); S.boat = null; S.cart = null; S.mount = null;
}
function leaveGame(closeSocket = true) {
  S.playing = false;
  resetWorld(); parcelHighlight.clearPin(); ui.close(); ui.closeProvenance(); wardrobe.close(); ui.updateQuestHud();
  $('#hud').classList.add('hidden'); $('#menu').classList.remove('hidden', 'menu-leaving'); $('#dead').classList.add('hidden');
  startScreen.setDim(true);
  if (closeSocket && ws) { ws.onclose = null; ws.close(); ws = null; serverUrl = null; connect(defaultServerUrl); }
}

function addStructure(s) {
  let v = S.structures.get(s.id);
  if (!v) {
    v = { mesh: M.structure(s.type) };
    scene.add(v.mesh);
    S.structures.set(s.id, v);
    const piece = PIECES[s.type], turned = s.rot % 2;
    world.addObstacle(s.id, s.x, s.z, turned ? piece.hz : piece.hx, turned ? piece.hx : piece.hz);
  }
  Object.assign(v, s);
  if (s.fire) v.fireAt = performance.now();
  v.mesh.position.set(s.x, s.y, s.z);
  v.mesh.rotation.y = s.rot * Math.PI / 2;
  const door = v.mesh.getObjectByName('door');
  if (door) door.rotation.y = s.open ? -Math.PI / 2 : 0;
  const padlock = v.mesh.getObjectByName('padlock');
  if (padlock) padlock.visible = !!s.lock;
  if (s.type === 'cultivo') M.updateCropPlot(v.mesh, s.crop);
}

function syncEntities(map, rows, make, update) {
  const seen = new Set();
  for (const r of rows) {
    let v = map.get(r[0]);
    if (!v) { v = make(r); scene.add(v.mesh); map.set(r[0], v); v.fresh = true; }
    update(v, r);
    if (v.fresh) { v.mesh.position.set(v.tx, v.ty ?? height(v.tx, v.tz), v.tz); v.fresh = false; }
    seen.add(r[0]);
  }
  for (const [id, v] of map) if (!seen.has(id)) { scene.remove(v.mesh); disposeOwned(v.mesh); v.label?.remove(); map.delete(id); }
}

const handlers = {
  lobby(m) {
    if (m.token) { token = m.token; store('token', token); }
    $('#pass').value = '';
    if (S.playing) return send({ t: 'join', id: charId });
    startScreen.markLobbyReady(true);
    $('#charList').replaceChildren(...m.characters.map(c => el('button', { textContent: `${c.name} (${c.profession})`, onclick: () => { charId = c.id; serverList(); } })));
    if (!startScreen.isOnHome() && !startScreen.isOnConfig()) { startScreen.setDim(true); showOnly('chars'); }
  },
  expired() {
    token = null; store('token', null);
    startScreen.markLobbyReady(false);
    if (S.playing) { leaveGame(false); showOnly('auth'); }
    else if (!startScreen.isOnHome() && !startScreen.isOnConfig()) showOnly('auth');
  },
  welcome(m) {
    resetWorld();
    document.documentElement.classList.remove('m-dead');
    Object.assign(S, { color: m.color, id: m.id, time: m.time, day: m.day ?? TIME_CONFIG.DAY_SECONDS, weather: unpackWeather(m.weather), yaw: m.yaw, playing: true, dead: false });
    Object.assign(S.pos, { x: m.x, y: m.y, z: m.z, vy: 0, ground: true });
    const body = M.humanoid(m.color, m.look);
    me.clear(); me.add(...body.children); me.userData = body.userData;
    M.setEquipment(me, { armor: m.armor ?? null, gear: m.gear ?? null, look: m.look });
    fp.setAppearance({ color: m.color, armor: m.armor ?? null, gear: m.gear ?? null, look: m.look });
    fp.setTool(null);
    portrait.set(m);
    stature.k = m.look?.sex === 1 ? 0.955 : 1;
    S.parcels.clear();
    for (const pr of (m.parcels ?? [])) S.parcels.set(pr.id, pr);
    if (m.npcs) npcView.sync(m.npcs);
    startScreen.fadeOutMenu(); $('#hud').classList.remove('hidden'); $('#dead').classList.add('hidden');
  },
  self(m) {
    S.me = m;
    portrait.set(m);
    stature.k = m.look?.sex === 1 ? 0.955 : 1;
    M.setTool(me, m.equip);
    M.setEquipment(me, { armor: m.armor ?? null, gear: m.gear ?? null, look: m.look });
    fp.setTool(m.equip);
    fp.setAppearance({ armor: m.armor ?? null, gear: m.gear ?? null, look: m.look });
    ui.updateHotbar();
    ui.updateGoldHud();
    ui.updateCraftTrack();
    ui.updateQuestHud();
    if (m.level != null) ui.updateXp(m);
    if (diabloInv.open) diabloInv.render();
    if (!['cofre', 'mercado', 'cultivo', 'bodega', 'carreta', 'estructura', 'horno', 'acunadora', 'parcela', 'npc', 'priest', 'bank'].includes(ui.current)) ui.render();
  },
  status(m) { S.status = m; ui.bars(m); portrait.status(m); if (diabloInv.open) diabloInv.render(); },
  gold(m) { ui.goldToast(m); },
  xp(m) { ui.updateXp(m, m); },
  levelup(m) { ui.levelUp(m); },
  fishState(m) { fishing.onState(m, S.pos); },
  netState(m) { netState = m; },
  sector(m) {
    for (const s of m.structures) addStructure(s);
    const [x, z] = m.key.split(',').map(Number);
    const gone = new Set(m.gone);
    for (const n of sectorNodes(x, z)) world.setGone(n.id, gone.has(n.id));
  },
  node(m) { world.setGone(m.id, m.gone); },
  struct(m) { addStructure(m.s); },
  parcel(m) { if (m.p) S.parcels.set(m.p.id, m.p); },
  unstruct(m) { const v = S.structures.get(m.id); if (v) { scene.remove(v.mesh); S.structures.delete(m.id); world.removeObstacle(m.id); } },
  snap(m) {
    S.time = m.time; S.online = m.online;
    if (m.day) S.day = m.day;
    if (m.weather) S.weather = unpackWeather(m.weather);
    S.boat = m.boat ?? null;
    S.cart = m.cart ?? null;
    S.mount = m.mount ?? null;
    // reconciliación: posición del servidor + entradas no confirmadas (si está en barco, sigue directo al servidor)
    const [x, y, z, vy, ground] = m.you;
    const st = { x, y, z, vy, ground };
    S.pending = S.pending.filter(p => p.seq > m.seq);
    if (!S.boat) for (const p of S.pending) step(st, p, env(st));
    Object.assign(S.pos, st);
    syncEntities(S.players, m.players, r => {
      const mesh = M.humanoid(r[2], r[13]), label = el('div', { textContent: r[1] });
      $('#labels').append(label);
      return { mesh, label, name: r[1] };
    }, (v, [, , , x, y, z, yaw, anim, equip, armor, boatId, driving, mount, look, gear, pitch, bowDraw]) => {
      Object.assign(v, { tx: x, ty: y, tz: z, yaw, anim, boatId: boatId ?? null, driving: !!driving, mount: mount ?? null, pitch: pitch ?? 0, bowDraw: bowDraw ?? 0 });
      M.setTool(v.mesh, equip);
      M.setEquipment(v.mesh, { armor: armor ?? null, gear: gear ?? null, look });
    });
    syncEntities(S.animals, m.animals, r => ({ mesh: M.animal(r[1]), type: r[1], ty: null }),
      (v, [id, , x, z, yaw, young, owner, moving, hp, maxHp, hunger, state, ownerName, act]) => {
        v.act = act;
        Object.assign(v, { id, tx: x, tz: z, yaw, young: !!young, owner, moving, hp: hp ?? 50, maxHp: maxHp ?? 50, hunger: hunger ?? 100, state: state ?? 0, ownerName: ownerName ?? '' });
        v.mesh.scale.setScalar(young ? .55 : 1);
      });
    syncEntities(S.bags, m.bags, arr => ({ mesh: M.bag(Boolean(arr?.[4])), isDeathBag: Boolean(arr?.[4]) }), (v, [id, x, y, z, isDeath, owner, ownerName]) => {
      const deathFlag = Boolean(isDeath);
      if (v.isDeathBag !== deathFlag) {
        scene.remove(v.mesh);
        v.mesh = M.bag(deathFlag);
        v.isDeathBag = deathFlag;
        scene.add(v.mesh);
      }
      Object.assign(v, { id, tx: x, ty: y, tz: z, owner: owner || '', ownerName: ownerName || '' });
    });
    syncEntities(S.boats, m.boats ?? [], r => ({ mesh: buildBoatMesh(r[1], !!r[14]), type: r[1], ty: 0 }),
      (v, [id, type, owner, ownerName, x, z, yaw, speed, hp, maxHp, anchored, sails, captain, crewCount, npc, net]) => {
        Object.assign(v, { id, type, owner, ownerName, tx: x, tz: z, yaw, speed, hp, maxHp, anchored: !!anchored, sails: !!sails, captain, crewCount, npc: !!npc, net });
      });
    syncEntities(S.carts, m.carts ?? [], () => ({ mesh: buildCartMesh(), ty: null }),
      (v, [id, owner, ownerName, x, z, yaw, puller, loadWeight]) => {
        Object.assign(v, { id, owner, ownerName, tx: x, tz: z, yaw, puller, loadWeight });
      });
    if (m.npcs) npcView.sync(m.npcs);
  },
  teleport(m) {
    Object.assign(S.pos, { x: m.x, y: m.y, z: m.z, vy: 0, ground: true });
    S.pending.length = 0;
    S.keys.clear(); S.blocking = false; S.touchMove = null; S.sitting = false;
    S.boat = null; S.cart = null; S.mount = null; S.dead = false;
    document.documentElement.classList.remove('m-dead');
    if (Number.isFinite(m.yaw)) S.yaw = m.yaw;
    if (Number.isFinite(m.pitch)) S.pitch = m.pitch;
    M.triggerAction(me, 'respawn'); fp.trigger('respawn');
    $('#dead').classList.add('hidden');
  },
  sitBench(m) {
    Object.assign(S.pos, { x: m.x, y: m.y, z: m.z, vy: 0, ground: true });
    S.yaw = m.yaw ?? 0; S.sitting = true; S.pending.length = 0;
  },
  bell(m) {
    world.church?.ringBell(1.25);
    audio.playBell(m.tolls ?? 2, m.pos);
    if (m.reason) ui.note(`🔔 Campana de la iglesia: ${m.reason}`);
  },
  npcSay(m) {
    if (m.npcId && m.text) npcView.say(m.npcId, m.text);
  },
  npcReply(m) {
    ui.onNpcReply(m);
  },
  provenance(m) {
    ui.onProvenance(m);
  },
  dead(m) {
    S.dead = true; S.sitting = false; S.keys.clear(); S.pending.length = 0;
    S.blocking = false; S.touchMove = null;
    ui.close(); ui.closeProvenance(); wardrobe.close(); diabloInv.close(false);
    if (TOUCH) document.documentElement.classList.add('m-dead');
    document.exitPointerLock?.();
    $('#cause').textContent = m.cause ? 'Causa: ' + m.cause : '';
    $('#dead').classList.remove('hidden');
  },
  hurt(m) {
    const h = $('#hurt'); h.style.opacity = m?.blocked ? .18 : .5; setTimeout(() => (h.style.opacity = 0), 150);
    const kind = m?.blocked ? 'blockHit' : 'hurt';
    M.triggerAction(me, kind);
    if (m?.blocked) fp.trigger('blockHit');
  },
  hit(m) {
    if (m.x != null) combatFx.spawnHit({ x: m.x, y: m.y ?? S.pos.y + 1, z: m.z }, m.mat || 'flesh', !!m.heavy);
    if (m.targetKind === 'animal' && m.targetId) {
      const a = S.animals.get(m.targetId);
      const from = m.attacker === S.id ? S.pos : S.players.get(m.attacker)?.mesh?.position ?? S.pos;
      if (a) combatFx.recoilAnimal(m.targetId, from, { x: a.tx, z: a.tz }, !!m.heavy);
    }
  },
  arrow(m) {
    if (m.x != null && m.dx != null) {
      combatFx.spawnArrow({ x: m.x, y: m.y, z: m.z }, { x: m.dx, y: m.dy, z: m.dz }, m.dist, m.hitMat);
      if (m.id !== S.id) audio.onBowRelease?.({ x: m.x, y: m.y, z: m.z });
    }
  },
  swing(m) {
    const kind = m.kind || 'attack';
    if (m.id === S.id) {
      if (kind === 'hurt') M.triggerAction(me, kind);
      else if (performance.now() - lastSwing > 500) { M.triggerAction(me, kind); fp.trigger(kind); }
    }
    else { const v = S.players.get(m.id)?.mesh; if (v) M.triggerAction(v, kind); }
  },
  panel(m) { m.kind === 'puesto' ? send({ t: 'market', op: 'list', stall: m.s.id }) : ui.open(m.kind, m); },
  market(m) { ui.open('mercado', m); },
  trade(m) { ui.open('intercambio', m); },
  tradeEnd(m) { if (ui.current === 'intercambio') ui.close(); ui.note(m.reason); },
  chat(m) { ui.chat(m); },
  note(m) { ui.note(m.text); },
  error(m) { if (S.playing) ui.note(m.text); else { $('#msg').textContent = m.text; if (token) showOnly('chars'); } },
  handoff(m) { if (m.url && m.token) { ui.note(`Entrando a región ${m.region}…`); connect(m.url, { t: 'handoff', token: m.token }); } },
  kick(m) { $('#msg').textContent = m.reason; },
};

// ---------- entrada ----------
const env = st => ({
  structures: [...S.structures.values()].filter(s => Math.abs(s.x - st.x) < 8 && Math.abs(s.z - st.z) < 8),
  carts: [...S.carts.values()].filter(ct => ct.id !== S.cart && Math.abs(ct.tx - st.x) < 5 && Math.abs(ct.tz - st.z) < 5).map(ct => ({ x: ct.tx, z: ct.tz, yaw: ct.yaw })),
  gone: world.gone, mounted: !!S.mount, hauling: !!S.cart, tired: (S.status.energy ?? 100) < 6,
});
const typing = () => ['INPUT', 'SELECT'].includes(document.activeElement?.tagName);

// Identificación inteligente de animales al apuntar (hasta 14m) o estar cerca (hasta 7m)
function animalFocus() {
  const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), p = S.pos;
  let best = null, score = Infinity;
  for (const a of S.animals.values()) {
    const dx = a.tx - p.x, dz = a.tz - p.z, d = Math.hypot(dx, dz);
    if (d > 14) continue;
    const dot = d < 0.8 ? 1 : (dx * fx + dz * fz) / d;
    if (d > 7 && dot < 0.78) continue;
    if (d <= 7 && dot < 0.25) continue;
    const s = d + (1 - dot) * 8;
    if (s < score) { score = s; best = a; }
  }
  return best;
}

// ¿qué tengo adelante?
function target() {
  const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), p = S.pos;
  let best = null, score = Infinity;
  const consider = (kind, id, x, z, range, data) => {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d > range) return;
    const dot = d < .8 ? 1 : (dx * fx + dz * fz) / d;
    if (dot < .5) return;
    const s = d + (1 - dot) * 4;
    if (s < score) { score = s; best = { kind, id, ...data }; }
  };
  for (const v of S.bags.values()) consider('bag', v.id, v.tx, v.tz, 3.6, { isDeathBag: v.isDeathBag, owner: v.owner, ownerName: v.ownerName });
  for (const v of S.boats.values()) { const sp = BOATS[v.type] ?? BOATS.balsa; consider('boat', v.id, v.tx, v.tz, Math.max(sp.len, sp.wid) + 3.2, { b: v }); }
  for (const v of S.carts.values()) consider('cart', v.id, v.tx, v.tz, 4.2, { ct: v });
  for (const v of S.animals.values()) consider('animal', v.id, v.tx, v.tz, 4, v);
  for (const n of npcView.npcs.values()) consider('npc', n.id, n.tx, n.tz, 4.8, { npc: n });
  for (const b of CHURCH_BENCHES) consider('bench', b.id, b.x, b.z, 2.8, { bench: b });
  for (const [pid, v] of S.players.entries()) consider('player', pid, v.tx, v.tz, 2.7, v);
  for (const v of S.structures.values()) consider('struct', v.id, v.x, v.z, 4.2, { s: v });
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
    for (const n of sectorNodes(sectorOf(p.x) + i, sectorOf(p.z) + j)) if (!world.gone.has(n.id) && !world.hidden(n)) consider('node', n.id, n.x, n.z, 3, { type: n.type });
  return best;
}
const NODE_NAMES = { piedrita: 'Piedritas', rama_seca: 'Rama caída', arbol: 'Árbol', frutal: 'Árbol frutal', roca: 'Roca', hierro: 'Veta de hierro', cobre: 'Veta de cobre', plata: 'Veta de plata', oro: 'Veta de oro', arbusto: 'Arbusto', hierba: 'Hierba' };
const fireLeft = s => Math.max(0, s.fire.left - (s.fire.lit ? (performance.now() - s.fireAt) / 1000 : 0));
function promptText(t) {
  if (S.placing) {
    const pName = PIECES[S.placing].n;
    return S.placeValid
      ? `✔ ${pName} (ubicación válida) · Clic colocar · R rotar · Esc cancelar`
      : `✖ ${pName}: ${S.placeReason || 'Ubicación inválida'} · R rotar · Esc cancelar`;
  }
  if (fishing.active) return fishing.phase === 'bite' ? '¡PICÓ! Hacé clic izquierdo para clavar el pez' : fishing.phase === 'reel' ? 'Mantené clic izquierdo para recoger · Soltá para aflojar · [Esc] cancelar' : 'Esperando que pique… [Clic izq. / Esc] recoger caña';
  if (ITEMS[S.me?.equip]?.tool === 'pesca') {
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw);
    const maxR = ITEMS[S.me.equip]?.range ?? 16;
    let hasW = !!S.boat;
    for (let d = 1.5; d <= maxR && !hasW; d += 1.5) if (waterDepth(S.pos.x + fx * d, S.pos.z + fz * d) >= 0.05) hasW = true;
    if (hasW) return `[Clic izquierdo] Lanzar ${ITEMS[S.me.equip].n} al agua`;
  }
  if (S.boat && !S.me?.equip && S.boats.get(S.boat.id)?.net) return '[Espacio / clic] Recoger la red';
  if (S.boat && ITEMS[S.me?.equip]?.tool === 'red') return `[Espacio / clic] ${S.boats.get(S.boat.id)?.net ? 'Recoger la red' : 'Largar ' + ITEMS[S.me.equip].n}`;
  if (S.boat) return '[E] Bajar del barco · [F] Timón/Cubierta · [R] Bodega · [Espacio] Acción barco';
  if (!t) return '';
  if (t.kind === 'bag') return t.isDeathBag ? (t.owner === S.id ? '[E] Recuperar tus pertenencias' : `[E] Pertenencias de ${t.ownerName || 'jugador'}`) : '[E] Abrir bolsa';
  if (t.kind === 'boat') {
    const sp = BOATS[t.b.type] ?? BOATS.balsa;
    return `${sp.n} de ${t.b.ownerName} (${t.b.hp}/${t.b.maxHp} HP) · [E] Subir · [R] Bodega`;
  }
  if (t.kind === 'cart') return `Carreta de ${t.ct.ownerName} (${t.ct.loadWeight} kg) · [E] ${S.cart === t.ct.id ? 'Soltar' : 'Enganchar'} · [R] Abrir carga`;
  if (t.kind === 'node') return `[E] ${NODE_NAMES[t.type]}`;
  if (t.kind === 'npc') return t.npc.def.isBanker ? `[E] Hablar con ${t.npc.def.name} (${t.npc.def.role} · Banco Real)` : t.npc.def.isPriest ? `[E] Hablar con ${t.npc.def.name} (${t.npc.def.role})` : `[E] Comerciar con ${t.npc.def.name} (${t.npc.def.role})`;
  if (t.kind === 'bench') return '[E] Sentarse en el banco de la iglesia';
  if (t.kind === 'player') return `${t.name} · [T] Comerciar · [Shift+E] Intentar robar (riesgo de multa)`;
  if (t.kind === 'animal') {
    const d = ANIMALS[t.type];
    const vitals = `HP ${t.hp}/${t.maxHp} · Hambre ${t.hunger}%${t.hunger < 30 ? ' ¡HAMBRE!' : ''}`;
    const rideHint = (t.type === 'caballo' && !t.young) ? ' · [N] montar' : '';
    return t.owner === S.id ? `${d.n} (tuyo · ${vitals}) · [F] alimentar (${ITEMS[d.food].n}) · [G] recolectar · [H] seguir${rideHint}` : `${d.n} (${vitals}) · [F] dar ${ITEMS[d.food].n} · clic atacar`;
  }
  const p = PIECES[t.s.type];
  if (t.s.type === 'fogata' && t.s.fire) {
    const left = Math.ceil(fireLeft(t.s)), n = Math.ceil(left / FIRE.max * 10);
    const state = !t.s.fire.lit || !left ? 'Apagada' : left <= FIRE.dying ? '¡Se apaga!' : left <= FIRE.low ? 'Poco fuego' : 'Encendida';
    return `${state} ${'▰'.repeat(n)}${'▱'.repeat(10 - n)} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · [E] Combustible · [G] Encender/apagar · [F] Reparar`;
  }
  const stHp = t.s.hp != null ? ` (${t.s.hp}/${t.s.maxHp} HP)` : '';
  const lk = t.s.lock ? ` · 🔒 ${t.s.lock.tier}` : p.lockable ? ' · 🔓 libre' : '';
  const doorSt = p.door ? (t.s.open ? ' · Abierta' : ' · Cerrada') : '';
  const moorHint = p.moor ? ' · [E] Amarrar / soltar barco' : '';
  return `[E] ${p.n} de ${t.s.ownerName}${stHp}${doorSt}${lk}${moorHint} · [F] Cerradura/Reparar · Clic atacar${t.s.owner === S.id ? ' · [Supr] demoler' : ''}`;
}
function interact(shift = false) {
  if (S.boat) { send({ t: 'boat', op: 'leave' }); return; }
  const t = target();
  if (!t) return;
  if (t.kind === 'player') {
    if (shift) { M.triggerAction(me, 'interact'); fp.trigger('interact'); send({ t: 'theftOp', op: 'pickpocket', targetId: t.id }); }
    return;
  }
  if (t.kind === 'boat') send({ t: 'boat', op: 'board', id: t.id });
  else if (t.kind === 'cart') send({ t: 'cart', op: 'hitch', id: t.id });
  else if (t.kind === 'bag') { lastSwing = performance.now(); M.triggerAction(me, 'gather_ground'); fp.trigger('gather_ground'); send({ t: 'bagOp', op: 'open', id: t.id }); }
  else if (t.kind === 'node') {
    const eqTool = ITEMS[S.me?.equip]?.tool;
    const isGround = t.type === 'piedrita' || t.type === 'rama_seca';
    const isPlant = t.type === 'arbusto' || t.type === 'hierba' || t.type === 'frutal';
    const isTree = t.type === 'arbol';
    const isRock = ['roca', 'hierro', 'cobre', 'plata', 'oro'].includes(t.type);
    const kind = isTree ? (eqTool === 'arbol' ? 'chop' : 'gather_manual')
      : isRock ? (eqTool === 'roca' ? 'mine' : 'gather_manual')
      : isGround ? 'gather_ground'
      : isPlant ? 'gather_plant'
      : 'gather_manual';
    lastSwing = performance.now();
    // sin la herramienta no hay golpe: el servidor solo responde con el aviso
    if (!NODES[t.type]?.needTool || eqTool === NODES[t.type].tool) { M.triggerAction(me, kind); fp.trigger(kind); }
    send({ t: 'gather', id: t.id });
  }
  else if (t.kind === 'npc') { lastSwing = performance.now(); M.triggerAction(me, 'interact'); fp.trigger('interact'); send({ t: 'npcOp', op: 'open', id: t.id }); }
  else if (t.kind === 'bench') { send({ t: 'npcOp', op: 'sitBench', benchId: t.id }); }
  else if (t.kind === 'struct') { lastSwing = performance.now(); M.triggerAction(me, 'interact'); fp.trigger('interact'); send({ t: 'interact', id: t.id }); }
}
function placement() {
  const pDef = PIECES[S.placing];
  const dist = (pDef?.dock || pDef?.dockAcc) ? Math.max(2.2, Math.min(5.6, 3.6 + S.pitch * 2.2)) : 3;
  const x = Math.round((S.pos.x - Math.sin(S.yaw) * dist) * 2) / 2, z = Math.round((S.pos.z - Math.cos(S.yaw) * dist) * 2) / 2;
  return { x, z, rot: S.rot };
}

addEventListener('keydown', e => {
  if (!S.playing) return;
  if (diabloInv.open && (e.code === 'Escape' || e.code === 'Tab')) {
    e.preventDefault();
    diabloInv.close(true);
    return;
  }
  if (typing()) { if (e.key === 'Escape') document.activeElement.blur(); return; }
  if (e.code === 'Enter') { e.preventDefault(); document.exitPointerLock?.(); $('#chatin').focus(); return; }
  if (e.code === 'Escape') { if (S.placing) { scene.remove(ghost); S.placing = null; } if (fishing.active) send({ t: 'fish', op: 'cancel' }); ui.closeProvenance(); ui.close(); wardrobe.close(); diabloInv.close(false); return; }
  if (S.dead) return;
  if (['Space', 'Tab'].includes(e.code) || (e.ctrlKey && !e.shiftKey && /^(Key[WASDRPFGHEQXTZBMKONVIC]|Digit[1-9])$/.test(e.code))) e.preventDefault();
  if (diabloInv.open) {
    if (e.code === 'KeyI' && !e.repeat) diabloInv.close(true);
    return;
  }
  S.keys.add(e.code);
  if (e.repeat) return;
  const t = target();
  if (/^Digit[1-9]$/.test(e.code)) { ui.useHotbarSlot(Number(e.code[5]) - 1); return; }
  const animalOp = op => t?.kind === 'animal' && send({ t: 'animal', id: t.id, op });
  const map = {
    Tab: () => ui.toggle('inventario'),
    KeyI: () => ui.toggle('inventario'), KeyK: () => ui.toggle('crafting'), KeyB: () => ui.toggle('construccion'), KeyJ: () => ui.toggle('terreno'),
    KeyM: () => ui.toggle('mapa'), KeyL: () => ui.toggle('economia'), KeyU: () => { ui.close(); wardrobe.toggle(); }, KeyP: () => ui.toggle('mercado'), KeyO: () => ui.toggle('ajustes'),
    KeyV: () => cam.togglePerspective(), KeyE: () => interact(e.shiftKey),
    Space: () => S.boat && send({ t: 'boat', op: 'special' }),
    KeyF: () => S.boat ? send({ t: 'boat', op: 'helm' }) : t?.kind === 'struct' ? send({ t: 'structOp', id: t.id, op: 'inspect' }) : animalOp('feed'),
    KeyG: () => t?.s?.type === 'fogata' ? send({ t: 'fireToggle', id: t.id }) : S.cart ? send({ t: 'cart', op: 'hitch' }) : animalOp('product'),
    KeyH: () => animalOp('follow'),
    KeyN: () => { S.sitting = false; send({ t: 'mount' }); },
    KeyQ: () => send({ t: 'drink' }),
    KeyX: () => send({ t: 'drink', fill: true }),
    KeyZ: () => {
      if (S.boat || S.mount || !S.pos.ground || S.anim === M.ANIM.SWIM) { S.sitting = false; return; }
      S.sitting = !S.sitting;
      ui.note(S.sitting ? 'Te sentaste a descansar ([Z] o movete para levantarte)' : 'Te levantaste');
    },
    KeyT: () => send({ t: 'trade', op: 'request' }),
    KeyR: () => {
      if (S.placing) { S.rot = (S.rot + 1) % 4; return; }
      if (S.boat) return send({ t: 'boat', op: 'openCargo' });
      if (S.cart) return send({ t: 'cart', op: 'openCargo' });
      if (t?.kind === 'boat') return send({ t: 'boat', op: 'openCargo', id: t.id });
      if (t?.kind === 'cart') return send({ t: 'cart', op: 'openCargo', id: t.id });
    },
    Delete: () => t?.kind === 'struct' && send({ t: 'demolish', id: t.id }),
  };
  map[e.code]?.();
});
addEventListener('keyup', e => S.keys.delete(e.code));
addEventListener('blur', () => { S.keys.clear(); S.blocking = false; S.bowDrawing = false; S.bowDraw = 0; fishing.onMouseUp(); });
addEventListener('mouseup', e => {
  if (e.button === 2) S.blocking = false;
  if (e.button === 0) {
    fishing.onMouseUp();
    if (S.bowDrawing) {
      const draw = S.bowDraw ?? 0;
      S.bowDrawing = false;
      S.bowDraw = 0;
      if (S.playing && !S.dead && S.me?.equip === 'arco' && (S.me.inv?.flecha ?? 0) > 0 && performance.now() - lastSwing >= 1100) {
        lastSwing = performance.now();
        M.triggerAction(me, 'bow_release');
        fp.trigger('bow_release');
        send({ t: 'attack', pitch: S.pitch, draw });
      }
    }
  }
});
canvas.addEventListener('contextmenu', e => { if (S.playing) e.preventDefault(); });
let lastSwing = 0;
canvas.addEventListener('mousedown', e => {
  if (!S.playing || S.dead || diabloInv.open) return;
  $('#chatin').blur();
  if (e.button === 0 && fishing.active && fishing.onMouseDown()) return;
  if (!TOUCH && document.pointerLockElement !== canvas) { canvas.requestPointerLock()?.catch?.(() => {}); ui.close(); return; }
  if (e.button === 2) {
    if (S.bowDrawing) { S.bowDrawing = false; S.bowDraw = 0; return; }
    if (fishing.active) { send({ t: 'fish', op: 'cancel' }); return; }
    S.blocking = true; return;
  }
  if (e.button !== 0) return;
  S.sitting = false;
  if (S.placing) { M.triggerAction(me, 'build'); fp.trigger('build'); send({ t: 'build', piece: S.placing, ...placement() }); }
  else if (S.me?.equip === 'arco' && !S.boat?.driving && !S.cart) {
    if (!(S.me.inv?.flecha > 0)) { ui.note('Necesitás flechas en tu inventario para usar el arco'); return; }
    if (performance.now() - lastSwing < 1100) return;
    S.blocking = false;
    S.bowDrawing = true;
    S.bowDraw = 0.06;
    audio.onBowDraw?.();
  }
  else {
    // Animar al instante, sin esperar al servidor
    if (performance.now() - lastSwing >= 600 && ITEMS[S.me?.equip]?.tool !== 'red') {
      lastSwing = performance.now();
      const kind = fp.swingKind(); M.triggerAction(me, kind); fp.trigger(kind);
    }
    send({ t: 'attack' });
  }
});
addEventListener('wheel', e => {
  if (!S.playing || S.dead || typing() || document.pointerLockElement !== canvas) return;
  e.preventDefault();
  cam.onWheel(e.deltaY, e.deltaMode);
}, { passive: false });
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas) return;
  S.yaw -= e.movementX * S.cfg.sens * .001;
  S.pitch = Math.max(-1.3, Math.min(1.2, S.pitch - e.movementY * S.cfg.sens * .001));
});
// al abrir el chat se muestra siempre lo último; el botón no debe quitar el foco antes de enviar
$('#chatin').addEventListener('focus', () => requestAnimationFrame(() => { const l = $('#log'); l.scrollTop = l.scrollHeight; }));
$('#chatsend').addEventListener('mousedown', e => e.preventDefault());
$('#chatform').onsubmit = e => { e.preventDefault(); const i = $('#chatin'); if (i.value.trim() && !send({ t: 'chat', text: i.value })) return ui.note('Sin conexión: el mensaje no se envió'); i.value = ''; if (!TOUCH) i.blur(); };

// Entradas a 30 Hz con predicción local
setInterval(() => {
  if (!S.playing || S.dead || ws?.readyState !== 1) return;
  const k = c => (diabloInv.open ? 0 : (S.keys.has(c) ? 1 : 0));
  const fwd = k('KeyW') - k('KeyS'), str = k('KeyD') - k('KeyA'), jmp = !!k('Space'), cr = !!(k('KeyC') || k('ControlLeft') || k('ControlRight'));
  const stick = TOUCH && !diabloInv.open ? S.touchMove : null; // joystick analógico (solo táctil)
  const mf = stick ? stick.f : fwd, ms = stick ? stick.s : str;
  if (mf || ms || jmp || cr || S.blocking || S.boat || S.mount) S.sitting = false;
  const inp = { t: 'input', seq: ++S.seq, dt: 1 / 30, f: mf, s: ms, yaw: S.yaw, pitch: S.pitch, bow: S.me?.equip === 'arco' ? (S.bowDraw ?? 0) : 0, run: !!(k('ShiftLeft') || k('ShiftRight') || stick?.run) && !S.bowDrawing, jump: jmp, crouch: cr, block: S.blocking && !S.bowDrawing, sit: !!S.sitting };
  if (S.boat) {
    S.anim = S.boat.driving ? (Math.abs(inp.f) > 0.1 || Math.abs(inp.s) > 0.1 ? M.ANIM.WALK : M.ANIM.IDLE) : (inp.f || inp.s ? M.ANIM.WALK : M.ANIM.IDLE);
  } else {
    const r = step(S.pos, inp, env(S.pos));
    if (r.swimming || !S.pos.ground) S.sitting = false;
    S.anim = S.dead ? M.ANIM.DEAD
      : r.swimming ? M.ANIM.SWIM
      : !S.pos.ground ? (S.pos.vy > 0.5 ? M.ANIM.JUMP : M.ANIM.FALL)
      : inp.block ? M.ANIM.BLOCK
      : inp.crouch ? (r.moving ? M.ANIM.CROUCH_WALK : M.ANIM.CROUCH)
      : r.running ? M.ANIM.RUN
      : r.moving ? (inp.f < -0.1 ? M.ANIM.WALK_BACK : M.ANIM.WALK)
      : S.sitting ? M.ANIM.SIT : M.ANIM.IDLE;
    S.pending.push(inp);
    if (S.pending.length > 90) S.pending.shift();
  }
  send(inp);
}, 1000 / 30);

// ---------- bucle de dibujo ----------
const sky = new THREE.Color(), nightCol = new THREE.Color('#090f24'), dayCol = new THREE.Color('#8ab8df'), dawnCol = new THREE.Color('#e08a58'), duskCol = new THREE.Color('#cc6e4c'), tmpCol = new THREE.Color();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const smooth01 = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const v3 = new THREE.Vector3();
let lastT = performance.now(), fps = 60, lodTick = 0;
renderer.setAnimationLoop(now => {
  const dt = Math.min(.1, (now - lastT) / 1000), t = now / 1000, k = Math.min(1, dt * 12);
  lastT = now; fps += (1 / Math.max(dt, .001) - fps) * .05;
  if (TOUCH) {
    const adjustment = observeMobilePerformance(fps, now);
    if (adjustment) {
      applyConfig();
      document.dispatchEvent(new CustomEvent('mobilequalityadjustment', { detail: adjustment }));
    }
  }
  S.time += dt;
  const p = S.playing ? S.pos : { x: Math.cos(t * .05) * 30, y: 8, z: Math.sin(t * .05) * 30 };
  world.update(p.x, p.z, t);
  wardrobe.update(dt);
  diabloInv.update(dt);

  const dayInfo = dayPhaseInfo(S.time, S.day);
  const phase = S.playing ? dayInfo.phase : 0.6;
  const alt = S.playing ? dayInfo.sunAlt : 0.82;
  // Curvas suaves de iluminación: amanecer -> mañana -> mediodía -> tarde -> atardecer -> noche
  const dayMix = smooth01(-0.22, 0.32, alt);
  const noonMix = smooth01(0.25, 0.92, alt);
  const twilight = Math.max(0, 1 - Math.abs(alt + 0.02) / 0.34);
  const isDawn = dayInfo.hourFloat < 12;
  const twiCol = isDawn ? dawnCol : duskCol;
  const nightVis = smooth01(0.08, -0.24, alt);

  sky.copy(nightCol).lerp(dayCol, dayMix).lerp(twiCol, twilight * 0.55);
  scene.background.copy(sky); scene.fog.color.copy(sky);
  hemi.intensity = 0.42 + dayMix * 1.15 + noonMix * 0.32;
  sun.intensity = 0.18 + dayMix * 1.45 + noonMix * 0.42;
  fillLight.intensity = 0.22 + dayMix * 0.38;
  sun.color.set('#9ab6e6').lerp(twiCol, twilight * 0.85).lerp(tmpCol.set('#fff3db'), noonMix * 0.9);
  const sunX = Math.sin(phase) * 115, sunY = Math.max(12, alt * 85 + 22), sunZ = 48;
  sun.position.set(sunX, sunY, sunZ);

  // Luna (opuesta al sol) y estrellas suaves durante la noche
  const camOrigin = S.playing ? camera.position : v3.set(p.x, 12, p.z);
  stars.position.copy(camOrigin);
  starsMat.opacity = S.playing ? nightVis * 0.92 : 0;
  stars.visible = starsMat.opacity > 0.02;
  moon.position.set(camOrigin.x - Math.sin(phase) * 340, camOrigin.y + Math.max(-40, -alt * 270 + 35), camOrigin.z - 120);
  moonMat.opacity = S.playing ? smooth01(0.05, -0.18, alt) * 0.95 : 0;
  moon.visible = moonMat.opacity > 0.02;

  if (M.HD) {
    sun.intensity = 0.28 + dayMix * 2.05 + noonMix * 0.55;
    hemi.intensity = 0.44 + dayMix * 1.02 + noonMix * 0.25;
    fillLight.intensity = 0.24 + dayMix * 0.38;
    hemi.color.set('#8ca8d4').lerp(tmpCol.set('#d8e8fa'), dayMix);
    skyUniforms.sunDir.value.set(Math.sin(phase), Math.max(-0.15, alt), 0.35).normalize();
    skyUniforms.glow.value = dayMix * 0.9 + twilight * 0.6;
    skyUniforms.horizon.value.set('#0c1328').lerp(tmpCol.set('#d9d7c9'), dayMix).lerp(twiCol, twilight * 0.72);
    skyUniforms.top.value.set('#050816').lerp(tmpCol.set('#5d89be'), dayMix);
    scene.fog.color.copy(skyUniforms.horizon.value);       // bruma cálida / fría según hora
    dome.position.copy(camera.position);
    sun.target.position.set(p.x, p.y ?? 3, p.z);          // las sombras siguen al jugador
    sun.position.add(sun.target.position);
  }
  if (S.playing) {
    const clNow = weather(dt, S.time, S.day, S.weather, p, sun, hemi, scene.fog, scene.background, M.HD ? skyUniforms : null, baseFogFar, world.ground, starsMat);
    world.setClimate(clNow);
    celestialClock.update(S.time, S.day, clNow, t);
  }
  setDaylight(dayMix);

  let showFP = false;
  if (S.playing) {
    // Actualizar primero posición/flotabilidad de barcos para que el capitán vaya pegado al timón sin retraso
    for (const bt of S.boats.values()) {
      const sp = BOATS[bt.type] ?? BOATS.balsa;
      const curX = bt.mesh.position.x + (bt.tx - bt.mesh.position.x) * k;
      const curZ = bt.mesh.position.z + (bt.tz - bt.mesh.position.z) * k;
      const buoy = boatBuoyancy(curX, curZ, bt.mesh.rotation.y, t, sp);
      bt.mesh.position.set(curX, buoy.y, curZ);
      bt.mesh.rotation.y += wrap(bt.yaw - bt.mesh.rotation.y) * k;
      const u = bt.mesh.userData;
      u.root.rotation.x = buoy.pitch;
      u.root.rotation.z = buoy.roll;
      for (const s of u.sails) s.scale.y += ((bt.sails ? 1 : 0.14) - s.scale.y) * Math.min(1, dt * 6);
      if (u.oars.length) {
        const row = Math.abs(bt.speed) > 0.25 ? Math.sin(t * 6.5) * 0.45 : 0;
        u.oars.forEach((o, i) => { o.rotation.y = (i % 2 ? -row : row); });
      }
      if (u.wheel) {
        const isMyBoat = S.boat?.driving && S.boat.id === bt.id;
        const steerIn = isMyBoat ? (S.keys.has('KeyD') - S.keys.has('KeyA')) : 0;
        u.wheel.rotation.z += (-steerIn * 2.8 + bt.speed * 0.04) * dt;
      }
    }

    const curAnim = S.dead ? M.ANIM.DEAD : S.anim;
    const curBoat = S.boat ? S.boats.get(S.boat.id) : null;
    const myCart = S.cart ? S.carts.get(S.cart) : null;
    const myHauling = !!(myCart && !S.mount && !S.boat && !S.dead);
    const mySteer = S.boat?.driving ? (S.keys.has('KeyD') - S.keys.has('KeyA')) : 0;
    // Progresión natural de tensión del arco mientras el jugador mantiene presionado disparo
    const canAimBow = S.me?.equip === 'arco' && (S.me.inv?.flecha ?? 0) > 0 && !S.dead && !diabloInv.open && !S.boat?.driving && !myHauling && curAnim !== M.ANIM.SWIM;
    if (!canAimBow) { S.bowDrawing = false; S.bowDraw = 0; }
    else if (S.bowDrawing) S.bowDraw = Math.min(1, (S.bowDraw ?? 0) + dt / 0.52);
    else S.bowDraw = Math.max(0, (S.bowDraw ?? 0) - dt * 6);
    const crossEl = $('#cross');
    if (crossEl) {
      const bd = S.bowDraw ?? 0;
      crossEl.style.transform = bd > 0.02 ? `translate(-50%,-50%) scale(${(1 - bd * 0.34).toFixed(3)})` : '';
      crossEl.style.color = bd > 0.78 ? '#ffd875' : '';
    }

    me.userData.riding = !!S.mount;
    me.userData.steering = !!(S.boat?.driving && curBoat);
    me.userData.haulingCart = myHauling;
    me.userData.steerDir = mySteer;
    me.userData.boatSpeed = curBoat?.speed ?? 0;
    me.userData.boatOars = !!(curBoat && helmPos(curBoat.type).oars);
    me.userData.bowDraw = S.bowDraw ?? 0;
    me.userData.bowPitch = S.pitch;
    me.userData.bowHasArrow = (S.me?.inv?.flecha ?? 0) > 0;

    if (S.boat?.driving && curBoat) {
      const hp = helmPos(curBoat.type);
      const bSnap = { type: curBoat.type, x: curBoat.mesh.position.x, z: curBoat.mesh.position.z, yaw: curBoat.mesh.rotation.y };
      const dp = deckToWorld(bSnap, hp.x, hp.z, t, hp.dy);
      me.position.set(dp.x, dp.y, dp.z);
      me.rotation.y = curBoat.mesh.rotation.y;
    } else {
      me.position.lerp(v3.set(p.x, p.y + (S.mount ? 0.75 : 0), p.z), me.position.distanceTo(v3) > 8 ? 1 : Math.min(1, dt * 20));
      if (myHauling && myCart) {
        // Mantener el cuerpo alineado con las varas de la carreta; la cabeza gira hacia donde mirás
        const cartHeading = myCart.mesh.rotation.y;
        me.rotation.y += wrap(cartHeading - me.rotation.y) * Math.min(1, dt * 16);
        me.userData.cartLookYaw = wrap(S.yaw - me.rotation.y);
      } else {
        me.rotation.y = S.yaw;
        me.userData.cartLookYaw = 0;
      }
    }
    // Mantener presionada [E] repite recolección/picado/talado con cadencia fluida sin cortes
    if (S.keys.has('KeyE') && !S.dead && !S.boat && !ui.current && !diabloInv.open && !wardrobe.open && !typing()) {
      const holdT = target();
      if (holdT?.kind === 'node') {
        const eqT = ITEMS[S.me?.equip];
        const minGap = NODES[holdT.type]?.tool === 'roca'
          ? Math.max(600, 1180 - ((eqT?.tool === 'roca' ? eqT.tier ?? 1 : 0) * 120))
          : 740;
        if (performance.now() - lastSwing >= minGap && (!me.userData.action || me.userData.action.t <= 0.04)) {
          interact(false);
        }
      }
    }
    M.animateHumanoid(me, S.boat?.driving ? M.ANIM.IDLE : curAnim, t, dt, { yaw: me.rotation.y, pitch: S.pitch });
    const eye = curAnim === M.ANIM.SIT ? 0.98 : (curAnim === M.ANIM.CROUCH || curAnim === M.ANIM.CROUCH_WALK) ? 1.18 : curAnim === M.ANIM.DEAD ? 0.35 : 1.64;
    const camMotion = {
      t,
      moving: curAnim === M.ANIM.WALK || curAnim === M.ANIM.RUN || curAnim === M.ANIM.CROUCH_WALK || curAnim === M.ANIM.WALK_BACK,
      running: curAnim === M.ANIM.RUN,
      crouch: curAnim === M.ANIM.CROUCH || curAnim === M.ANIM.CROUCH_WALK,
      air: curAnim === M.ANIM.JUMP || curAnim === M.ANIM.FALL,
      inBoat: !!S.boat,
      bowDraw: S.bowDraw ?? 0,
    };
    const camView = cam.update(camera, me.position, S.yaw, S.pitch, eye, S.dead, S.structures, dt, curBoat ? (BOATS[curBoat.type]?.len ?? 4) : 0, camMotion, S.carts);
    S.third = !camView.isFirstPerson;
    me.visible = camView.showBody;
    showFP = camView.isFirstPerson && !S.dead;
    if (showFP) {
      fp.syncLights(hemi, sun, camera);
      fp.update(curAnim, S.yaw, S.pitch, t, dt, camView.fpBlend, { drivingBoat: !!S.boat?.driving, haulingCart: myHauling, steer: mySteer, boatSpeed: curBoat?.speed ?? 0, bowDraw: S.bowDraw ?? 0, bowHasArrow: (S.me?.inv?.flecha ?? 0) > 0 });
    }

    for (const o of S.players.values()) {
      const ob = o.boatId ? S.boats.get(o.boatId) : null;
      let oCart = null;
      for (const ct of S.carts.values()) if (ct.puller === o.id) { oCart = ct; break; }
      const oHauling = !!(oCart && !o.mount && !ob && o.anim !== M.ANIM.DEAD);
      o.mesh.userData.riding = !!o.mount;
      o.mesh.userData.steering = !!(o.driving && ob);
      o.mesh.userData.haulingCart = oHauling;
      o.mesh.userData.cartLookYaw = oHauling ? wrap(o.yaw - oCart.mesh.rotation.y) : 0;
      o.mesh.userData.boatSpeed = ob?.speed ?? 0;
      o.mesh.userData.boatOars = !!(ob && helmPos(ob.type).oars);
      o.mesh.userData.bowDraw = o.bowDraw ?? 0;
      o.mesh.userData.bowPitch = o.pitch ?? 0;
      o.mesh.userData.bowHasArrow = true;
      if (o.driving && ob) {
        const hp = helmPos(ob.type);
        const bSnap = { type: ob.type, x: ob.mesh.position.x, z: ob.mesh.position.z, yaw: ob.mesh.rotation.y };
        const dp = deckToWorld(bSnap, hp.x, hp.z, t, hp.dy);
        o.mesh.position.set(dp.x, dp.y, dp.z);
        o.mesh.rotation.y = ob.mesh.rotation.y;
      } else {
        o.mesh.position.lerp(v3.set(o.tx, o.ty + (o.mount ? 0.75 : 0), o.tz), k);
        const tgtYaw = oHauling ? oCart.mesh.rotation.y : o.yaw;
        o.mesh.rotation.y += wrap(tgtYaw - o.mesh.rotation.y) * k;
      }
      M.animateHumanoid(o.mesh, o.driving ? M.ANIM.IDLE : o.anim, t, dt, { yaw: o.mesh.rotation.y, pitch: o.pitch ?? 0 });
      v3.copy(o.mesh.position); v3.y += 2.2; v3.project(camera);
      const show = v3.z < 1 && o.mesh.position.distanceTo(camera.position) < 40;
      if (show) { o.label.style.cssText = `left:${(v3.x + 1) * 50}%;top:${(1 - v3.y) * 50}%`; o._lblVis = true; }
      else if (o._lblVis !== false) { o.label.style.cssText = 'display:none'; o._lblVis = false; }
    }
    for (const a of S.animals.values()) {
      const dist = Math.hypot(a.tx - camera.position.x, a.tz - camera.position.z);
      a.mesh.visible = dist < 95;
      if (!a.mesh.visible) continue;
      // Shadow LOD: solo animales cercanos (<42 m) proyectan sombra
      const wantSh = M.HD && dist < 42;
      if (a._shOn !== wantSh) {
        a._shOn = wantSh;
        a.mesh.traverse(o => { if (o.isMesh) o.castShadow = wantSh; });
      }
      // Cachear floorAt() cuando el animal no cambió de posición/acción
      const posChanged = a._lastTx !== a.tx || a._lastTz !== a.tz || a._lastAct !== a.act;
      if (posChanged || a._groundY === undefined) {
        a._lastTx = a.tx; a._lastTz = a.tz; a._lastAct = a.act;
        a._groundY = floorAt(a.tx, a.tz, height(a.tx, a.tz), []) + (a.act === 'climb' ? 1.7 : 0);
      }
      // Animation & transform LOD: <35 m a 60 Hz, 35-75 m a 15 Hz, >75 m actualización ocasional (cada 8 frames)
      a._f = (a._f ?? 0) + 1;
      if (dist < 75 || (a._f & 7) === 0) {
        a.mesh.position.lerp(v3.set(a.tx, a._groundY, a.tz), dist < 75 ? k : Math.min(1, k * 4));
        a.mesh.rotation.y += wrap(a.yaw - a.mesh.rotation.y) * (dist < 75 ? k : Math.min(1, k * 4));
      }
      const doAnim = dist < 35 || (dist < 75 && ((a._f & 3) === 0));
      if (doAnim) {
        if (a.mesh.userData.anim) a.mesh.userData.anim(a.mesh.userData, a, t, dist < 35 ? dt : dt * 4);
        else a.mesh.userData.legs.forEach((l, i) => (l.rotation.x = a.moving ? Math.sin(t * 9 + (i === 1 || i === 2 ? Math.PI : 0)) * .6 : 0));
      }
    }
    // El caballo montado va pegado a su jinete (sin retraso de red)
    for (const [id, rider] of [[S.mount, me], ...[...S.players.values()].map(o => [o.mount, o.mesh])]) {
      const h = id && S.animals.get(id);
      if (!h) continue;
      h.mesh.position.copy(rider.position).y -= 0.75;
      h.mesh.rotation.y = rider.rotation.y;
    }
    for (const b of S.bags.values()) {
      b.mesh.position.set(b.tx, b.ty, b.tz);
      if (b.isDeathBag) {
        if (b._ring === undefined) {
          b._ring = b.mesh.getObjectByName('beaconRing') ?? null;
          b._beam = b.mesh.getObjectByName('beaconBeam') ?? null;
        }
        if (b._ring) { const sc = 0.94 + Math.sin(t * 3.2) * 0.08; b._ring.scale.set(sc, sc, 1); }
        if (b._beam) b._beam.material.opacity = 0.18 + Math.sin(t * 2.5) * 0.07;
      } else {
        b.mesh.rotation.y = t;
      }
    }
    const cartStructs = S.carts.size ? [...S.structures.values()] : null;
    for (const ct of S.carts.values()) {
      const u = ct.mesh.userData;
      // Determinar el personaje que tira de la carreta (local o remoto) para acoplar las manijas sin desfase
      const isMine = ct.puller === S.id && !S.dead;
      const remotePuller = (!isMine && ct.puller) ? S.players.get(ct.puller) : null;
      const pullerPos = isMine ? me.position : remotePuller ? remotePuller.mesh.position : null;
      const pullerMounted = isMine ? !!S.mount : !!remotePuller?.mount;
      const followDist = pullerMounted ? CART_FOLLOW_MOUNT : CART_FOLLOW_WALK;

      const firstFrame = u.lastX == null;
      let cx = firstFrame ? ct.tx : ct.mesh.position.x + (ct.tx - ct.mesh.position.x) * k;
      let cz = firstFrame ? ct.tz : ct.mesh.position.z + (ct.tz - ct.mesh.position.z) * k;
      let yaw = firstFrame ? ct.yaw : ct.mesh.rotation.y + wrap(ct.yaw - ct.mesh.rotation.y) * k;

      if (pullerPos) {
        const dxp = pullerPos.x - ct.tx, dzp = pullerPos.z - ct.tz;
        const serverDist = Math.hypot(dxp, dzp);
        // Si la carreta no está trabada por un obstáculo, acoplar a distancia exacta de las manos
        if (serverDist < followDist + 0.95) {
          const curDx = pullerPos.x - cx, curDz = pullerPos.z - cz;
          const curD = Math.hypot(curDx, curDz);
          const ax = curD > 0.05 ? curDx / curD : -Math.sin(yaw);
          const az = curD > 0.05 ? curDz / curD : -Math.cos(yaw);
          const idealX = pullerPos.x - ax * followDist;
          const idealZ = pullerPos.z - az * followDist;
          const lockK = Math.min(1, dt * 24);
          cx += (idealX - cx) * lockK;
          cz += (idealZ - cz) * lockK;
          yaw = Math.atan2(-ax, -az);
        }
      }

      // Ejes locales proyectados al mundo: fwd (-Z) y right (+X)
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const groundAt = (wx, wz) => floorAt(wx, wz, height(wx, wz) + 0.5, cartStructs);
      // Muestreo en 4 puntos reales (rueda izq., rueda der., frente y trasera) para apoyar a ras del terreno
      const hL = groundAt(cx - rx * 0.68 - fx * 0.05, cz - rz * 0.68 - fz * 0.05);
      const hR = groundAt(cx + rx * 0.68 - fx * 0.05, cz + rz * 0.68 - fz * 0.05);
      const hF = groundAt(cx + fx * 0.75, cz + fz * 0.75);
      const hB = groundAt(cx - fx * 0.75, cz - fz * 0.75);
      const wheelY = (hL + hR) * 0.5;

      // Rotación real de ruedas proporcional a la distancia recorrida y con signo (adelante / reversa)
      let fwdDelta = 0;
      if (u.lastX != null) {
        const mx = cx - u.lastX, mz = cz - u.lastZ;
        const distMoved = Math.hypot(mx, mz);
        if (distMoved < 5) {
          fwdDelta = mx * fx + mz * fz;
          u.wheelRot -= fwdDelta / CART_WHEEL_R;
          u.speed = u.speed + ((distMoved / Math.max(0.008, dt)) - u.speed) * Math.min(1, dt * 10);
        }
        for (const w of u.wheels) w.rotation.x = u.wheelRot;
      } else {
        u.speed = 0;
      }
      u.lastX = cx; u.lastZ = cz;

      // Inclinación (pitch/roll) adaptada a pendientes + altura exacta de manos al ir enganchada
      const tgtRoll = Math.max(-0.42, Math.min(0.42, Math.atan2(hR - hL, 1.36)));
      let tgtPitch;
      if (pullerPos) {
        const pullerGnd = pullerPos.y - (pullerMounted ? 0.50 : 0);
        tgtPitch = Math.max(-0.34, Math.min(0.34, Math.atan2(pullerGnd - wheelY, followDist)));
      } else {
        // Estacionada: inclina suavemente el frente para apoyar las patas sobre la pendiente
        tgtPitch = Math.max(-0.42, Math.min(0.36, Math.atan2(hF - hB, 1.50) - 0.12));
      }
      const tiltK = Math.min(1, dt * 12);
      u.pitch += (tgtPitch - u.pitch) * tiltK;
      u.roll += (tgtRoll - u.roll) * tiltK;

      // Suspensión visual sutil al rodar sobre terreno irregular
      const rollFactor = Math.min(1, (u.speed ?? 0) / 3.2);
      const bump = (Math.sin(u.wheelRot * 2.0) * 0.012 + Math.sin(u.wheelRot * 5.0) * 0.005) * rollFactor;
      u.susp += (bump - u.susp) * Math.min(1, dt * 14);

      u.load.visible = ct.loadWeight > 0;
      ct.mesh.position.set(cx, wheelY, cz);
      ct.mesh.rotation.set(0, yaw, 0);
      u.body.position.y = u.susp;
      u.body.rotation.set(u.pitch, 0, u.roll);
    }
    for (const s of S.structures.values()) {
      s.mesh.visible = Math.hypot(s.x - p.x, s.z - p.z) < 40 * S.cfg.view;
      if (s._fireRig === undefined) s._fireRig = s.mesh.getObjectByName('fireRig')?.userData?.fireRig ?? null;
      const rig = s._fireRig;
      if (rig && s.mesh.visible) {
        if (s.fire) {
          const left = fireLeft(s), lit = s.fire.lit && left > 0;
          const k = !lit ? 0 : left > FIRE.low ? 1 : 0.45;
          updateFireRig(rig, t, k, { dyingSmoke: lit && left <= FIRE.dying });
        } else if (s.type === 'horno') {
          const active = !!(s.smeltActive || s.smelt?.job);
          updateFireRig(rig, t, active ? 1.05 : 0.35);
        } else {
          updateFireRig(rig, t, 1.0);
        }
      }
    }
    fishing.update(S.pos, S.yaw, t, dt);
    netView.update(S.boats, t, dt, camera);
    combatFx.update(dt, S.animals);
    animalBars.update(S.animals, camera, S.id);
    workshops.update(t, S.pos);
    world.church?.update(t, dt, dayMix, S.pos);
    world.bank?.update(t, dayMix, S.pos);
    world.town?.update(t, dt, dayMix, S.pos);
    npcView.update(t, dt, camera, S.pos);
    parcelHighlight.update(t, dt, S.pos, S.parcels, S.id, S.playing && !S.dead);
    audio.update(dt, camera, dayInfo);
    if (S.placing) {
      const g = placement(), near = [...S.structures.values()];
      const pDef = PIECES[S.placing];
      let gy = height(g.x, g.z), valid = true, reason = '';
      if (Math.hypot(g.x - SPAWN.x, g.z - SPAWN.z) < TOWN_R || Math.max(Math.abs(g.x), Math.abs(g.z)) > WORLD_HALF - 40) {
        valid = false; reason = 'No se puede construir en la plaza o borde del mundo';
      } else if (near.some(s => Math.hypot(s.x - g.x, s.z - g.z) < 8 && s.owner !== S.id)) {
        valid = false; reason = 'Es propiedad de otro jugador';
      }
      if (pDef?.dock || pDef?.dockAcc) {
        const v = validateDockSpot(g.x, g.z, pDef, near);
        if (!v.ok) { valid = false; reason = v.reason; gy = Math.max(WATER + 0.6, height(g.x, g.z)); }
        else gy = v.y;
      } else {
        if (valid && height(g.x, g.z) < WATER + 0.2) { valid = false; reason = 'No se puede construir sobre el agua'; }
        const base = near.find(s => PIECES[s.type]?.floor && Math.abs(g.x - s.x) <= PIECES[s.type].hx + 0.05 && Math.abs(g.z - s.z) <= PIECES[s.type].hz + 0.05);
        gy = (base ? base.y + (pDef?.floor ? 0 : PIECES[base.type].h) : height(g.x, g.z)) + (pDef?.roof ? 2.6 : 0);
      }
      S.placeValid = valid;
      S.placeReason = reason;
      if (ghostMat) ghostMat.color.set(valid ? '#66ff77' : '#ff4444');
      ghost.position.set(g.x, gy, g.z);
      ghost.rotation.y = g.rot * Math.PI / 2;
    }
    if (++lodTick % 6 === 0) {
      const aboard = S.boat && FISH_HOLD[S.boats.get(S.boat.id)?.type];
      netHud($('#netbar'), aboard && !S.dead && netState?.boatId === S.boat.id ? netState : null);
      const tgt = target();
      $('#prompt').textContent = S.dead ? '' : (TOUCH || document.pointerLockElement === canvas || S.placing) ? promptText(tgt) : 'Hacé clic para controlar · O: ayuda';
      const ani = tgt?.kind === 'animal' ? tgt : animalFocus();
      ui.updateTargetBar(ani, tgt?.kind === 'struct' ? tgt.s : null);
      const hh = String(dayInfo.hour).padStart(2, '0'), mm = String(dayInfo.minute).padStart(2, '0');
      const cl = climate(S.time, S.day, S.weather);
      $('#info').textContent = `${cl.seasonInfo.season?.name ?? cl.seasonInfo.name ?? ''} · ${cl.weather.name}\n${S.online ?? 1} en línea\n${hh}:${mm} ${dayInfo.label}\nx ${p.x.toFixed(0)}  z ${p.z.toFixed(0)}\n${fps.toFixed(0)} fps`;
      ui.updateMinimap();
      const vb = $('#vehbar');
      if (vb) {
        if (S.boat) {
          const b = S.boats.get(S.boat.id), sp = b ? BOATS[b.type] : null;
          const spAct = sp?.special === 'velas' ? (b.sails ? 'Velas ARRIBA' : 'Velas recogidas') : sp?.special === 'red' ? (b.net ? 'Red en el agua' : 'Red guardada') : (b?.anchored ? 'Ancla ECHADA' : 'Ancla levada');
          vb.textContent = `${sp?.n ?? 'Barco'} (${S.boat.driving ? 'Capitán' : 'Cubierta'}) · ${Math.abs((b?.speed ?? 0) * 1.94).toFixed(1)} kn · ${spAct} · HP ${b?.hp ?? 0}/${b?.maxHp ?? 0} | W/S/A/D · Espacio: ${sp?.special ?? 'ancla'} · F: timón · R: bodega · E: bajar`;
          vb.classList.remove('hidden');
        } else if (S.mount) {
          const ct = S.cart ? S.carts.get(S.cart) : null;
          vb.textContent = `A caballo${ct ? ` + Carreta (${ct.loadWeight}/400 kg)` : ''} · Shift: galopar · [N] Bajar · [E] Enganchar carreta${ct ? ' · [R] Carga · [G] Soltar' : ''}`;
          vb.classList.remove('hidden');
        } else if (S.cart) {
          const ct = S.carts.get(S.cart);
          vb.textContent = `Tirando de carreta (${ct?.loadWeight ?? 0}/400 kg) · [R] Abrir carga · [G] Soltar`;
          vb.classList.remove('hidden');
        } else vb.classList.add('hidden');
      }
    }
  } else {
    camera.position.set(p.x, 22, p.z); camera.lookAt(0, 3, 0); me.visible = false;
    audio.update(dt, camera, dayInfo);
  }
  if (M.HD) {
    renderer.autoClear = true;
    renderer.render(scene, camera);
    if (showFP) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(fp.scene, fp.camera);
      renderer.autoClear = true;
    }
  } else {
    retro.render(scene, camera, showFP ? fp.scene : null, showFP ? fp.camera : null);
  }
});
initTouch({ S, canvas, applyConfig, isPanelOpen: () => diabloInv.open || !!wardrobe.open || !document.querySelector('#panel').classList.contains('hidden') });
serverUrlsReady.then(() => connect(defaultServerUrl));
if (location.hash === '#debug') window.__game = { S, send, me, fp, cam, M, ui, fishing, wardrobe, diabloInv, audio, combatFx, weather, npcView, parcelHighlight, renderer, world, sun };
