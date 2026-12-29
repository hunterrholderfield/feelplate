import { toUnicode } from './braille.js';
import { $, download, h } from './dom.js';
import { layout } from './layout.js';
import { createMarker } from './marker.js';
import { buildPiece, toStl } from './mesh.js';
import { invert, project, squareToQuad } from './warp.js';
import { blankPanel, codes, describe, newId, readPanel, rows, writePanel } from './panel.js';
import { cutterSvg, PAPER, paperPages } from './paper.js';
import { loadPhoto, straighten, straightened } from './straighten.js';
import { createViewer } from './viewer.js';

const DRAFT = 'feelplate-draft';
const OLDER = 'feelplate-draft-before';
const HEADLINE = document.title;
let panel = blankPanel();
let plan = layout(panel);
let photo = null;
let image = null;
let selected = null;
let view = 'start';
let past = [];
let future = [];
let burst = null;
let viewer = null;
let shown = null; // the item whose values are in the form
let force = false; // write every field, even the one being typed in
let touched = false; // the panel has been edited since it was opened
let owned = false; // the saved draft is this panel

const tidy = (n) => Math.round(n * 100) / 100;
const find = (id) => panel.buttons.find((b) => b.id === id);
const copyOf = (value) => JSON.parse(JSON.stringify(value));

let statusTimer;
function say(text) {
  $('status').textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { $('status').textContent = ''; }, 6000);
}

function later(action, wait) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => action(...args), wait); };
}
let announced = '';
const announceProblems = later(() => {
  const stops = panel.buttons.length ? plan.issues.filter((i) => i.level === 'stop').map((i) => i.text) : [];
  const text = stops.length ? `${stops.length === 1 ? '1 problem' : `${stops.length} problems`} to fix before printing. ${stops[0]}` : announced && 'No problems left.';
  if (text === announced) return;
  $('alerts').textContent = text;
  announced = stops.length ? text : '';
}, 900);

/* ---------- changing the panel ---------- */

/** Record the panel for undo. Edits with the same tag in a row count as one. */
function remember(tag = null) {
  if (tag && burst === tag) return;
  touched = true;
  past.push(copyOf(panel));
  if (past.length > 100) past.shift();
  future = [];
  burst = tag;
}
function edit(action, tag) {
  remember(tag);
  action();
  refresh();
}
function travel(from, to) {
  if (!from.length) return;
  to.push(copyOf(panel));
  panel = from.pop();
  burst = null;
  if (!find(selected)) selected = null;
  force = true;
  refresh();
  force = false;
  say(from === past ? 'Undone.' : 'Redone.');
  if (document.activeElement === document.body || document.activeElement?.disabled) $('add-button').focus();
}
const undo = () => travel(past, future);
const redo = () => travel(future, past);

function open(next, { step, mine = false }) {
  if (image) URL.revokeObjectURL(image);
  panel = next;
  image = null;
  touched = false;
  owned = mine;
  viewer?.clear();
  selected = null;
  past = [];
  future = [];
  burst = null;
  go(step);
}

function place(b) {
  b.w = Math.min(b.w, panel.width);
  b.h = Math.min(b.h, panel.height);
  b.x = Math.min(Math.max(0, b.x), panel.width - b.w);
  b.y = Math.min(Math.max(0, b.y), panel.height - b.h);
  return b;
}

function addItem(box, type = 'button') {
  const last = panel.buttons.findLast((b) => b.type === type);
  const b = place({ id: newId(), type, shape: last?.shape ?? 'rect', x: tidy(box.x), y: tidy(box.y), w: tidy(box.w), h: tidy(box.h), name: '', place: 'auto', homing: false });
  edit(() => panel.buttons.push(b));
  selected = b.id;
  refresh();
  settle();
  say(`Added a ${type === 'screen' ? 'display' : 'button'} at left ${b.x}, top ${b.y} mm.`);
}

/** After adding something: type its name next, or on a touch screen, drag it into place first. */
function settle() {
  if (matchMedia('(pointer: coarse)').matches) document.querySelector(`#mark-canvas [data-id="${selected}"]`)?.focus({ preventScroll: true });
  else $('f-name').focus();
}

