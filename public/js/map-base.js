// Dibujo del terreno del mapa (se calcula una sola vez): relieve sombreado y línea de costa.
import { WORLD_HALF, height, biome } from '/shared/world.js';

const COLORS = { llanura: [164, 160, 92], pradera: [126, 150, 76], bosque: [72, 104, 58], montana: [138, 122, 102], nieve: [232, 232, 226], pantano: [96, 100, 72], playa: [212, 190, 138], agua: [86, 134, 160], cueva: [80, 70, 60] };

export function buildMapBase(N = 768) {
  const step = WORLD_HALF * 2 / N, H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = height(x * step - WORLD_HALF, y * step - WORLD_HALF);
  const cv = Object.assign(document.createElement('canvas'), { width: N, height: N }), g = cv.getContext('2d');
  const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, h = H[i];
    const west = H[x ? i - 1 : i], north = H[y ? i - N : i];
    let rgb, light = 1;
    if (h < 0) {
      const deep = Math.min(1, -h / 6);
      rgb = [92 - 60 * deep, 142 - 74 * deep, 166 - 62 * deep];
    } else {
      rgb = COLORS[biome(x * step - WORLD_HALF, y * step - WORLD_HALF)] ?? COLORS.llanura;
      light = Math.max(.68, Math.min(1.32, 1 + (h - west + h - north) * .11));   // luz desde el noroeste
      if (west < 0 || north < 0 || H[x < N - 1 ? i + 1 : i] < 0 || H[y < N - 1 ? i + N : i] < 0) light = .5;   // costa
    }
    img.data.set([rgb[0] * light, rgb[1] * light, rgb[2] * light, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  return cv;
}
