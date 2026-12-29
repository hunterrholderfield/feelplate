// Straightens a photo: maps the four corners of the panel to a flat rectangle.

/** The 3 × 3 matrix that takes the unit square to a quad given as four [x, y] corners, clockwise from top left. */
export function squareToQuad([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const [dx1, dx2, dx3] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3];
  const [dy1, dy2, dy3] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

/** The inverse of a 3 × 3 matrix, up to scale, which is all a projection needs. */
export const invert = ([a, b, c, d, e, f, g, h, i]) => [
  e * i - f * h, c * h - b * i, b * f - c * e,
  f * g - d * i, a * i - c * g, c * d - a * f,
  d * h - e * g, b * g - a * h, a * e - b * d,
];

export function project(m, u, v) {
  const w = m[6] * u + m[7] * v + m[8];
  return [(m[0] * u + m[1] * v + m[2]) / w, (m[3] * u + m[4] * v + m[5]) / w];
}

/** True if the corners make a proper four-sided shape: no crossing and no dents. */
export function isConvex(q) {
  const signs = q.map((p, i) => {
    const [a, b] = [q[(i + 1) % 4], q[(i + 2) % 4]];
    return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]);
  });
  return signs.every((s) => s > 1);
}

/** Resample source pixels ({ data, width, height }, RGBA) into a flat width × height image. */
export function flatten(source, quad, width, height) {
  const m = squareToQuad(quad);
  const out = new Uint8ClampedArray(width * height * 4);
  const { data, width: sw, height: sh } = source;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [sx, sy] = project(m, (x + 0.5) / width, (y + 0.5) / height);
      const px = Math.min(sw - 1.001, Math.max(0, sx - 0.5));
      const py = Math.min(sh - 1.001, Math.max(0, sy - 0.5));
      const ix = Math.floor(px), iy = Math.floor(py);
      const fx = px - ix, fy = py - iy;
      const i = (iy * sw + ix) * 4, o = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        out[o + c] =
          (data[i + c] * (1 - fx) + data[i + 4 + c] * fx) * (1 - fy) +
          (data[i + sw * 4 + c] * (1 - fx) + data[i + sw * 4 + 4 + c] * fx) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}
