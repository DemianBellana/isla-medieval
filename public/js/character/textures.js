// Textura de cuero de las empuñaduras (la ropa usa materials.js).
import * as THREE from 'three';

const cache = new Map();

function hash2(x, y, seed = 1) {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function clamp(v, lo = 0, hi = 255) {
  return v < lo ? lo : v > hi ? hi : v;
}

function rgbStr(r, g, b) {
  return `rgb(${clamp(r) | 0},${clamp(g) | 0},${clamp(b) | 0})`;
}

function makeCanvasTex(key, size, draw, opts = {}) {
  const fullKey = `${key}|${size}|${opts.smooth ? 1 : 0}`;
  if (cache.has(fullKey)) return cache.get(fullKey);
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(cv);
  if (opts.smooth) {
    tex.anisotropy = 4;
  } else {
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
  }
  tex.wrapS = opts.wrapS ?? THREE.RepeatWrapping;
  tex.wrapT = opts.wrapT ?? THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(fullKey, tex);
  return tex;
}

function hexToRgb(hex) {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return [c.r * 255, c.g * 255, c.b * 255];
}

// Weathered stitched leather texture (boots, belt, straps) with laces & sole ridge
export function leatherTexture(color = '#4e311d') {
  const rgb = hexToRgb(color);
  return makeCanvasTex('leather_v3_' + color, 64, (ctx, N) => {
    const img = ctx.createImageData(N, N);
    for (let y = 0; y < N; y++) {
      const ny = y / (N - 1);
      for (let x = 0; x < N; x++) {
        const grain = (hash2(x, y, 83) - 0.5) * 10 + (hash2(x >> 2, y >> 2, 89) - 0.5) * 12;
        const scuff = hash2(x >> 2, y >> 1, 97) > 0.90 ? 14 : 0;
        const fold = Math.sin(ny * Math.PI * 6) * 5;
        const stitch = (y === 5 || y === N - 6) && x % 3 === 0 ? 30 : 0;
        // Boot front lacing along center u=0.5 (x=32)
        const isLace = Math.abs(x - 32) <= 3 && y > 10 && y < 44 && y % 6 === 0;
        const isSole = ny > 0.86;
        let r = rgb[0], g = rgb[1], b = rgb[2];
        let d = grain + scuff + fold + stitch;
        if (isLace) { r = 196; g = 172; b = 136; d = 0; }
        else if (isSole) { d -= 28; }
        const i = (y * N + x) * 4;
        img.data[i] = clamp(r + d);
        img.data[i + 1] = clamp(g + d * 0.88);
        img.data[i + 2] = clamp(b + d * 0.74);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, { smooth: false });
}

