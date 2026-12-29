// Uncontracted Unified English Braille (UEB), as lists of raised dot numbers.
//
//   1 4
//   2 5
//   3 6

const LETTERS = {
  a: '1', b: '12', c: '14', d: '145', e: '15', f: '124', g: '1245', h: '125', i: '24', j: '245',
  k: '13', l: '123', m: '134', n: '1345', o: '135', p: '1234', q: '12345', r: '1235', s: '234', t: '2345',
  u: '136', v: '1236', w: '2456', x: '1346', y: '13456', z: '1356',
};

// Symbols can take more than one cell; cells are separated by a space.
const SYMBOLS = {
  ' ': '0', ',': '2', '.': '256', "'": '3', '-': '36', ':': '25', ';': '23', '!': '235', '?': '236',
  '+': '5 235', '/': '456 34', '&': '4 12346', '%': '46 356', '°': '45 245', '(': '5 126', ')': '5 345',
  '=': '5 2356', '*': '5 35', '#': '456 1456', '<': '4 126', '>': '4 345',
};

const NUMBER_SIGN = '3456';
const LETTER_SIGN = '56';
const DIGITS = 'jabcdefghi';

/**
 * Translate text to braille cells. Capital letters are written as small ones, because labels on
 * a control panel have no room for capital signs. Characters without a translation are reported,
 * never silently dropped.
 */
export function toBraille(text) {
  const cells = [];
  const unknown = [];
  const chars = [...text.toLowerCase().replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").trim().replace(/\s+/g, ' ')];
  let inNumber = false;
  chars.forEach((ch, i) => {
    if (/[0-9]/.test(ch)) {
      if (!inNumber) cells.push(NUMBER_SIGN);
      inNumber = true;
      cells.push(LETTERS[DIGITS[ch]]);
      return;
    }
    const nextIsDigit = /[0-9]/.test(chars[i + 1] ?? '');
    if (inNumber && /[.,]/.test(ch)) {
      cells.push(SYMBOLS[ch]);
      return;
    }
    if (!inNumber && ch === '.' && nextIsDigit) {
      cells.push(NUMBER_SIGN, SYMBOLS['.']);
      inNumber = true;
      return;
    }
    if (inNumber && ch === '/' && nextIsDigit) {
      cells.push('34'); // the line in a simple fraction such as 1/2
      return;
    }
    if (LETTERS[ch]) {
      // Straight after a number, a to j would read as more digits.
      if (inNumber && /[a-j]/.test(ch)) cells.push(LETTER_SIGN);
      cells.push(LETTERS[ch]);
    } else if (SYMBOLS[ch]) {
      // On its own or first in a word, the question mark cells would read as an opening quote.
      if (ch === '?' && !/[a-z0-9]/.test(chars[i - 1] ?? '')) cells.push(LETTER_SIGN);
      cells.push(...SYMBOLS[ch].split(' '));
    } else {
      unknown.push(ch);
    }
    inNumber = false;
  });
  return { cells: cells.map((c) => (c === '0' ? [] : [...c].map(Number))), unknown: [...new Set(unknown)] };
}

/** The same cells as Unicode braille patterns, for showing on screen. */
export function toUnicode(text) {
  return toBraille(text).cells
    .map((dots) => String.fromCodePoint(0x2800 + dots.reduce((sum, d) => sum + (1 << (d - 1)), 0)))
    .join('');
}

/**
 * Suggest a short code for each control. The rules follow what blind participants in the Facade
 * study used: two letters for one word, initials for several, and no braille on number keys.
 * Codes stay unique within a panel where the letters allow it.
 */
export function suggestCodes(names) {
  const used = new Set();
  return names.map((name) => {
    const plain = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').trim();
    if (/^[^a-z0-9\s]{1,2}$/.test(plain) && !toBraille(plain).unknown.length) return plain; // keys such as + and -
    const clean = plain.replace(/[^a-z0-9\s]/g, ' ').trim();
    if (!clean || /^\d$/.test(clean)) return '';
    const words = clean.split(/\s+/);
    const options = [];
    if (words.length === 1) {
      const w = words[0];
      if (w.length <= 3) options.push(w);
      for (const ch of w.slice(1)) options.push(w[0] + ch);
      options.push(w.slice(0, 3), w.slice(0, 4));
    } else {
      const [a, b] = words;
      options.push(a[0] + b[0]);
      for (const ch of b.slice(1)) options.push(a[0] + b[0] + ch);
      for (const ch of a.slice(1)) options.push(a[0] + ch + b[0]);
    }
    const code = options.find((o) => !used.has(o)) ?? options[0];
    used.add(code);
    return code;
  });
}
