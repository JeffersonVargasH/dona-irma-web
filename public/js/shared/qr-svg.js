/**
 * Generador minimalista de código QR (ISO/IEC 18004, Byte Mode, ECC-L, Versiones 1..6)
 * Sin dependencias ni llamadas a terceros. Soporta hasta 134 bytes UTF-8.
 */

const VERSION_SPEC = [
  null,
  { size: 21, dataCodewords: 19, ecCodewords: 7, blocks: 1, align: [] },
  { size: 25, dataCodewords: 34, ecCodewords: 10, blocks: 1, align: [6, 18] },
  { size: 29, dataCodewords: 55, ecCodewords: 15, blocks: 1, align: [6, 22] },
  { size: 33, dataCodewords: 80, ecCodewords: 20, blocks: 1, align: [6, 26] },
  { size: 37, dataCodewords: 108, ecCodewords: 26, blocks: 1, align: [6, 30] },
  { size: 41, dataCodewords: 136, ecCodewords: 18, blocks: 2, align: [6, 34] }
];

// Format info bits for ECC Level L (01) and Mask 0..7 (precomputed BCH + XOR 0x5412)
const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGaloisField() {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Array(ecLen).fill(0);
  for (const b of data) {
    const factor = b ^ res.shift();
    res.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i += 1) {
        res[i] ^= gfMul(gen[i + 1], factor);
      }
    }
  }
  return res;
}

function encodeByteData(bytes, totalDataCodewords) {
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalDataCodewords * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }

  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < totalDataCodewords) {
    codewords.push(pads[padIdx % 2]);
    padIdx += 1;
  }
  return codewords;
}

function buildCodewords(bytes, spec) {
  const data = encodeByteData(bytes, spec.dataCodewords);
  const blockSize = spec.dataCodewords / spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];

  for (let b = 0; b < spec.blocks; b += 1) {
    const slice = data.slice(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, spec.ecCodewords));
  }

  const result = [];
  for (let i = 0; i < blockSize; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) result.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecCodewords; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) result.push(ecBlocks[b][i]);
  }
  return result;
}

export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  let version = 0;
  for (let v = 1; v < VERSION_SPEC.length; v += 1) {
    if (bytes.length + 2 <= VERSION_SPEC[v].dataCodewords) {
      version = v;
      break;
    }
  }
  if (!version) {
    throw new Error('URL demasiado larga para código QR compacto.');
  }

  const spec = VERSION_SPEC[version];
  const n = spec.size;
  const modules = Array.from({ length: n }, () => new Array(n).fill(false));
  const isFunc = Array.from({ length: n }, () => new Array(n).fill(false));

  const setFunc = (r, c, dark) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    modules[r][c] = dark;
    isFunc[r][c] = true;
  };

  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const dark =
          dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(top + dr, left + dc, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  for (let i = 8; i < n - 8; i += 1) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  if (spec.align.length >= 2) {
    const center = spec.align[1];
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
        setFunc(center + dr, center + dc, dark);
      }
    }
  }

  // Reserve format info modules
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = n - 8; i < n; i += 1) {
    setFunc(8, i, false);
    setFunc(i, 8, false);
  }
  setFunc(n - 8, 8, true); // Dark module

  const codewords = buildCodewords(bytes, spec);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;

  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < n; step += 1) {
      const r = upward ? n - 1 - step : step;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx += 1;
        }
        // Mask 0: (r + c) % 2 === 0
        if ((r + c) % 2 === 0) dark = !dark;
        modules[r][c] = dark;
      }
    }
  }

  // Write format info (ECC L, Mask 0)
  const fmt = FORMAT_BITS_L[0];
  for (let i = 0; i <= 5; i += 1) setFunc(8, i, ((fmt >>> (14 - i)) & 1) === 1);
  setFunc(8, 7, ((fmt >>> 8) & 1) === 1);
  setFunc(8, 8, ((fmt >>> 7) & 1) === 1);
  setFunc(7, 8, ((fmt >>> 6) & 1) === 1);
  for (let i = 0; i <= 5; i += 1) setFunc(5 - i, 8, ((fmt >>> (5 - i)) & 1) === 1);

  for (let i = 0; i < 8; i += 1) setFunc(8, n - 1 - i, ((fmt >>> i) & 1) === 1);
  for (let i = 0; i < 7; i += 1) setFunc(n - 7 + i, 8, ((fmt >>> (14 - i)) & 1) === 1);

  return modules;
}

export function buildQrSvgString(text, { darkColor = '#263529', lightColor = '#FFFFFF', quietZone = 4 } = {}) {
  const matrix = generateQrMatrix(text);
  const n = matrix.length;
  const total = n + quietZone * 2;
  const rects = [];

  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r][c]) {
        rects.push(`<rect x="${c + quietZone}" y="${r + quietZone}" width="1" height="1" />`);
      }
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="240" height="240" shape-rendering="crispEdges" role="img" aria-label="Código QR de la tienda">`,
    `<rect width="${total}" height="${total}" fill="${lightColor}" />`,
    `<g fill="${darkColor}">`,
    rects.join(''),
    '</g></svg>'
  ].join('');
}
