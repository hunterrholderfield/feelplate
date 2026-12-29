import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestCodes, toBraille, toUnicode } from '../src/braille.js';

// Expected cells were checked against liblouis (table en-ueb-g1.ctb).
const EXPECTED = {
  defrost: '⠙⠑⠋⠗⠕⠎⠞', '30 sec': '⠼⠉⠚⠀⠎⠑⠉', '2.5 kg': '⠼⠃⠲⠑⠀⠅⠛', '.5': '⠼⠲⠑', '3b': '⠼⠉⠰⠃', '3k': '⠼⠉⠅',
  '12:30': '⠼⠁⠃⠒⠼⠉⠚', '50%': '⠼⠑⠚⠨⠴', '+30': '⠐⠖⠼⠉⠚', '1,000': '⠼⠁⠂⠚⠚⠚',
};
test('translates to uncontracted UEB', () => {
  for (const [text, braille] of Object.entries(EXPECTED)) assert.equal(toUnicode(text), braille, text);
});
test('writes simple fractions with the fraction line', () => assert.equal(toUnicode('1/2'), '⠼⠁⠌⠃'));
test('reports characters it has no braille for', () => assert.deepEqual(toBraille('é☃ok☃').unknown, ['é', '☃']));
test('handles question marks, accents and symbol keys', () => {
  assert.equal(toUnicode('?'), '⠰⠦');
  assert.equal(toUnicode('ok?'), '⠕⠅⠦');
  assert.deepEqual(suggestCodes(['Démarrer', '+', '-', '解凍']), ['de', '+', '-', '']);
});
test('suggests short, unique codes', () => {
  assert.deepEqual(suggestCodes(['Stop', 'Start', 'Power level', 'Popcorn', '5', 'Off', '']), ['st', 'sa', 'pl', 'po', '', 'off', '']);
  const codes = suggestCodes(['Defrost', 'Delay', 'Dew', 'Delicates', 'Deep clean']);
  assert.equal(new Set(codes).size, codes.length);
});
