// Turns a panel into the shapes to print, and finds the problems that would make it unusable.
import { toBraille } from './braille.js';
import { codes, rows } from './panel.js';

// Braille sizes are inside the ranges of the 2010 ADA Standards, table 703.3.1, in millimetres.
export const BRAILLE = { dot: 1.55, gap: 2.4, cell: 6.2 };
export const RIM = 1.2; // width of the raised edge around an opening
export const MIN_WALL = 1.2; // thinnest strip of sheet worth printing
const CLEAR = 0.8; // space between braille and anything else raised
const BLANK = 2 * BRAILLE.cell - BRAILLE.gap - BRAILLE.dot; // one empty cell, so two labels don't read as one
const CORNER = 8; // the slanted corner that shows which way up the overlay goes
const FINGER = 10; // openings smaller than this are hard to press through

const grow = (r, by) => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });
const meets = (a, b) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
const inside = (r, w, h) => r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= w + 1e-6 && r.y + r.h <= h + 1e-6;
const label = (b) => (b.name ? `“${b.name}”` : b.type === 'screen' ? 'An unnamed display' : 'An unnamed button');

/** Outline of a rectangle with rounded corners, or of an ellipse, as clockwise [x, y] points. */
export function outline({ x, y, w, h }, shape, radius) {
  const points = [];
  if (shape === 'round') {
    const n = Math.max(32, Math.min(96, Math.round((w + h) * 1.5)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI;
      points.push([x + w / 2 + (w / 2) * Math.cos(a), y + h / 2 + (h / 2) * Math.sin(a)]);
    }
    return points;
  }
  const r = Math.min(radius, w / 2 - 0.05, h / 2 - 0.05); // always leave a little straight edge
  const corners = [[x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2], [x + w - r, y + r, 3]];
  for (const [cx, cy, quarter] of corners) {
    for (let i = 0; i <= 6; i++) {
      const a = ((quarter + i / 6) * Math.PI) / 2;
      points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return points;
}

/** Size of the box that a run of braille cells fills, dots included. */
export const brailleSize = (n) => ({ w: (n - 1) * BRAILLE.cell + BRAILLE.gap + BRAILLE.dot, h: 2 * BRAILLE.gap + BRAILLE.dot });

function brailleDots(cells, box) {
  const dots = [];
  cells.forEach((cell, i) => {
    for (const d of cell) {
      dots.push([
        box.x + BRAILLE.dot / 2 + i * BRAILLE.cell + (d > 3 ? BRAILLE.gap : 0),
        box.y + BRAILLE.dot / 2 + ((d - 1) % 3) * BRAILLE.gap,
      ]);
    }
  });
  return dots;
}

export function layout(panel) {
  const { width, height, options } = panel;
  const issues = [];
  const say = (level, text, ids = []) => issues.push({ level, text, ids });
  const caps = options.style === 'cap';
  const code = codes(panel);

  // `hole` is the opening or cap itself. It is smaller than the button when braille shares its space.
  const items = panel.buttons.map((b) => ({ b, hole: { x: b.x, y: b.y, w: b.w, h: b.h }, cap: caps && b.type === 'button', rim: b.type === 'button' && !caps ? RIM : 0 }));

  // Openings and caps must sit inside the sheet, clear of each other.
  for (const it of items) {
    if (!inside(grow(it.b, Math.max(it.rim, MIN_WALL)), width, height)) {
      say('stop', `${label(it.b)} is too close to the edge of the panel. Leave at least ${MIN_WALL} mm.`, [it.b.id]);
    }
    if (it.b.type === 'button' && Math.min(it.b.w, it.b.h) < FINGER) {
      say('check', `${label(it.b)} is under ${FINGER} mm across, which is small for a fingertip.`, [it.b.id]);
    }
    if (!it.b.name.trim()) say('check', `${it.b.type === 'screen' ? 'A display' : 'A button'} has no name, so the guide can't describe it.`, [it.b.id]);
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const [p, q] = [items[i], items[j]];
      const gap = Math.max(q.b.x - p.b.x - p.b.w, p.b.x - q.b.x - q.b.w, q.b.y - p.b.y - p.b.h, p.b.y - q.b.y - q.b.h);
      if (gap < 0.8) {
        say('stop', `${label(p.b)} and ${label(q.b)} ${gap < 0 ? 'overlap' : 'are less than 0.8 mm apart'}. Make one of them smaller.`, [p.b.id, q.b.id]);
      } else {
        // Neighbours share the space between them, so a rim never covers the next opening.
        if (gap < 2 * p.rim) p.rim = Math.max(0.4, gap / 2);
        if (gap < 2 * q.rim) q.rim = Math.max(0.4, gap / 2);
      }
    }
  }

  // The slanted corner shrinks if a control needs the space.
  let corner = Math.min(CORNER, width / 4, height / 4);
  for (const { b } of items) corner = Math.min(corner, width - (b.x + b.w) + b.y - MIN_WALL * 3);
  if (corner < 4) {
    corner = 0;
    say('check', 'There is no room for the slanted corner at the top right, so nothing shows which way up the overlay goes.');
  }

  // Braille goes in the first free place: above, below, right, then left. On a cap, it goes on top.
  // Failing that, it takes one end of the button and the opening shrinks to the rest.
  const taken = items.map((it) => grow(it.b, it.rim + CLEAR));
  const labels = [];
  const seen = new Map();
  for (const it of items) {
    const { b } = it;
    if (b.type !== 'button' || b.place === 'none') continue;
    const text = code.get(b.id);
    if (!text) {
      if (b.name.trim() && !/^\d$/.test(b.name.trim())) say('check', `${label(b)} has no braille. Type a braille label for it.`, [b.id]);
      continue;
    }
    const { cells, unknown } = toBraille(text);
    if (unknown.length) say('stop', `${label(b)}: there is no braille here for ${unknown.map((c) => `“${c}”`).join(', ')}. Change its braille label.`, [b.id]);
    if (!cells.length) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) say('check', `${label(b)} and ${label(seen.get(key))} have the same braille, “${text}”.`, [b.id, seen.get(key).id]);
    else seen.set(key, b);

    const size = brailleSize(cells.length);
    const midX = b.x + (b.w - size.w) / 2;
    const midY = b.y + (b.h - size.h) / 2;
    const away = it.rim + CLEAR + 0.01;
    const places = {
      above: { x: midX, y: b.y - away - size.h },
      below: { x: midX, y: b.y + b.h + away },
      right: { x: b.x + b.w + away, y: midY },
      left: { x: b.x - away - size.w, y: midY },
    };
    const own = items.indexOf(it);
    const fits = (box) =>
      inside(grow(box, CLEAR), width, height) &&
      !(box.x + box.w + CLEAR > width - corner && width - (box.x + box.w) + box.y < corner + 2 * CLEAR) &&
      !taken.some((t, i) => i !== own && meets(t, box)) &&
      !labels.some((l) => !l.onCap && meets({ x: l.box.x - BLANK, y: l.box.y - CLEAR, w: l.box.w + 2 * BLANK, h: l.box.h + 2 * CLEAR }, box));
    let box = null;
    if (it.cap && ['auto', 'inside'].includes(b.place) && !b.homing && size.w + 2 <= b.w && size.h + 2 <= b.h) {
      const onCap = { x: midX, y: midY, ...size };
      const dots = brailleDots(cells, onCap);
      const [rx, ry] = [b.w / 2 - 1.3, b.h / 2 - 1.3];
      if (b.shape === 'rect' || dots.every(([x, y]) => ((x - b.x - b.w / 2) / rx) ** 2 + ((y - b.y - b.h / 2) / ry) ** 2 <= 1)) {
        labels.push({ id: b.id, text, box: onCap, dots, onCap: true });
        continue;
      }
    }
    for (const place of b.place === 'auto' ? Object.keys(places) : [b.place]) {
      const candidate = { ...places[place], ...size };
      if (place !== 'inside' && fits(candidate)) { box = candidate; break; }
    }
    if (!box && !it.cap && b.shape === 'rect' && ['auto', 'inside'].includes(b.place)) {
      const [side, top] = [size.w + CLEAR + it.rim, size.h + CLEAR + it.rim];
      if (b.w - side >= FINGER && b.h >= size.h) {
        box = { x: b.x, y: midY, ...size };
        it.hole = { x: b.x + side, y: b.y, w: b.w - side, h: b.h };
      } else if (b.h - top >= FINGER && b.w >= size.w) {
        box = { x: midX, y: b.y, ...size };
        it.hole = { x: b.x, y: b.y + top, w: b.w, h: b.h - top };
      }
    }
    if (!box) {
      say('stop', `There is no room for the braille “${text}” ${b.place === 'auto' ? 'next to' : {above:'above',below:'below',left:'left of',right:'right of',inside:'inside'}[b.place]} ${label(b)}. Shorten it, move it, or leave the braille off.`, [b.id]);
      continue;
    }
    labels.push({ id: b.id, text, box, dots: brailleDots(cells, box), onCap: false });
  }

  if (!panel.buttons.some((b) => b.type === 'button')) say('stop', 'Mark at least one button.');

  // Large panels are cut into pieces that fit the printer, never through a control or its braille.
  const blocks = [
    ...items.map((it) => grow(it.b, it.rim + MIN_WALL)),
    ...labels.map((l) => grow(l.box, CLEAR)),
  ];
  const pieces = [];
  const { bedWidth, bedDepth } = options;
  const onBed = (r) => (r.w <= bedWidth && r.h <= bedDepth) || (r.w <= bedDepth && r.h <= bedWidth);
  const halves = (r, tall, at) => tall
    ? [{ ...r, h: at }, { ...r, y: r.y + at, h: r.h - at }]
    : [{ ...r, w: at }, { ...r, x: r.x + at, w: r.w - at }];
  const split = (r) => {
    if (onBed(r)) return void pieces.push(r);
    // Best is a cut that leaves two pieces that both fit; then one across the long side; then the middle.
    let best = null;
    for (const tall of [r.h >= r.w, r.h < r.w]) {
      const length = tall ? r.h : r.w;
      for (let at = 10; at <= length - 10; at += 0.5) {
        const line = tall ? { x: r.x, y: r.y + at, w: r.w, h: 0.01 } : { x: r.x + at, y: r.y, w: 0.01, h: r.h };
        if (blocks.some((b) => meets(b, line))) continue;
        const score = (halves(r, tall, at).every(onBed) ? 0 : 10) + (tall === r.h >= r.w ? 0 : 5) + Math.abs(at / length - 0.5);
        if (!best || score < best.score) best = { tall, at, score };
      }
    }
    if (!best) {
      say('stop', `This panel is larger than the printer bed (${bedWidth} × ${bedDepth} mm) and there is no clear line to cut it along.`);
      return void pieces.push(r);
    }
    halves(r, best.tall, best.at).forEach(split);
  };
  split({ x: 0, y: 0, w: width, h: height });

  return { width, height, options, corner, items, labels, pieces, issues, rows: rows(panel) };
}

/** Outline of one piece of the sheet: the panel's own corners are shaped, cut edges are square. */
export function sheetOutline({ width, height, corner }, piece) {
  const eps = 1e-6;
  const [l, t, r, b] = [piece.x, piece.y, piece.x + piece.w, piece.y + piece.h];
  const round = Math.min(3, piece.w / 4, piece.h / 4);
  const arc = (cx, cy, quarter) =>
    Array.from({ length: 7 }, (_, i) => {
      const a = ((quarter + i / 6) * Math.PI) / 2;
      return [cx + round * Math.cos(a), cy + round * Math.sin(a)];
    });
  const [left, top, right, bottom] = [l < eps, t < eps, r > width - eps, b > height - eps];
  const points = [];
  points.push(...(right && bottom ? arc(r - round, b - round, 0) : [[r, b]]));
  points.push(...(left && bottom ? arc(l + round, b - round, 1) : [[l, b]]));
  points.push(...(left && top ? arc(l + round, t + round, 2) : [[l, t]]));
  points.push(...(right && top && corner > 0 ? [[r - corner, t], [r, t + corner]] : [[r, t]]));
  return points;
}