/** An empty spot for a new item added from the keyboard, or the top corner if the panel is full. */
function spot(w, h) {
  for (let y = 10; y + h <= panel.height - 5; y += 5) {
    for (let x = 5; x + w <= panel.width - 5; x += 5) {
      if (!panel.buttons.some((b) => x < b.x + b.w + 5 && b.x < x + w + 5 && y < b.y + b.h + 10 && b.y < y + h + 10)) return { x, y, w, h };
    }
  }
  return { x: 5, y: 5, w, h };
}

function removeItem(id) {
  const name = find(id)?.name || 'item';
  edit(() => { panel.buttons = panel.buttons.filter((b) => b.id !== id); });
  selected = null;
  refresh();
  say(`Deleted ${name}. Undo brings it back.`);
  $('add-button').focus();
}

const draw = createMarker($('mark-canvas'), {
  panel: () => panel,
  select(id) {
    if (selected === id) return;
    selected = id;
    burst = null;
    refresh();
  },
  change(id, values, tag) {
    if (!id) { burst = null; return; }
    edit(() => Object.assign(find(id), Object.fromEntries(Object.entries(values).map(([k, v]) => [k, tidy(v)]))), `${tag}-${id}`);
  },
  add: (box) => addItem(box),
  remove: removeItem,
  moved: later((id) => { const b = find(id); if (b) say(`Left ${b.x}, top ${b.y}, ${b.w} by ${b.h} mm.`); }, 400),
});

/* ---------- showing it ---------- */

const set = (input, value) => { if (force || document.activeElement !== input) input.value = value; };

function refresh() {
  plan = layout(panel);
  if (view === 'mark') showMark();
  if (view === 'make') showMake();
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  if (view === 'mark' || view === 'make') announceProblems();
  if (!touched) return;
  try {
    if (!owned) {
      // A different panel was being kept. Hold on to it in case this one was a passing look.
      const before = localStorage.getItem(DRAFT);
      if (before && JSON.parse(before).buttons.length) localStorage.setItem(OLDER, before);
      owned = true;
    }
    localStorage.setItem(DRAFT, JSON.stringify(writePanel(panel)));
  } catch { /* storage can be turned off; the draft is only a convenience */ }
}

function showProblems() {
  const order = { stop: 0, check: 1 };
  const list = [...plan.issues].sort((a, b) => order[a.level] - order[b.level]);
  for (const holder of document.querySelectorAll('[data-problems]')) {
    holder.replaceChildren(...((panel.buttons.length || view === 'make') && list.length
      ? [h('ul', { 'aria-label': 'Things to look at' }, list.slice(0, 12).map((issue) =>
          h('li', { class: issue.level }, h('b', null, issue.level === 'stop' ? 'Fix before printing' : 'Worth checking'), issue.text, ' ',
            issue.ids.length ? h('button', { type: 'button', class: 'link', onclick: () => { selected = issue.ids[0]; go('mark'); $('f-name').focus(); } }, 'Show it') : null)),
          list.length > 12 ? h('li', null, `And ${list.length - 12} more.`) : null)]
      : []));
  }
}

function showMark() {
  draw(plan, selected, image);
  const code = codes(panel);
  const b = find(selected);
  $('item').hidden = !b;
  $('mark-help').hidden = !!b;
  const keep = force;
  if (shown !== selected) force = true;
  if (b) {
    set($('f-name'), b.name);
    for (const key of ['type', 'shape']) document.querySelector(`#item [name=${key}][value=${b[key]}]`).checked = true;
    for (const key of ['x', 'y', 'w', 'h']) set($(`f-${key}`), tidy(b[key]));
    for (const part of document.querySelectorAll('.only-button')) part.hidden = b.type !== 'button';
    set($('f-braille'), b.braille ?? '');
    $('f-braille').placeholder = code.get(b.id) ?? '';
    const text = code.get(b.id);
    $('f-braille-note').textContent = b.place === 'none' || !text
      ? 'No braille on this button.'
      : `Reads “${text}” ${toUnicode(text)}${b.braille === undefined ? '. Suggested from the name; type to change it.' : ''}`;
    $('f-place').value = b.place;
    $('f-homing').checked = b.homing;
    if (shown !== selected) {
      $('g-dx').value = tidy(b.w + 5);
      $('g-dy').value = tidy(b.h + 10);
      $('g-keypad').checked = b.name.trim() === '1';
    }
  }
  shown = selected;
  force = keep;
  const focused = document.activeElement?.closest?.('#list button')?.dataset.item;
  $('list-title').textContent = `On this panel (${panel.buttons.length})`;
  $('list').replaceChildren(...rows(panel).flat().map((o) =>
    h('li', null, h('button', { type: 'button', 'data-item': o.id, 'aria-pressed': String(o.id === selected), onclick: () => { selected = o.id; burst = null; refresh(); $('f-name').focus(); } },
      o.name || 'Unnamed', h('span', { class: 'dots', 'aria-hidden': 'true' }, o.type === 'screen' ? '' : toUnicode(o.place === 'none' ? '' : code.get(o.id) ?? ''))))));
  if (focused) document.querySelector(`#list [data-item="${focused}"]`)?.focus();
  set($('p-width'), tidy(panel.width));
  set($('p-height'), tidy(panel.height));
  $('mark-next').disabled = !panel.buttons.length;
  showProblems();
}

