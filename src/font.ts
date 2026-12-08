import { Canvas, clamp, sdOrientedBox, sdPolygon, sdSegment, type Rgba } from './canvas.ts';

type Prim =
  | { k: 'box'; x0: number; y0: number; x1: number; y1: number }
  | { k: 'stem'; x: number; y0: number; y1: number; w?: number }
  | { k: 'bar'; x0: number; x1: number; y: number; h?: number }
  | { k: 'diag'; ax: number; ay: number; bx: number; by: number; w?: number; cTop?: number; cBot?: number }
  | { k: 'arc'; cx: number; cy: number; rx: number; ry: number; a0: number; a1: number; w?: number; butt?: boolean }
  | { k: 'seg'; ax: number; ay: number; bx: number; by: number; w?: number }
  | { k: 'dot'; cx: number; cy: number; r: number }
  | { k: 'poly'; pts: readonly (readonly [number, number])[] };

interface GlyphDef {
  adv: number;
  prims: (t: number) => Prim[];
}

const DEG = Math.PI / 180;

function sdBox(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const cx = (x0 + x1) * 0.5;
  const cy = (y0 + y1) * 0.5;
  const hw = Math.abs(x1 - x0) * 0.5;
  const hh = Math.abs(y1 - y0) * 0.5;
  const qx = Math.abs(px - cx) - hw;
  const qy = Math.abs(py - cy) - hh;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
}

/**
 * Exact-enough analytical distance to an elliptical arc centerline, minus half stroke width.
 * Angles are in degrees with standard screen coords: 0 = right (+x), 90 = down (+y),
 * -90/270 = up (-y), 180 = left (-x). Arc runs clockwise from a0 to a1 (a1 > a0).
 */
function sdEllipticalArc(
  px: number,
  py: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0Deg: number,
  a1Deg: number,
  strokeW: number,
  butt = false,
): number {
  const half = strokeW * 0.5;
  const a0 = a0Deg * DEG;
  const a1 = a1Deg * DEG;
  const span = a1 - a0;
  const full = span >= Math.PI * 1.999;

  // Approximate closest parameter on ellipse using 2-step Newton refinement from atan2
  const dx = px - cx;
  const dy = py - cy;
  let theta = Math.atan2(dy / Math.max(ry, 1e-5), dx / Math.max(rx, 1e-5));

  // Unwrap theta into [a0, a0 + 2pi)
  if (!full) {
    while (theta < a0) theta += Math.PI * 2;
    while (theta > a0 + Math.PI * 2) theta -= Math.PI * 2;
    const mid = a0 + span * 0.5;
    if (theta > a1) {
      // Pick nearer endpoint in angle space
      const dToEnd = theta - a1;
      const dToStart = a0 + Math.PI * 2 - theta;
      theta = dToEnd < dToStart ? a1 : a0;
    } else if (theta < a0) {
      theta = Math.abs(theta - mid) < Math.PI ? a0 : a1;
    }
  }

  for (let it = 0; it < 2; it++) {
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const ex = rx * ct;
    const ey = ry * st;
    const tx = -rx * st;
    const ty = ry * ct;
    const fx = ex - dx;
    const fy = ey - dy;
    const num = fx * tx + fy * ty;
    const den = tx * tx + ty * ty + fx * (-ex) + fy * (-ey);
    if (Math.abs(den) > 1e-6) {
      theta -= clamp(num / den, -0.35, 0.35);
      if (!full) {
        theta = clamp(theta, a0, a1);
      }
    }
  }

  const qx = cx + rx * Math.cos(theta);
  const qy = cy + ry * Math.sin(theta);
  let dist = Math.hypot(px - qx, py - qy) - half;

  // Flat-cut terminals for open arcs when requested
  if (!full && butt) {
    // Check tangent clipping at endpoints a0 and a1
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const t0x = -rx * s0;
    const t0y = ry * c0;
    const t0l = Math.hypot(t0x, t0y) || 1;
    const n0x = t0x / t0l;
    const n0y = t0y / t0l;
    const p0x = cx + rx * c0;
    const p0y = cy + ry * s0;
    const side0 = -((px - p0x) * n0x + (py - p0y) * n0y);
    if (side0 > 0 && Math.hypot(px - p0x, py - p0y) < strokeW * 1.15) {
      dist = Math.max(dist, side0);
    }

    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const t1x = -rx * s1;
    const t1y = ry * c1;
    const t1l = Math.hypot(t1x, t1y) || 1;
    const n1x = t1x / t1l;
    const n1y = t1y / t1l;
    const p1x = cx + rx * c1;
    const p1y = cy + ry * s1;
    const side1 = (px - p1x) * n1x + (py - p1y) * n1y;
    if (side1 > 0 && Math.hypot(px - p1x, py - p1y) < strokeW * 1.15) {
      dist = Math.max(dist, side1);
    }
  }

  return dist;
}

