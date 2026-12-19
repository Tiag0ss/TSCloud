"use client";

function hashSeed(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextBits(seed: number) {
  return Math.imul(seed ^ (seed >>> 13), 1274126177) >>> 0;
}

function identiconCells(seed: number) {
  const cells: boolean[] = [];
  let bits = seed || 1;
  let filled = 0;
  for (let i = 0; i < 15; i += 1) {
    bits = nextBits(bits);
    const on = (bits & 3) !== 0;
    cells.push(on);
    if (on) filled += i % 3 === 2 ? 1 : 2;
  }
  if (filled < 8) {
    for (let i = 0; i < 15 && filled < 8; i += 1) {
      if (!cells[i]) {
        cells[i] = true;
        filled += i % 3 === 2 ? 1 : 2;
      }
    }
  }
  return cells;
}

export function UserAvatar({ name, size = 36 }: { name: string; size?: number }) {
  const seed = hashSeed(name.trim().toLowerCase() || "tscloud");
  const hue = seed % 360;
  const hueAlt = (hue + 42 + (seed % 70)) % 360;
  const cells = identiconCells(seed);
  const fg = `oklch(0.46 0.16 ${hue})`;
  const bg = `oklch(0.92 0.05 ${hueAlt})`;

  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 overflow-hidden rounded-full ring-1 ring-foreground/10"
      style={{ width: size, height: size, background: bg }}
    >
      <svg viewBox="0 0 5 5" width={size} height={size} className="block">
        {cells.map((on, index) => {
          if (!on) return null;
          const col = index % 3;
          const row = Math.floor(index / 3);
          return (
            <g key={index} fill={fg}>
              <rect x={col} y={row} width="1" height="1" />
              {col < 2 ? <rect x={4 - col} y={row} width="1" height="1" /> : null}
            </g>
          );
        })}
      </svg>
    </span>
  );
}