const fileName = () => ([panel.maker, panel.model].filter(Boolean).join(' ') || panel.title || 'overlay').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'overlay';

function showMake() {
  viewer ??= createViewer($('model'));
  const blocked = plan.issues.some((i) => i.level === 'stop');
  if (blocked) viewer.clear(); // openings that overlap can't be turned into a solid
  else viewer.show(plan);
  $('stale').hidden = !blocked;
  document.querySelector(`[name=style][value=${panel.options.style}]`).checked = true;
  for (const input of document.querySelectorAll('[data-option]')) set(input, panel.options[input.dataset.option]);
  const many = plan.pieces.length > 1;
  $('pieces').replaceChildren(...(blocked ? [h('p', { class: 'error' }, 'Fix the problems above to get the 3D file.')] : plan.pieces.map((piece, i) =>
    h('button', { type: 'button', class: 'main', onclick: () => {
      const { sheet, raised } = buildPiece(plan, piece);
      download(toStl([...sheet, ...raised], fileName()), `${fileName()}${many ? `-piece-${i + 1}` : ''}.stl`, 'model/stl');
      say('Saved the 3D file.');
    } }, many ? `Save piece ${i + 1} of ${plan.pieces.length} (STL)` : 'Save the 3D file (STL)'))));
  $('piece-note').textContent = blocked ? '' : many
    ? `Too big for a ${panel.options.bedWidth} × ${panel.options.bedDepth} mm bed, so it prints in ${plan.pieces.length} pieces that sit edge to edge. ${plan.pieces.map((p, i) => `Piece ${i + 1} is ${Math.round(p.w)} × ${Math.round(p.h)} mm`).join('. ')}.`
    : `${Math.round(panel.width)} × ${Math.round(panel.height)} mm. Flexible TPU sits flattest; PETG and PLA also work with openings.`;
  $('print').disabled = blocked;
  $('save-svg').disabled = blocked;
  $('guide').value = describe(panel, plan.corner);
  for (const key of ['title', 'maker', 'model', 'notes']) set($(`p-${key}`), panel[key]);
  showProblems();
}

function go(step, { record = true } = {}) {
  view = step;
  if (record) history.pushState({ step }, '');
  for (const id of ['start', 'photo', 'mark', 'make']) $(id).hidden = id !== step;
  $('steps').hidden = step === 'start';
  for (const button of $('steps').children) {
    const name = button.dataset.step;
    button.hidden = name === 'photo' && !photo;
    button.toggleAttribute('aria-current', name === step);
    if (name === step) button.setAttribute('aria-current', 'step');
    button.disabled = name === 'make' && !panel.buttons.length;
  }
  if (step === 'photo') {
    straighten($('photo-canvas'), photo, sayLater);
    if (image) {
      $('photo-width').value = tidy(panel.width);
      $('photo-height').value = tidy(panel.height);
    }
  }
  if (step === 'start') offerDraft();
  refresh();
  scrollTo(0, 0);
  const title = document.querySelector(`#${step} h1`);
  document.title = step === 'start' ? HEADLINE : `${title.textContent} – Feelplate`;
  title.focus({ preventScroll: true });
}
const sayLater = later(say, 400);
addEventListener('popstate', (e) => {
  const step = e.state?.step ?? 'start';
  const possible = { photo: photo, mark: image || !photo, make: panel.buttons.length }[step];
  go(possible ? step : 'start', { record: false });
});