function evalPrim(px: number, py: number, p: Prim, baseT: number): number {
  switch (p.k) {
    case 'box':
      return sdBox(px, py, p.x0, p.y0, p.x1, p.y1);
    case 'stem': {
      const half = ((p.w ?? 1) * baseT) * 0.5;
      return sdBox(px, py, p.x - half, p.y0, p.x + half, p.y1);
    }
    case 'bar': {
      const half = ((p.h ?? 0.94) * baseT) * 0.5;
      return sdBox(px, py, p.x0, p.y - half, p.x1, p.y + half);
    }
    case 'diag': {
      const w = (p.w ?? 1) * baseT;
      let d = sdOrientedBox(px, py, p.ax, p.ay, p.bx, p.by, w);
      if (p.cTop !== undefined) d = Math.max(d, p.cTop - py);
      if (p.cBot !== undefined) d = Math.max(d, py - p.cBot);
      return d;
    }
    case 'arc':
      return sdEllipticalArc(px, py, p.cx, p.cy, p.rx, p.ry, p.a0, p.a1, (p.w ?? 0.98) * baseT, p.butt ?? false);
    case 'seg':
      return sdSegment(px, py, p.ax, p.ay, p.bx, p.by) - ((p.w ?? 1) * baseT) * 0.5;
    case 'dot':
      return Math.hypot(px - p.cx, py - p.cy) - p.r;
    case 'poly':
      return sdPolygon(px, py, p.pts);
  }
}

const XH = 0.28; // Lowercase x-height top (baseline = 1.0, height = 0.72)

