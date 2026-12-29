// The flat version: an actual-size paper test, and an SVG for laser, vinyl or craft cutters.
import { s } from './dom.js';
import { BRAILLE, outline, sheetOutline } from './layout.js';

export const PAPER = { letter: [215.9, 279.4], a4: [210, 297] };
const MARGIN = 12;
const FOOT = 24;
const CARD = 85.6; // every bank card is this wide, which makes it a ruler most people own

const path = (points) => `M${points.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join('L')}Z`;

function drawing(plan, { words }) {
  const whole = { x: 0, y: 0, w: plan.width, h: plan.height };
  const line = { fill: 'none', stroke: '#000', 'stroke-width': 0.25 };
  return [
    s('path', { d: path(sheetOutline(plan, whole)), ...line }),
    ...plan.items.map(({ b, hole }) => s('path', { d: path(outline(hole, b.shape, 2)), ...line })),
    ...(words
      ? [
          ...plan.pieces.length > 1 ? plan.pieces.map((p) => s('rect', { x: p.x, y: p.y, width: p.w, height: p.h, ...line, 'stroke-dasharray': '2 2' })) : [],
          ...plan.items.map(({ b, hole }) => {
            const size = Math.max(1.6, Math.min(4, (hole.w * 1.7) / Math.max(4, b.name.length)));
            return s('text', { x: hole.x + hole.w / 2, y: hole.y + hole.h / 2 + size / 3, 'font-size': size, 'text-anchor': 'middle' }, b.name);
          }),
          ...plan.labels.flatMap((l) => l.dots.map(([x, y]) => s('circle', { cx: x, cy: y, r: BRAILLE.dot / 2, fill: '#000' }))),
        ]
      : []),
  ];
}

/** One SVG per sheet of paper. A panel larger than the paper runs over several. */
export function paperPages(plan, paper) {
  let [pw, ph] = PAPER[paper];
  const room = () => [pw - 2 * MARGIN, ph - 2 * MARGIN - FOOT];
  const [across, down] = [Math.ceil(plan.width / room()[0]), Math.ceil(plan.height / room()[1])];
  const pages = [];
  for (let j = 0; j < down; j++) {
    for (let i = 0; i < across; i++) {
      const [w, h] = room();
      const id = `clip-${j}-${i}`;
      const y = ph - MARGIN - 12;
      pages.push(
        s('svg', { width: `${pw}mm`, height: `${ph}mm`, viewBox: `0 0 ${pw} ${ph}` },
          s('clipPath', { id }, s('rect', { x: MARGIN - 0.5, y: MARGIN - 0.5, width: w + 1, height: h + 1 })),
          s('g', { 'clip-path': `url(#${id})` }, s('g', { transform: `translate(${MARGIN - i * w} ${MARGIN - j * h})` }, drawing(plan, { words: true }))),
          s('path', { d: `M${MARGIN} ${y - 2}v4M${MARGIN} ${y}h${CARD}M${MARGIN + CARD} ${y - 2}v4`, stroke: '#000', 'stroke-width': 0.3 }),
          s('text', { x: MARGIN + CARD + 4, y: y + 1.2, 'font-size': 3.6 }, 'This line should be as wide as a bank card.'),
          s('text', { x: MARGIN, y: y + 8, 'font-size': 3.6 },
            `If it isn't, print again at 100% scale.${across * down > 1 ? ` Page ${pages.length + 1} of ${across * down}: trim to the drawing and join edge to edge.` : ''}`)),
      );
    }
  }
  return pages;
}

export function cutterSvg(plan) {
  const svg = s('svg', { xmlns: 'http://www.w3.org/2000/svg', width: `${plan.width}mm`, height: `${plan.height}mm`, viewBox: `0 0 ${plan.width} ${plan.height}` }, drawing(plan, { words: false }));
  return new XMLSerializer().serializeToString(svg);
}