/* ---------- start ---------- */

let seen = null; // the corners that the straightened image was made from

async function usePhoto(file) {
  if (!file) return;
  try {
    const next = await loadPhoto(file);
    if (photo) URL.revokeObjectURL(photo.url);
    photo = next;
  } catch {
    say("This browser can't open that picture. Try a JPEG or PNG.");
    return;
  }
  $('photo-width').value = '';
  $('photo-height').value = '';
  $('photo-error').textContent = '';
  seen = null;
  open(blankPanel(), { step: 'photo' });
}
$('photo-file').addEventListener('change', (e) => { usePhoto(e.target.files[0]); e.target.value = ''; });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (!file) return;
  if (file.type.startsWith('image/')) usePhoto(file);
  else openFile(file);
});

async function openFile(file) {
  try {
    const next = readPanel(JSON.parse(await file.text()));
    photo = null;
    open(next, { step: 'mark' });
    say('Opened the panel.');
  } catch (error) {
    say(error instanceof SyntaxError ? 'This is not a Feelplate panel file.' : error.message);
  }
}
$('panel-file').addEventListener('change', (e) => { if (e.target.files[0]) openFile(e.target.files[0]); e.target.value = ''; });

async function fromLibrary(file, step) {
  try {
    const next = readPanel(await (await fetch(`panels/${file}`)).json());
    photo = null;
    open(next, { step });
  } catch {
    say("That panel couldn't be loaded. Check your connection and try again.");
  }
}
$('try').addEventListener('click', () => fromLibrary('example-microwave.json', 'mark'));
$('blank').addEventListener('click', () => { photo = null; open(blankPanel(), { step: 'mark' }); $('p-width').focus(); });
$('home').addEventListener('click', () => go('start'));

function offerDraft() {
  const read = (key) => {
    try {
      const draft = readPanel(JSON.parse(localStorage.getItem(key)));
      return draft.buttons.length ? draft : null;
    } catch { return null; }
  };
  const label = (p) => `${p.title || [p.maker, p.model].filter(Boolean).join(' ') || 'an untitled panel'} (${p.buttons.length} ${p.buttons.length === 1 ? 'item' : 'items'})`;
  const offers = [];
  // Still open in this tab: go straight back, photo and all.
  if (touched && panel.buttons.length) offers.push(['Carry on with', panel, () => go('mark')]);
  else if (read(DRAFT)) offers.push(['Carry on with', read(DRAFT), () => reopen(read(DRAFT), true)]);
  if (read(OLDER)) offers.push([offers.length ? 'Or the one before:' : 'Carry on with', read(OLDER), () => reopen(read(OLDER), false)]);
  $('resume').hidden = !offers.length;
  $('resume').replaceChildren(...offers.map(([text, p, onclick]) => h('button', { type: 'button', class: 'link', onclick }, `${text} ${label(p)}`)));
}
function reopen(draft, mine) {
  photo = null;
  open(draft, { step: 'mark', mine });
  say("Opened it without the photo, which isn't stored. Sizes and names are all here.");
}

/* ---------- straighten ---------- */

/** Keep every button over the same spot of the photo when the corners or the size change. */
function follow(width, height) {
  const toPhoto = squareToQuad(seen);
  const toPanel = invert(squareToQuad(photo.quad));
  for (const b of panel.buttons) {
    const corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => {
      const [u, v] = project(toPanel, ...project(toPhoto, x / panel.width, y / panel.height));
      return [u * width, v * height];
    });
    // Opposite sides differ a little after a change of angle, so take the middle of each pair.
    const [left, right] = [(corners[0][0] + corners[3][0]) / 2, (corners[1][0] + corners[2][0]) / 2];
    const [top, bottom] = [(corners[0][1] + corners[1][1]) / 2, (corners[2][1] + corners[3][1]) / 2];
    Object.assign(b, { x: tidy(left), y: tidy(top), w: tidy(Math.max(2, right - left)), h: tidy(Math.max(2, bottom - top)) });
  }
}