const GLYPHS: Record<string, GlyphDef> = {
  ' ': { adv: 0.30, prims: () => [] },

  // --- UPPERCASE A-Z ---
  A: {
    adv: 0.72,
    prims: (t) => [
      { k: 'diag', ax: 0.36, ay: -0.04, bx: 0.08, by: 1.04, w: 0.98, cTop: 0, cBot: 1 },
      { k: 'diag', ax: 0.36, ay: -0.04, bx: 0.64, by: 1.04, w: 0.98, cTop: 0, cBot: 1 },
      { k: 'bar', x0: 0.17, x1: 0.55, y: 0.68, h: 0.90 },
      { k: 'box', x0: 0.36 - t * 0.52, y0: 0, x1: 0.36 + t * 0.52, y1: t * 0.85 },
    ],
  },
  B: {
    adv: 0.68,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.39, y: t * 0.47 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.41, y: 0.48, h: 0.90 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.41, y: 1 - t * 0.47 },
      { k: 'arc', cx: 0.39, cy: 0.24 + t * 0.235, rx: 0.21, ry: 0.24 - t * 0.235, a0: -90, a1: 90, w: 0.96 },
      { k: 'arc', cx: 0.41, cy: 0.74 - t * 0.235, rx: 0.22, ry: 0.26 - t * 0.235, a0: -90, a1: 90, w: 0.98 },
    ],
  },
  C: {
    adv: 0.72,
    prims: (t) => [
      { k: 'arc', cx: 0.39, cy: 0.50, rx: 0.30 - t * 0.12, ry: 0.515 - t * 0.48, a0: 42, a1: 318, w: 0.98, butt: true },
    ],
  },
  D: {
    adv: 0.72,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.34, y: t * 0.47 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.34, y: 1 - t * 0.47 },
      { k: 'arc', cx: 0.34, cy: 0.50, rx: 0.31 - t * 0.18, ry: 0.50 - t * 0.47, a0: -90, a1: 90, w: 0.98 },
    ],
  },
  E: {
    adv: 0.60,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.54, y: t * 0.47 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.49, y: 0.49, h: 0.90 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.55, y: 1 - t * 0.47 },
    ],
  },
  F: {
    adv: 0.56,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.52, y: t * 0.47 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.47, y: 0.50, h: 0.90 },
    ],
  },
  G: {
    adv: 0.76,
    prims: (t) => [
      { k: 'arc', cx: 0.39, cy: 0.50, rx: 0.31 - t * 0.12, ry: 0.515 - t * 0.48, a0: 14, a1: 322, w: 0.98, butt: true },
      { k: 'bar', x0: 0.41, x1: 0.695, y: 0.54, h: 0.92 },
      { k: 'stem', x: 0.695 - t * 0.48, y0: 0.54 - t * 0.46, y1: 1.0, w: 0.96 },
    ],
  },
  H: {
    adv: 0.72,
    prims: () => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'stem', x: 0.59, y0: 0, y1: 1 },
      { k: 'bar', x0: 0.13, x1: 0.59, y: 0.49, h: 0.92 },
    ],
  },
  I: {
    adv: 0.28,
    prims: () => [{ k: 'stem', x: 0.14, y0: 0, y1: 1 }],
  },
  J: {
    adv: 0.52,
    prims: (t) => [
      { k: 'stem', x: 0.39, y0: 0, y1: 0.73 },
      { k: 'arc', cx: 0.23, cy: 0.73, rx: 0.16, ry: 0.28 - t * 0.48, a0: 0, a1: 162, w: 0.98, butt: true },
    ],
  },
  K: {
    adv: 0.68,
    prims: () => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'diag', ax: 0.18, ay: 0.56, bx: 0.60, by: -0.02, w: 0.98, cTop: 0, cBot: 1 },
      { k: 'diag', ax: 0.29, ay: 0.43, bx: 0.63, by: 1.02, w: 1.0, cTop: 0, cBot: 1 },
    ],
  },
  L: {
    adv: 0.56,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.52, y: 1 - t * 0.47 },
    ],
  },
  M: {
    adv: 0.86,
    prims: () => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'stem', x: 0.73, y0: 0, y1: 1 },
      { k: 'diag', ax: 0.14, ay: 0.0, bx: 0.43, by: 0.86, w: 0.94, cTop: 0, cBot: 0.90 },
      { k: 'diag', ax: 0.72, ay: 0.0, bx: 0.43, by: 0.86, w: 0.94, cTop: 0, cBot: 0.90 },
    ],
  },
  N: {
    adv: 0.74,
    prims: () => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'stem', x: 0.61, y0: 0, y1: 1 },
      { k: 'diag', ax: 0.14, ay: -0.01, bx: 0.60, by: 1.01, w: 0.98, cTop: 0, cBot: 1 },
    ],
  },
  O: {
    adv: 0.78,
    prims: (t) => [
      { k: 'arc', cx: 0.39, cy: 0.50, rx: 0.32 - t * 0.14, ry: 0.515 - t * 0.48, a0: 0, a1: 360, w: 0.98 },
    ],
  },
  P: {
    adv: 0.66,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.38, y: t * 0.47 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.38, y: 0.55 - t * 0.47, h: 0.92 },
      { k: 'arc', cx: 0.38, cy: 0.275, rx: 0.22, ry: 0.275 - t * 0.47, a0: -90, a1: 90, w: 0.98 },
    ],
  },
  Q: {
    adv: 0.78,
    prims: (t) => [
      { k: 'arc', cx: 0.39, cy: 0.50, rx: 0.32 - t * 0.14, ry: 0.515 - t * 0.48, a0: 0, a1: 360, w: 0.98 },
      { k: 'diag', ax: 0.48, ay: 0.72, bx: 0.72, by: 1.04, w: 0.95, cTop: 0.68, cBot: 1.06 },
    ],
  },
  R: {
    adv: 0.68,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.38, y: t * 0.47 },
      { k: 'bar', x0: 0.13 - t * 0.5, x1: 0.38, y: 0.54 - t * 0.47, h: 0.92 },
      { k: 'arc', cx: 0.38, cy: 0.27, rx: 0.22, ry: 0.27 - t * 0.47, a0: -90, a1: 90, w: 0.98 },
      { k: 'diag', ax: 0.39, ay: 0.50, bx: 0.63, by: 1.03, w: 1.0, cTop: 0.48, cBot: 1 },
    ],
  },
  S: {
    adv: 0.66,
    prims: (t) => [
      { k: 'arc', cx: 0.33, cy: 0.255, rx: 0.23, ry: 0.255 - t * 0.46, a0: 100, a1: 344, w: 0.96, butt: true },
      { k: 'arc', cx: 0.33, cy: 0.745, rx: 0.245, ry: 0.26 - t * 0.46, a0: -82, a1: 164, w: 0.98, butt: true },
      { k: 'seg', ax: 0.27, ay: 0.47, bx: 0.39, by: 0.52, w: 0.94 },
    ],
  },
  T: {
    adv: 0.62,
    prims: (t) => [
      { k: 'bar', x0: 0.04, x1: 0.58, y: t * 0.47 },
      { k: 'stem', x: 0.31, y0: 0, y1: 1 },
    ],
  },
  U: {
    adv: 0.72,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 0.68 },
      { k: 'stem', x: 0.59, y0: 0, y1: 0.68 },
      { k: 'arc', cx: 0.36, cy: 0.68, rx: 0.23, ry: 0.335 - t * 0.48, a0: 0, a1: 180, w: 0.98 },
    ],
  },
  V: {
    adv: 0.70,
    prims: (t) => [
      { k: 'diag', ax: 0.07, ay: -0.04, bx: 0.35, by: 1.04, w: 0.98, cTop: 0, cBot: 1 },
      { k: 'diag', ax: 0.63, ay: -0.04, bx: 0.35, by: 1.04, w: 0.98, cTop: 0, cBot: 1 },
      { k: 'box', x0: 0.35 - t * 0.5, y0: 1 - t * 0.85, x1: 0.35 + t * 0.5, y1: 1 },
    ],
  },
  W: {
    adv: 0.98,
    prims: () => [
      { k: 'diag', ax: 0.07, ay: -0.04, bx: 0.25, by: 1.04, w: 0.95, cTop: 0, cBot: 1 },
      { k: 'diag', ax: 0.49, ay: 0.04, bx: 0.25, by: 1.04, w: 0.92, cTop: 0.04, cBot: 1 },
      { k: 'diag', ax: 0.49, ay: 0.04, bx: 0.73, by: 1.04, w: 0.92, cTop: 0.04, cBot: 1 },
      { k: 'diag', ax: 0.91, ay: -0.04, bx: 0.73, by: 1.04, w: 0.95, cTop: 0, cBot: 1 },
    ],
  },
  X: {
    adv: 0.68,
    prims: () => [
      { k: 'diag', ax: 0.08, ay: -0.02, bx: 0.60, by: 1.02, w: 0.98, cTop: 0, cBot: 1 },
      { k: 'diag', ax: 0.60, ay: -0.02, bx: 0.08, by: 1.02, w: 0.98, cTop: 0, cBot: 1 },
    ],
  },
  Y: {
    adv: 0.66,
    prims: () => [
      { k: 'diag', ax: 0.06, ay: -0.03, bx: 0.33, by: 0.54, w: 0.98, cTop: 0, cBot: 0.56 },
      { k: 'diag', ax: 0.60, ay: -0.03, bx: 0.33, by: 0.54, w: 0.98, cTop: 0, cBot: 0.56 },
      { k: 'stem', x: 0.33, y0: 0.50, y1: 1 },
    ],
  },
  Z: {
    adv: 0.64,
    prims: (t) => [
      { k: 'bar', x0: 0.07, x1: 0.57, y: t * 0.47 },
      { k: 'bar', x0: 0.07, x1: 0.57, y: 1 - t * 0.47 },
      { k: 'diag', ax: 0.55, ay: 0.03, bx: 0.09, by: 0.97, w: 0.98, cTop: 0, cBot: 1 },
    ],
  },

  // --- LOWERCASE a-z ---
  a: {
    adv: 0.58,
    prims: (t) => [
      { k: 'arc', cx: 0.275, cy: 0.48, rx: 0.185, ry: 0.205 - t * 0.34, a0: 196, a1: 360, w: 0.90, butt: true },
      { k: 'stem', x: 0.46, y0: 0.47, y1: 1.0, w: 0.92 },
      { k: 'arc', cx: 0.27, cy: 0.795, rx: 0.19, ry: 0.215 - t * 0.45, a0: 0, a1: 360, w: 0.90 },
    ],
  },
  b: {
    adv: 0.62,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1.0, w: 0.94 },
      { k: 'arc', cx: 0.33, cy: 0.64, rx: 0.21, ry: 0.37 - t * 0.46, a0: 0, a1: 360, w: 0.92 },
    ],
  },
  c: {
    adv: 0.56,
    prims: (t) => [
      { k: 'arc', cx: 0.30, cy: 0.64, rx: 0.22, ry: 0.37 - t * 0.46, a0: 40, a1: 320, w: 0.92, butt: true },
    ],
  },
  d: {
    adv: 0.62,
    prims: (t) => [
      { k: 'stem', x: 0.49, y0: 0, y1: 1.0, w: 0.94 },
      { k: 'arc', cx: 0.29, cy: 0.64, rx: 0.21, ry: 0.37 - t * 0.46, a0: 0, a1: 360, w: 0.92 },
    ],
  },
  e: {
    adv: 0.58,
    prims: (t) => [
      { k: 'arc', cx: 0.29, cy: 0.64, rx: 0.215, ry: 0.37 - t * 0.46, a0: 36, a1: 360, w: 0.92, butt: true },
      { k: 'bar', x0: 0.08, x1: 0.505, y: 0.635, h: 0.86 },
    ],
  },
  f: {
    adv: 0.38,
    prims: (t) => [
      { k: 'stem', x: 0.18, y0: 0.17, y1: 1.0, w: 0.92 },
      { k: 'arc', cx: 0.31, cy: 0.17, rx: 0.13, ry: 0.17 - t * 0.42, a0: 180, a1: 286, w: 0.90, butt: true },
      { k: 'bar', x0: 0.04, x1: 0.35, y: XH + t * 0.42, h: 0.86 },
    ],
  },
  g: {
    adv: 0.62,
    prims: (t) => [
      { k: 'arc', cx: 0.29, cy: 0.62, rx: 0.205, ry: 0.34 - t * 0.44, a0: 0, a1: 360, w: 0.92 },
      { k: 'stem', x: 0.495, y0: XH + 0.03, y1: 1.02, w: 0.92 },
      { k: 'arc', cx: 0.295, cy: 1.02, rx: 0.20, ry: 0.23 - t * 0.44, a0: 0, a1: 160, w: 0.92, butt: true },
    ],
  },
  h: {
    adv: 0.58,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1.0, w: 0.94 },
      { k: 'stem', x: 0.47, y0: 0.51, y1: 1.0, w: 0.92 },
      { k: 'arc', cx: 0.30, cy: 0.51, rx: 0.17, ry: 0.235 - t * 0.42, a0: 180, a1: 360, w: 0.92 },
    ],
  },
  i: {
    adv: 0.26,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: XH, y1: 1.0, w: 0.92 },
      { k: 'dot', cx: 0.13, cy: 0.10, r: t * 0.62 },
    ],
  },
  j: {
    adv: 0.28,
    prims: (t) => [
      { k: 'stem', x: 0.16, y0: XH, y1: 1.04, w: 0.92 },
      { k: 'arc', cx: 0.03, cy: 1.04, rx: 0.13, ry: 0.19 - t * 0.40, a0: 0, a1: 112, w: 0.90, butt: true },
      { k: 'dot', cx: 0.16, cy: 0.10, r: t * 0.62 },
    ],
  },
  k: {
    adv: 0.54,
    prims: () => [
      { k: 'stem', x: 0.13, y0: 0, y1: 1.0, w: 0.94 },
      { k: 'diag', ax: 0.16, ay: 0.68, bx: 0.49, by: XH - 0.01, w: 0.90, cTop: XH, cBot: 1 },
      { k: 'diag', ax: 0.26, ay: 0.57, bx: 0.51, by: 1.02, w: 0.94, cTop: XH, cBot: 1 },
    ],
  },
  l: {
    adv: 0.26,
    prims: () => [{ k: 'stem', x: 0.13, y0: 0, y1: 1.0, w: 0.92 }],
  },
  m: {
    adv: 0.88,
    prims: (t) => [
      { k: 'stem', x: 0.12, y0: XH, y1: 1.0, w: 0.92 },
      { k: 'stem', x: 0.44, y0: 0.50, y1: 1.0, w: 0.90 },
      { k: 'stem', x: 0.76, y0: 0.50, y1: 1.0, w: 0.92 },
      { k: 'arc', cx: 0.28, cy: 0.50, rx: 0.16, ry: 0.225 - t * 0.42, a0: 180, a1: 360, w: 0.90 },
      { k: 'arc', cx: 0.60, cy: 0.50, rx: 0.16, ry: 0.225 - t * 0.42, a0: 180, a1: 360, w: 0.90 },
    ],
  },
  n: {
    adv: 0.58,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: XH, y1: 1.0, w: 0.94 },
      { k: 'stem', x: 0.47, y0: 0.51, y1: 1.0, w: 0.92 },
      { k: 'arc', cx: 0.30, cy: 0.51, rx: 0.17, ry: 0.235 - t * 0.42, a0: 180, a1: 360, w: 0.92 },
    ],
  },
  o: {
    adv: 0.60,
    prims: (t) => [
      { k: 'arc', cx: 0.30, cy: 0.64, rx: 0.22, ry: 0.37 - t * 0.46, a0: 0, a1: 360, w: 0.92 },
    ],
  },
  p: {
    adv: 0.62,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: XH, y1: 1.24, w: 0.94 },
      { k: 'arc', cx: 0.33, cy: 0.64, rx: 0.21, ry: 0.37 - t * 0.46, a0: 0, a1: 360, w: 0.92 },
    ],
  },
  q: {
    adv: 0.62,
    prims: (t) => [
      { k: 'stem', x: 0.49, y0: XH, y1: 1.24, w: 0.94 },
      { k: 'arc', cx: 0.29, cy: 0.64, rx: 0.21, ry: 0.37 - t * 0.46, a0: 0, a1: 360, w: 0.92 },
    ],
  },
  r: {
    adv: 0.38,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: XH, y1: 1.0, w: 0.92 },
      { k: 'arc', cx: 0.295, cy: 0.50, rx: 0.165, ry: 0.22 - t * 0.42, a0: 180, a1: 282, w: 0.90, butt: true },
    ],
  },
  s: {
    adv: 0.52,
    prims: (t) => [
      { k: 'arc', cx: 0.26, cy: 0.465, rx: 0.165, ry: 0.185 - t * 0.40, a0: 102, a1: 344, w: 0.88, butt: true },
      { k: 'arc', cx: 0.26, cy: 0.815, rx: 0.175, ry: 0.19 - t * 0.40, a0: -80, a1: 166, w: 0.90, butt: true },
      { k: 'seg', ax: 0.215, ay: 0.62, bx: 0.305, by: 0.655, w: 0.86 },
    ],
  },
  t: {
    adv: 0.38,
    prims: (t) => [
      { k: 'stem', x: 0.17, y0: 0.11, y1: 0.84, w: 0.92 },
      { k: 'arc', cx: 0.31, cy: 0.84, rx: 0.14, ry: 0.17 - t * 0.42, a0: 76, a1: 180, w: 0.90, butt: true },
      { k: 'bar', x0: 0.04, x1: 0.34, y: XH + t * 0.42, h: 0.86 },
    ],
  },
  u: {
    adv: 0.58,
    prims: (t) => [
      { k: 'stem', x: 0.13, y0: XH, y1: 0.77, w: 0.92 },
      { k: 'stem', x: 0.46, y0: XH, y1: 1.0, w: 0.92 },
      { k: 'arc', cx: 0.295, cy: 0.77, rx: 0.165, ry: 0.24 - t * 0.44, a0: 0, a1: 180, w: 0.92 },
    ],
  },
  v: {
    adv: 0.54,
    prims: () => [
      { k: 'diag', ax: 0.06, ay: XH - 0.02, bx: 0.27, by: 1.02, w: 0.92, cTop: XH, cBot: 1 },
      { k: 'diag', ax: 0.48, ay: XH - 0.02, bx: 0.27, by: 1.02, w: 0.92, cTop: XH, cBot: 1 },
    ],
  },
  w: {
    adv: 0.80,
    prims: () => [
      { k: 'diag', ax: 0.06, ay: XH - 0.02, bx: 0.21, by: 1.02, w: 0.90, cTop: XH, cBot: 1 },
      { k: 'diag', ax: 0.40, ay: XH + 0.02, bx: 0.21, by: 1.02, w: 0.86, cTop: XH + 0.02, cBot: 1 },
      { k: 'diag', ax: 0.40, ay: XH + 0.02, bx: 0.59, by: 1.02, w: 0.86, cTop: XH + 0.02, cBot: 1 },
      { k: 'diag', ax: 0.74, ay: XH - 0.02, bx: 0.59, by: 1.02, w: 0.90, cTop: XH, cBot: 1 },
    ],
  },
  x: {
    adv: 0.54,
    prims: () => [
      { k: 'diag', ax: 0.07, ay: XH - 0.02, bx: 0.47, by: 1.02, w: 0.92, cTop: XH, cBot: 1 },
      { k: 'diag', ax: 0.47, ay: XH - 0.02, bx: 0.07, by: 1.02, w: 0.92, cTop: XH, cBot: 1 },
    ],
  },
  y: {
    adv: 0.54,
    prims: () => [
      { k: 'diag', ax: 0.06, ay: XH - 0.02, bx: 0.27, by: 0.99, w: 0.92, cTop: XH, cBot: 1.0 },
      { k: 'diag', ax: 0.48, ay: XH - 0.02, bx: 0.18, by: 1.25, w: 0.92, cTop: XH, cBot: 1.24 },
    ],
  },
  z: {
    adv: 0.52,
    prims: (t) => [
      { k: 'bar', x0: 0.06, x1: 0.46, y: XH + t * 0.44, h: 0.90 },
      { k: 'bar', x0: 0.06, x1: 0.46, y: 1 - t * 0.45, h: 0.90 },
      { k: 'diag', ax: 0.44, ay: XH + 0.03, bx: 0.08, by: 0.97, w: 0.90, cTop: XH, cBot: 1 },
    ],
  },

  // --- DIGITS 0-9 (tabular-friendly widths) ---
  '0': {
    adv: 0.64,
    prims: (t) => [
      { k: 'arc', cx: 0.32, cy: 0.50, rx: 0.23, ry: 0.51 - t * 0.48, a0: 0, a1: 360, w: 0.98 },
    ],
  },
  '1': {
    adv: 0.52,
    prims: (t) => [
      { k: 'stem', x: 0.31, y0: 0, y1: 1.0 },
      { k: 'diag', ax: 0.31, ay: 0.04, bx: 0.09, by: 0.24, w: 0.92, cTop: 0, cBot: 0.32 },
      { k: 'bar', x0: 0.11, x1: 0.48, y: 1 - t * 0.46, h: 0.90 },
    ],
  },
  '2': {
    adv: 0.62,
    prims: (t) => [
      { k: 'arc', cx: 0.31, cy: 0.275, rx: 0.22, ry: 0.28 - t * 0.46, a0: 185, a1: 394, w: 0.96, butt: true },
      { k: 'diag', ax: 0.495, ay: 0.415, bx: 0.08, by: 0.96, w: 0.96, cTop: 0.32, cBot: 1 },
      { k: 'bar', x0: 0.07, x1: 0.56, y: 1 - t * 0.47 },
    ],
  },
  '3': {
    adv: 0.62,
    prims: (t) => [
      { k: 'arc', cx: 0.30, cy: 0.25, rx: 0.21, ry: 0.26 - t * 0.46, a0: 192, a1: 450, w: 0.96, butt: true },
      { k: 'arc', cx: 0.31, cy: 0.745, rx: 0.23, ry: 0.265 - t * 0.46, a0: -90, a1: 170, w: 0.98, butt: true },
      { k: 'bar', x0: 0.24, x1: 0.34, y: 0.485, h: 0.88 },
    ],
  },
  '4': {
    adv: 0.64,
    prims: () => [
      { k: 'stem', x: 0.44, y0: 0, y1: 1.0 },
      { k: 'bar', x0: 0.06, x1: 0.58, y: 0.72, h: 0.92 },
      { k: 'diag', ax: 0.44, ay: 0.0, bx: 0.08, by: 0.72, w: 0.94, cTop: 0, cBot: 0.76 },
    ],
  },
  '5': {
    adv: 0.62,
    prims: (t) => [
      { k: 'bar', x0: 0.12, x1: 0.52, y: t * 0.47 },
      { k: 'stem', x: 0.145, y0: 0, y1: 0.50, w: 0.94 },
      { k: 'arc', cx: 0.31, cy: 0.70, rx: 0.225, ry: 0.31 - t * 0.46, a0: -135, a1: 162, w: 0.98, butt: true },
    ],
  },
  '6': {
    adv: 0.64,
    prims: (t) => [
      { k: 'arc', cx: 0.32, cy: 0.70, rx: 0.23, ry: 0.31 - t * 0.46, a0: 0, a1: 360, w: 0.96 },
      { k: 'arc', cx: 0.35, cy: 0.48, rx: 0.26, ry: 0.49 - t * 0.46, a0: 160, a1: 300, w: 0.96, butt: true },
    ],
  },
  '7': {
    adv: 0.60,
    prims: (t) => [
      { k: 'bar', x0: 0.07, x1: 0.54, y: t * 0.47 },
      { k: 'diag', ax: 0.52, ay: 0.04, bx: 0.19, by: 1.02, w: 0.98, cTop: 0, cBot: 1 },
    ],
  },
  '8': {
    adv: 0.64,
    prims: (t) => [
      { k: 'arc', cx: 0.32, cy: 0.255, rx: 0.20, ry: 0.26 - t * 0.46, a0: 0, a1: 360, w: 0.94 },
      { k: 'arc', cx: 0.32, cy: 0.735, rx: 0.235, ry: 0.275 - t * 0.46, a0: 0, a1: 360, w: 0.98 },
    ],
  },
  '9': {
    adv: 0.64,
    prims: (t) => [
      { k: 'arc', cx: 0.32, cy: 0.30, rx: 0.23, ry: 0.31 - t * 0.46, a0: 0, a1: 360, w: 0.96 },
      { k: 'arc', cx: 0.29, cy: 0.52, rx: 0.26, ry: 0.49 - t * 0.46, a0: -20, a1: 120, w: 0.96, butt: true },
    ],
  },

  // --- PUNCTUATION & SYMBOLS ---
  '#': {
    adv: 0.68,
    prims: () => [
      { k: 'diag', ax: 0.27, ay: 0.04, bx: 0.17, by: 0.96, w: 0.88, cTop: 0.04, cBot: 0.96 },
      { k: 'diag', ax: 0.51, ay: 0.04, bx: 0.41, by: 0.96, w: 0.88, cTop: 0.04, cBot: 0.96 },
      { k: 'bar', x0: 0.07, x1: 0.62, y: 0.35, h: 0.84 },
      { k: 'bar', x0: 0.04, x1: 0.59, y: 0.67, h: 0.84 },
    ],
  },
  '-': {
    adv: 0.38,
    prims: () => [{ k: 'bar', x0: 0.06, x1: 0.32, y: 0.58, h: 0.88 }],
  },
  ':': {
    adv: 0.26,
    prims: (t) => [
      { k: 'dot', cx: 0.13, cy: 0.42, r: t * 0.62 },
      { k: 'dot', cx: 0.13, cy: 0.92, r: t * 0.62 },
    ],
  },
  '.': {
    adv: 0.26,
    prims: (t) => [{ k: 'dot', cx: 0.13, cy: 0.93, r: t * 0.64 }],
  },
  ',': {
    adv: 0.26,
    prims: (t) => [
      { k: 'dot', cx: 0.13, cy: 0.91, r: t * 0.58 },
      { k: 'diag', ax: 0.16, ay: 0.90, bx: 0.08, by: 1.13, w: 0.68, cTop: 0.88, cBot: 1.15 },
    ],
  },
  '!': {
    adv: 0.28,
    prims: (t) => [
      { k: 'stem', x: 0.14, y0: 0, y1: 0.72, w: 0.96 },
      { k: 'dot', cx: 0.14, cy: 0.93, r: t * 0.64 },
    ],
  },
  '/': {
    adv: 0.44,
    prims: () => [{ k: 'diag', ax: 0.37, ay: -0.04, bx: 0.07, by: 1.04, w: 0.88, cTop: -0.02, cBot: 1.02 }],
  },
  '+': {
    adv: 0.58,
    prims: () => [
      { k: 'bar', x0: 0.08, x1: 0.50, y: 0.52, h: 0.88 },
      { k: 'stem', x: 0.29, y0: 0.31, y1: 0.73, w: 0.88 },
    ],
  },
  '•': {
    adv: 0.38,
    prims: (t) => [{ k: 'dot', cx: 0.19, cy: 0.54, r: t * 0.72 }],
  },
  "'": {
    adv: 0.22,
    prims: () => [{ k: 'stem', x: 0.11, y0: 0.02, y1: 0.26, w: 0.82 }],
  },
  '(': {
    adv: 0.34,
    prims: () => [{ k: 'arc', cx: 0.42, cy: 0.52, rx: 0.28, ry: 0.62, a0: 128, a1: 232, w: 0.86, butt: true }],
  },
  ')': {
    adv: 0.34,
    prims: () => [{ k: 'arc', cx: -0.08, cy: 0.52, rx: 0.28, ry: 0.62, a0: -52, a1: 52, w: 0.86, butt: true }],
  },
  '_': {
    adv: 0.54,
    prims: () => [{ k: 'bar', x0: 0.04, x1: 0.50, y: 1.05, h: 0.82 }],
  },
};

