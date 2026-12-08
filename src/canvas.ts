export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface ClipRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

export function hex(code: string, a = 1): Rgba {
  const clean = code.startsWith('#') ? code.slice(1) : code;
  const n = Number.parseInt(clean, 16);
  return {
    r: (n >>> 16) & 0xff,
    g: (n >>> 8) & 0xff,
    b: n & 0xff,
    a,
  };
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mixColor(c0: Rgba, c1: Rgba, t: number): Rgba {
  const k = clamp(t, 0, 1);
  return {
    r: lerp(c0.r, c1.r, k),
    g: lerp(c0.g, c1.g, k),
    b: lerp(c0.b, c1.b, k),
    a: lerp(c0.a, c1.a, k),
  };
}

export function sdRoundedRect(px: number, py: number, cx: number, cy: number, hw: number, hh: number, r: number): number {
  const rx = Math.max(0, Math.min(r, hw, hh));
  const qx = Math.abs(px - cx) - (hw - rx);
  const qy = Math.abs(py - cy) - (hh - rx);
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const ins = Math.min(Math.max(qx, qy), 0);
  return out + ins - rx;
}

export function sdSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom > 1e-9 ? clamp((pax * bax + pay * bay) / denom, 0, 1) : 0;
  return Math.hypot(pax - bax * h, pay - bay * h);
}

export function sdOrientedBox(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  thickness: number,
): number {
  const l = Math.hypot(bx - ax, by - ay);
  if (l < 1e-9) return Math.hypot(px - ax, py - ay) - thickness * 0.5;
  const dx = (bx - ax) / l;
  const dy = (by - ay) / l;
  const cx = px - (ax + bx) * 0.5;
  const cy = py - (ay + by) * 0.5;
  const qx = Math.abs(cx * dx + cy * dy) - l * 0.5;
  const qy = Math.abs(-cx * dy + cy * dx) - thickness * 0.5;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
}

export function sdPolygon(px: number, py: number, pts: readonly (readonly [number, number])[]): number {
  let d2 = Number.POSITIVE_INFINITY;
  let inside = false;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];

    const ex = xj - xi;
    const ey = yj - yi;
    const wx = px - xi;
    const wy = py - yi;
    const denom = ex * ex + ey * ey;
    const t = denom > 1e-9 ? clamp((wx * ex + wy * ey) / denom, 0, 1) : 0;
    const bx = wx - ex * t;
    const by = wy - ey * t;
    const dist2 = bx * bx + by * by;
    if (dist2 < d2) d2 = dist2;

    const cond = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (cond) inside = !inside;
  }
  const dist = Math.sqrt(d2);
  return inside ? -dist : dist;
}