async function finishPhoto(step) {
  const [width, height] = [$('photo-width').valueAsNumber, $('photo-height').valueAsNumber];
  const error = (text, id) => { $('photo-error').textContent = text; if (id) $(id).focus(); };
  if (!(width >= 10 && width <= 2000)) return error('Type the width in millimetres, from 10 to 2000.', 'photo-width');
  if (!(height >= 10 && height <= 2000)) return error('Type the height in millimetres, from 10 to 2000.', 'photo-height');
  const url = await straightened(photo, width, height);
  if (!url) return error('The corners are crossed. Drag each handle to its own corner of the panel.');
  error('');
  if (image) URL.revokeObjectURL(image);
  image = url;
  if (seen) follow(width, height);
  seen = copyOf(photo.quad);
  panel.width = width;
  panel.height = height;
  panel.buttons.forEach(place);
  // Older steps belong to the old size, so they can't be undone onto the new image.
  past = [];
  future = [];
  burst = null;
  go(step);
}
$('photo-next').addEventListener('click', () => finishPhoto('mark'));

/* ---------- mark ---------- */

$('add-button').addEventListener('click', () => {
  const last = panel.buttons.findLast((b) => b.type === 'button');
  addItem(spot(last?.w ?? 20, last?.h ?? 14));
});
$('add-screen').addEventListener('click', () => addItem(spot(Math.min(50, panel.width - 10), 20), 'screen'));
$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);
$('mark-next').addEventListener('click', () => go('make'));
$('item').addEventListener('submit', (e) => e.preventDefault());

const field = (id, event, apply) => $(id).addEventListener(event, (e) => {
  if (find(selected)) edit(() => apply(find(selected), e.target), `${id}-${selected}`);
});
field('f-name', 'input', (b, input) => {
  const was = b.name.trim();
  b.name = input.value;
  if (b.name.trim() === '5') b.homing = true;
  else if (was === '5') b.homing = false;
  $('g-keypad').checked = b.name.trim() === '1';
});
field('f-braille', 'input', (b, input) => { if (input.value.trim()) b.braille = input.value; else delete b.braille; });
field('f-place', 'change', (b, input) => { b.place = input.value; });
field('f-homing', 'change', (b, input) => { b.homing = input.checked; });
for (const key of ['x', 'y', 'w', 'h']) {
  field(`f-${key}`, 'change', (b, input) => {
    const n = input.valueAsNumber;
    if (Number.isFinite(n)) b[key] = 'wh'.includes(key) ? Math.max(2, n) : n;
    place(b);
    input.value = tidy(b[key]);
  });
}
for (const input of document.querySelectorAll('#item [type=radio]')) {
  input.addEventListener('change', () => { if (find(selected)) edit(() => { find(selected)[input.name] = input.value; }); });
}
$('copy').addEventListener('click', () => {
  const b = find(selected);
  if (!b) return;
  const twin = { ...b, id: newId(), name: '', homing: false, ...spot(b.w, b.h) };
  delete twin.braille;
  edit(() => panel.buttons.push(place(twin)));
  selected = twin.id;
  refresh();
  settle();
  say(`Copied to left ${twin.x}, top ${twin.y} mm.`);
});
$('remove').addEventListener('click', () => selected && removeItem(selected));

$('g-go').addEventListener('click', () => {
  const b = find(selected);
  if (!b) return;
  const [cols, count, dx, dy] = ['g-cols', 'g-rows', 'g-dx', 'g-dy'].map((id) => $(id).valueAsNumber);
  const error = (text) => { $('g-error').textContent = text; };
  if (!(Number.isInteger(cols) && Number.isInteger(count) && cols >= 1 && count >= 1 && cols * count <= 144 && dx > 0 && dy > 0)) return error('Fill in all four numbers. Columns and rows are whole numbers.');
  if (b.x + (cols - 1) * dx + b.w > panel.width || b.y + (count - 1) * dy + b.h > panel.height) return error("That grid doesn't fit on the panel. Use smaller steps or fewer buttons.");
  error('');
  const keypad = $('g-keypad').checked && cols === 3 && (count === 3 || count === 4);
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', ''];
  edit(() => {
    const { braille, ...base } = b;
    base.homing = false;
    const made = [];
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < cols; c++) {
        const name = keypad ? keys[r * 3 + c] : '';
        if (keypad && !name) continue;
        const first = !keypad && !r && !c;
        made.push({ ...(first ? b : base), id: newId(), x: tidy(b.x + c * dx), y: tidy(b.y + r * dy), ...(first ? {} : { name, homing: name === '5' }) });
      }
    }
    panel.buttons = panel.buttons.filter((o) => o !== b).concat(made);
    selected = made[0].id;
  });
  say(`Made a grid of ${cols} by ${count}.`);
});