const KERNING: Record<string, number> = {
  AV: -0.07, VA: -0.07, AW: -0.05, WA: -0.05, AY: -0.07, YA: -0.07,
  AT: -0.06, TA: -0.06, FA: -0.06, LT: -0.06, LV: -0.06, LY: -0.06,
  PA: -0.06, To: -0.05, Tr: -0.04, Ty: -0.05, Va: -0.04, Ve: -0.04,
  Vo: -0.04, Wa: -0.04, We: -0.04, Wo: -0.04, Ya: -0.05, Yo: -0.05,
  '14': -0.05, '11': -0.04, '74': -0.05, 'r.': -0.05, 'r,': -0.05,
  'f.': -0.04, 'y.': -0.04, 'w.': -0.04, 'v.': -0.04, 'Te': -0.04,
  'Ti': -0.02, 'Fr': -0.02, 'Qu': -0.02, 'Ag': -0.03, 'St': -0.02,
};

export interface TextStyle {
  size: number;
  weight?: number; // stroke thickness as fraction of size, default 0.115 (medium-semibold)
  letterSpacing?: number; // em units, default 0.02
  color: Rgba;
  align?: 'left' | 'center' | 'right';
}

export function measureText(text: string, style: Omit<TextStyle, 'color'>): number {
  const size = style.size;
  const tracking = style.letterSpacing ?? 0.025;
  let advSum = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    advSum += g.adv;
    if (i < text.length - 1) {
      const kern = KERNING[ch + text[i + 1]] ?? 0;
      advSum += tracking + kern;
    }
  }
  return advSum * size;
}

