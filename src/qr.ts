/**
 * Minimal, zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level L, Versions 1–6).
 * Sufficient for museum artwork URLs up to 134 bytes (used for temporary "Send to Phone" QR codes).
 */

type VersionSpec = {
  version: number;
  size: number;
  dataCodewords: number;
  eccPerBlock: number;
  blocks: number;
  align: number[];
};

const VERSIONS: readonly VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, eccPerBlock: 7, blocks: 1, align: [] },
  { version: 2, size: 25, dataCodewords: 34, eccPerBlock: 10, blocks: 1, align: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, eccPerBlock: 15, blocks: 1, align: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, eccPerBlock: 20, blocks: 1, align: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, eccPerBlock: 26, blocks: 1, align: [6, 30] },
  { version: 6, size: 41, dataCodewords: 136, eccPerBlock: 18, blocks: 2, align: [6, 34] },
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: readonly number[], eccLen: number): number[] {
  const gen = rsGeneratorPoly(eccLen);
  const rem = new Array<number>(eccLen).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.shift();
    rem.push(0);
    if (factor !== 0) {
      for (let i = 0; i < eccLen; i++) {
        rem[i] ^= gfMul(gen[i + 1], factor);
      }
    }
  }
  return rem;
}

/** Properly encodes full Unicode scalar values (including astral surrogate pairs) to UTF-8 bytes. */
function encodeUtf8Bytes(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.codePointAt(i)!;
    if (code > 0xffff) {
      i += 1; // Advance past low surrogate
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return bytes;
}

/** Format bits for ECC Level L (01) and Mask 0 (000): BCH(15,5) ^ 0x5412 = 0x77C4. */
const FORMAT_BITS_L_MASK0 = 0x77c4;

/**
 * Generates a scannable QR code boolean matrix (`true` = dark module) for `text`.
 * Returns `null` if the URL exceeds Version 6 Byte-mode capacity (134 bytes).
 */
export function generateQrMatrix(text: string): boolean[][] | null {
  const bytes = encodeUtf8Bytes(text);
  // Byte mode overhead: 4-bit mode + 8-bit length + 4-bit terminator -> 2 bytes minimum
  const spec = VERSIONS.find((v) => bytes.length + 2 <= v.dataCodewords);
  if (!spec) return null;

  // 1. Build bit buffer
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.dataCodewords * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < spec.dataCodewords) {
    codewords.push(pads[padIdx++ % 2]);
  }

  // 2. Split into blocks, compute Reed-Solomon ECC, and interleave
  const blockDataSize = Math.floor(spec.dataCodewords / spec.blocks);
  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = codewords.slice(b * blockDataSize, (b + 1) * blockDataSize);
    dataBlocks.push(slice);
    eccBlocks.push(rsComputeEcc(slice, spec.eccPerBlock));
  }

  const finalCodewords: number[] = [];
  for (let i = 0; i < blockDataSize; i++) {
    for (let b = 0; b < spec.blocks; b++) finalCodewords.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.eccPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalCodewords.push(eccBlocks[b][i]);
  }

  // 3. Allocate matrix & function-module mask
  const n = spec.size;
  const modules: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const isFunction: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    modules[r][c] = dark;
    isFunction[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  if (spec.align.length >= 2) {
    for (const rCenter of spec.align) {
      for (const cCenter of spec.align) {
        if (isFunction[rCenter][cCenter]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFn(rCenter + dr, cCenter + dc, dark);
          }
        }
      }
    }
  }

  // Dark module & reserve format info strips
  setFn(4 * spec.version + 9, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = n - 8; i < n; i++) {
    isFunction[8][i] = true;
    isFunction[i][8] = true;
  }

  // 4. Zig-zag place data bits with Mask 0 ((r + c) % 2 === 0)
  const finalBits: number[] = [];
  for (const byte of finalCodewords) {
    for (let i = 7; i >= 0; i--) finalBits.push((byte >> i) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunction[r][c]) continue;
        const bit = bitIdx < finalBits.length ? finalBits[bitIdx++] : 0;
        const masked = (r + c) % 2 === 0 ? bit ^ 1 : bit;
        modules[r][c] = masked === 1;
      }
    }
    upward = !upward;
  }

  // 5. Write format info (ECC L, Mask 0)
  for (let i = 0; i <= 5; i++) setFn(8, i, ((FORMAT_BITS_L_MASK0 >> (14 - i)) & 1) === 1);
  setFn(8, 7, ((FORMAT_BITS_L_MASK0 >> 8) & 1) === 1);
  setFn(8, 8, ((FORMAT_BITS_L_MASK0 >> 7) & 1) === 1);
  setFn(7, 8, ((FORMAT_BITS_L_MASK0 >> 6) & 1) === 1);
  for (let i = 9; i < 15; i++) setFn(14 - i, 8, ((FORMAT_BITS_L_MASK0 >> (14 - i)) & 1) === 1);

  for (let i = 0; i < 8; i++) setFn(8, n - 1 - i, ((FORMAT_BITS_L_MASK0 >> i) & 1) === 1);
  for (let i = 8; i < 15; i++) setFn(n - 15 + i, 8, ((FORMAT_BITS_L_MASK0 >> i) & 1) === 1);

  return modules;
}
