// Draws the app icon (indigo rounded square with a white paper plane) as PNGs, no dependencies.
// Run: node scripts/make-icons.mjs  → public/icon-192.png, public/icon-512.png
import { writeFileSync } from "fs";
import { deflateSync } from "zlib";

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (buf) => {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

// distance from point p to segment a-b
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

function icon(size) {
  const s = size / 512;
  const R = 112 * s;
  const stroke = 18 * s; // half of the 36px line
  const lines = [
    [376, 136, 224, 288],
    [376, 136, 280, 376],
    [280, 376, 224, 288],
    [224, 288, 136, 232],
    [136, 232, 376, 136],
  ].map((l) => l.map((v) => v * s));
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const SS = 4; // supersampling for smooth edges
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let bg = 0;
      let fg = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;
          // rounded square
          const cx = Math.min(Math.max(px, R), size - R);
          const cy = Math.min(Math.max(py, R), size - R);
          if (Math.hypot(px - cx, py - cy) > R) continue;
          bg++;
          if (lines.some(([ax, ay, bx, by]) => segDist(px, py, ax, ay, bx, by) <= stroke)) fg++;
        }
      const a = bg / (SS * SS);
      const f = bg ? fg / bg : 0;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = Math.round(0x4f + (255 - 0x4f) * f);
      raw[o + 1] = Math.round(0x46 + (255 - 0x46) * f);
      raw[o + 2] = Math.round(0xe5 + (255 - 0xe5) * f);
      raw[o + 3] = Math.round(a * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

for (const size of [192, 512]) {
  writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), icon(size));
  console.log(`public/icon-${size}.png`);
}