export function wrapText(text: string, maxWidth: number, style: Omit<TextStyle, 'color'>): string[] {
  const words = text.trim().split(/\s+/);
  const greedy: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && measureText(candidate, style) > maxWidth) {
      greedy.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) greedy.push(current);
  if (greedy.length <= 1) return greedy;

  // Balance line widths across the exact greedy line count for clean editorial rag
  const n = words.length;
  const targetLines = greedy.length;
  const widths = new Map<string, number>();
  const segWidth = (i: number, j: number): number => {
    const key = `${i}:${j}`;
    const cached = widths.get(key);
    if (cached !== undefined) return cached;
    const w = measureText(words.slice(i, j).join(' '), style);
    widths.set(key, w);
    return w;
  };

  const dp: number[][] = Array.from({ length: targetLines + 1 }, () => Array<number>(n + 1).fill(Infinity));
  const prev: number[][] = Array.from({ length: targetLines + 1 }, () => Array<number>(n + 1).fill(-1));
  dp[0][0] = 0;

  for (let line = 1; line <= targetLines; line++) {
    for (let end = line; end <= n; end++) {
      for (let start = line - 1; start < end; start++) {
        if (!Number.isFinite(dp[line - 1][start])) continue;
        const w = segWidth(start, end);
        if (w > maxWidth) continue;
        const slack = maxWidth - w;
        const lastWord = words[end - 1];
        const punctBonus = line < targetLines && (lastWord.endsWith(':') || lastWord.endsWith(',')) ? -4200 : 0;
        const cost = dp[line - 1][start] + slack * slack + punctBonus;
        if (cost < dp[line][end]) {
          dp[line][end] = cost;
          prev[line][end] = start;
        }
      }
    }
  }

  if (!Number.isFinite(dp[targetLines][n])) return greedy;
  const balanced: string[] = [];
  let idx = n;
  for (let line = targetLines; line >= 1; line--) {
    const start = prev[line][idx];
    balanced.push(words.slice(start, idx).join(' '));
    idx = start;
  }
  return balanced.reverse();
}

