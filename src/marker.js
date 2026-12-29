// The drawing surface for marking buttons. It changes the panel only through the callbacks.
import { pointIn, s } from './dom.js';

const SNAP = 0.8;
const GRIPS = [[0, 0], [1, 0], [1, 1], [0, 1]];

export function createMarker(svg, { panel, select, change, add, remove, moved }) {
  let drag = null;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const lines = (axis, size, except) => panel().buttons.filter((b) => b.id !== except).flatMap((b) => [b[axis], b[axis] + b[size]]);
  const snap = (v, list) => {
    const near = list.reduce((best, c) => (Math.abs(c - v) < Math.abs(best - v) ? c : best), Infinity);
    return Math.abs(near - v) <= SNAP ? near : v;
  };
  const box = ([ax, ay], [bx, by]) => ({ x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx), h: Math.abs(ay - by) });
  const point = (event, except) => {
    const { width, height } = panel();
    const [x, y] = pointIn(svg, event);
    return [clamp(snap(x, lines('x', 'w', except)), 0, width), clamp(snap(y, lines('y', 'h', except)), 0, height)];
  };

  svg.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    document.activeElement?.blur(); // let a half-typed field finish on the old selection
    const id = e.target.closest('[data-id]')?.dataset.id;
    const b = panel().buttons.find((o) => o.id === id);
    if (!b && e.pointerType === 'touch') return void select(null); // a swipe on the empty panel scrolls the page
    svg.setPointerCapture(e.pointerId);
    if (b) {
      select(id);
      const grip = e.target.dataset.grip;
      const [x, y] = pointIn(svg, e);
      if (grip !== undefined) {
        const [gx, gy] = GRIPS[grip];
        drag = { kind: 'size', id, fixed: [b.x + (gx ? 0 : b.w), b.y + (gy ? 0 : b.h)] };
      } else drag = { kind: 'move', id, dx: b.x - x, dy: b.y - y, x: e.clientX, y: e.clientY, live: false };
    } else {
      drag = { kind: 'draw', from: point(e) };
      select(null);
    }
    e.preventDefault();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const { width, height, buttons } = panel();
    if (drag.kind === 'draw') {
      drag.box = box(drag.from, point(e));
      svg.querySelector('.ghost')?.remove();
      svg.append(s('rect', { class: 'item ghost', x: drag.box.x, y: drag.box.y, width: drag.box.w, height: drag.box.h, 'stroke-width': 0.6 }));
      return;
    }
    const b = buttons.find((o) => o.id === drag.id);
    if (!b) return;
    if (drag.kind === 'size') {
      const r = box(drag.fixed, point(e, b.id));
      if (r.w >= 2 && r.h >= 2) change(b.id, r, 'drag');
      return;
    }
    if (!drag.live && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.live = true;
    const [px, py] = pointIn(svg, e);
    const place = (v, size, axis, key, max) => {
      const list = lines(axis, key, b.id);
      const near = snap(v, list);
      const far = snap(v + size, list) - size;
      return clamp(near !== v ? near : far, 0, max - size);
    };
    change(b.id, { x: place(px + drag.dx, b.w, 'x', 'w', width), y: place(py + drag.dy, b.h, 'y', 'h', height) }, 'drag');
  });
  const end = (e) => {
    if (drag?.kind === 'draw') {
      svg.querySelector('.ghost')?.remove();
      if (e.type === 'pointerup' && drag.box?.w >= 3 && drag.box?.h >= 3) add(drag.box);
    }
    drag = null;
    change(null);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  svg.addEventListener('focusin', (e) => {
    const id = e.target.dataset?.id;
    if (id) select(id);
  });
  svg.addEventListener('keydown', (e) => {
    const b = panel().buttons.find((o) => o.id === e.target.dataset?.id);
    if (!b) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const { width, height } = panel();
    if (d) {
      if (e.shiftKey) change(b.id, { w: clamp(b.w + d[0], 2, width - b.x), h: clamp(b.h + d[1], 2, height - b.y) }, 'keys');
      else change(b.id, { x: clamp(b.x + d[0], 0, width - b.w), y: clamp(b.y + d[1], 0, height - b.h) }, 'keys');
      moved(b.id);
      e.preventDefault();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      remove(b.id);
      e.preventDefault();
    }
  });

  return function draw(plan, selected, image) {
    const { width, height, buttons } = panel();
    const pad = Math.max(width, height) * 0.02;
    const line = Math.max(width, height) / 400;
    svg.setAttribute('viewBox', `${-pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}`);
    const focused = svg.contains(document.activeElement) ? document.activeElement.dataset?.id : null;
    const items = buttons.map((b) => {
      const chosen = b.id === selected;
      const size = clamp((b.w * 1.6) / Math.max(4, b.name.length), 1.6, 5);
      const form = b.shape === 'round'
        ? { tag: 'ellipse', at: { cx: b.x + b.w / 2, cy: b.y + b.h / 2, rx: b.w / 2, ry: b.h / 2 } }
        : { tag: 'rect', at: { x: b.x, y: b.y, width: b.w, height: b.h, rx: Math.min(2, b.w / 2, b.h / 2) } };
      return s('g', { 'data-id': b.id, tabindex: 0, role: 'button', class: chosen ? 'selected' : null, 'aria-label': `${b.name || 'Unnamed'}, ${b.type === 'screen' ? 'display' : 'button'}, left ${b.x}, top ${b.y}, ${b.w} by ${b.h} mm` },
        s(form.tag, { ...form.at, class: 'halo', 'stroke-width': line * 4 }),
        s(form.tag, { ...form.at, class: `item ${b.type}`, 'stroke-width': line * 2 }),
        !image && s('text', { x: b.x + b.w / 2, y: b.y + b.h / 2 + size / 3, 'font-size': size, 'text-anchor': 'middle', fill: '#10272c', 'pointer-events': 'none' }, b.name),
        chosen && GRIPS.map(([x, y], i) => s('circle', { class: 'grip', 'data-grip': i, cx: b.x + x * b.w, cy: b.y + y * b.h, r: line * 5, 'stroke-width': line, cursor: i % 2 ? 'nesw-resize' : 'nwse-resize' })));
    });
    const shrunk = plan.items.filter(({ b, hole }) => hole.w < b.w || hole.h < b.h);
    svg.replaceChildren(
      s('rect', { class: 'sheet', width, height }),
      ...(image ? [s('image', { href: image, width, height, preserveAspectRatio: 'none' })] : []),
      ...items,
      ...shrunk.map(({ hole }) => s('rect', { class: 'hole', x: hole.x, y: hole.y, width: hole.w, height: hole.h, rx: 2, 'stroke-width': line * 2, 'pointer-events': 'none' })),
      ...plan.labels.flatMap((l) => l.dots.map(([x, y]) => s('circle', { class: 'dot', cx: x, cy: y, r: 0.78, 'pointer-events': 'none' }))),
    );
    if (focused) svg.querySelector(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
  };
}
