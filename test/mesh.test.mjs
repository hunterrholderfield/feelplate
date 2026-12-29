import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { layout } from '../src/layout.js';
import { buildPiece, toStl } from '../src/mesh.js';
import { readPanel } from '../src/panel.js';
import { flatten, isConvex, project, squareToQuad } from '../src/warp.js';

const example = async (name) => readPanel(JSON.parse(await readFile(new URL(`../panels/example-${name}.json`, import.meta.url), 'utf8')));

test('every solid is closed and faces outwards', async () => {
  for (const name of ['microwave', 'washer']) {
    for (const style of ['window', 'cap']) {
      const panel = await example(name);
      panel.options.style = style;
      const plan = layout(panel);
      for (const piece of plan.pieces) {
        const { sheet, raised } = buildPiece(plan, piece);
        for (const triangles of [sheet, raised]) {
          const edges = new Map();
          let volume = 0;
          const key = (v) => v.map((n) => n.toFixed(5)).join();
          for (const [a, b, c] of triangles) {
            for (const [p, q] of [[a, b], [b, c], [c, a]]) edges.set(`${key(p)}|${key(q)}`, (edges.get(`${key(p)}|${key(q)}`) ?? 0) + 1);
            volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
          }
          for (const [edge, count] of edges) assert.equal(edges.get(edge.split('|').reverse().join('|')), count, 'each edge has a partner');
          assert.ok(volume > 0);
          for (const v of triangles.flat()) assert.ok(v[2] >= 0 && v[0] >= -1e-6 && v[0] <= piece.w + 1e-6 && v[1] >= -1e-6 && v[1] <= piece.h + 1e-6);
        }
      }
    }
  }
});
test('very thin buttons still make closed solids', () => {
  const panel = readPanel({ format: 'feelplate-panel', version: 1, width: 100, height: 60, buttons: [{ x: 5, y: 33.2, w: 30, h: 3, name: 'a', place: 'none' }] });
  const plan = layout(panel);
  const { sheet, raised } = buildPiece(plan, plan.pieces[0]);
  for (const t of [...sheet, ...raised]) {
    const points = new Set(t.map((v) => v.map(Math.fround).join()));
    assert.equal(points.size, 3);
  }
});
test('STL has the right size and count', () => {
  const stl = toStl([[[0, 0, 0], [1, 0, 0], [0, 1, 0]]]);
  assert.equal(stl.byteLength, 134);
  assert.equal(new DataView(stl).getUint32(80, true), 1);
  assert.equal(new DataView(stl).getFloat32(92, true), 1);
});
test('photo corners map exactly', () => {
  const quad = [[420, 260], [1290, 330], [1230, 1700], [480, 1790]];
  const m = squareToQuad(quad);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => project(m, u, v).forEach((n, k) => assert.ok(Math.abs(n - quad[i][k]) < 1e-6)));
  assert.ok(isConvex(quad));
  assert.ok(!isConvex([quad[1], quad[0], quad[2], quad[3]]));
});
test('flattening an upright photo leaves it alone', () => {
  const data = new Uint8ClampedArray(8 * 8 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 7) % 256));
  const out = flatten({ data, width: 8, height: 8 }, [[0, 0], [8, 0], [8, 8], [0, 8]], 8, 8);
  assert.deepEqual([...out], [...data]);
});
