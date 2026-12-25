// Indicador celestial de Sol y Luna estilo Dota 2 para Isla Primitiva.
// Ilustraciones SVG originales (sin emojis), sincronizadas con el ciclo horario REAL del servidor.
import { dayPhaseInfo } from '/shared/season.js';

const SEASON_SVGS = {
  primavera: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><defs><linearGradient id="spLeaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#9be066"/><stop offset="100%" stop-color="#437d2b"/></linearGradient></defs><path d="M12 20V11" stroke="#6f9c42" stroke-width="2" stroke-linecap="round"/><path d="M12 13C12 7 17 4 20 4c0 4-2.5 9-8 9z" fill="url(#spLeaf)" stroke="#294d1a" stroke-width="1"/><path d="M12 15C12 10 8 7 4 7c0 4 2.5 8 8 8z" fill="#77bf48" stroke="#294d1a" stroke-width="1"/><circle cx="12" cy="8" r="2.2" fill="#f7d06b" stroke="#8a5a18" stroke-width="0.7"/></svg>`,
  verano: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><circle cx="12" cy="12" r="5" fill="#ffd452" stroke="#b87414" stroke-width="1.2"/><g stroke="#f5b83d" stroke-width="1.6" stroke-linecap="round"><line x1="12" y1="2.5" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="21.5"/><line x1="2.5" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="21.5" y2="12"/><line x1="5.3" y1="5.3" x2="7.1" y2="7.1"/><line x1="16.9" y1="16.9" x2="18.7" y2="18.7"/><line x1="18.7" y1="5.3" x2="16.9" y2="7.1"/><line x1="7.1" y1="16.9" x2="5.3" y2="18.7"/></g></svg>`,
  otono: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><path d="M12 3c4 3 7 6.5 6 11-1 3-3.5 4.5-6 4.5S7 17 6 14C5 9.5 8 6 12 3z" fill="#d97a2b" stroke="#612c0b" stroke-width="1.2"/><path d="M12 6v15M12 11l3-2M12 14l-3-2" stroke="#6e320e" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  invierno: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><g stroke="#bfe3ff" stroke-width="1.6" stroke-linecap="round"><line x1="12" y1="3" x2="12" y2="21"/><line x1="4.2" y1="7.5" x2="19.8" y2="16.5"/><line x1="19.8" y1="7.5" x2="4.2" y2="16.5"/></g><circle cx="12" cy="12" r="2.4" fill="#e8f5ff" stroke="#5b88ad" stroke-width="1"/></svg>`,
};

const WEATHER_SVGS = {
  soleado: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><circle cx="12" cy="12" r="4.6" fill="#ffda63" stroke="#a66812" stroke-width="1.1"/><g stroke="#f4ba40" stroke-width="1.5" stroke-linecap="round"><line x1="12" y1="3" x2="12" y2="5.5"/><line x1="12" y1="18.5" x2="12" y2="21"/><line x1="3" y1="12" x2="5.5" y2="12"/><line x1="18.5" y1="12" x2="21" y2="12"/><line x1="5.6" y1="5.6" x2="7.4" y2="7.4"/><line x1="16.6" y1="16.6" x2="18.4" y2="18.4"/><line x1="18.4" y1="5.6" x2="16.6" y2="7.4"/><line x1="7.4" y1="16.6" x2="5.6" y2="18.4"/></g></svg>`,
  nublado: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><path d="M6.5 17h11a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.2 8.8 3.6 3.6 0 0 0 6.5 17z" fill="#b4bec8" stroke="#4d5762" stroke-width="1.2"/></svg>`,
  lluvia: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><path d="M6 13.5h11.5a3 3 0 0 0 .3-6A4.5 4.5 0 0 0 8.9 6.5 3.2 3.2 0 0 0 6 13.5z" fill="#8998a8" stroke="#3c4856" stroke-width="1.1"/><g stroke="#78c0ff" stroke-width="1.5" stroke-linecap="round"><line x1="8" y1="16" x2="6.8" y2="19.5"/><line x1="12.2" y1="16" x2="11" y2="19.5"/><line x1="16.4" y1="16" x2="15.2" y2="19.5"/></g></svg>`,
  tormenta: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><path d="M5.8 13h12a3 3 0 0 0 .3-5.8A4.4 4.4 0 0 0 9 6.2 3.1 3.1 0 0 0 5.8 13z" fill="#5e6875" stroke="#28303a" stroke-width="1.1"/><polygon points="12.8,12.5 9.2,17.3 12,17.3 10.6,21.5 15.6,15.8 12.6,15.8" fill="#ffd84d" stroke="#855a08" stroke-width="0.6"/></svg>`,
  niebla: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><g stroke="#c6d0d9" stroke-width="2" stroke-linecap="round"><line x1="4" y1="8" x2="18" y2="8"/><line x1="6" y1="12.5" x2="20" y2="12.5"/><line x1="4" y1="17" x2="16" y2="17"/></g></svg>`,
  nevada: `<svg viewBox="0 0 24 24" class="cel-mini-ico"><path d="M6 13.2h11.5a3 3 0 0 0 .3-5.9A4.4 4.4 0 0 0 8.9 6.3 3.1 3.1 0 0 0 6 13.2z" fill="#aebcc9" stroke="#4c5b69" stroke-width="1.1"/><g fill="#e8f6ff"><circle cx="8" cy="17.5" r="1.4"/><circle cx="12.2" cy="19" r="1.4"/><circle cx="16.2" cy="17" r="1.4"/></g></svg>`,
};

