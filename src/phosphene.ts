/**
 * Core of the simulation: electrode grid, image features, and phosphene rendering.
 * Everything here is plain math on typed arrays, independent of the UI.
 */

export type Layout = "hex" | "square";
export type Shape = "rect" | "circle";
export type Mode = "intensity" | "edges";
export type Tint = "white" | "amber";

/** Electrode positions in output pixels, plus fixed per-electrode random values. */
export type Grid = {
  n: number;
  w: number;
  h: number;
  spacing: number;
  x: Float32Array;
  y: Float32Array;
  /** three uniform [0,1) values per electrode: dropout, size, displacement */
  r: Float32Array;
};

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lays out exactly n electrodes over a w×h view.
 * The spacing is estimated from the area, then shrunk until at least n cells fit;
 * the cells farthest from the centre are dropped so the count is exact.
 */
export function buildGrid(w: number, h: number, n: number, layout: Layout, shape: Shape, seed = 7): Grid {
  const row = layout === "hex" ? Math.sqrt(3) / 2 : 1;
  const cx = w / 2;
  const cy = h / 2;
  const R = (Math.min(w, h) / 2) * 0.98;
  const [bx, by, bw, bh] = shape === "circle" ? [cx - R, cy - R, 2 * R, 2 * R] : [0, 0, w, h];
  const area = shape === "circle" ? Math.PI * R * R : w * h;

  let s = Math.sqrt(area / (n * row));
  let cells: { x: number; y: number; d: number }[] = [];
  for (let attempt = 0; attempt < 60; attempt++) {
    cells = [];
    const rows = Math.max(1, Math.floor(bh / (s * row)) + 1);
    const cols = Math.max(1, Math.floor(bw / s) + 1);
    const y0 = by + (bh - (rows - 1) * s * row) / 2;
    for (let r = 0; r < rows; r++) {
      const shift = layout === "hex" && r % 2 ? s / 2 : 0;
      const x0 = bx + (bw - (cols - 1) * s - (layout === "hex" ? s / 2 : 0)) / 2 + shift;
      for (let c = 0; c < cols; c++) {
        const x = x0 + c * s;
        const y = y0 + r * s * row;
        if (x < bx - 0.01 || x > bx + bw + 0.01) continue;
        const dx = x - cx;
        const dy = y - cy;
        // circle: radial distance; rect: normalised Chebyshev distance keeps the corners square
        const d = shape === "circle" ? Math.hypot(dx, dy) / R : Math.max(Math.abs(dx) / (bw / 2), Math.abs(dy) / (bh / 2));
        if (shape === "circle" && d > 1.001) continue;
        cells.push({ x, y, d });
      }
    }
    if (cells.length >= n) break;
    s *= 0.97;
  }
  cells.sort((a, b) => a.d - b.d);
  cells.length = Math.min(cells.length, n);

  const rand = mulberry32(seed);
  const g: Grid = {
    n: cells.length,
    w,
    h,
    spacing: s,
    x: new Float32Array(cells.length),
    y: new Float32Array(cells.length),
    r: new Float32Array(cells.length * 3),
  };
  cells.forEach((p, i) => {
    g.x[i] = p.x;
    g.y[i] = p.y;
  });
  for (let i = 0; i < g.r.length; i++) g.r[i] = rand();
  return g;
}

/** RGBA pixels → luminance in [0,1]. */
export function luminance(rgba: Uint8ClampedArray, out: Float32Array) {
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = (0.2126 * rgba[j] + 0.7152 * rgba[j + 1] + 0.0722 * rgba[j + 2]) / 255;
  }
}

/** Stretches values to [0,1] in place (auto contrast). Flat images stay dark instead of amplifying noise. */
export function normalize(a: Float32Array, minRange = 0.15) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < a.length; i++) {
    if (a[i] < lo) lo = a[i];
    if (a[i] > hi) hi = a[i];
  }
  const range = Math.max(hi - lo, minRange);
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / range;
}

/** Sobel gradient magnitude, normalised to [0,1]. */
export function sobel(lum: Float32Array, w: number, h: number, out: Float32Array) {
  out.fill(0);
  let max = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const tl = lum[i - w - 1], t = lum[i - w], tr = lum[i - w + 1];
      const l = lum[i - 1], r = lum[i + 1];
      const bl = lum[i + w - 1], b = lum[i + w], br = lum[i + w + 1];
      const gx = tr + 2 * r + br - tl - 2 * l - bl;
      const gy = bl + 2 * b + br - tl - 2 * t - tr;
      const m = Math.hypot(gx, gy);
      out[i] = m;
      if (m > max) max = m;
    }
  }
  // floor on the divisor so a plain wall does not turn into a field of noise
  const k = 1 / Math.max(max, 0.6);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i] * k);
}

/** Summed-area table so each electrode can average its patch in O(1). */
export function integral(a: Float32Array, w: number, h: number, out: Float64Array) {
  const W = w + 1;
  for (let x = 0; x <= w; x++) out[x] = 0;
  for (let y = 1; y <= h; y++) {
    let row = 0;
    out[y * W] = 0;
    for (let x = 1; x <= w; x++) {
      row += a[(y - 1) * w + (x - 1)];
      out[y * W + x] = out[(y - 1) * W + x] + row;
    }
  }
}

export function boxMean(I: Float64Array, w: number, h: number, cx: number, cy: number, r: number) {
  const W = w + 1;
  const x0 = Math.max(0, Math.floor(cx - r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const x1 = Math.min(w, Math.ceil(cx + r));
  const y1 = Math.min(h, Math.ceil(cy + r));
  const area = (x1 - x0) * (y1 - y0);
  if (area <= 0) return 0;
  return (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / area;
}

export function quantize(v: number, levels: number) {
  if (levels < 2) return v;
  return Math.round(Math.min(1, Math.max(0, v)) * (levels - 1)) / (levels - 1);
}

const TINTS: Record<Tint, string> = { white: "255,255,255", amber: "255,206,120" };

/** One pre-rendered phosphene; drawing a scaled image is much faster than a gradient per dot. */
export function makeSprite(blur: number, tint: Tint) {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const rgb = TINTS[tint];
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  const core = Math.max(0, Math.min(0.95, 1 - blur)) * 0.9;
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(core, `rgba(${rgb},1)`);
  grad.addColorStop(Math.min(1, core + 0.02 + blur * 0.5), `rgba(${rgb},${0.35 * blur})`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}
