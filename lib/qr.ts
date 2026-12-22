const ECC_M_BLOCKS: Array<{ total: number; data: number; ecc: number; groups: Array<[number, number]> }> = [
  { total: 26, data: 16, ecc: 10, groups: [[1, 16]] },
  { total: 44, data: 28, ecc: 16, groups: [[1, 28]] },
  { total: 70, data: 44, ecc: 26, groups: [[1, 44]] },
  { total: 100, data: 64, ecc: 18, groups: [[2, 32]] },
  { total: 134, data: 86, ecc: 24, groups: [[2, 43]] },
  { total: 172, data: 108, ecc: 16, groups: [[4, 27]] },
  { total: 196, data: 124, ecc: 18, groups: [[4, 31]] },
  { total: 242, data: 154, ecc: 22, groups: [[2, 38], [2, 39]] },
  { total: 292, data: 182, ecc: 22, groups: [[3, 36], [2, 37]] },
  { total: 346, data: 216, ecc: 26, groups: [[4, 43], [1, 44]] },
];

const ALIGNMENT = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

function gfMul(left: number, right: number) {
  let result = 0;
  let a = left;
  let b = right;
  while (b > 0) {
    if (b & 1) result ^= a;
    a <<= 1;
    if (a & 0x100) a ^= 0x11d;
    b >>= 1;
  }
  return result;
}

function rsDivisor(degree: number) {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 2);
  }
  return result;
}

function rsRemainder(data: number[], divisor: number[]) {
  const result = new Array<number>(divisor.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.shift();
    result.push(0);
    for (let i = 0; i < divisor.length; i++) result[i] ^= gfMul(divisor[i], factor);
  }
  return result;
}

function chooseVersion(byteLength: number) {
  for (let version = 1; version <= 10; version++) {
    const countBits = version < 10 ? 8 : 16;
    const bits = 4 + countBits + byteLength * 8;
    if (bits <= ECC_M_BLOCKS[version - 1].data * 8) return version;
  }
  return null;
}

function encodeData(text: string, version: number) {
  const bytes = Buffer.from(text, "utf8");
  const info = ECC_M_BLOCKS[version - 1];
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  const capacity = info.data * 8;
  push(0, Math.min(4, capacity - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((sum, bit) => (sum << 1) | bit, 0));
  }
  for (let pad = 0xec; data.length < info.data; pad ^= 0xec ^ 0x11) data.push(pad);
  return data;
}

function addEcc(data: number[], version: number) {
  const info = ECC_M_BLOCKS[version - 1];
  const divisor = rsDivisor(info.ecc);
  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let offset = 0;
  for (const [count, size] of info.groups) {
    for (let i = 0; i < count; i++) {
      const block = data.slice(offset, offset + size);
      offset += size;
      dataBlocks.push(block);
      eccBlocks.push(rsRemainder(block, divisor));
    }
  }
  const result: number[] = [];
  const interleave = (blocks: number[][]) => {
    const max = Math.max(...blocks.map((block) => block.length));
    for (let i = 0; i < max; i++) {
      for (const block of blocks) {
        if (i < block.length) result.push(block[i]);
      }
    }
  };
  interleave(dataBlocks);
  interleave(eccBlocks);
  return result;
}

function sizeOf(version: number) {
  return version * 4 + 17;
}

function reservedMask(version: number) {
  const size = sizeOf(version);
  const reserved = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const mark = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < size && y < size) reserved[y][x] = true;
  };
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      mark(i, j);
      mark(size - 1 - i, j);
      mark(i, size - 1 - j);
    }
  }
  for (let i = 0; i < size; i++) {
    mark(6, i);
    mark(i, 6);
  }
  for (let i = 0; i <= 8; i++) {
    if (i === 6) continue;
    mark(8, i);
    mark(i, 8);
  }
  mark(8, 8);
  for (let i = 0; i < 8; i++) mark(size - 1 - i, 8);
  for (let i = 0; i < 7; i++) mark(8, size - 1 - i);
  for (const y of ALIGNMENT[version - 1]) {
    for (const x of ALIGNMENT[version - 1]) {
      if ((x === 6 && y === 6) || (x === 6 && y === size - 7) || (x === size - 7 && y === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) mark(x + dx, y + dy);
      }
    }
  }
  if (version >= 7) {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        mark(size - 11 + j, i);
        mark(i, size - 11 + j);
      }
    }
  }
  mark(8, size - 8);
  return reserved;
}