function buildSunRays() {
  let out = '';
  for (let i = 0; i < 12; i++) {
    const a = (i * 30) * Math.PI / 180;
    const isLong = i % 2 === 0;
    const r0 = 12.2;
    const r1 = isLong ? 20.5 : 16.8;
    const halfW = isLong ? 0.14 : 0.11;
    const x1 = (Math.cos(a - halfW) * r0).toFixed(2), y1 = (Math.sin(a - halfW) * r0).toFixed(2);
    const x2 = (Math.cos(a) * r1).toFixed(2),         y2 = (Math.sin(a) * r1).toFixed(2);
    const x3 = (Math.cos(a + halfW) * r0).toFixed(2), y3 = (Math.sin(a + halfW) * r0).toFixed(2);
    out += `<polygon points="${x1},${y1} ${x2},${y2} ${x3},${y3}" fill="url(#celRayGrad)" opacity="${isLong ? '0.96' : '0.78'}"/>`;
  }
  return out;
}

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
function lerpRgb(c1, c2, t) {
  const k = clamp01(t);
  return `rgb(${Math.round(lerp(c1[0], c2[0], k))},${Math.round(lerp(c1[1], c2[1], k))},${Math.round(lerp(c1[2], c2[2], k))})`;
}

// Paletas de cielo del medallón sincronizadas con la fase horaria real del juego
function skyColorsFor(hour) {
  // 0: medianoche, 6: amanecer, 12: mediodía, 18.5: atardecer, 24: medianoche
  const stops = [
    { h: 0.0,  top: [8, 14, 34],    bot: [18, 32, 66],   glow: 'rgba(130, 175, 240, 0.36)', dot: '#9ec4f8' },
    { h: 4.8,  top: [14, 20, 48],   bot: [40, 42, 78],   glow: 'rgba(148, 162, 224, 0.32)', dot: '#a8b7eb' },
    { h: 6.2,  top: [54, 62, 114],  bot: [224, 134, 82], glow: 'rgba(244, 158, 86, 0.48)',  dot: '#f5a962' },
    { h: 8.5,  top: [44, 108, 178], bot: [146, 198, 228],glow: 'rgba(248, 206, 98, 0.45)',  dot: '#f6d164' },
    { h: 12.0, top: [30, 96, 174],  bot: [122, 188, 232],glow: 'rgba(255, 212, 92, 0.52)',  dot: '#ffe072' },
    { h: 16.5, top: [46, 98, 162],  bot: [186, 184, 166],glow: 'rgba(244, 188, 84, 0.44)',  dot: '#f2c15a' },
    { h: 18.6, top: [56, 40, 88],   bot: [216, 102, 54], glow: 'rgba(232, 118, 62, 0.50)',  dot: '#eb8344' },
    { h: 20.4, top: [14, 20, 48],   bot: [34, 42, 76],   glow: 'rgba(128, 166, 232, 0.36)', dot: '#9cbcf0' },
    { h: 24.0, top: [8, 14, 34],    bot: [18, 32, 66],   glow: 'rgba(130, 175, 240, 0.36)', dot: '#9ec4f8' },
  ];
  let a = stops[0], b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (hour >= stops[i].h && hour <= stops[i + 1].h) { a = stops[i]; b = stops[i + 1]; break; }
  }
  const t = b.h > a.h ? (hour - a.h) / (b.h - a.h) : 0;
  return { top: lerpRgb(a.top, b.top, t), bot: lerpRgb(a.bot, b.bot, t), glow: t < 0.5 ? a.glow : b.glow, dot: t < 0.5 ? a.dot : b.dot };
}

