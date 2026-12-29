import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { layout } from '../src/layout.js';
import { blankPanel, codes, describe, readPanel, writePanel } from '../src/panel.js';

const example = async (name = 'microwave') => readPanel(JSON.parse(await readFile(new URL(`../panels/example-${name}.json`, import.meta.url), 'utf8')));
const button = (id, x, y, w, h, more = {}) => ({ id, type: 'button', shape: 'rect', x, y, w, h, name: id, place: 'auto', homing: false, ...more });
const panelWith = (...buttons) => ({ ...blankPanel(100, 100), buttons });
const stops = (panel) => layout(panel).issues.filter((i) => i.level === 'stop');

test('the examples have no problems in either style', async () => {
  for (const name of ['microwave', 'washer']) {
    for (const style of ['window', 'cap']) {
      const panel = await example(name);
      panel.options.style = style;
      assert.deepEqual(layout(panel).issues, []);
    }
  }
});
test('braille never touches a rim, another label or the edge', async () => {
  const { labels, items, width, height } = layout(await example());
  const clear = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
  labels.forEach((l, i) => {
    assert.ok(l.box.x > 0 && l.box.y > 0 && l.box.x + l.box.w < width && l.box.y + l.box.h < height);
    for (const { hole, rim } of items) assert.ok(clear(l.box, { x: hole.x - rim, y: hole.y - rim, w: hole.w + 2 * rim, h: hole.h + 2 * rim }));
    for (const other of labels.slice(i + 1)) assert.ok(clear(l.box, other.box));
  });
});
test('braille shares a tight button and the opening shrinks', () => {
  const panel = { ...panelWith(button('Stop', 3, 3, 35, 14)), width: 41, height: 20 };
  const plan = layout(panel);
  assert.deepEqual(stops(panel), []);
  assert.ok(plan.items[0].hole.w >= 10 && plan.items[0].hole.w < 35);
});
test('stops on overlaps, edges and missing braille', () => {
  assert.match(stops(panelWith(button('A', 10, 20, 20, 20), button('B', 25, 20, 20, 20)))[0].text, /overlap/);
  assert.match(stops(panelWith(button('A', 0, 20, 20, 20)))[0].text, /edge/);
  assert.match(stops(panelWith(button('A', 20, 30, 20, 20, { braille: '☃' })))[0].text, /no braille/);
  assert.match(stops(panelWith())[0].text, /at least one button/);
});
test('large panels are cut to fit the bed, clear of every control', async () => {
  const plan = layout(await example('washer'));
  assert.ok(plan.pieces.length > 1);
  assert.equal(plan.pieces.reduce((sum, p) => sum + p.w * p.h, 0), 300 * 80);
  for (const { b } of plan.items) {
    assert.ok(plan.pieces.some((p) => b.x > p.x && b.y > p.y && b.x + b.w < p.x + p.w && b.y + b.h < p.y + p.h));
  }
});
test('a panel file survives a round trip and leaves ids behind', async () => {
  const saved = writePanel(await example());
  assert.ok(!('id' in saved.buttons[0]));
  assert.deepEqual(writePanel(readPanel(JSON.parse(JSON.stringify(saved)))), saved);
});
test('panel files are checked', () => {
  assert.throws(() => readPanel({}), /not a Feelplate panel/);
  assert.throws(() => readPanel({ format: 'feelplate-panel', version: 9 }), /version 9/);
  const read = readPanel({ format: 'feelplate-panel', version: 1, width: 50, height: 50, buttons: [{ x: 1e9, w: 'wide', shape: 'star', name: {} }] });
  assert.deepEqual([read.buttons[0].shape, read.buttons[0].name, read.buttons[0].x], ['rect', '', 35]);
});
test('suggested codes keep clear of typed ones', () => {
  const panel = panelWith(button('Stop', 0, 0, 9, 9), button('Other', 20, 0, 9, 9, { braille: 'st' }));
  assert.equal(codes(panel).get('Stop'), 'so');
});
test('the guide reads in rows', async () => {
  const guide = describe(await example(), 8);
  assert.match(guide, /Row 4, left to right: 1; 2; 3\./);
  assert.match(guide, /slanted corner goes at the top right/);
  assert.match(guide, /Popcorn, marked "po"/);
});
test('labels side by side keep at least one empty cell between them', () => {
  const plan = layout({ ...panelWith(...['st', 'of', 'cl'].map((c, i) => button(c, 20 + i * 12.5, 40, 11, 12))), height: 100 });
  assert.deepEqual(plan.issues, []);
  const { labels } = plan;
  labels.forEach((a, i) => labels.slice(i + 1).forEach((b) => {
    const sideBySide = a.box.y < b.box.y + b.box.h && b.box.y < a.box.y + a.box.h;
    if (sideBySide) assert.ok(Math.max(b.box.x - a.box.x - a.box.w, a.box.x - b.box.x - b.box.w) >= 8);
  }));
});
test('braille on a round cap stays on the cap', () => {
  const panel = { ...panelWith(button('Stop', 20, 40, 25, 10, { shape: 'round', braille: 'abcd' })), options: { ...blankPanel().options, style: 'cap' } };
  assert.equal(layout(panel).labels[0].onCap, false);
});
test('a cut that leaves two pieces that fit is preferred', () => {
  const display = { ...button('Clock', 5, 20, 230, 40), type: 'screen' };
  const panel = { ...blankPanel(240, 230), buttons: [display, button('Stop', 100, 150, 20, 20)] };
  Object.assign(panel.options, { bedWidth: 250, bedDepth: 210 });
  assert.deepEqual([layout(panel).issues.length, layout(panel).pieces.length], [0, 2]);
});
test('the guide leaves out braille that is not printed', () => {
  assert.doesNotMatch(describe(panelWith(button('Start', 20, 20, 20, 20, { place: 'none' })), 8), /marked/);
});
