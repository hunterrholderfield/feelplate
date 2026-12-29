// A small WebGL viewer: flat shading, two colours, drag or arrow keys to turn.
import { buildPiece, normal } from './mesh.js';

const VERTEX = `attribute vec3 p;attribute vec3 n;uniform mat4 m;uniform mat3 r;varying vec3 v;void main(){v=r*n;gl_Position=m*vec4(p,1.);}`;
const FRAGMENT = `precision mediump float;varying vec3 v;uniform vec3 c;void main(){vec3 n=normalize(v);float d=max(dot(n,normalize(vec3(-.45,.6,.75))),0.);float f=max(dot(n,normalize(vec3(.8,-.3,.4))),0.);gl_FragColor=vec4(c*(.42+.6*d+.12*f),1.);}`;
const SHEET = [0.96, 0.95, 0.91];
const RAISED = [1, 0.48, 0.1];

export function createViewer(canvas, { tilt = -0.75, turn = -0.45, onlyHorizontal = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) return { show() {}, clear() {}, ok: false };
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const [uM, uR, uC] = ['m', 'r', 'c'].map(uniform);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, offset] of [['p', 0], ['n', 12]]) {
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 24, offset);
  }

  let counts = [0, 0];
  let half = [50, 50];
  let zoom = 1;
  let queued = false;

  const draw = () => {
    queued = false;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const [w, h] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const [ct, st, cx, sx] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)];
    // Turn about the sheet's own upright axis, then tilt away from the viewer.
    const R = [[ct, -st, 0], [cx * st, cx * ct, -sx], [sx * st, sx * ct, cx]];
    const reach = (row) => Math.abs(row[0]) * half[0] + Math.abs(row[1]) * half[1] + 4;
    const focal = 3.2;
    const depth = reach(R[2]);
    const distance = depth + Math.max((reach(R[0]) * focal * h) / w, reach(R[1]) * focal) / (0.86 * zoom);
    const [near, far] = [Math.max(1, distance - depth * 2), distance + depth * 2];
    const [a, b] = [(far + near) / (near - far), (2 * far * near) / (near - far)];
    const fx = (focal * h) / w;
    const M = [];
    for (let c = 0; c < 3; c++) M.push(fx * R[0][c], focal * R[1][c], a * R[2][c], -R[2][c]);
    M.push(0, 0, -a * distance + b, distance);
    gl.uniformMatrix4fv(uM, false, M);
    gl.uniformMatrix3fv(uR, false, [0, 1, 2].flatMap((c) => [R[0][c], R[1][c], R[2][c]]));
    gl.uniform3fv(uC, SHEET);
    gl.drawArrays(gl.TRIANGLES, 0, counts[0]);
    gl.uniform3fv(uC, RAISED);
    gl.drawArrays(gl.TRIANGLES, counts[0], counts[1]);
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  const rotate = (dx, dy) => {
    turn += dx;
    tilt = Math.min(0, Math.max(-1.45, tilt + dy));
    queue();
  };

  let last = null;
  canvas.addEventListener('pointerdown', (e) => { last = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!last) return;
    rotate((e.clientX - last[0]) / 150, onlyHorizontal || e.pointerType === 'touch' ? 0 : (e.clientY - last[1]) / 150);
    last = [e.clientX, e.clientY];
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { last = null; });
  canvas.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key];
    if (step) { rotate(...step); e.preventDefault(); }
    if (e.key === '+' || e.key === '=') { zoom = Math.min(4, zoom * 1.2); queue(); }
    if (e.key === '-') { zoom = Math.max(0.6, zoom / 1.2); queue(); }
  });
  new ResizeObserver(queue).observe(canvas);

  return {
    ok: true,
    clear() { counts = [0, 0]; queue(); },
    show(plan) {
      const gap = 6;
      const cuts = (key, size) => [...new Set(plan.pieces.map((p) => p[key]))].sort((a, b) => a - b).filter((v) => v > 0 && v < size);
      const [xs, ys] = [cuts('x', plan.width), cuts('y', plan.height)];
      half = [(plan.width + xs.length * gap) / 2, (plan.height + ys.length * gap) / 2];
      const parts = [[], []];
      for (const piece of plan.pieces) {
        const { sheet, raised } = buildPiece(plan, piece);
        const dx = piece.x + gap * xs.filter((v) => v <= piece.x).length - half[0];
        const dy = half[1] - (piece.y + piece.h) - gap * ys.filter((v) => v <= piece.y).length;
        [sheet, raised].forEach((list, i) => {
          for (const tri of list) {
            const n = normal(tri);
            for (const v of tri) parts[i].push(v[0] + dx, v[1] + dy, v[2], ...n);
          }
        });
      }
      counts = parts.map((p) => p.length / 6);
      gl.bufferData(gl.ARRAY_BUFFER, concat(parts), gl.STATIC_DRAW);
      queue();
    },
  };
}

function concat([a, b]) {
  const out = new Float32Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}