export class Canvas {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
  private clip: ClipRect | null = null;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
    for (let i = 3; i < this.data.length; i += 4) {
      this.data[i] = 255;
    }
  }

  setClip(rect: ClipRect | null): void {
    this.clip = rect;
  }

  blendPixel(x: number, y: number, r: number, g: number, b: number, alpha: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || alpha <= 0.001) return;
    let a = alpha > 1 ? 1 : alpha;
    if (this.clip !== null) {
      const c = this.clip;
      const d = sdRoundedRect(x + 0.5, y + 0.5, c.x + c.w * 0.5, c.y + c.h * 0.5, c.w * 0.5, c.h * 0.5, c.r);
      if (d >= 0.75) return;
      if (d > -0.75) {
        a *= clamp(0.5 - d, 0, 1);
        if (a <= 0.001) return;
      }
    }
    const idx = (y * this.width + x) * 4;
    const inv = 1 - a;
    this.data[idx] = Math.round(r * a + this.data[idx] * inv);
    this.data[idx + 1] = Math.round(g * a + this.data[idx + 1] * inv);
    this.data[idx + 2] = Math.round(b * a + this.data[idx + 2] * inv);
    this.data[idx + 3] = 255;
  }

  fillLinearGradient(x0: number, y0: number, x1: number, y1: number, c0: Rgba, c1: Rgba): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy || 1;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const t = clamp(((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / len2, 0, 1);
        const c = mixColor(c0, c1, t);
        this.blendPixel(x, y, c.r, c.g, c.b, c.a);
      }
    }
  }

  addRadialLight(cx: number, cy: number, radius: number, color: Rgba): void {
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + radius));
    const minY = Math.max(0, Math.floor(cy - radius));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + radius));
    const invR = 1 / radius;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) * invR;
        if (dist >= 1) continue;
        const falloff = (1 - dist * dist) ** 2;
        this.blendPixel(x, y, color.r, color.g, color.b, color.a * falloff);
      }
    }
  }

  addSubtlePaperGrain(amount: number, seed = 20261208): void {
    let s = seed >>> 0;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        const n = ((s >>> 24) / 255 - 0.5) * 2 * amount;
        const idx = (y * this.width + x) * 4;
        this.data[idx] = clamp(Math.round(this.data[idx] + n), 0, 255);
        this.data[idx + 1] = clamp(Math.round(this.data[idx + 1] + n), 0, 255);
        this.data[idx + 2] = clamp(Math.round(this.data[idx + 2] + n), 0, 255);
      }
    }
  }

  drawDropShadow(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    offsetX: number,
    offsetY: number,
    blur: number,
    color: Rgba,
  ): void {
    const cx = x + w * 0.5 + offsetX;
    const cy = y + h * 0.5 + offsetY;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const pad = Math.ceil(blur * 2.2);
    const minX = Math.max(0, Math.floor(cx - hw - pad));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + hw + pad));
    const minY = Math.max(0, Math.floor(cy - hh - pad));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + hh + pad));
    const invBlur = 1 / Math.max(1, blur);

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const d = sdRoundedRect(px + 0.5, py + 0.5, cx, cy, hw, hh, r);
        if (d > blur * 2.2) continue;
        const t = d <= 0 ? 1 : Math.exp(-((d * invBlur) ** 2) * 1.45);
        this.blendPixel(px, py, color.r, color.g, color.b, color.a * t);
      }
    }
  }

  fillRoundedRect(x: number, y: number, w: number, h: number, r: number, color: Rgba): void {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const minX = Math.max(0, Math.floor(x - 1));
    const maxX = Math.min(this.width - 1, Math.ceil(x + w + 1));
    const minY = Math.max(0, Math.floor(y - 1));
    const maxY = Math.min(this.height - 1, Math.ceil(y + h + 1));

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const d = sdRoundedRect(px + 0.5, py + 0.5, cx, cy, hw, hh, r);
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        this.blendPixel(px, py, color.r, color.g, color.b, color.a * cov);
      }
    }
  }

  fillRoundedRectGradient(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    c0: Rgba,
    c1: Rgba,
    vertical = true,
  ): void {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const minX = Math.max(0, Math.floor(x - 1));
    const maxX = Math.min(this.width - 1, Math.ceil(x + w + 1));
    const minY = Math.max(0, Math.floor(y - 1));
    const maxY = Math.min(this.height - 1, Math.ceil(y + h + 1));

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const d = sdRoundedRect(px + 0.5, py + 0.5, cx, cy, hw, hh, r);
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        const t = vertical ? (py + 0.5 - y) / h : (px + 0.5 - x) / w;
        const c = mixColor(c0, c1, t);
        this.blendPixel(px, py, c.r, c.g, c.b, c.a * cov);
      }
    }
  }

  strokeRoundedRect(x: number, y: number, w: number, h: number, r: number, strokeWidth: number, color: Rgba): void {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const half = strokeWidth * 0.5;
    const pad = Math.ceil(half + 2);
    const minX = Math.max(0, Math.floor(x - pad));
    const maxX = Math.min(this.width - 1, Math.ceil(x + w + pad));
    const minY = Math.max(0, Math.floor(y - pad));
    const maxY = Math.min(this.height - 1, Math.ceil(y + h + pad));

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const d = Math.abs(sdRoundedRect(px + 0.5, py + 0.5, cx, cy, hw, hh, r)) - half;
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        this.blendPixel(px, py, color.r, color.g, color.b, color.a * cov);
      }
    }
  }

  fillCircle(cx: number, cy: number, radius: number, color: Rgba): void {
    const minX = Math.max(0, Math.floor(cx - radius - 1));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + radius + 1));
    const minY = Math.max(0, Math.floor(cy - radius - 1));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + radius + 1));

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - radius;
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        this.blendPixel(px, py, color.r, color.g, color.b, color.a * cov);
      }
    }
  }

  fillCircleRadial(cx: number, cy: number, radius: number, lightOffsetX: number, lightOffsetY: number, cInner: Rgba, cOuter: Rgba): void {
    const minX = Math.max(0, Math.floor(cx - radius - 1));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + radius + 1));
    const minY = Math.max(0, Math.floor(cy - radius - 1));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + radius + 1));
    const lx = cx + lightOffsetX;
    const ly = cy + lightOffsetY;

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - radius;
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        const t = clamp(Math.hypot(px + 0.5 - lx, py + 0.5 - ly) / (radius * 1.45), 0, 1);
        const c = mixColor(cInner, cOuter, t);
        this.blendPixel(px, py, c.r, c.g, c.b, c.a * cov);
      }
    }
  }

  strokeCircle(cx: number, cy: number, radius: number, strokeWidth: number, color: Rgba): void {
    const half = strokeWidth * 0.5;
    const outer = radius + half + 1.5;
    const minX = Math.max(0, Math.floor(cx - outer));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + outer));
    const minY = Math.max(0, Math.floor(cy - outer));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + outer));

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const d = Math.abs(Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - radius) - half;
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        this.blendPixel(px, py, color.r, color.g, color.b, color.a * cov);
      }
    }
  }

  strokeDashedCircle(cx: number, cy: number, radius: number, strokeWidth: number, dashes: number, duty: number, color: Rgba): void {
    const half = strokeWidth * 0.5;
    const outer = radius + half + 1.5;
    const minX = Math.max(0, Math.floor(cx - outer));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + outer));
    const minY = Math.max(0, Math.floor(cy - outer));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + outer));
    const step = (Math.PI * 2) / dashes;

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const dx = px + 0.5 - cx;
        const dy = py + 0.5 - cy;
        const dist = Math.hypot(dx, dy);
        const dr = Math.abs(dist - radius) - half;
        if (dr > 0.75) continue;
        let ang = Math.atan2(dy, dx);
        if (ang < 0) ang += Math.PI * 2;
        const phase = (ang % step) / step;
        const arcDist = Math.abs(phase - 0.5) - duty * 0.5;
        const arcPx = arcDist * step * radius;
        const d = Math.max(dr, arcPx);
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        this.blendPixel(px, py, color.r, color.g, color.b, color.a * cov);
      }
    }
  }

  drawLine(ax: number, ay: number, bx: number, by: number, width: number, color: Rgba, roundCap = true): void {
    const half = width * 0.5;
    const pad = Math.ceil(half + 2);
    const minX = Math.max(0, Math.floor(Math.min(ax, bx) - pad));
    const maxX = Math.min(this.width - 1, Math.ceil(Math.max(ax, bx) + pad));
    const minY = Math.max(0, Math.floor(Math.min(ay, by) - pad));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(ay, by) + pad));

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const d = roundCap
          ? sdSegment(px + 0.5, py + 0.5, ax, ay, bx, by) - half
          : sdOrientedBox(px + 0.5, py + 0.5, ax, ay, bx, by, width);
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        this.blendPixel(px, py, color.r, color.g, color.b, color.a * cov);
      }
    }
  }

  fillPolygon(pts: readonly (readonly [number, number])[], color: Rgba): void {
    let minX = this.width;
    let maxX = 0;
    let minY = this.height;
    let maxY = 0;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const x0 = Math.max(0, Math.floor(minX - 2));
    const x1 = Math.min(this.width - 1, Math.ceil(maxX + 2));
    const y0 = Math.max(0, Math.floor(minY - 2));
    const y1 = Math.min(this.height - 1, Math.ceil(maxY + 2));

    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const d = sdPolygon(px + 0.5, py + 0.5, pts);
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        this.blendPixel(px, py, color.r, color.g, color.b, color.a * cov);
      }
    }
  }

  strokePolygon(pts: readonly (readonly [number, number])[], strokeWidth: number, color: Rgba): void {
    const half = strokeWidth * 0.5;
    let minX = this.width;
    let maxX = 0;
    let minY = this.height;
    let maxY = 0;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const pad = Math.ceil(half + 2);
    const x0 = Math.max(0, Math.floor(minX - pad));
    const x1 = Math.min(this.width - 1, Math.ceil(maxX + pad));
    const y0 = Math.max(0, Math.floor(minY - pad));
    const y1 = Math.min(this.height - 1, Math.ceil(maxY + pad));

    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const d = Math.abs(sdPolygon(px + 0.5, py + 0.5, pts)) - half;
        if (d > 0.75) continue;
        const cov = clamp(0.5 - d, 0, 1);
        this.blendPixel(px, py, color.r, color.g, color.b, color.a * cov);
      }
    }
  }

  drawGuillocheBand(x: number, y: number, w: number, h: number, color: Rgba): void {
    const minX = Math.max(0, Math.floor(x));
    const maxX = Math.min(this.width - 1, Math.ceil(x + w));
    const minY = Math.max(0, Math.floor(y));
    const maxY = Math.min(this.height - 1, Math.ceil(y + h));
    const midY = y + h * 0.5;
    const amp = h * 0.34;
    const freq = (Math.PI * 2) / 56;

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const ux = px + 0.5 - x;
        const uy = py + 0.5 - midY;
        let minDist = 10;
        for (let k = 0; k < 3; k++) {
          const phase = k * ((Math.PI * 2) / 3);
          const waveY = Math.sin(ux * freq + phase) * amp;
          const slope = Math.cos(ux * freq + phase) * amp * freq;
          const d = Math.abs(uy - waveY) / Math.hypot(1, slope);
          if (d < minDist) minDist = d;
        }
        const cov = clamp(0.95 - minDist, 0, 1);
        if (cov > 0.01) {
          this.blendPixel(px, py, color.r, color.g, color.b, color.a * cov);
        }
      }
    }
  }
}
