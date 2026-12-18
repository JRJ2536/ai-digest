#!/usr/bin/env node
// 生成 PWA 图标（纯 Node，无依赖）：印泥红方底 + 内圈白描边（呼应主页印章）
// 用法：node scripts/make-icons.mjs   -> 生成 docs/icons/icon-{180,192,512}.png
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "..", "docs", "icons");

// ---- 最小 PNG 编码器（RGBA 8bit） ----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function png(size, pixelAt) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixelAt(x, y, size);
      row.writeUInt32BE(((r << 24) | (g << 16) | (b << 8) | a) >>> 0, 1 + x * 4);
    }
    rows.push(row);
  }
  const idat = zlib.deflateSync(Buffer.concat(rows), { level: 9 });
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

// ---- 图标像素：红底 + 内圈白描边 ----
const SEAL = [0x9e, 0x31, 0x28]; // 印泥红
const WHITE = [0xf7, 0xf6, 0xf2]; // 纸白
const pixelAt = (x, y, s) => {
  const inset = Math.round(s * 0.13); // 描边内缩
  const ring = Math.max(2, Math.round(s * 0.035)); // 描边粗细
  const dx = Math.min(x - inset, s - 1 - inset - x); // 距内框左/右边的距离
  const dy = Math.min(y - inset, s - 1 - inset - y);
  if (x >= inset && y >= inset && x <= s - 1 - inset && y <= s - 1 - inset && (dx < ring || dy < ring)) {
    return [...WHITE, 235];
  }
  return [...SEAL, 255];
};

fs.mkdirSync(outDir, { recursive: true });
for (const size of [180, 192, 512]) {
  const buf = png(size, pixelAt);
  const file = path.join(outDir, `icon-${size}.png`);
  fs.writeFileSync(file, buf);
  console.log(`生成 ${file}（${size}x${size}，${buf.length} 字节）`);
}