export function drawText(
  canvas: Canvas,
  text: string,
  x: number,
  y: number,
  style: TextStyle,
  angleRad = 0,
): number {
  const size = style.size;
  const strokeT = style.weight ?? 0.115;
  const tracking = style.letterSpacing ?? 0.025;
  const totalWidth = measureText(text, style);

  let startX = x;
  if (style.align === 'center') startX = x - totalWidth * 0.5;
  else if (style.align === 'right') startX = x - totalWidth;

  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const rotated = Math.abs(angleRad) > 1e-5;

  let cursor = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    const prims = g.prims(strokeT);

    if (prims.length > 0) {
      const gx = startX + cursor * size;
      const gy = y;

      // Bounding box in glyph local pixel coords
      const localMinX = -0.15 * size;
      const localMaxX = (g.adv + 0.18) * size;
      const localMinY = -0.14 * size;
      const localMaxY = 1.32 * size;

      let minPx: number;
      let maxPx: number;
      let minPy: number;
      let maxPy: number;

      if (!rotated) {
        minPx = Math.max(0, Math.floor(gx + localMinX));
        maxPx = Math.min(canvas.width - 1, Math.ceil(gx + localMaxX));
        minPy = Math.max(0, Math.floor(gy + localMinY));
        maxPy = Math.min(canvas.height - 1, Math.ceil(gy + localMaxY));
      } else {
        const ox = cursor * size + (style.align === 'center' ? -totalWidth * 0.5 : style.align === 'right' ? -totalWidth : 0);
        const corners: [number, number][] = [
          [ox + localMinX, localMinY],
          [ox + localMaxX, localMinY],
          [ox + localMaxX, localMaxY],
          [ox + localMinX, localMaxY],
        ];
        minPx = canvas.width;
        maxPx = 0;
        minPy = canvas.height;
        maxPy = 0;
        for (const [cx, cy] of corners) {
          const rx = x + cx * cosA - cy * sinA;
          const ry = y + cx * sinA + cy * cosA;
          if (rx < minPx) minPx = rx;
          if (rx > maxPx) maxPx = rx;
          if (ry < minPy) minPy = ry;
          if (ry > maxPy) maxPy = ry;
        }
        minPx = Math.max(0, Math.floor(minPx - 1));
        maxPx = Math.min(canvas.width - 1, Math.ceil(maxPx + 1));
        minPy = Math.max(0, Math.floor(minPy - 1));
        maxPy = Math.min(canvas.height - 1, Math.ceil(maxPy + 1));
      }

      const invSize = 1 / size;
      const oxBase = cursor * size + (style.align === 'center' ? -totalWidth * 0.5 : style.align === 'right' ? -totalWidth : 0);

      for (let py = minPy; py <= maxPy; py++) {
        for (let px = minPx; px <= maxPx; px++) {
          let emX: number;
          let emY: number;
          if (!rotated) {
            emX = (px + 0.5 - gx) * invSize;
            emY = (py + 0.5 - gy) * invSize;
          } else {
            const dx = px + 0.5 - x;
            const dy = py + 0.5 - y;
            const lx = dx * cosA + dy * sinA - oxBase;
            const ly = -dx * sinA + dy * cosA;
            emX = lx * invSize;
            emY = ly * invSize;
          }

          let d = 1e6;
          for (let k = 0; k < prims.length; k++) {
            const dk = evalPrim(emX, emY, prims[k], strokeT);
            if (dk < d) d = dk;
          }

          const dPx = d * size;
          if (dPx > 0.75) continue;
          const cov = clamp(0.5 - dPx, 0, 1);
          canvas.blendPixel(px, py, style.color.r, style.color.g, style.color.b, style.color.a * cov);
        }
      }
    }

    const kern = i < text.length - 1 ? (KERNING[ch + text[i + 1]] ?? 0) : 0;
    cursor += g.adv + tracking + kern;
  }

  return totalWidth;
}
