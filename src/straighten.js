// The photo step: four handles on the corners of the panel, with a magnifier.
import { pointIn, s } from './dom.js';
import { flatten, isConvex } from './warp.js';

const NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];

export async function loadPhoto(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 2600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  const [w, h] = [canvas.width, canvas.height];
  return { canvas, url: URL.createObjectURL(blob), w, h, quad: [[0.15, 0.1], [0.85, 0.1], [0.85, 0.9], [0.15, 0.9]].map(([x, y]) => [x * w, y * h]) };
}

export function straighten(svg, photo, say) {
  const { w, h, quad } = photo;
  const unit = Math.max(w, h) / 100;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const image = () => s('image', { href: photo.url, width: w, height: h });
  const shape = s('path', { class: 'quad', 'stroke-width': unit * 0.35 });
  const size = Math.min(w, h) * 0.34;
  const lens = s('svg', { width: size, height: size, visibility: 'hidden' }, image());
  const cross = s('path', { class: 'quad', visibility: 'hidden', 'stroke-width': unit * 0.25 });
  const handles = quad.map((_, i) => s('circle', { class: 'corner', r: unit * 2.6, 'stroke-width': unit * 0.5, tabindex: 0, role: 'button', 'aria-label': `${NAMES[i]} corner. Arrow keys move it.` }));

  const draw = (active = -1) => {
    shape.setAttribute('d', `M${quad.map((p) => p.join(' ')).join('L')}Z`);
    handles.forEach((c, i) => { c.setAttribute('cx', quad[i][0]); c.setAttribute('cy', quad[i][1]); });
    const visibility = active < 0 ? 'hidden' : 'visible';
    lens.setAttribute('visibility', visibility);
    cross.setAttribute('visibility', visibility);
    if (active < 0) return;
    const [x, y] = quad[active];
    const view = size / 5;
    const [lx, ly] = [x < w / 2 ? w - size : 0, y < h / 2 ? h - size : 0];
    lens.setAttribute('x', lx);
    lens.setAttribute('y', ly);
    lens.setAttribute('viewBox', `${x - view / 2} ${y - view / 2} ${view} ${view}`);
    cross.setAttribute('d', `M${lx} ${ly}h${size}v${size}h${-size}zM${lx + size / 2} ${ly}v${size}M${lx} ${ly + size / 2}h${size}`);
  };
  const move = (i, x, y) => {
    quad[i] = [Math.min(w, Math.max(0, x)), Math.min(h, Math.max(0, y))];
    draw(i);
  };
  handles.forEach((c, i) => {
    let offset = null;
    c.addEventListener('pointerdown', (e) => {
      const [x, y] = pointIn(svg, e);
      offset = [quad[i][0] - x, quad[i][1] - y];
      c.setPointerCapture(e.pointerId);
      draw(i);
    });
    c.addEventListener('pointermove', (e) => {
      if (!offset) return;
      const [x, y] = pointIn(svg, e);
      move(i, x + offset[0], y + offset[1]);
    });
    for (const type of ['pointerup', 'pointercancel']) c.addEventListener(type, () => { offset = null; draw(); });
    c.addEventListener('blur', () => draw());
    c.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      const step = e.shiftKey ? unit * 2 : unit / 10;
      move(i, quad[i][0] + d[0] * step, quad[i][1] + d[1] * step);
      say(`${NAMES[i]}: ${((quad[i][0] / w) * 100).toFixed(1)}% across, ${((quad[i][1] / h) * 100).toFixed(1)}% down the photo`);
    });
  });
  svg.replaceChildren(image(), shape, ...handles, lens, cross);
  draw();
}

/** The straightened panel as an image URL, or null if the corners are crossed. */
export async function straightened(photo, width, height) {
  if (!isConvex(photo.quad)) return null;
  const scale = Math.min(8, 1600 / Math.max(width, height));
  const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
  const source = photo.canvas.getContext('2d').getImageData(0, 0, photo.w, photo.h);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').putImageData(new ImageData(flatten(source, photo.quad, w, h), w, h), 0, 0);
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  return URL.createObjectURL(blob);
}
