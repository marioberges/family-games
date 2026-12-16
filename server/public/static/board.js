// Drawing dominoes as SVG: one tile, or the whole line on the table.
// The line is laid out from the first tile outwards: each arm runs to the
// edge, then turns and continues on the next row, like a snake.

const PIPS = {
  0: [],
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.27, 0.5], [0.27, 0.75], [0.73, 0.25], [0.73, 0.5], [0.73, 0.75]],
};

const f = (n) => Math.round(n * 1000) / 1000;

// Pips for value n inside the unit square at (x, y); turned a quarter for
// horizontal halves so sixes read across the tile, as on real dominoes.
function pips(n, x, y, across) {
  return PIPS[n].map(([px, py]) => {
    const [cx, cy] = across ? [py, px] : [px, py];
    return `<circle cx="${f(x + cx)}" cy="${f(y + cy)}" r="0.085" class="pip"/>`;
  }).join('');
}

// One tile, face up, in unit space: a then b, left to right or top to bottom.
function tileShape(x, y, w, h, a, b, cls = '') {
  const vertical = h > w;
  const half2 = vertical ? [x, y + 1] : [x + 1, y];
  const line = vertical
    ? `<line x1="${f(x + 0.18)}" y1="${f(y + 1)}" x2="${f(x + w - 0.18)}" y2="${f(y + 1)}" class="mid"/>`
    : `<line x1="${f(x + 1)}" y1="${f(y + 0.18)}" x2="${f(x + 1)}" y2="${f(y + h - 0.18)}" class="mid"/>`;
  return `<g class="tile ${cls}"><rect x="${f(x + 0.03)}" y="${f(y + 0.03)}" width="${f(w - 0.06)}" height="${f(h - 0.06)}" rx="0.14" class="face"/>`
    + line + pips(a, x, y, !vertical) + pips(b, half2[0], half2[1], !vertical) + '</g>';
}

// A single upright tile for a hand.
export function tileSVG(a, b, { label = `${a} and ${b}` } = {}) {
  return `<svg class="domino" viewBox="-0.04 -0.04 1.08 2.08" role="img" aria-label="${label}">${tileShape(0, 0, 1, 2, a, b)}</svg>`;
}

// A face-down tile, for counting what others hold.
export function backSVG() {
  return '<svg class="domino back" viewBox="-0.04 -0.04 1.08 2.08" aria-hidden="true"><rect x="0.03" y="0.03" width="0.94" height="1.94" rx="0.14" class="backface"/></svg>';
}

// Positions for every tile in the line, in unit space (a tile is 2 x 1).
export function layout(line, root, { half = 9.5, gap = 0.08, rowStep = 2.7 } = {}) {
  if (!line.length) return { tiles: [], bends: [] };
  const tiles = new Array(line.length);
  const bends = [];
  const r = line[root];
  const rd = r[0] === r[1];
  tiles[root] = rd ? { x: -0.5, y: -1, w: 1, h: 2, a: r[0], b: r[1] } : { x: -1, y: -0.5, w: 2, h: 1, a: r[0], b: r[1] };

  const arm = (indices, side) => {
    let dir = side, row = 0;
    let cursor = side > 0 ? tiles[root].x + tiles[root].w + gap : tiles[root].x - gap;
    for (const i of indices) {
      const t = line[i];
      const [inner, outer] = side > 0 ? [t[0], t[1]] : [t[1], t[0]];
      const dbl = inner === outer;
      const w = dbl ? 1 : 2, h = dbl ? 2 : 1;
      if ((dir > 0 && cursor + w > half) || (dir < 0 && cursor - w < -half)) {
        const fromRow = row, out = dir;
        row += side; dir = -dir;
        cursor = dir > 0 ? -half : half;
        bends.push({ x: out * half, y1: fromRow * rowStep, y2: row * rowStep, out });
      }
      const cy = row * rowStep;
      const x = dir > 0 ? cursor : cursor - w;
      cursor = dir > 0 ? cursor + w + gap : cursor - w - gap;
      // Read along the direction of travel, so touching numbers meet.
      const [a, b] = dir > 0 ? [inner, outer] : [outer, inner];
      tiles[i] = dbl ? { x, y: cy - 1, w, h, a, b } : { x, y: cy - 0.5, w, h, a, b };
    }
  };
  arm(line.map((_, i) => i).slice(root + 1), +1);
  arm(line.map((_, i) => i).slice(0, root).reverse(), -1);
  return { tiles, bends };
}

export function boardSVG(line, root, { last = null, half } = {}) {
  const { tiles, bends } = layout(line, root, half ? { half } : {});
  if (!tiles.length) return '';
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const t of tiles) { minX = Math.min(minX, t.x); minY = Math.min(minY, t.y); maxX = Math.max(maxX, t.x + t.w); maxY = Math.max(maxY, t.y + t.h); }
  for (const b of bends) { minX = Math.min(minX, b.x - 0.9); maxX = Math.max(maxX, b.x + 0.9); }
  const m = 0.7;
  const vb = [minX - m, minY - m, maxX - minX + 2 * m, maxY - minY + 2 * m].map(f).join(' ');
  const lastIndex = last == null ? -1 : last;
  const body = bends.map((b) => {
    const k = 0.9 * b.out;
    return `<path d="M${f(b.x)} ${f(b.y1)} C ${f(b.x + k)} ${f(b.y1)}, ${f(b.x + k)} ${f(b.y2)}, ${f(b.x)} ${f(b.y2)}" class="bend"/>`;
  }).join('') + tiles.map((t, i) => tileShape(t.x, t.y, t.w, t.h, t.a, t.b, i === lastIndex ? 'last' : '')).join('');
  return `<svg class="board" viewBox="${vb}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${line.length} tiles on the table">${body}</svg>`;
}

// Where in the line the most recent play landed (for the highlight).
export function lastIndex(view) {
  const ev = [...view.events].reverse().find((e) => e.k === 'play');
  if (!ev) return null;
  return ev.e === 'L' ? 0 : view.line.length - 1;
}
