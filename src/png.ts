import zlib from 'node:zlib';

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Buffer {
  const len = data.length;
  const out = Buffer.allocUnsafe(len + 12);
  out.writeUInt32BE(len, 0);
  out.write(type, 4, 4, 'ascii');
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + len));
  out.writeUInt32BE(crc, 8 + len);
  return out;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Encodes an opaque RGBA pixel buffer into a compact RGB (color type 2) PNG.
 * Uses adaptive per-row PNG filtering (None/Sub/Up/Average/Paeth) and max
 * deterministic zlib compression so output size stays well under 1 MiB.
 */
export function encodeRgbPng(width: number, height: number, rgba: Uint8ClampedArray): Buffer {
  const bpp = 3;
  const stride = width * bpp;
  const raw = Buffer.allocUnsafe(height * (stride + 1));

  const curr = new Uint8Array(stride);
  const prev = new Uint8Array(stride);
  const candidates = [
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
  ];

  for (let y = 0; y < height; y++) {
    const srcRow = y * width * 4;
    for (let x = 0; x < width; x++) {
      const si = srcRow + x * 4;
      const di = x * 3;
      curr[di] = rgba[si];
      curr[di + 1] = rgba[si + 1];
      curr[di + 2] = rgba[si + 2];
    }

    let bestFilter = 0;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let f = 0; f < 5; f++) {
      const dst = candidates[f];
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const xVal = curr[i];
        const a = i >= bpp ? curr[i - bpp] : 0;
        const b = y > 0 ? prev[i] : 0;
        const c = y > 0 && i >= bpp ? prev[i - bpp] : 0;
        let v = xVal;
        if (f === 1) {
          v = (xVal - a) & 0xff;
        } else if (f === 2) {
          v = (xVal - b) & 0xff;
        } else if (f === 3) {
          v = (xVal - ((a + b) >>> 1)) & 0xff;
        } else if (f === 4) {
          v = (xVal - paethPredictor(a, b, c)) & 0xff;
        }
        dst[i] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        bestFilter = f;
      }
    }

    const rowOut = y * (stride + 1);
    raw[rowOut] = bestFilter;
    raw.set(candidates[bestFilter], rowOut + 1);
    prev.set(curr);
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB truecolor
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filter
  ihdr[12] = 0; // non-interlaced

  const idat = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}
