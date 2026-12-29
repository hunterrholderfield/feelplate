// Checks every file in panels/ and writes panels/index.json. Pass --check to only compare.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { layout } from '../src/layout.js';
import { readPanel } from '../src/panel.js';

const folder = new URL('../panels/', import.meta.url);
const files = (await readdir(folder)).filter((f) => f.endsWith('.json') && f !== 'index.json').sort();
const index = [];
let failed = false;
for (const file of files) {
  try {
    if (!/^[a-z0-9-]+\.json$/.test(file)) throw new Error('Use only small letters, digits and hyphens in the file name.');
    const panel = readPanel(JSON.parse(await readFile(new URL(file, folder), 'utf8')));
    const stops = layout(panel).issues.filter((i) => i.level === 'stop');
    if (stops.length) throw new Error(stops.map((i) => i.text).join(' '));
    if (!panel.maker || !panel.model) throw new Error('Add the maker and the model number.');
    const name = panel.maker === 'Example' ? panel.title : `${panel.maker} ${panel.model}`;
    index.push({ file, name, width: panel.width, height: panel.height });
  } catch (error) {
    failed = true;
    console.error(`${file}: ${error.message}`);
  }
}
if (failed) process.exit(1);
const text = `${JSON.stringify(index, null, 2)}\n`;
const target = new URL('index.json', folder);
if (process.argv.includes('--check')) {
  if ((await readFile(target, 'utf8')) !== text) {
    console.error('panels/index.json is out of date. Run: npm run library');
    process.exit(1);
  }
} else await writeFile(target, text);
console.log(`${index.length} panels are fine.`);