for (const [id, key] of [['p-width', 'width'], ['p-height', 'height']]) {
  $(id).addEventListener('change', (e) => {
    const n = e.target.valueAsNumber;
    if (n >= 10 && n <= 2000) {
      edit(() => {
        const scale = n / panel[key];
        panel[key] = n;
        if (!image) return panel.buttons.forEach(place);
        // Over a photo, the buttons are where they are on the picture, so they grow with it.
        const [at, size] = key === 'width' ? ['x', 'w'] : ['y', 'h'];
        for (const b of panel.buttons) { b[at] = tidy(b[at] * scale); b[size] = tidy(Math.max(2, b[size] * scale)); place(b); }
      });
      if (image) say('Resized the buttons with the photo.');
    }
    else { e.target.value = tidy(panel[key]); say('Use a size from 10 to 2000 mm.'); }
  });
}

/* ---------- print ---------- */

for (const input of document.querySelectorAll('[name=style]')) input.addEventListener('change', () => { edit(() => { panel.options.style = input.value; }); say(input.value === 'cap' ? 'Now using raised caps.' : 'Now using openings.'); });
for (const input of document.querySelectorAll('[data-option]')) {
  input.addEventListener('change', () => {
    const n = input.valueAsNumber;
    if (Number.isFinite(n)) edit(() => { panel.options[input.dataset.option] = Math.min(Number(input.max), Math.max(Number(input.min), n)); });
    input.value = panel.options[input.dataset.option];
  });
}
for (const key of ['title', 'maker', 'model', 'notes']) $(`p-${key}`).addEventListener('input', (e) => edit(() => { panel[key] = e.target.value; }, `p-${key}`));

const pageStyle = h('style');
document.head.append(pageStyle);
$('print').addEventListener('click', () => {
  const paper = $('paper').value;
  pageStyle.textContent = `@page{size:${PAPER[paper].map((n) => `${n}mm`).join(' ')};margin:0}`;
  $('paper-pages').replaceChildren(...paperPages(plan, paper));
  print();
});
$('copy-guide').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('guide').value);
    say('Copied the guide.');
  } catch {
    $('guide').select();
    say('Press Ctrl+C or Cmd+C to copy the guide.');
  }
});
$('save').addEventListener('click', () => { download(`${JSON.stringify(writePanel(panel), null, 2)}\n`, `${fileName()}.json`, 'application/json'); say('Saved the panel file.'); });
$('save-svg').addEventListener('click', () => { download(cutterSvg(plan), `${fileName()}.svg`, 'image/svg+xml'); say('Saved the SVG.'); });

for (const button of $('steps').children) button.addEventListener('click', () => (view === 'photo' && button.dataset.step !== 'photo' ? finishPhoto(button.dataset.step) : go(button.dataset.step)));
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || view === 'start' || view === 'photo') return;
  if (e.target.matches?.('input[type=text], textarea')) return; // leave typing to the browser's own undo
  e.preventDefault();
  if (e.shiftKey) redo();
  else undo();
});

offerDraft();
if (!navigator.language?.endsWith('-US') && !navigator.language?.endsWith('-CA')) $('paper').value = 'a4';
fetch('panels/index.json').then((r) => r.json()).then(async (list) => {
  $('library').replaceChildren(...list.map((entry) =>
    h('li', null, h('button', { type: 'button', onclick: () => fromLibrary(entry.file, 'make') }, entry.name, h('small', null, `${entry.width} × ${entry.height} mm`)))));
  const example = readPanel(await (await fetch('panels/example-microwave.json')).json());
  example.options.bedDepth = 300;
  createViewer($('hero'), { onlyHorizontal: true }).show(layout(example));
}).catch(() => { $('library').replaceChildren(h('li', null, "The list couldn't be loaded.")); });
