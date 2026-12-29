// Builds the solid shapes. Every part is a closed solid that overlaps the sheet slightly;
// slicers join overlapping solids when they load the file.
import earcut from '../vendor/earcut.js';
import { BRAILLE, outline, sheetOutline } from './layout.js';

const area = (ring) => ring.reduce((sum, [x, y], i) => {
  const [nx, ny] = ring[(i + 1) % ring.length];
  return sum + x * ny - nx * y;
}, 0) / 2;
const facing = (ring, positive) => (area(ring) > 0 === positive ? ring : [...ring].reverse());

/** Flat shape with holes, raised from z0 to z1. Rings are [x, y] with y pointing up. */
function extrude(out, outer, holes, z0, z1) {
  const rings = [facing(outer, true), ...holes.map((h) => facing(h, false))];
  const flat = [];
  const starts = [];
  let count = 0;
  rings.forEach((ring, i) => {
    if (i) starts.push(count);
    for (const p of ring) flat.push(p[0], p[1]);
    count += ring.length;
  });
  const at = (i, z) => [flat[2 * i], flat[2 * i + 1], z];
  const tris = earcut(flat, starts);
  for (let i = 0; i < tris.length; i += 3) {
    let [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
    const [p, q, r] = [at(a, 0), at(b, 0), at(c, 0)];
    if ((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]) < 0) [b, c] = [c, b];
    out.push([at(a, z1), at(b, z1), at(c, z1)], [at(a, z0), at(c, z0), at(b, z0)]);
  }
  for (const ring of rings) {
    ring.forEach(([x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length];
      out.push([[x, y, z0], [nx, ny, z0], [nx, ny, z1]], [[x, y, z0], [nx, ny, z1], [x, y, z1]]);
    });
  }
}

/** A round dot: a short post sunk into the surface below, with a domed top. */
function dome(out, cx, cy, radius, z, height, sink) {
  const sides = 20;
  const rings = [[radius, z - sink]];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    rings.push([radius * Math.cos(a), z + height * Math.sin(a)]);
  }
  const p = ([r, h], k) => {
    const a = ((k % sides) / sides) * 2 * Math.PI;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a), h];
  };
  const top = [cx, cy, z + height];
  const bottom = [cx, cy, z - sink];
  for (let k = 0; k < sides; k++) {
    out.push([bottom, p(rings[0], k + 1), p(rings[0], k)]);
    for (let i = 0; i + 1 < rings.length; i++) {
      out.push([p(rings[i], k), p(rings[i], k + 1), p(rings[i + 1], k + 1)], [p(rings[i], k), p(rings[i + 1], k + 1), p(rings[i + 1], k)]);
    }
    out.push([p(rings.at(-1), k), p(rings.at(-1), k + 1), top]);
  }
}

const grow = (r, by) => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });
const holds = (piece, r) => {
  const [x, y] = [r.x + r.w / 2, r.y + r.h / 2];
  return x >= piece.x && x < piece.x + piece.w && y >= piece.y && y < piece.y + piece.h;
};

/** Triangles for one piece, as { sheet, raised }, sitting on z = 0 with x and y from 0. */
export function buildPiece(plan, piece) {
  const { thickness: t, rimHeight, dotHeight } = plan.options;
  const up = (ring) => ring.map(([x, y]) => [x - piece.x, piece.y + piece.h - y]);
  const shape = (it, by) => up(outline(grow(it.hole, by), it.b.shape, 2 + by));
  const sheet = [];
  const raised = [];
  const mine = plan.items.filter((it) => holds(piece, it.b));

  // The hole in the sheet stops halfway under the rim, so rim and sheet overlap.
  const holes = mine.filter((it) => !it.cap).map((it) => shape(it, it.rim / 2));
  extrude(sheet, up(sheetOutline(plan, piece)), holes, 0, t);

  const point = (x, y) => [x - piece.x, piece.y + piece.h - y];
  for (const it of mine) {
    const { b, cap, rim } = it;
    if (cap) {
      extrude(raised, shape(it, 0), [], 0, t + rimHeight);
      if (b.homing) dome(raised, ...point(b.x + b.w / 2, b.y + b.h / 2), Math.min(1.6, b.w / 4, b.h / 4), t + rimHeight, 1.2, 0.3);
    } else if (rim) {
      extrude(raised, shape(it, rim), [shape(it, 0)], 0, t + rimHeight * (b.homing ? 2 : 1));
    }
  }
  for (const l of plan.labels.filter((l) => holds(piece, l.box))) {
    const z = l.onCap ? t + rimHeight : t;
    for (const [x, y] of l.dots) dome(raised, ...point(x, y), BRAILLE.dot / 2, z, dotHeight, Math.min(0.3, t / 2));
  }
  return { sheet, raised };
}

/** Binary STL, in millimetres. */
export function toStl(triangles, name = 'Feelplate') {
  const buffer = new ArrayBuffer(84 + triangles.length * 50);
  const view = new DataView(buffer);
  [...`${name} (millimetres)`.replace(/[^\x20-\x7e]/g, '').slice(0, 79)].forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
  view.setUint32(80, triangles.length, true);
  let at = 84;
  for (const tri of triangles) {
    for (const v of [normal(tri), ...tri]) for (const n of v) { view.setFloat32(at, n, true); at += 4; }
    at += 2;
  }
  return buffer;
}

export function normal([a, b, c]) {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const len = Math.hypot(...n) || 1;
  return n.map((v) => v / len);
}