function drawFunctionPatterns(modules: boolean[][], version: number) {
  const size = modules.length;
  const set = (x: number, y: number, dark: boolean) => {
    modules[y][x] = dark;
  };
  const finder = (ox: number, oy: number) => {
    for (let y = -1; y <= 7; y++) {
      for (let x = -1; x <= 7; x++) {
        const xx = ox + x;
        const yy = oy + y;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        const dark = x >= 0 && x <= 6 && y >= 0 && y <= 6 && (x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4));
        set(xx, yy, dark);
      }
    }
  };
  finder(0, 0);
  finder(size - 7, 0);
  finder(0, size - 7);
  for (let i = 0; i < size; i++) {
    if (!modules[6][i] && i !== 6) set(i, 6, i % 2 === 0);
    if (!modules[i][6] && i !== 6) set(6, i, i % 2 === 0);
  }
  for (const y of ALIGNMENT[version - 1]) {
    for (const x of ALIGNMENT[version - 1]) {
      if ((x === 6 && y === 6) || (x === 6 && y === size - 7) || (x === size - 7 && y === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  set(8, size - 8, true);
  if (version >= 7) {
    let bits = version;
    for (let i = 0; i < 12; i++) bits = (bits << 1) ^ ((bits >>> 11) * 0x1f25);
    bits = (version << 12) | bits;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }
}

function drawFormat(modules: boolean[][], mask: number) {
  const size = modules.length;
  let bits = (0b00 << 3) | mask;
  let rem = bits;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  bits = ((bits << 10) | rem) ^ 0x5412;
  const get = (i: number) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) modules[i][8] = get(i);
  modules[7][8] = get(6);
  modules[8][8] = get(7);
  modules[8][7] = get(8);
  for (let i = 9; i < 15; i++) modules[8][14 - i] = get(i);
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = get(i);
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = get(i);
  modules[size - 8][8] = true;
}

function maskBit(mask: number, x: number, y: number) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function placeData(modules: boolean[][], reserved: boolean[][], data: number[], mask: number) {
  const size = modules.length;
  const bits: number[] = [];
  for (const byte of data) {
    for (let i = 7; i >= 0; i--) bits.push((byte >>> i) & 1);
  }
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (reserved[y][x] || index >= bits.length) continue;
        const dark = bits[index] === 1;
        modules[y][x] = maskBit(mask, x, y) ? !dark : dark;
        index += 1;
      }
    }
  }
}

function penalty(modules: boolean[][]) {
  const size = modules.length;
  let score = 0;
  const runScore = (line: boolean[]) => {
    let run = 1;
    for (let i = 1; i < line.length; i++) {
      if (line[i] === line[i - 1]) run += 1;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    if (run >= 5) score += run - 2;
  };
  for (let y = 0; y < size; y++) runScore(modules[y]);
  for (let x = 0; x < size; x++) runScore(modules.map((row) => row[x]));
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const dark = modules[y][x];
      if (dark === modules[y][x + 1] && dark === modules[y + 1][x] && dark === modules[y + 1][x + 1]) score += 3;
    }
  }
  const finder = [true, false, true, true, true, false, true, false, false, false, false];
  const hasFinder = (line: boolean[], start: number) => finder.every((bit, i) => line[start + i] === bit);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x <= size - 11; x++) {
      if (hasFinder(modules[y], x)) score += 40;
    }
  }
  for (let x = 0; x < size; x++) {
    const line = modules.map((row) => row[x]);
    for (let y = 0; y <= size - 11; y++) {
      if (hasFinder(line, y)) score += 40;
    }
  }
  let dark = 0;
  for (const row of modules) for (const cell of row) if (cell) dark += 1;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

function buildMatrix(text: string) {
  const bytes = Buffer.from(text, "utf8");
  const version = chooseVersion(bytes.length);
  if (!version) return null;
  const data = addEcc(encodeData(text, version), version);
  const size = sizeOf(version);
  const reserved = reservedMask(version);
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
    drawFunctionPatterns(modules, version);
    placeData(modules, reserved, data, mask);
    drawFormat(modules, mask);
    const score = penalty(modules);
    if (score < bestScore) {
      best = modules;
      bestScore = score;
    }
  }
  return best;
}

export function qrSvg(text: string) {
  const modules = buildMatrix(text);
  if (!modules) return null;
  const size = modules.length;
  const quiet = 4;
  const dim = size + quiet * 2;
  let path = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#fff"/><path fill="#000" d="${path}"/></svg>`;
}
