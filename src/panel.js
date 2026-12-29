// A panel is plain JSON, measured in millimetres from its top left corner.
import { suggestCodes } from './braille.js';

export const FORMAT = 'feelplate-panel';
export const VERSION = 1;
export const STYLES = ['window', 'cap'];
export const TYPES = ['button', 'screen'];
export const SHAPES = ['rect', 'round'];
export const PLACES = ['auto', 'above', 'below', 'left', 'right', 'inside', 'none'];

export const DEFAULTS = {
  style: 'window',
  thickness: 0.8,
  rimHeight: 1.2,
  dotHeight: 0.7,
  bedWidth: 220,
  bedDepth: 220,
};

const LIMITS = { thickness: [0.4, 3], rimHeight: [0.4, 4], dotHeight: [0.4, 1], bedWidth: [80, 1000], bedDepth: [80, 1000] };

let counter = 0;
export const newId = () => `b${Date.now().toString(36)}${(counter++).toString(36)}`;

export function blankPanel(width = 100, height = 180) {
  return { format: FORMAT, version: VERSION, title: '', maker: '', model: '', notes: '', width, height, options: { ...DEFAULTS }, buttons: [] };
}

const number = (value, min, max, fallback) => {
  const n = typeof value === 'number' ? value : Number.NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const string = (value, max = 80) => (typeof value === 'string' ? value.slice(0, max) : '');
const oneOf = (value, list) => (list.includes(value) ? value : list[0]);

/** Read untrusted JSON into a well-formed panel, or throw an Error that says what is wrong. */
export function readPanel(input) {
  if (!input || typeof input !== 'object' || input.format !== FORMAT) throw new Error('This is not a Feelplate panel file.');
  if (input.version !== VERSION) throw new Error(`This panel file is version ${String(input.version)}, and this page reads version ${VERSION}.`);
  const width = number(input.width, 10, 2000, null);
  const height = number(input.height, 10, 2000, null);
  if (width === null || height === null) throw new Error('This panel file has no width or height.');
  if (!Array.isArray(input.buttons)) throw new Error('This panel file has no list of buttons.');
  if (input.buttons.length > 300) throw new Error('This panel file has more than 300 buttons.');
  const options = { style: oneOf(input.options?.style, STYLES) };
  for (const [key, [min, max]] of Object.entries(LIMITS)) options[key] = number(input.options?.[key], min, max, DEFAULTS[key]);
  return {
    format: FORMAT,
    version: VERSION,
    title: string(input.title),
    maker: string(input.maker),
    model: string(input.model),
    notes: string(input.notes, 2000),
    width,
    height,
    options,
    buttons: input.buttons.map((b) => {
      const w = number(b?.w, 2, width, Math.min(15, width));
      const h = number(b?.h, 2, height, Math.min(15, height));
      return {
        id: newId(),
        type: oneOf(b?.type, TYPES),
        shape: oneOf(b?.shape, SHAPES),
        x: number(b?.x, 0, width - w, 0),
        y: number(b?.y, 0, height - h, 0),
        w,
        h,
        name: string(b?.name),
        ...(typeof b?.braille === 'string' ? { braille: b.braille.slice(0, 20) } : {}),
        place: oneOf(b?.place, PLACES),
        homing: b?.homing === true,
      };
    }),
  };
}

const tidy = (n) => Math.round(n * 100) / 100;

/** The panel as it is saved: no internal ids, and nothing from the photo. */
export function writePanel(panel) {
  return {
    ...panel,
    width: tidy(panel.width),
    height: tidy(panel.height),
    buttons: panel.buttons.map(({ id, ...b }) => ({ ...b, x: tidy(b.x), y: tidy(b.y), w: tidy(b.w), h: tidy(b.h) })),
  };
}

/** The braille text for every button: the one typed in, or else a suggested code. */
export function codes(panel) {
  const controls = panel.buttons.filter((b) => b.type === 'button');
  const typed = new Set(controls.filter((b) => b.braille !== undefined).map((b) => b.braille.trim().toLowerCase()));
  const auto = controls.filter((b) => b.braille === undefined);
  // Typed codes go first in the list so that suggestions avoid them.
  const suggested = suggestCodes([...typed, ...auto.map((b) => b.name)]).slice(typed.size);
  const result = new Map();
  controls.forEach((b) => b.braille !== undefined && result.set(b.id, b.braille.trim()));
  auto.forEach((b, i) => result.set(b.id, suggested[i]));
  return result;
}

/** Buttons grouped into the rows a hand would find them in, top to bottom, left to right. */
export function rows(panel) {
  const sorted = [...panel.buttons].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const result = [];
  for (const b of sorted) {
    const middle = b.y + b.h / 2;
    const row = result.at(-1);
    if (row && Math.abs(middle - row.middle) < Math.min(b.h, row.h) / 2) row.items.push(b);
    else result.push({ middle, h: b.h, items: [b] });
  }
  return result.map((r) => r.items.sort((a, b) => a.x - b.x));
}

/** A spoken-style description of the whole panel, for a screen reader or to read aloud. */
export function describe(panel, corner) {
  const code = codes(panel);
  const name = [panel.maker, panel.model].filter(Boolean).join(' ') || panel.title || 'Untitled panel';
  const lines = [
    `${name}. ${panel.title && panel.title !== name ? `${panel.title}. ` : ''}The overlay is ${Math.round(panel.width)} mm wide and ${Math.round(panel.height)} mm tall. ${corner ? 'The slanted corner goes at the top right.' : 'All four corners are the same, so check which way up it goes.'}`,
  ];
  rows(panel).forEach((row, i) => {
    const items = row.map((b) => {
      if (b.type === 'screen') return `${b.name || 'display'} (an opening with no rim, nothing to press)`;
      const c = b.place === 'none' ? '' : code.get(b.id);
      const label = c && c.toLowerCase() !== b.name.trim().toLowerCase() ? `, marked "${c}"` : '';
      return `${b.name || 'unnamed button'}${label}${b.homing ? ', with a marker to find it by' : ''}`;
    });
    lines.push(`Row ${i + 1}, left to right: ${items.join('; ')}.`);
  });
  if (panel.notes) lines.push(`Notes: ${panel.notes}`);
  return lines.join('\n');
}
