import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createAtomIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const a = size * 0.34;
  const b = size * 0.135;
  const halfStroke = size * 0.022;
  const coreRadius = size * 0.072;
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  const rot = angles.map((t) => ({ cos: Math.cos(t), sin: Math.sin(t) }));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    const tGrad = y / (size - 1);
    const bgR = Math.round(14 * (1 - tGrad) + 11 * tGrad);
    const bgG = Math.round(116 * (1 - tGrad) + 79 * tGrad);
    const bgB = Math.round(144 * (1 - tGrad) + 99 * tGrad);

    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;

      let orbitAlpha = 0;
      for (const { cos, sin } of rot) {
        const u = dx * cos + dy * sin;
        const v = -dx * sin + dy * cos;
        const k = Math.hypot(u / a, v / b);
        const grad = Math.hypot(u / (a * a), v / (b * b));
        const dist = k < 1e-6 || grad < 1e-6 ? b : (Math.abs(k - 1) * k) / grad;
        const alpha = Math.max(0, Math.min(1, 0.5 + halfStroke - dist));
        if (alpha > orbitAlpha) orbitAlpha = alpha;
      }

      const coreDist = Math.hypot(dx, dy);
      const coreAlpha = Math.max(0, Math.min(1, 0.5 + coreRadius - coreDist));

      let r = bgR;
      let g = bgG;
      let bl = bgB;

      if (orbitAlpha > 0) {
        const oa = orbitAlpha * 0.92;
        r = Math.round(r * (1 - oa) + 230 * oa);
        g = Math.round(g * (1 - oa) + 244 * oa);
        bl = Math.round(bl * (1 - oa) + 245 * oa);
      }

      if (coreAlpha > 0) {
        r = Math.round(r * (1 - coreAlpha) + 255 * coreAlpha);
        g = Math.round(g * (1 - coreAlpha) + 255 * coreAlpha);
        bl = Math.round(bl * (1 - coreAlpha) + 255 * coreAlpha);
      }

      const idx = rowStart + 1 + x * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = bl;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', deflateSync(raw)),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/apple-touch-icon.png', createAtomIconPng(180));
writeFileSync('public/icons/icon-192.png', createAtomIconPng(192));
writeFileSync('public/icons/icon-512.png', createAtomIconPng(512));

writeFileSync(
  'public/icon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0E7490"/>
      <stop offset="100%" stop-color="#0B4F63"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <g fill="none" stroke="#E6F4F5" stroke-width="22" stroke-opacity="0.92">
    <ellipse cx="256" cy="256" rx="174" ry="69"/>
    <ellipse cx="256" cy="256" rx="174" ry="69" transform="rotate(60 256 256)"/>
    <ellipse cx="256" cy="256" rx="174" ry="69" transform="rotate(120 256 256)"/>
  </g>
  <circle cx="256" cy="256" r="37" fill="#FFFFFF"/>
</svg>\n`
);

console.log('Иконки созданы в public/icons/ и public/icon.svg');