function phaseTitle(hour, rawLabel) {
  if (hour >= 0 && hour < 5.2) return hour < 3.5 ? 'Noche' : 'Madrugada';
  if (rawLabel === 'amanecer') return 'Amanecer';
  if (rawLabel === 'mañana') return 'Mañana';
  if (rawLabel === 'mediodía') return 'Mediodía';
  if (rawLabel === 'tarde') return 'Tarde';
  if (rawLabel === 'atardecer') return 'Atardecer';
  return 'Noche';
}

export function createCelestialClock() {
  const hud = document.querySelector('#hud');
  if (!hud) return { update() {} };

  const old = document.querySelector('#celestial-hud');
  if (old) old.remove();

  const root = document.createElement('div');
  root.id = 'celestial-hud';
  root.innerHTML = `
    <div class="cel-bar">
      <div class="cel-wing cel-wing-left">
        <div class="cel-wing-text">
          <span class="cel-wing-main" id="cel-season">Primavera</span>
          <span class="cel-wing-sub" id="cel-day">Día 1/14</span>
        </div>
        <span id="cel-season-ico">${SEASON_SVGS.primavera}</span>
      </div>

      <div class="cel-orb-wrap" id="cel-orb-wrap">
        <div class="cel-orb-inner">
          <svg viewBox="0 0 100 100" class="cel-svg" aria-label="Indicador solar y lunar">
            <defs>
              <linearGradient id="celSkyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop id="cel-sky-top" offset="0%" stop-color="#1e60ae"/>
                <stop id="cel-sky-bot" offset="100%" stop-color="#7abce8"/>
              </linearGradient>
              <radialGradient id="celSunAura" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#fff4b8" stop-opacity="0.95"/>
                <stop offset="48%" stop-color="#f7b93c" stop-opacity="0.52"/>
                <stop offset="100%" stop-color="#f5981d" stop-opacity="0"/>
              </radialGradient>
              <radialGradient id="celSunDisc" cx="38%" cy="35%" r="65%">
                <stop id="cel-sun-c0" offset="0%" stop-color="#fffce0"/>
                <stop id="cel-sun-c1" offset="52%" stop-color="#ffd554"/>
                <stop id="cel-sun-c2" offset="100%" stop-color="#d47d12"/>
              </radialGradient>
              <linearGradient id="celRayGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#fff0a6"/>
                <stop offset="100%" stop-color="#e3921e"/>
              </linearGradient>
              <radialGradient id="celMoonAura" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#d9ecff" stop-opacity="0.65"/>
                <stop offset="55%" stop-color="#7faee8" stop-opacity="0.24"/>
                <stop offset="100%" stop-color="#4e78b8" stop-opacity="0"/>
              </radialGradient>
              <radialGradient id="celMoonDisc" cx="34%" cy="32%" r="68%">
                <stop offset="0%" stop-color="#f6fbff"/>
                <stop offset="55%" stop-color="#c6d9ee"/>
                <stop offset="100%" stop-color="#6d86a8"/>
              </radialGradient>
              <linearGradient id="celHorizon" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#2a2219"/>
                <stop offset="100%" stop-color="#0f0c08"/>
              </linearGradient>
              <clipPath id="celDomeClip"><circle cx="50" cy="50" r="48"/></clipPath>
            </defs>

            <g clip-path="url(#celDomeClip)">
              <!-- Cielo dinámico -->
              <rect x="0" y="0" width="100" height="100" fill="url(#celSkyGrad)"/>

              <!-- Estrellas nocturnas sutiles -->
              <g id="cel-stars" opacity="0">
                <circle cx="22" cy="24" r="1.15" fill="#e6f2ff"/>
                <circle cx="36" cy="16" r="0.9" fill="#cfe4ff"/>
                <circle cx="67" cy="20" r="1.25" fill="#ffffff"/>
                <circle cx="79" cy="34" r="0.95" fill="#d3e6ff"/>
                <circle cx="17" cy="44" r="0.85" fill="#c7ddfa"/>
                <circle cx="54" cy="28" r="0.8" fill="#e0eeff"/>
                <circle cx="73" cy="52" r="0.9" fill="#bfd8fa"/>
                <circle cx="30" cy="50" r="0.75" fill="#d9ebff"/>
              </g>

              <!-- Arco guía orbital sutil -->
              <path d="M 10 74 A 40 40 0 0 1 90 74" fill="none" stroke="rgba(255,232,175,0.16)" stroke-width="1" stroke-dasharray="2.5 3"/>

              <!-- Sol ilustrado (disco dorado con relieve + 12 rayos solares + resplandor) -->
              <g id="cel-sun" transform="translate(50,36)">
                <circle cx="0" cy="0" r="28" fill="url(#celSunAura)"/>
                <g id="cel-sun-rays">${buildSunRays()}</g>
                <circle cx="0" cy="0" r="12.2" fill="url(#celSunDisc)" stroke="#9e5a08" stroke-width="1.1"/>
                <circle cx="-3.2" cy="-3.4" r="4.2" fill="rgba(255,255,240,0.45)"/>
                <circle cx="0" cy="0" r="10.4" fill="none" stroke="rgba(255,244,195,0.45)" stroke-width="0.7"/>
              </g>

              <!-- Luna ilustrada (creciente plateado-azulado con sombra lunar y cráteres) -->
              <g id="cel-moon" transform="translate(50,115)" opacity="0">
                <circle cx="0" cy="0" r="24" fill="url(#celMoonAura)"/>
                <!-- Parte oscura del disco lunar (luz cenicienta) -->
                <circle cx="0" cy="0" r="12.5" fill="#1e2d48" stroke="#536d94" stroke-width="0.9"/>
                <!-- Creciente iluminado con relieve -->
                <path d="M 2.2 -12.3 A 12.5 12.5 0 1 0 2.2 12.3 A 9.6 11.4 0 1 1 2.2 -12.3 Z" fill="url(#celMoonDisc)" stroke="#eef7ff" stroke-width="0.6"/>
                <!-- Cráteres y mares lunares detallados -->
                <circle cx="-5.5" cy="-3.2" r="2.2" fill="rgba(92,118,154,0.42)"/>
                <circle cx="-7.2" cy="3.8" r="1.6" fill="rgba(85,110,145,0.38)"/>
                <circle cx="-2.4" cy="6.6" r="1.2" fill="rgba(96,122,158,0.35)"/>
                <circle cx="-3.2" cy="-7.6" r="1.1" fill="rgba(96,122,158,0.32)"/>
                <circle cx="5.2" cy="-1.5" r="2.1" fill="rgba(120,150,192,0.14)"/>
                <circle cx="3.8" cy="4.4" r="1.4" fill="rgba(120,150,192,0.12)"/>
              </g>

              <!-- Horizonte medieval inferior que oculta suavemente la salida y puesta de los astros -->
              <path d="M 0 74 Q 25 69 50 72 Q 75 75 100 71 L 100 100 L 0 100 Z" fill="url(#celHorizon)"/>
              <path d="M 0 74 Q 25 69 50 72 Q 75 75 100 71" fill="none" stroke="#9e7f4a" stroke-width="1.4"/>
              <circle cx="50" cy="86" r="2.1" fill="#c8a258" stroke="#3a2a12" stroke-width="0.8"/>
            </g>
          </svg>
        </div>
      </div>

      <div class="cel-wing cel-wing-right">
        <span id="cel-weather-ico">${WEATHER_SVGS.soleado}</span>
        <div class="cel-wing-text">
          <span class="cel-wing-main" id="cel-weather">Soleado</span>
          <span class="cel-wing-sub" id="cel-temp">20°C</span>
        </div>
      </div>
    </div>

    <div class="cel-time-pill">
      <span class="cel-clock" id="cel-clock">12:00</span>
      <span class="cel-phase-dot" id="cel-dot"></span>
      <span class="cel-phase" id="cel-phase">Mediodía</span>
    </div>
  `;
  hud.append(root);

  const elSeason = root.querySelector('#cel-season');
  const elDay = root.querySelector('#cel-day');
  const elSeasonIco = root.querySelector('#cel-season-ico');
  const elWeather = root.querySelector('#cel-weather');
  const elTemp = root.querySelector('#cel-temp');
  const elWeatherIco = root.querySelector('#cel-weather-ico');
  const elClock = root.querySelector('#cel-clock');
  const elPhase = root.querySelector('#cel-phase');
  const elOrbWrap = root.querySelector('#cel-orb-wrap');
  const elDot = root.querySelector('#cel-dot');
  const elSkyTop = root.querySelector('#cel-sky-top');
  const elSkyBot = root.querySelector('#cel-sky-bot');
  const elStars = root.querySelector('#cel-stars');
  const elSun = root.querySelector('#cel-sun');
  const elSunRays = root.querySelector('#cel-sun-rays');
  const elSunC1 = root.querySelector('#cel-sun-c1');
  const elSunC2 = root.querySelector('#cel-sun-c2');
  const elMoon = root.querySelector('#cel-moon');

  let lastSeasonKey = '', lastWeatherKey = '', lastMinuteKey = '', lastSvgUpdate = -1;

  return {
    update(time, day, cl, realSeconds = 0) {
      if (realSeconds - lastSvgUpdate < 0.25 && lastSvgUpdate >= 0) return;
      lastSvgUpdate = realSeconds;
      const d = dayPhaseInfo(time, day);
      const hr = d.hourFloat; // 0..24 (12 = mediodía exacto, 0/24 = medianoche exacta)
      const hh = String(d.hour).padStart(2, '0');
      const mm = String(d.minute).padStart(2, '0');
      const pTitle = phaseTitle(hr, d.label);

      // Posición orbital suave del Sol (sale a las 06:00 por la izquierda, cenit a las 12:00, se pone a las 18:00 por la derecha)
      const sunAngle = ((hr - 12) / 12) * Math.PI; // 0 = cenit, -π/2 = 06:00, +π/2 = 18:00, ±π = medianoche
      const sunX = 50 + Math.sin(sunAngle) * 34;
      const sunY = 72 - Math.cos(sunAngle) * 37;
      const sunOp = clamp01((Math.cos(sunAngle) + 0.28) / 0.45);
      // Tonalidad cálida/ámbar del sol cerca del amanecer y atardecer
      const lowSun = clamp01(1 - Math.max(0, Math.cos(sunAngle)) * 1.9);
      elSunC1.setAttribute('stop-color', lerpRgb([255, 213, 84], [255, 146, 62], lowSun));
      elSunC2.setAttribute('stop-color', lerpRgb([212, 125, 18], [186, 68, 22], lowSun));
      elSun.setAttribute('transform', `translate(${sunX.toFixed(1)},${sunY.toFixed(1)})`);
      elSun.setAttribute('opacity', sunOp.toFixed(3));
      elSunRays.setAttribute('transform', `rotate(${((realSeconds * 7) % 360).toFixed(1)})`);

      // Posición orbital suave de la Luna (complementaria: sale ~18:00, cenit 00:00, se pone ~06:00)
      const moonAngle = sunAngle - Math.PI;
      const moonX = 50 + Math.sin(moonAngle) * 34;
      const moonY = 72 - Math.cos(moonAngle) * 37;
      const moonOp = clamp01((Math.cos(moonAngle) + 0.28) / 0.45);
      elMoon.setAttribute('transform', `translate(${moonX.toFixed(1)},${moonY.toFixed(1)})`);
      elMoon.setAttribute('opacity', moonOp.toFixed(3));

      // Cielo dinámico + estrellas nocturnas
      const sky = skyColorsFor(hr);
      elSkyTop.setAttribute('stop-color', sky.top);
      elSkyBot.setAttribute('stop-color', sky.bot);
      elOrbWrap.style.setProperty('--cel-glow', sky.glow);
      elDot.style.setProperty('--cel-dot', sky.dot);

      const nightAmt = clamp01((-d.sunAlt - 0.05) / 0.45);
      elStars.setAttribute('opacity', (nightAmt * 0.92).toFixed(2));

      // Actualizar texto solo cuando cambia el minuto o el clima/estación (cero sobrecarga DOM)
      const mKey = `${hh}:${mm}|${pTitle}`;
      if (mKey !== lastMinuteKey) {
        lastMinuteKey = mKey;
        elClock.textContent = `${hh}:${mm}`;
        elPhase.textContent = pTitle;
      }

      if (cl) {
        const sInfo = cl.seasonInfo;
        const sId = sInfo?.season?.id ?? 'primavera';
        const sKey = `${sId}|${sInfo?.dayOfSeason}`;
        if (sKey !== lastSeasonKey) {
          lastSeasonKey = sKey;
          elSeason.textContent = sInfo?.season?.name ?? 'Primavera';
          elDay.textContent = `Día ${sInfo?.dayOfSeason ?? 1}/${sInfo?.daysTotal ?? 14}`;
          elSeasonIco.innerHTML = SEASON_SVGS[sId] ?? SEASON_SVGS.primavera;
        }
        const w = cl.weather;
        const wId = w?.id ?? 'soleado';
        const nightDrop = Math.max(0, -Math.cos(d.phase)) * 14;
        const tempRounded = Math.round(24 - nightDrop + (cl.temp ?? 0));
        const wKey = `${wId}|${tempRounded}`;
        if (wKey !== lastWeatherKey) {
          lastWeatherKey = wKey;
          elWeather.textContent = w?.name ?? 'Soleado';
          elTemp.textContent = `${tempRounded}°C`;
          elWeatherIco.innerHTML = WEATHER_SVGS[wId] ?? WEATHER_SVGS.soleado;
        }
      }
    },
  };
}
