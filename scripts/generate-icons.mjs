// Generates crisp PNG app icons without native dependencies using zlib + RGBA canvas.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function roundedRectSdf(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - hw + r;
  const dy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function blendPixel(buf, idx, r, g, b, a) {
  const aa = Math.max(0, Math.min(1, a));
  const inv = 1 - aa;
  buf[idx] = Math.round(r * aa + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * aa + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * aa + buf[idx + 2] * inv);
  buf[idx + 3] = Math.round(Math.min(255, buf[idx + 3] + aa * 255));
}

function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size / 512;
  const corner = maskable ? 0 : 112 * s;
  const hw = size / 2;

  // Cart & checkmark segments in 512x512 coordinates
  const cartSegs = [
    [116, 144, 160, 144],
    [160, 144, 194, 320],
    [194, 320, 362, 320],
    [362, 320, 412, 204],
    [412, 204, 172, 204],
  ];
  const checkSegs = [
    [244, 266, 274, 296],
    [274, 296, 336, 232],
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dBg = roundedRectSdf(x + 0.5, y + 0.5, hw, hw, hw, hw, corner);
      const aBg = Math.max(0, Math.min(1, 0.5 - dBg));
      if (aBg <= 0) continue;

      // Teal gradient #14B8A6 -> #0F766E
      const t = (x + y) / (2 * size);
      const br = Math.round(20 * (1 - t) + 15 * t);
      const bg = Math.round(184 * (1 - t) + 118 * t);
      const bb = Math.round(166 * (1 - t) + 110 * t);

      rgba[idx] = br;
      rgba[idx + 1] = bg;
      rgba[idx + 2] = bb;
      rgba[idx + 3] = Math.round(aBg * 255);

      const px = (x + 0.5) / s;
      const py = (y + 0.5) / s;

      // Draw white cart stroke (width 28)
      let minCart = Infinity;
      for (const [ax, ay, bx, by] of cartSegs) {
        minCart = Math.min(minCart, distToSegment(px, py, ax, ay, bx, by));
      }
      const aCart = Math.max(0, Math.min(1, (14 - minCart) * s + 0.5));
      if (aCart > 0) blendPixel(rgba, idx, 255, 255, 255, aCart * aBg);

      // Draw wheels
      const w1 = Math.hypot(px - 222, py - 388);
      const w2 = Math.hypot(px - 348, py - 388);
      const aWheel = Math.max(0, Math.min(1, (22 - Math.min(w1, w2)) * s + 0.5));
      if (aWheel > 0) blendPixel(rgba, idx, 255, 255, 255, aWheel * aBg);

      // Draw soft mint checkmark #CCFBF1
      let minCheck = Infinity;
      for (const [ax, ay, bx, by] of checkSegs) {
        minCheck = Math.min(minCheck, distToSegment(px, py, ax, ay, bx, by));
      }
      const aCheck = Math.max(0, Math.min(1, (13 - minCheck) * s + 0.5));
      if (aCheck > 0) blendPixel(rgba, idx, 204, 251, 241, aCheck * aBg);
    }
  }
  return encodePng(size, size, rgba);
}

const outDir = path.resolve('public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIcon(180, true));
console.log('Generated icons in public/: pwa-192x192.png, pwa-512x512.png, apple-touch-icon.png');
