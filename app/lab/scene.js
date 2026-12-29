/* Draws a model on a canvas, in 2D or 3D. No graphics card or library is needed.
   A model is plain data: { name, view: '2d'|'3d', vars: { n: { v, min, max, step } }, layers: [...], range, readout }.
   The formula box and the assistant both make models by writing that data. */
const GRAPHS = {
  cycle: (n) => Array.from({ length: n }, (_, i) => [i, (i + 1) % n]),
  path: (n) => Array.from({ length: n - 1 }, (_, i) => [i, i + 1]),
  complete: (n) => Array.from({ length: n }, (_, i) => Array.from({ length: i }, (_, j) => [j, i])).flat(),
  wheel: (n) => [...GRAPHS.cycle(n - 1), ...Array.from({ length: n - 1 }, (_, i) => [i, n - 1])],
  star: (n) => Array.from({ length: n - 1 }, (_, i) => [i, n - 1]),
};
const SOLIDS = (() => {
  const p = (1 + Math.sqrt(5)) / 2,
    s = [-1, 1];
  const all = (f) => s.flatMap((a) => s.map((b) => f(a, b)));
  const cube = s.flatMap((x) => s.flatMap((y) => s.map((z) => [x, y, z])));
  const turn = (v) => [v, [v[1], v[2], v[0]], [v[2], v[0], v[1]]];
  const ring = (n, z) =>
    Array.from({ length: n }, (_, i) => [1.2 * Math.cos((2 * Math.PI * i) / n), 1.2 * Math.sin((2 * Math.PI * i) / n), z]);
  return {
    tetrahedron: [
      [1, 1, 1],
      [1, -1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
    ],
    cube,
    octahedron: s.flatMap((a) => turn([a * 1.5, 0, 0])),
    dodecahedron: [...cube, ...all((a, b) => [0, a / p, b * p]).flatMap(turn)],
    icosahedron: all((a, b) => [0, a, b * p]).flatMap(turn),
    'triangular prism': [...ring(3, -1), ...ring(3, 1)],
    'square pyramid': [...ring(4, -0.8), [0, 0, 1.2]],
  };
})();
const V3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  mix: (a, b, t) => a.map((x, i) => x + (b[i] - x) * t),
  mean: (ps) => [0, 1, 2].map((i) => ps.reduce((s, p) => s + p[i], 0) / ps.length),
};
/* the ids of points around their middle, in order, seen from outside */
function around(ids, at, out) {
  const c = V3.mean(ids.map(at)),
    u = V3.sub(at(ids[0]), c),
    w = V3.cross(out, u),
    l = Math.hypot(...out);
  return ids
    .map((i) => [Math.atan2(V3.dot(V3.sub(at(i), c), w) / l, V3.dot(V3.sub(at(i), c), u)), i])
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);
}
const hulls = {};
function hull(name) {
  if (hulls[name]) return hulls[name];
  const P = SOLIDS[name],
    faces = new Map(),
    N = P.length;
  for (let a = 0; a < N; a++)
    for (let b = a + 1; b < N; b++)
      for (let c = b + 1; c < N; c++) {
        let n = V3.cross(V3.sub(P[b], P[a]), V3.sub(P[c], P[a]));
        if (Math.hypot(...n) < 1e-9) continue;
        if (V3.dot(n, P[a]) < 0) n = n.map((x) => -x);
        const d = P.map((p) => V3.dot(n, V3.sub(p, P[a])));
        if (d.some((x) => x > 1e-6)) continue;
        const on = d.flatMap((x, i) => (x > -1e-6 ? [i] : []));
        faces.set(
          on.join(),
          around(on, (i) => P[i], n),
        );
      }
  return (hulls[name] = { P, faces: [...faces.values()] });
}
/* the solid with its first `cut` corners sliced off, `t` of the way along each edge */
function solid(name, cut, t) {
  const { P, faces } = hull(Object.hasOwn(SOLIDS, name) ? name : 'cube');
  /* corners facing the reader in the starting view are sliced first */
  const rank = P.map(([x, y, z], i) => [(y * 0.81 - x * 0.58) * 0.91 - z * 0.41, i])
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);
  const off = new Set(rank.slice(0, cut));
  const near = P.map(() => new Map()),
    out = [];
  for (const f of faces) {
    out.push({
      pts: f.flatMap((v, i) => {
        if (!off.has(v)) return [P[v]];
        return [f[(i + f.length - 1) % f.length], f[(i + 1) % f.length]].map((w) => {
          const p = V3.mix(P[v], P[w], t);
          near[v].set(w, p);
          return p;
        });
      }),
    });
  }
  let V = 0,
    E = faces.reduce((s, f) => s + f.length, 0) / 2;
  P.forEach((p, v) => {
    if (!off.has(v)) return void V++;
    const ids = [...near[v].keys()];
    V += ids.length;
    E += ids.length;
    out.push({ cut: true, pts: around(ids, (i) => near[v].get(i), p).map((i) => near[v].get(i)) });
  });
  return { faces: out, V, E, F: out.length };
}
/* proper colorings: split the vertices into independent sets, then color the sets */
const chromCache = new Map();
function colorings(n, edges, k) {
  const key = n + ':' + edges.join(';');
  if (!chromCache.has(key)) {
    const adj = Array.from({ length: n }, () => 0),
      ways = Array(n + 1).fill(0),
      sets = [];
    for (const [a, b] of edges) ((adj[a] |= 1 << b), (adj[b] |= 1 << a));
    (function go(v) {
      if (v === n) return void ways[sets.length]++;
      for (let i = 0; i < sets.length; i++) if (!(sets[i] & adj[v])) ((sets[i] |= 1 << v), go(v + 1), (sets[i] &= ~(1 << v)));
      (sets.push(1 << v), go(v + 1), sets.pop());
    })(0);
    chromCache.set(key, ways);
  }
  return chromCache.get(key).reduce((s, w, j) => {
    let f = w;
    for (let i = 0; i < j; i++) f *= k - i;
    return s + f;
  }, 0);
}
function someColoring(n, edges, k) {
  const col = Array(n).fill(0),
    adj = Array.from({ length: n }, () => []);
  for (const [a, b] of edges) (adj[a].push(b), adj[b].push(a));
  const go = (v) => {
    if (v === n) return true;
    for (let c = 1; c <= k; c++)
      if (adj[v].every((w) => col[w] !== c)) {
        col[v] = c;
        if (go(v + 1)) return true;
        col[v] = 0;
      }
    return false;
  };
  return go(0) ? col : col.map((_, i) => (i % k) + 1);
}
function tilings(n) {
  const T = [[''], ['|']];
  for (let i = 2; i <= n; i++) T[i] = [...T[i - 1].map((t) => t + '|'), ...T[i - 2].map((t) => t + '=')];
  return T[n];
}
const PAL = ['#b3264e', '#1f8a8c', '#d99a1c', '#3f6fc4', '#8358b5', '#5a9440'];
const RAMP = [
  [74, 13, 31],
  [176, 34, 78],
  [240, 128, 150],
  [255, 214, 196],
];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ticks = (a, b, want) => {
  const raw = (b - a) / want,
    p = 10 ** Math.floor(Math.log10(raw)),
    s = [1, 2, 5, 10].map((m) => m * p).find((m) => m >= raw),
    out = [];
  for (let x = Math.ceil(a / s - 1e-9) * s; x <= b + s * 1e-9; x += s) out.push(Math.abs(x) < s * 1e-6 ? 0 : x);
  return out;
};
const show = (x) =>
  typeof x !== 'number'
    ? String(x)
    : !isFinite(x)
      ? 'undefined'
      : Number.isInteger(x) && Math.abs(x) < 1e15
        ? x.toLocaleString('en-US')
        : String(+x.toPrecision(4));

const DASH = [[], [11, 6], [2, 6], [14, 5, 2, 5]];
/* short pieces with shared ends, joined into lines, so dashes run on evenly */
function chained(segs) {
  const ends = new Map(),
    out = [],
    seen = new Set();
  segs.forEach((s, i) => s.forEach((p) => ends.set(p[2], [...(ends.get(p[2]) || []), i])));
  const walk = (i, from) => {
    const pts = [];
    for (let k = i, p = from; k !== undefined && !seen.has(k);) {
      seen.add(k);
      const q = segs[k][0][2] === p[2] ? segs[k][1] : segs[k][0];
      pts.push(q);
      p = q;
      k = ends.get(q[2]).find((n) => !seen.has(n));
    }
    return pts;
  };
  const start = (i) => {
    if (seen.has(i)) return;
    const [a] = segs[i],
      fwd = walk(i, a),
      back = (ends.get(a[2]) || []).find((n) => !seen.has(n));
    out.push([...(back === undefined ? [] : walk(back, a).reverse()), a, ...fwd]);
  };
  segs.forEach((s, i) => s.some((p) => ends.get(p[2]).length === 1) && start(i));
  segs.forEach((_, i) => start(i));
  return out;
}
const VIEW = () => ({ yaw: -0.62, pitch: 0.42, zoom: 1, px: 0, py: 0 });

/* how much light a surface that faces this way gets */
const light = (n) => {
  const l = Math.hypot(...n) || 1;
  return Math.abs((n[0] * -0.35 + n[1] * -0.5 + n[2] * 0.79) / l);
};
/* where the corners of a piece of a surface are in it */
const CELL = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
/* any color the page uses, as numbers */
const rgbOf = (() => {
  const known = new Map();
  let g;
  return (color) => {
    if (known.has(color)) return known.get(color);
    g ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = color;
    g.fillRect(0, 0, 1, 1);
    const rgb = [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    known.set(color, rgb);
    return rgb;
  };
})();

class Scene {
  constructor(canvas, { still, onchange } = {}) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.still = still;
    this.onchange = onchange;
    this.view = VIEW();
    this.moved = {};
    this.sizer = new ResizeObserver(() => this.draw());
    this.sizer.observe(canvas);
    /* after the graphics card was reset, or the computer slept */
    canvas.addEventListener('contextrestored', () => this.draw());
    if (!still) this.listen();
  }
  /* a model keeps its own view, so it opens the way it was left */
  set(model) {
    this.spots = undefined;
    this.tr = null;
    this.m = model;
    this.slow = false;
    this.pace = undefined;
    this.view = this.still ? { ...VIEW(), ...model?.cam } : model ? Object.assign((model.cam ??= {}), { ...VIEW(), ...model.cam }) : VIEW();
    this.moved = this.still ? {} : model ? (model.moved ??= {}) : {};
    this.draw();
  }
  reset() {
    Object.assign(this.view, VIEW());
    this.m.moved = this.moved = {};
    this.draw();
  }
  /* what to draw: the parts that came with the model, then the reader's own expressions */
  gather() {
    /* the expressions are read again only when something in the model changes */
    const { layers, exprs, vars, axes, range } = this.m,
      key = JSON.stringify([layers, exprs, vars, axes, range, this.range, this.on]);
    if (this.key === key && this.from === this.m) return this.L;
    this.key = key;
    this.from = this.m;
    this.L = (layers || []).map((l, i) => ({ ...l, color: l.color ?? i }));
    const rows = this.m.exprs?.length ? Rows.of(this.m) : [];
    (this.m.exprs || []).forEach((x, i) => {
      if (x.hide || !Rows.ready(rows[i])) return;
      const { r } = rows[i];
      this.L.push({
        ...r,
        ...x.opt,
        dom: { ...r.dom, ...x.dom },
        color: x.color,
        dash: DASH[x.dash ?? Math.floor(i / PAL.length) % 4],
        tag: this.m.axes?.labels === true ? i + 1 : 0,
        id: x.id,
        on: x.id === this.on,
        mine: true,
      });
    });
    return this.L;
  }
  /* the conditions as functions of a place in space, for cutting surfaces cleanly along them */
  cutters(l) {
    const S = ['x', 'y', 'z', 'r', 'θ', 'ρ', 'φ'];
    return (l.cut3 ??=
      l.cond &&
      l.type !== 'region' &&
      this.m.view === '3d' &&
      l.cond.every((c) => Formula.parse(c.f).free.every((v) => S.includes(v) || v in this.e))
        ? l.cond.map((c) => Formula.parse(c.f).run)
        : []);
  }
  /* whether a point satisfies the conditions of an expression */
  holds(l, e) {
    if (
      !l.cond ||
      l.type === 'region' ||
      (this.m.view === '3d' && (l.type !== 'param' || Object.keys(l.dom).length > 1) && this.cutters(l).length)
    )
      return true;
    l.test ??= l.cond.map((c) => [Formula.parse(c.f).run, c.strict]);
    return l.test.every(([f, strict]) => {
      const v = f(e);
      return strict ? v > 0 : v >= -1e-9;
    });
  }
  env() {
    return Object.fromEntries(Object.entries(this.m.vars || {}).map(([k, v]) => [k, v.v]));
  }
  val(x, d = 0) {
    if (x === undefined) return d;
    const r = Formula.value(x, this.e);
    return isFinite(r) ? r : d;
  }
  word(x) {
    return typeof x === 'string' && x[0] === '$' ? this.e[x.slice(1)] : x;
  }
  /* The model is being turned, moved or changed. Once that stops for a moment, it is drawn again in full. */
  touch() {
    this.touched = performance.now();
    clearTimeout(this.rest);
    this.rest = setTimeout(() => this.draw(), 180);
  }
  /* how long a drawing takes, with what the browser does after this script */
  time(from) {
    if (this.timing || this.slow) return;
    this.timing = requestAnimationFrame(() => {
      this.timing = 0;
      this.pace = (this.pace ?? 16) * 0.8 + (performance.now() - from) * 0.2;
      this.slow = this.pace > 24;
    });
  }
  moving() {
    return performance.now() - (this.touched ?? -1e4) < 170;
  }
  draw() {
    if (this.wait) return;
    this.wait = requestAnimationFrame(() => {
      this.wait = 0;
      this.now();
    });
  }
  now() {
    const { c, g } = this,
      w = c.clientWidth,
      h = c.clientHeight,
      d = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h || !this.m) return;
    const from = performance.now();
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) ((c.width = Math.round(w * d)), (c.height = Math.round(h * d)));
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    const css = getComputedStyle(c);
    this.ink = css.color;
    this.soft = css.borderTopColor;
    this.line = css.outlineColor;
    this.paper = css.backgroundColor;
    this.w = w;
    this.h = h;
    this.e = this.env();
    this.hits = [];
    g.lineJoin = g.lineCap = 'round';
    g.textBaseline = 'middle';
    let bad = '';
    try {
      this.gather();
      this.m.view === '3d' ? this.draw3() : this.draw2();
    } catch (err) {
      bad = err.message;
    }
    this.onchange?.(bad);
    if (this.moving()) this.time(from);
  }
  text(s, x, y, { size = 13, color = this.ink, align = 'center', weight = 500, math } = {}) {
    this.g.font = math
      ? `${math === 'name' ? 'italic' : weight > 550 ? 'bold' : ''} ${size + 4}px ${math === 'name' ? 'KaTeX_Math' : 'KaTeX_Main'}, "STIX Two Text", serif`
      : `${weight} ${size}px "Instrument Sans", "Noto Sans Math", system-ui, sans-serif`;
    this.g.textAlign = align;
    this.g.fillStyle = color;
    this.g.fillText(s, x, y);
  }

  /* 2D */
  draw2() {
    const plain = this.L.find((l) => ['graph', 'tilings', 'squares', 'lattice'].includes(l.type));
    if (plain) return this['draw_' + plain.type](plain);
    const { g, w, h, view: v } = this,
      r = this.range || this.m.range || {},
      ax = this.m.axes || {},
      still = this.still,
      L = 0,
      B = 0,
      T = 0,
      R = 0;
    const W = w - L - R,
      H = h - T - B;
    let [x0, x1] = (r.x || [-10, 10]).map((x) => this.val(x)),
      [y0, y1] = (r.y || [-4, 4]).map((y) => this.val(y));
    if (!r.y && ax.equal) {
      const m = this.val(ax.cy, 0),
        s = ((x1 - x0) / 2) * (H / W);
      [y0, y1] = [m - s, m + s];
    } else if (!r.y) {
      const ys = this.L.flatMap((l) => this.samples(l, x0, x1, 200).map((p) => p[1]))
        .filter(isFinite)
        .sort((a, b) => a - b);
      if (ys.length) {
        y0 = Math.min(0, ys[Math.floor(ys.length * 0.03)]);
        y1 = Math.max(0, ys[Math.ceil(ys.length * 0.97) - 1]);
        const pad = (y1 - y0 || 2) * 0.1;
        ((y1 += pad), y0 < 0 && (y0 -= pad));
        if (y1 === y0) y1 = y0 + 1;
      }
    }
    const sx = (x1 - x0) / 2 / v.zoom,
      sy = (y1 - y0) / 2 / v.zoom;
    const cx = (x0 + x1) / 2 - (v.px / W) * 2 * sx,
      cy = (y0 + y1) / 2 + (v.py / H) * 2 * sy;
    [x0, x1, y0, y1] = [cx - sx, cx + sx, cy - sy, cy + sy];
    this.win = { x: [x0, x1], y: [y0, y1] };
    const X = (x) => L + ((x - x0) / (x1 - x0)) * W,
      Y = (y) => T + H - ((y - y0) / (y1 - y0)) * H;
    const line = (pts, c, wd) => {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
      g.strokeStyle = c;
      g.lineWidth = wd;
      g.stroke();
    };
    const every = (a, b, want, step) =>
      step > 0 && (b - a) / step < 200
        ? Array.from(
            { length: Math.max(0, Math.floor(b / step + 1e-9) - Math.ceil(a / step - 1e-9) + 1) },
            (_, i) => +((Math.ceil(a / step - 1e-9) + i) * step).toPrecision(12),
          )
        : ticks(a, b, want);
    const clip = (f) => {
      g.save();
      g.beginPath();
      g.rect(L, T, W, H);
      g.clip();
      f();
      g.restore();
    };
    const polar = ax.polar === true || (ax.polar !== false && this.L.length && this.L.every((l) => l.type === 'polar'));
    const tx = every(x0, x1, W / 80, +ax.tx),
      ty = every(y0, y1, H / 60, +ax.ty);
    if (polar && ax.grid !== false)
      clip(() => {
        const far = Math.max(Math.hypot(x0, y0), Math.hypot(x1, y1), Math.hypot(x0, y1), Math.hypot(x1, y0)),
          step = tx.length > 1 ? tx[1] - tx[0] : 1;
        for (let q = step; q < far && q / step < 60; q += step) {
          g.beginPath();
          g.ellipse(X(0), Y(0), (q / (x1 - x0)) * W, (q / (y1 - y0)) * H, 0, 0, 7);
          g.strokeStyle = this.line;
          g.lineWidth = 1;
          g.stroke();
        }
        for (let a = 0; a < 12; a++)
          line(
            [
              [X(0), Y(0)],
              [X(far * Math.cos((a * Math.PI) / 6)), Y(far * Math.sin((a * Math.PI) / 6))],
            ],
            this.line,
            1,
          );
      });
    const zx = clamp(X(0), L, L + W),
      zy = clamp(Y(0), T, T + H);
    /* fainter lines between the numbered ones */
    if (ax.grid !== false && ax.minor !== false && !polar && !still) {
      g.globalAlpha = 0.45;
      for (const [list, vert] of [
        [tx, 1],
        [ty, 0],
      ]) {
        const st = list.length > 1 ? list[1] - list[0] : 0,
          k = /^2/.test(st.toExponential()) ? 4 : 5;
        if (st)
          for (let t = list[0] - st; t < list.at(-1) + st; t += st / k)
            line(
              vert
                ? [
                    [X(t), T],
                    [X(t), T + H],
                  ]
                : [
                    [L, Y(t)],
                    [L + W, Y(t)],
                  ],
              this.line,
              1,
            );
      }
      g.globalAlpha = 1;
    }
    const put = (s, x, y, align) => {
      g.font = '500 12.5px "Instrument Sans", system-ui, sans-serif';
      g.textAlign = align;
      g.lineWidth = 4;
      g.strokeStyle = this.paper;
      g.strokeText(s, x, y);
      this.text(s, x, y, { color: this.soft, size: 12.5, align });
    };
    const nums = [];
    for (const [list, vert] of [
      [tx, 1],
      [ty, 0],
    ])
      for (const t of list) {
        const p = vert
          ? [
              [X(t), T],
              [X(t), T + H],
            ]
          : [
              [L, Y(t)],
              [L + W, Y(t)],
            ];
        if (t === 0) line(p, this.ink, still ? 1.2 : 1.6);
        else if (ax.grid !== false && !polar) line(p, this.line, 1);
        else if (ax.ticks !== false)
          line(
            vert
              ? [
                  [X(t), zy - 4],
                  [X(t), zy + 4],
                ]
              : [
                  [zx - 4, Y(t)],
                  [zx + 4, Y(t)],
                ],
            this.soft,
            1.4,
          );
        if (ax.nums === false || still) continue;
        if (t !== 0) nums.push([t, vert]);
      }
    for (const [t, vert] of nums) {
      const s = show(t);
      if (vert) {
        if (X(t) > 14 && X(t) < W - 14) put(s, X(t), clamp(zy + 13, 11, H - 11), 'center');
      } else if (Y(t) > 10 && Y(t) < H - 10) {
        g.font = '500 12.5px "Instrument Sans", system-ui, sans-serif';
        const tw = g.measureText(s).width;
        zx - 7 - tw < 4 ? put(s, 5, Y(t), 'left') : put(s, Math.min(zx - 7, W - 5), Y(t), 'right');
      }
    }
    if (!still && ax.nums !== false && X(0) > 14 && X(0) < W && Y(0) > 0 && Y(0) < H - 14) put('0', X(0) - 7, Y(0) + 13, 'right');
    if (ax.names && !still) {
      this.text(ax.names[0], L + W - 8, clamp(Y(0) - 13, T + 10, T + H - 8), { math: 'name' });
      this.text(ax.names[1], clamp(X(0) + 13, L + 10, L + W - 8), T + 9, { math: 'name' });
    }
    const tags = [];
    this.near2 = [];
    this.at2 = { X, Y, back: (x, y) => [x0 + ((x - L) / W) * (x1 - x0), y1 - ((y - T) / H) * (y1 - y0)], x: [x0, x1], y: [y0, y1], W, H };
    const arrow = (a, b, c, wd, head = 11) => {
      const t = Math.atan2(b[1] - a[1], b[0] - a[0]),
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1) return;
      head = Math.min(head, l * 0.6);
      line([a, [b[0] - Math.cos(t) * head * 0.7, b[1] - Math.sin(t) * head * 0.7]], c, wd);
      g.beginPath();
      g.moveTo(...b);
      for (const s of [-0.42, 0.42]) g.lineTo(b[0] - Math.cos(t + s) * head, b[1] - Math.sin(t + s) * head);
      g.closePath();
      g.fillStyle = c;
      g.fill();
    };
    clip(() => {
      for (const l of this.L) {
        const color = PAL[l.color % PAL.length],
          wd = l.on ? 4.4 : still ? 3 : 2.6,
          e = { ...this.e };
        g.fillStyle = color;
        const cand = [],
          see = (x, y, hold) => {
            if (x > L + 13 && x < L + W - 13 && y > T + 13 && y < T + H - 13) cand.push([x, y, hold]);
            else (!away || Math.hypot(x - L - W / 2, y - T - H / 2) < away[2]) && (away = [x, y, Math.hypot(x - L - W / 2, y - T - H / 2)]);
          };
        let away;
        if (l.type === 'field') {
          const n = clamp(this.val(ax.density, 16), 5, 40),
            cell = W / n,
            f = l.comps.map((c) => Formula.parse(c).run),
            at = [];
          for (let i = 0.5; i < n; i++)
            for (let j = 0.5; j < H / cell; j++) {
              ((e.x = x0 + ((x1 - x0) * i) / n), (e.y = y1 - ((y1 - y0) * j * cell) / H));
              const p = f.map((k) => k(e));
              if (p.every(isFinite)) at.push([e.x, e.y, ...p, Math.hypot(...p)]);
            }
          const top = Math.max(...at.map((p) => p[4]), 1e-9);
          for (const [x, y, a, b, m] of at) {
            if (m < 1e-9) continue;
            const k = (cell * (0.35 + 0.5 * Math.sqrt(m / top))) / 2,
              ux = (a / m) * k,
              uy = (b / m) * k;
            g.globalAlpha = 0.4 + 0.6 * Math.sqrt(m / top);
            arrow([X(x) - ux, Y(y) + uy], [X(x) + ux, Y(y) - uy], color, l.on ? 2.6 : 1.7, 7);
          }
          g.globalAlpha = 1;
          for (const [x, y] of [
            [0.02, 0.03],
            [0.98, 0.03],
            [0.02, 0.97],
            [0.98, 0.97],
          ])
            cand.push([L + 14 + x * (W - 28), T + 14 + y * (H - 28), true]);
        } else if (l.type === 'vector') {
          const p = l.comps.map((c) => Formula.value(c, e)),
            o = [this.val(l.ox, 0), this.val(l.oy, 0)];
          if (!p.every(isFinite)) continue;
          const end = [X(o[0] + p[0]), Y(o[1] + p[1])];
          arrow([X(o[0]), Y(o[1])], end, color, wd + 0.6, 15);
          if (!still && ax.labels === true)
            this.text(`${l.name ? l.name + ' = ' : ''}⟨${p.map(show).join(', ')}⟩`, end[0] + (p[0] < 0 ? -12 : 12), end[1] - 14, {
              align: p[0] < 0 ? 'right' : 'left',
              math: 1,
            });
          for (const k of [0.5, 0.35, 0.65, 0.2, 0.8]) see(X(o[0]) + (end[0] - X(o[0])) * k, Y(o[1]) + (end[1] - Y(o[1])) * k);
        } else if (l.type === 'dots') {
          for (const q of l.pts) {
            const p = q.map((c) => Formula.value(c, e));
            if (!p.every(isFinite)) continue;
            g.beginPath();
            g.arc(X(p[0]), Y(p[1]), l.on ? 8 : 6, 0, 7);
            g.fillStyle = color;
            g.fill();
            if (!still && ax.labels === true)
              this.text(`${l.name && l.pts.length === 1 ? l.name + ' ' : ''}(${p.map(show).join(', ')})`, X(p[0]) + 11, Y(p[1]) - 13, {
                align: 'left',
                math: 1,
              });
            see(X(p[0]) - 16, Y(p[1]) + 13);
          }
        } else if (l.type === 'implicit' || l.type === 'region') {
          /* the value on a grid, one sheet for each condition */
          const cell = (l.type === 'region' ? 7 : 5) * (this.slow && this.moving() ? 2 : 1),
            nx = Math.ceil(W / cell),
            ny = Math.ceil(H / cell),
            S = (i, j) => [L + (i / nx) * W, T + H - (j / ny) * H];
          const fs = l.type === 'region' ? l.cond.map((c) => Formula.parse(c.f).run) : [Formula.parse(l.expr).run],
            F = fs.map(() => []);
          for (let i = 0; i <= nx; i++)
            for (let j = 0; j <= ny; j++) {
              ((e.x = x0 + ((x1 - x0) * i) / nx),
                (e.y = y0 + ((y1 - y0) * j) / ny),
                (e.r = Math.hypot(e.x, e.y)),
                (e.θ = Math.atan2(e.y, e.x)));
              const ok = l.type === 'region' || this.holds(l, e);
              fs.forEach((f, k) => F[k].push(ok ? f(e) : NaN));
            }
          const at = (k, i, j) => F[k][i * (ny + 1) + j];
          if (l.type === 'region') {
            g.beginPath();
            for (let i = 0; i < nx; i++)
              for (let j = 0, from = -1; j <= ny; j++) {
                const c = j < ny && [
                    [i, j],
                    [i + 1, j],
                    [i + 1, j + 1],
                    [i, j + 1],
                  ],
                  z = c && F.map((_, k) => c.map((p) => at(k, ...p))),
                  whole = c && z.every((q) => q.every((x) => x >= 0));
                if (whole && from < 0) from = j;
                if (!whole && from >= 0) {
                  const a = S(i, from),
                    b = S(i + 1, j);
                  g.rect(a[0], b[1], b[0] - a[0] + 0.3, a[1] - b[1]);
                  from = -1;
                }
                if (!c || whole || z.some((q) => q.every((x) => !(x > 0)))) continue;
                /* a piece on the edge is cut to shape */
                let poly = c.map((p, n) => ({ p: S(...p), z: z.map((q) => (isFinite(q[n]) ? q[n] : -1e-9)) }));
                for (let k = 0; k < F.length && poly.length; k++)
                  poly = poly.flatMap((a, n) => {
                    const b = poly[(n + 1) % poly.length],
                      u = a.z[k],
                      v = b.z[k],
                      t = u / (u - v);
                    return [
                      ...(u >= 0 ? [a] : []),
                      ...(u < 0 !== v < 0
                        ? [{ p: a.p.map((x, q) => x + (b.p[q] - x) * t), z: a.z.map((x, q) => x + (b.z[q] - x) * t) }]
                        : []),
                    ];
                  });
                if (poly.length > 2) (poly.forEach((a, n) => (n ? g.lineTo(...a.p) : g.moveTo(...a.p))), g.closePath());
              }
            g.globalAlpha = l.on ? 0.36 : 0.24;
            g.fill();
            g.globalAlpha = 1;
          }
          F.forEach((_, k) => {
            const segs = [],
              strict = l.type === 'region' && l.cond[k].strict;
            for (let i = 0; i < nx; i++)
              for (let j = 0; j < ny; j++) {
                const c = [
                    [i, j],
                    [i + 1, j],
                    [i + 1, j + 1],
                    [i, j + 1],
                  ],
                  z = c.map((p) => at(k, ...p)),
                  cut = [];
                if (!z.every(isFinite) || F.some((_, o) => o !== k && c.some((p) => !(at(o, ...p) >= 0)))) continue;
                for (let n = 0; n < 4; n++) {
                  const a = z[n],
                    b = z[(n + 1) % 4];
                  if (a < 0 !== b < 0) {
                    const t = a / (a - b),
                      p = S(...c[n]),
                      q = S(...c[(n + 1) % 4]),
                      h = [c[n], c[(n + 1) % 4]].map(String).sort().join();
                    cut.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, h]);
                  }
                }
                /* a sign change where the value also blows up is a gap, not a curve */
                if (cut.length < 2 || Math.max(...z.map(Math.abs)) > 1e6) continue;
                for (let n = 0; n + 1 < cut.length; n += 2)
                  (segs.push([cut[n], cut[n + 1]]), l.type === 'implicit' && see(cut[n][0], cut[n][1]));
              }
            g.strokeStyle = color;
            g.lineWidth = wd;
            g.setLineDash(strict ? [7, 7] : l.dash || []);
            for (const run of chained(segs)) line(run, color, wd);
            g.setLineDash([]);
          });
          if (l.type === 'region')
            for (let i = 2; i < nx - 1; i += 3)
              for (let j = 2; j < ny - 1; j += 3)
                if (
                  F.every((_, k) =>
                    [
                      [0, 0],
                      [2, 0],
                      [-2, 0],
                      [0, 2],
                      [0, -2],
                    ].every(([a, b]) => at(k, clamp(i + a, 0, nx), clamp(j + b, 0, ny)) > 0),
                  )
                )
                  see(...S(i, j));
        } else if (l.type === 'points') {
          const bw = Math.min(34, (W / (x1 - x0)) * 0.62);
          for (const [x, y] of this.samples(l, x0, x1, W)) {
            if (l.as === 'bars') g.fillRect(X(x) - bw / 2, Math.min(Y(y), Y(0)), bw, Math.abs(Y(y) - Y(0)));
            else (g.beginPath(), g.arc(X(x), Y(y), l.on ? 7 : 5, 0, 7), g.fill());
            if (isFinite(y)) see(X(x), Y(y) - 15);
          }
        } else {
          g.setLineDash(l.dash || []);
          g.strokeStyle = color;
          g.lineWidth = wd;
          g.beginPath();
          let up = true,
            last;
          for (const [x, y] of this.samples(l, x0, x1, W, y0, y1)) {
            const p = [X(x), Y(y)];
            if (
              !isFinite(x) ||
              !isFinite(y) ||
              Math.abs(p[1]) > 1e5 ||
              Math.abs(p[0]) > 1e5 ||
              (last && (Math.abs(p[1] - last[1]) > H * 2 || Math.abs(p[0] - last[0]) > W * 2))
            )
              up = true;
            else (up ? g.moveTo(...p) : g.lineTo(...p), (up = false));
            last = p;
            if (isFinite(p[0]) && isFinite(p[1])) see(...p);
          }
          g.stroke();
          g.setLineDash([]);
        }
        if (!still && l.mine) this.near2.push({ l, cand, color });
        if (l.tag && !still && this.L.length > 1) tags.push({ l, cand, away, color });
      }
      this.mark(
        tags,
        [L, T, W, H],
        ([x, y]) => [x0 + ((x - L) / W) * (x1 - x0), y1 - ((y - T) / H) * (y1 - y0)],
        ([x, y]) => [X(x), Y(y)],
        [X(0), Y(0)],
      );
    });
    if (still) return;
    this.special(X, Y);
    let ly = T + 14;
    for (const l of this.L) {
      if (!l.label || l.mine) continue;
      const s = this.fill(l.label);
      g.font = '600 13px "Instrument Sans", system-ui, sans-serif';
      const tw = g.measureText(s).width;
      g.fillStyle = this.paper;
      g.fillRect(L + 8, ly - 11, tw + 34, 22);
      g.fillStyle = PAL[l.color % PAL.length];
      g.fillRect(L + 14, ly - 5, 12, 10);
      this.text(s, L + 32, ly, { align: 'left', weight: 600 });
      ly += 22;
    }
  }
  /* the places that matter on the chosen curve: where it meets the axes and the other curves, and where it turns */
  places2(l) {
    const {
        x: [a, b],
      } = this.at2,
      key = JSON.stringify([l.id, l.expr, this.e, a, b, this.L.map((o) => o.expr)]);
    if (this.kept2?.key === key) return this.kept2.out;
    const e = { ...this.e },
      F = (o) => {
        const f = Formula.parse(String(o.expr)).run;
        return (x) => {
          e.x = x;
          e.y = NaN;
          const y = f(e);
          if (!o.cond) return y;
          e.y = y;
          e.r = Math.hypot(x, y);
          return this.holds(o, e) ? y : NaN;
        };
      };
    const f = F(l),
      N = 900,
      h = (b - a) / N,
      out = [],
      add = (x, kind) => {
        const y = f(x);
        if (isFinite(y) && !out.some((q) => Math.abs(q[0] - x) < h * 1.5))
          out.push([Math.abs(x) < h * 1e-6 ? 0 : x, Math.abs(y) < 1e-9 ? 0 : y, kind]);
      };
    const roots = (g) => {
      let u = a - h * 0.37,
        p = g(u);
      for (let i = 1; i <= N + 1; i++) {
        const v = u + h,
          q = g(v);
        if (p < 0 !== q < 0 && isFinite(p) && isFinite(q)) {
          let c = u,
            d = v,
            s = p;
          for (let k = 0; k < 48; k++) {
            const m = (c + d) / 2,
              z = g(m);
            z < 0 === s < 0 ? (c = m) : (d = m);
          }
          if (Math.abs(g(c)) < Math.abs(p) + Math.abs(q) + 1e-9) add((c + d) / 2);
        }
        u = v;
        p = q;
      }
    };
    if (l.type === 'curve') {
      if (a < 0 && b > 0) add(0);
      roots(f);
      const d = h / 40,
        slope = (x) => f(x + d) - f(x - d);
      const flat = Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(slope(a + ((b - a) * i) / 59))).filter(isFinite), 0) < 1e-13;
      if (!flat) roots(slope);
      for (const o of this.L)
        if (o !== l && o.type === 'curve') {
          const k = F(o);
          roots((x) => f(x) - k(x));
        }
    }
    this.kept2 = { key, out: out.length > 60 ? [] : out };
    return this.kept2.out;
  }
  special(X, Y) {
    const l = this.L.find((o) => o.on && o.mine),
      g = this.g;
    if (l)
      for (const [x, y] of this.places2(l)) {
        g.beginPath();
        g.arc(X(x), Y(y), 4.5, 0, 7);
        g.fillStyle = this.paper;
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = this.soft;
        g.stroke();
      }
    const t = this.tr,
      o = t && this.L.find((q) => q.id === t.id);
    if (!o) return;
    const [x, y] = [X(t.p[0]), Y(t.p[1])],
      s = `(${t.p.map((v) => show(+v.toFixed(Math.max(0, 3 - Math.floor(Math.log10(Math.max(1e-6, (this.at2.x[1] - this.at2.x[0]) / 10))))))).join(', ')})`;
    g.beginPath();
    g.arc(x, y, 5.5, 0, 7);
    g.fillStyle = PAL[o.color % PAL.length];
    g.fill();
    g.font = '600 14px "Instrument Sans", system-ui, sans-serif';
    const w = g.measureText(s).width + 16,
      bx = clamp(x + 10, 4, this.w - w - 4),
      by = y > 44 ? y - 38 : y + 12;
    g.fillStyle = this.paper;
    g.strokeStyle = this.line;
    g.lineWidth = 1;
    g.beginPath();
    g.roundRect(bx, by, w, 27, 7);
    g.fill();
    g.stroke();
    this.text(s, bx + 8, by + 14, { size: 14, weight: 600, align: 'left' });
  }
  /* the curve under the pointer, and the place on it */
  trace(x, y, id) {
    if (!this.at2 || this.m.view === '3d' || !this.near2) return null;
    let best = null;
    for (const { l, cand } of this.near2) {
      if ((id && l.id !== id) || !/^(curve|curveY|implicit|polar|param|points|dots)$/.test(l.type)) continue;
      if (id && l.type === 'curve') {
        const wx = this.at2.back(x, y)[0],
          v = Formula.value(l.expr, { ...this.e, x: wx });
        if (isFinite(v)) {
          best = { l, d: 0, p: [wx, v] };
          continue;
        }
      }
      for (const c of cand) {
        if (c[2]) continue;
        const d = Math.hypot(c[0] - x, c[1] - y);
        if (d < (id ? 1e9 : 9) && (!best || d < best.d)) best = { l, d, p: this.at2.back(c[0], c[1]) };
      }
    }
    if (!best) return null;
    if (best.l.type === 'curve') {
      const v = Formula.value(best.l.expr, { ...this.e, x: best.p[0] });
      if (isFinite(v)) best.p[1] = v;
    }
    const snap = this.places2(best.l)
      .map((q) => [Math.hypot(this.at2.X(q[0]) - this.at2.X(best.p[0]), this.at2.Y(q[1]) - this.at2.Y(best.p[1])), q])
      .sort((a, b) => a[0] - b[0])[0];
    return snap && snap[0] < 11 ? { id: best.l.id, p: snap[1].slice(0, 2), stay: true } : { id: best.l.id, p: best.p };
  }
  /* markers stay where the reader can see them. One keeps its place on the graph while that place is in view, and
     otherwise slides to the clearest part that is. A graph that is out of view gets an arrow at the edge */
  mark(tags, [L, T, W, H], toWorld, toScreen, cross) {
    this.spots ??= new Map();
    const used = [],
      now = performance.now(),
      calm = Prefs.calm();
    let moving = false;
    for (const id of this.spots.keys()) if (!tags.some((t) => t.l.id === id)) this.spots.delete(id);
    for (const { l, cand, away, color } of tags) {
      const old = this.spots.get(l.id);
      let spot, kept;
      if (cand.length) {
        const free = (p, d) => used.every((u) => Math.hypot(u[0] - p[0], u[1] - p[1]) > d);
        if (old?.world) {
          const o = toScreen(old.world),
            near = cand.reduce((a, b) => (Math.hypot(b[0] - o[0], b[1] - o[1]) < Math.hypot(a[0] - o[0], a[1] - o[1]) ? b : a));
          if (Math.hypot(near[0] - o[0], near[1] - o[1]) < (cross ? 9 : 30) && free(near, 24))
            ((spot = cross ? near : [...o, near[2], near[3]]), (kept = old.world));
        }
        if (!spot) {
          let best = -Infinity;
          for (let i = 0, step = Math.max(1, Math.floor(cand.length / 160)); i < cand.length; i += step) {
            const p = cand[i],
              gap = Math.min(150, ...used.map((u) => Math.hypot(u[0] - p[0], u[1] - p[1]))),
              edge = Math.min(p[0] - L, L + W - p[0], p[1] - T, T + H - p[1], 70),
              ax = cross ? Math.min(Math.abs(p[0] - cross[0]), Math.abs(p[1] - cross[1]), 40) : 0,
              mid = Math.hypot(p[0] - L - W / 2, p[1] - T - H / 2) / 12;
            const s = (gap < 24 ? -500 : 0) + gap + (p[2] ? 0 : edge * 1.2) + ax - mid;
            if (s > best) ((best = s), (spot = p));
          }
        }
        used.push(spot);
      }
      if (!spot && !away) continue;
      const to = spot || [clamp(away[0], L + 15, L + W - 15), clamp(away[1], T + 15, T + H - 15)];
      if (!spot)
        for (let k = 0; k < 12 && used.some((u) => Math.hypot(u[0] - to[0], u[1] - to[1]) < 24); k++)
          to[0] <= L + 16 || to[0] >= L + W - 16 ? (to[1] += to[1] > T + H / 2 ? -25 : 25) : (to[0] += to[0] > L + W / 2 ? -25 : 25);
      if (!spot) used.push(to);
      /* a new place is reached in a short glide */
      const jump = old && !kept && (old.world || old.off) && Math.hypot(old.at[0] - to[0], old.at[1] - to[1]) > 26 && !calm,
        slip = jump ? { from: [old.at[0] - to[0], old.at[1] - to[1]], t: now } : old?.slip,
        k = slip ? clamp(1 - (now - slip.t) / 220, 0, 1) ** 2 : 0;
      const p = k ? [to[0] + slip.from[0] * k, to[1] + slip.from[1] * k] : to;
      if (k) moving = true;
      this.spots.set(l.id, { world: spot && ((!cross && kept) || toWorld(spot)), off: !spot, at: to, slip: k ? slip : null });
      this.badge(l.tag, p[0], p[1], color, spot ? null : Math.atan2(away[1] - to[1], away[0] - to[0]));
    }
    if (moving) this.draw();
  }
  /* the number of an expression, in its color, beside what it drew */
  badge(n, x, y, c, toward = null) {
    const g = this.g;
    if (toward !== null) {
      g.beginPath();
      for (const [a, d] of [
        [0, 17],
        [0.75, 11],
        [-0.75, 11],
      ])
        g.lineTo(x + Math.cos(toward + a) * d, y + Math.sin(toward + a) * d);
      g.closePath();
      g.fillStyle = c;
      g.fill();
    }
    g.beginPath();
    g.arc(x, y, 10, 0, 7);
    g.fillStyle = c;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = this.paper;
    g.stroke();
    this.text(n, x, y + 0.5, { color: '#fff', weight: 700, size: 12 });
  }
  samples(l, x0, x1, W, y0 = -10, y1 = 10) {
    const e = { ...this.e },
      all = [],
      f = l.expr && Formula.parse(String(l.expr)).run;
    /* points outside the conditions are gaps */
    const out = !l.cond
      ? all
      : {
          push: (p) => {
            Object.assign(e, { x: p[0], y: p[1], r: Math.hypot(...p) });
            const keep = e.θ;
            if (l.type !== 'polar') e.θ = Math.atan2(p[1], p[0]);
            all.push(this.holds(l, e) ? p : [p[0], NaN]);
            e.θ = keep;
          },
        };
    if (l.type === 'points') {
      const k = l.var || 'n',
        b = Math.min(this.val(l.to, 12), this.val(l.from) + 400);
      for (let i = this.val(l.from); i <= b; i++) ((e[k] = i), out.push([i, f(e)]));
    } else if (l.type === 'curve') {
      for (let i = 0; i <= W; i++) ((e.x = x0 + ((x1 - x0) * i) / W), out.push([e.x, f(e)]));
    } else if (l.type === 'curveY') {
      for (let i = 0; i <= 800; i++) ((e.y = y0 + ((y1 - y0) * i) / 800), out.push([f(e), e.y]));
    } else if (l.type === 'polar') {
      /* most polar curves close after one turn, and some, such as cos(θ/2) or a spiral, need more */
      const again = [0.3, 1.7, 4.1].every((t) => Math.abs(f({ ...e, θ: t }) - f({ ...e, θ: t + 2 * Math.PI })) < 1e-6),
        end = 2 * Math.PI * (again ? 1 : 6),
        n = again ? 900 : 3600;
      for (let i = 0; i <= n; i++) {
        e.θ = (end * i) / n;
        const r = f(e);
        out.push([r * Math.cos(e.θ), r * Math.sin(e.θ)]);
      }
    } else if (l.type === 'param') {
      const [a, b] = l.dom.t.map((t) => this.val(t)),
        F = l.comps.map((c) => Formula.parse(c).run);
      for (let i = 0; i <= 1200; i++) ((e.t = a + ((b - a) * i) / 1200), out.push(F.map((k) => k(e))));
    }
    return all;
  }
  fill(s) {
    return String(s).replace(/\{([^{}]+)\}/g, (_, f) => {
      try {
        return /^\w+$/.test(f) && typeof this.e[f] === 'string' ? this.e[f] : show(Formula.value(f, this.e));
      } catch {
        return '?';
      }
    });
  }
  graph(l) {
    const n = clamp(Math.round(this.val(l.n, 5)), 1, 10),
      fam = this.word(l.family);
    const edges = l.edges
      ? l.edges.filter(([a, b]) => a !== b && a >= 0 && b >= 0 && a < n && b < n)
      : (GRAPHS[fam] || GRAPHS.cycle)(n).filter(([a, b]) => a !== b);
    const seen = new Set(),
      E = edges.filter(([a, b]) => {
        const k = Math.min(a, b) + '-' + Math.max(a, b);
        return !seen.has(k) && seen.add(k);
      });
    return { n, edges: E, k: clamp(Math.round(this.val(l.k, 3)), 1, 6), hub: !l.edges && ['wheel', 'star'].includes(fam) };
  }
  draw_graph(l) {
    const { g, w, h, view: v } = this,
      { n, edges, k, hub } = this.graph(l),
      sig = [n, k, edges.join(';')].join('|');
    if (this.moved.sig !== sig) this.moved = { sig, pos: {}, col: someColoring(n, edges, k) };
    const col = this.moved.col,
      R = Math.min(w, h) * 0.36 * v.zoom,
      ring = hub ? n - 1 : n,
      r = clamp(R * 0.17, 16, 26);
    const at = Array.from({ length: n }, (_, i) => {
      const p =
        this.moved.pos[i] ||
        l.pos?.[i] ||
        (hub && i === n - 1 ? [0, 0] : [Math.sin((2 * Math.PI * i) / ring), -Math.cos((2 * Math.PI * i) / ring)]);
      return [w / 2 + v.px + p[0] * R, h / 2 + v.py + p[1] * R];
    });
    let clash = 0;
    for (const [a, b] of edges) {
      const bad = col[a] === col[b];
      clash += bad;
      g.beginPath();
      g.moveTo(...at[a]);
      g.lineTo(...at[b]);
      g.setLineDash(bad ? [2, 9] : []);
      g.lineWidth = bad ? 5 : 2.4;
      g.strokeStyle = bad ? PAL[0] : this.soft;
      g.stroke();
    }
    g.setLineDash([]);
    at.forEach(([x, y], i) => {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fillStyle = PAL[(col[i] - 1) % 6];
      g.fill();
      g.lineWidth = this.focus === i ? 5 : 3;
      g.strokeStyle = this.focus === i ? this.ink : this.paper;
      g.stroke();
      this.text(col[i], x, y + 1, { color: '#fff', weight: 700, size: 15 });
      this.hits.push({ i, x, y, r: Math.max(r, 22), R });
    });
    Object.assign(this.e, { V: n, E: edges.length, P: colorings(n, edges, k), D: clash });
  }
  draw_tilings(l) {
    const { g, w, h, view: v } = this,
      n = clamp(Math.round(this.val(l.n, 4)), 1, 10),
      all = tilings(n);
    const groups = [
      ['|', 'Last column is one upright domino'],
      ['=', 'Last two columns are flat dominoes'],
    ]
      .map(([c, s]) => [s, all.filter((t) => t.endsWith(c)), c])
      .filter((x) => x[1].length);
    const W = Math.min(w - 40, 1000);
    let u = 34,
      plan;
    for (; u > 4; u -= 0.5) {
      const cols = Math.max(1, Math.floor((W + u) / (u * (n + 1))));
      plan = { cols, H: groups.reduce((s, x) => s + 44 + Math.ceil(x[1].length / cols) * u * 3, 0) };
      if (plan.H < h - 24 && (n + 1) * u <= W + u) break;
    }
    g.save();
    g.translate(w / 2 + v.px, h / 2 + v.py);
    g.scale(v.zoom, v.zoom);
    const across = Math.min(plan.cols, Math.max(...groups.map((x) => x[1].length)));
    const x0 = -Math.min(W, Math.max(across * u * (n + 1) - u, 260)) / 2;
    let y = -plan.H / 2;
    for (const [s, list, c] of groups) {
      this.text(`${s}: ${list.length}`, x0, y + 16, { align: 'left', weight: 600, size: 14 });
      y += 40;
      list.forEach((t, i) => {
        const X = x0 + (i % plan.cols) * u * (n + 1),
          Y = y + Math.floor(i / plan.cols) * u * 3,
          p = Math.max(0.8, u * 0.05);
        let a = 0;
        [...t].forEach((d, j) => {
          const last = j === t.length - 1;
          g.fillStyle = last ? (c === '|' ? PAL[0] : PAL[1]) : this.line;
          const box = (bx, by, bw, bh) => (
            g.beginPath(),
            g.roundRect(X + bx * u + p, Y + by * u + p, bw * u - 2 * p, bh * u - 2 * p, u * 0.16),
            g.fill(),
            last || ((g.strokeStyle = this.soft), (g.lineWidth = 0.8), g.stroke())
          );
          d === '|' ? (box(a, 0, 1, 2), (a += 1)) : (box(a, 0, 2, 1), box(a, 1, 2, 1), (a += 2));
        });
      });
      y += Math.ceil(list.length / plan.cols) * u * 3 + 4;
    }
    g.restore();
  }
  draw_squares(l) {
    const { g, w, h, view: v } = this,
      n = clamp(Math.round(this.val(l.n, 5)), 1, 20),
      u = (Math.min(w, h) * 0.8 * v.zoom) / n;
    const x0 = w / 2 + v.px - (n * u) / 2,
      y1 = h / 2 + v.py + (n * u) / 2;
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++) {
        const s = Math.max(a, b);
        g.fillStyle = s === n - 1 ? PAL[0] : s % 2 ? PAL[2] : PAL[1];
        g.globalAlpha = s === n - 1 ? 1 : 0.8;
        g.beginPath();
        g.roundRect(x0 + a * u + 1.5, y1 - (b + 1) * u + 1.5, u - 3, u - 3, Math.min(6, u * 0.14));
        g.fill();
        g.globalAlpha = 1;
        if (a === b && u > 20)
          this.text(2 * s + 1, x0 + (a + 0.5) * u, y1 - (b + 0.5) * u, {
            color: s !== n - 1 && s % 2 ? '#26111a' : '#fff',
            weight: 700,
            size: clamp(u * 0.36, 12, 24),
          });
      }
  }
  draw_lattice(l) {
    const { g, w, h, view: v } = this,
      m = clamp(Math.round(this.val(l.m, 4)), 1, 9),
      n = clamp(Math.round(this.val(l.n, 3)), 1, 9);
    const C = (a, b) => Formula.value('binom(a+b,b)', { a, b }),
      total = C(m, n),
      u = Math.min((w - 90) / m, (h - 80) / n, 110) * v.zoom;
    const X = (a) => w / 2 + v.px + (a - m / 2) * u,
      Y = (b) => h / 2 + v.py - (b - n / 2) * u;
    g.strokeStyle = this.line;
    g.lineWidth = 1.5;
    for (let a = 0; a <= m; a++) (g.beginPath(), g.moveTo(X(a), Y(0)), g.lineTo(X(a), Y(n)), g.stroke());
    for (let b = 0; b <= n; b++) (g.beginPath(), g.moveTo(X(0), Y(b)), g.lineTo(X(m), Y(b)), g.stroke());
    let i = (((Math.round(this.val(l.p, 1)) - 1) % total) + total) % total,
      a = m,
      b = n;
    const way = [[a, b]];
    while (a || b) {
      const left = a ? C(a - 1, b) : 0;
      if (a && (i < left || !b)) a--;
      else ((i -= left), b--);
      way.push([a, b]);
    }
    g.beginPath();
    way.forEach(([p, q], j) => (j ? g.lineTo(X(p), Y(q)) : g.moveTo(X(p), Y(q))));
    g.strokeStyle = PAL[0];
    g.lineWidth = 6;
    g.stroke();
    const on = new Set(way.map(String)),
      r = clamp(u * 0.24, 10, 20);
    for (let p = 0; p <= m; p++)
      for (let q = 0; q <= n; q++) {
        const hit = on.has([p, q] + '');
        g.beginPath();
        g.arc(X(p), Y(q), r, 0, 7);
        g.fillStyle = hit ? PAL[0] : this.paper;
        g.fill();
        g.lineWidth = 1.5;
        g.strokeStyle = hit ? PAL[0] : this.soft;
        g.stroke();
        const s = String(C(p, q));
        this.text(s, X(p), Y(q) + 1, {
          color: hit ? '#fff' : this.ink,
          weight: 600,
          size: clamp((r * 2.4) / Math.max(s.length, 2), 9, 15),
        });
      }
    this.e.T = total;
  }

  /* 3D */
  draw3() {
    const { w, h, view: v } = this,
      cy = Math.cos(v.yaw),
      sy = Math.sin(v.yaw),
      cp = Math.cos(v.pitch),
      sp = Math.sin(v.pitch),
      body = this.L.find((l) => l.type === 'solid'),
      geo = body ? null : this.shape(),
      S =
        v.zoom *
        (geo?.even
          ? Math.min(w * 0.27, h * (this.still ? 0.36 : 0.275))
          : this.still
            ? Math.min(w * 0.36, h * 0.5)
            : body
              ? Math.min(w * 0.36, h * 0.42)
              : Math.min(w * 0.29, h * 0.36)),
      at = { cy, sy, cp, sp, S, x: w / 2 + v.px, y: h / 2 + v.py };
    /* world [-1, 1] box, z up, to screen x, y and depth */
    const P = ([x, y, z]) => {
      const a = x * cy - y * sy,
        b = x * sy + y * cy,
        d = b * cp - z * sp,
        k = 6 / (6 + d);
      return [at.x + a * S * k, at.y - (z * cp + b * sp) * S * k, d];
    };
    if (body) return this.solid3(body, P);
    this.win = geo.win;
    if (!this.still) this.axes3(geo, P, at);
    this.paint3(geo, at);
    if (this.still) return;
    for (const [p, dx, dy, s] of geo.words) {
      const q = P(p);
      this.text(s, q[0] + dx, q[1] + dy, { align: 'left', math: 1 });
    }
    if (this.L.length > 1) this.mark3(geo, P);
  }

  solid3(l, P) {
    const { g } = this,
      quads = [];
    const s = solid(this.word(l.name), Math.round(this.val(l.cut, 0)), clamp(this.val(l.depth, 0.3), 0.02, 0.48));
    Object.assign(this.e, { V: s.V, E: s.E, F: s.F });
    const dots = new Map();
    for (const f of s.faces) {
      const pts = f.pts.map((p) => p.map((x) => x * 0.62)),
        q = pts.map(P),
        n = V3.cross(V3.sub(pts[1], pts[0]), V3.sub(pts[2], pts[1]));
      let area = 0;
      q.forEach((p, i) => {
        const o = q[(i + 1) % q.length];
        area += p[0] * o[1] - o[0] * p[1];
      });
      const back = area > 0;
      const lit = 0.35 + 0.65 * light(n),
        base = f.cut ? [230, 160, 40] : [190, 44, 88];
      quads.push({
        q,
        z: back ? 1e3 : -1e3,
        fill: `rgb(${base.map((c) => Math.round(c * lit))})`,
        alpha: back ? 0.25 : 0.86,
        edge: back ? this.soft : this.ink,
        wide: back ? 1.2 : 2,
        dash: back,
      });
      pts.forEach((p, i) => {
        const key = p.map((x) => x.toFixed(4)).join();
        if (!dots.has(key) || !back) dots.set(key, { q: q[i], back });
      });
    }
    quads.sort((a, b) => b.z - a.z);
    for (const f of quads) {
      g.beginPath();
      f.q.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.closePath();
      g.globalAlpha = f.alpha;
      g.fillStyle = f.fill;
      g.fill();
      g.globalAlpha = 1;
      g.setLineDash(f.dash ? [4, 5] : []);
      g.strokeStyle = f.edge;
      g.lineWidth = f.wide;
      g.stroke();
    }
    g.setLineDash([]);
    for (const d of dots.values()) {
      g.beginPath();
      g.arc(d.q[0], d.q[1], d.back ? 3 : 5, 0, 7);
      g.fillStyle = d.back ? this.soft : this.ink;
      g.fill();
    }
  }

  /* The shapes of a 3D model in its box, worked out once and kept until the model changes, so turning it only has to
     draw. While something moves on a computer that can't keep up, a rougher one stands in. */
  shape() {
    const key = this.key + this.soft,
      kept = (this.kept ??= {}),
      build = (level, box) => {
        if (kept[level]?.key === key) return kept[level];
        const from = performance.now(),
          geo = this.build3(level === 'rough', box);
        Painter.get()?.drop(kept[level]);
        Object.assign(geo, { key, took: performance.now() - from });
        return (kept[level] = geo);
      };
    if (this.still || !this.moving()) return build('full');
    /* a slider or an animation changes the shape itself on every frame */
    if (kept.full?.key !== key) return kept.full?.took > 12 ? build('rough') : build('full');
    return this.slow && !Painter.get() ? build('rough', kept.full.win) : kept.full;
  }
  build3(rough, box0) {
    const r = this.range || this.m.range || {},
      at = [],
      faces = [],
      marks = [],
      words = [];
    /* keeps a point, and answers its number */
    const put = (p) => at.push(p[0], p[1], p[2]) / 3 - 1;
    const ax = this.m.axes || {},
      L = this.L,
      mine = L.some((l) => l.mine),
      D0 = mine ? [-5, 5] : [-3, 3];
    const X = (r.x || D0).map((x) => this.val(x)),
      Y = (r.y || D0).map((y) => this.val(y)),
      N = this.still ? 26 : rough ? 22 : 42,
      raw = [],
      polys = [],
      tags = [];
    const flat = L.every((l) => l.type === 'surface' && (l.axis ?? 2) === 2);
    for (const l of L) {
      const e = { ...this.e };
      if (l.type === 'surface' && (l.axis ?? 2) === 2) {
        const f = Formula.parse(String(l.expr)).run,
          G = [];
        for (let i = 0; i <= N; i++)
          for (let j = 0; j <= N; j++) {
            ((e.x = X[0] + ((X[1] - X[0]) * i) / N),
              (e.y = Y[0] + ((Y[1] - Y[0]) * j) / N),
              (e.r = Math.hypot(e.x, e.y)),
              (e.θ = Math.atan2(e.y, e.x)));
            e.z = f(e);
            G.push([e.x, e.y, this.holds(l, e) ? e.z : NaN]);
          }
        raw.push({ l, G, n: N, m: N });
      } else if (l.type === 'parametric' || l.type === 'param') {
        const fs = (l.comps || [l.x, l.y, l.z]).map((c) => Formula.parse(String(c)).run),
          dom = l.dom || {},
          keys = l.type === 'param' ? Object.keys(dom) : l.v || /v/.test(`${l.x}${l.y}${l.z}`) ? ['u', 'v'] : ['u'];
        const range = (k) => (dom[k] || l[k] || [0, 2 * Math.PI]).map((x) => this.val(x)),
          [u0, u1] = range(keys[0]),
          two = keys.length > 1,
          [v0, v1] = two ? range(keys[1]) : [0, 0],
          n = two ? N : rough ? 160 : 400,
          m = two ? N : 0,
          G = [];
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= m; j++) {
            e[keys[0]] = u0 + ((u1 - u0) * i) / n;
            if (!two) e.t = e[keys[0]];
            else e[keys[1]] = v0 + ((v1 - v0) * j) / m;
            const p = fs.map((f) => f(e));
            if (l.cond) {
              [e.x, e.y, e.z] = p;
              e.r = Math.hypot(e.x, e.y);
              e.ρ = Math.hypot(...p);
              if (!keys.includes('θ')) e.θ = Math.atan2(e.y, e.x);
              if (!keys.includes('φ')) e.φ = Math.atan2(e.r, e.z);
            }
            G.push(this.holds(l, e) ? p : [NaN, NaN, NaN]);
          }
        raw.push({ l, G, n, m });
      }
    }
    const pick = (i) => raw.flatMap((s) => s.G.map((p) => p[i])).filter(isFinite),
      lohi = (a) => a.reduce((s, x) => [Math.min(s[0], x), Math.max(s[1], x)], [Infinity, -Infinity]);
    const par = !mine && raw.length > 0 && raw.every((s) => s.l.type === 'parametric'),
      even = par || (mine && !flat);
    /* a rough shape fills the same box as the full one, so the axes stay still */
    const bx = box0 ? box0.x : par && !r.x ? lohi(pick(0)) : X,
      by = box0 ? box0.y : par && !r.y ? lohi(pick(1)) : Y;
    let bz = box0 ? box0.z : r.z ? r.z.map((z) => this.val(z)) : even && !par ? [...X] : null;
    if (!bz) {
      const zs = pick(2).sort((a, b) => a - b);
      bz = zs.length ? [zs[Math.floor(zs.length * 0.01)], zs[Math.ceil(zs.length * 0.99) - 1]] : [-1, 1];
      /* keep the whole surface unless a spike would flatten the rest */
      if (zs.length && zs.at(-1) - zs[0] < 3 * (bz[1] - bz[0])) bz = [zs[0], zs.at(-1)];
      if (bz[1] - bz[0] < 1e-9) bz = [bz[0] - 1, bz[1] + 1];
    }
    const span = Math.max(bx[1] - bx[0], by[1] - by[0], even ? bz[1] - bz[0] : 0),
      mid = (b) => (b[0] + b[1]) / 2,
      zs = even ? 2 / span : 1.3 / (bz[1] - bz[0]);
    const W = ([x, y, z]) => [((x - mid(bx)) * 2) / span, ((y - mid(by)) * 2) / span, (z - mid(bz)) * zs];
    const box = [bx, by, bz].map(([a, b]) => [a - (b - a) * 0.02, b + (b - a) * 0.02]),
      inside = (p) => p.every((x, i) => isFinite(x) && x >= box[i][0] && x <= box[i][1]);
    const pe = { ...this.e },
      polar = (p) => {
        [pe.x, pe.y, pe.z] = p;
        pe.r = Math.hypot(pe.x, pe.y);
        pe.θ = Math.atan2(pe.y, pe.x);
        pe.ρ = Math.hypot(pe.r, pe.z);
        pe.φ = Math.atan2(pe.r, pe.z);
        return pe;
      };
    const cutBy = (pts, f) => {
      const z = pts.map((p) => f(polar(p)));
      return pts.flatMap((p, n) => {
        const o = (n + 1) % pts.length,
          u = z[n],
          v = z[o];
        return [...(u >= 0 ? [p] : []), ...(u < 0 !== v < 0 ? [V3.mix(p, pts[o], u / (u - v))] : [])];
      });
    };
    for (const l of L) {
      const e = { ...this.e },
        col = PAL[l.color % 6];
      if (l.type === 'surface' && (l.axis ?? 2) !== 2) {
        const f = Formula.parse(l.expr).run,
          G = [],
          o = l.axis === 1 ? bx : by,
          k = l.axis === 1 ? 'x' : 'y';
        for (let i = 0; i <= N; i++)
          for (let j = 0; j <= N; j++) {
            ((e[k] = o[0] + ((o[1] - o[0]) * i) / N), (e.z = bz[0] + ((bz[1] - bz[0]) * j) / N));
            const v = f(e);
            e[l.axis === 1 ? 'y' : 'x'] = v;
            G.push(this.holds(l, e) ? [e.x, e.y, e.z] : [NaN, NaN, NaN]);
          }
        raw.push({ l, G, n: N, m: N });
      } else if (l.type === 'implicit3' || l.type === 'region') {
        const region = l.type === 'region',
          all = (region ? l.cond.map((c) => c.f) : [l.expr]).map((f) => Formula.parse(f).run),
          K = this.still ? 14 : rough ? 12 : 24,
          bb = [bx, by, bz];
        const at = (i, j, k) => [bx[0] + ((bx[1] - bx[0]) * i) / K, by[0] + ((by[1] - by[0]) * j) / K, bz[0] + ((bz[1] - bz[0]) * k) / K];
        /* each small cube is split into six tetrahedra, and the surface crosses each in a triangle or a quadrilateral */
        const TET = [
          [0, 1, 3, 7],
          [0, 1, 5, 7],
          [0, 2, 3, 7],
          [0, 2, 6, 7],
          [0, 4, 5, 7],
          [0, 4, 6, 7],
        ];
        const add = (pts, own) => {
          for (let o = 0; o < all.length && pts.length > 2; o++) if (o !== own && region) pts = cutBy(pts, all[o]);
          for (const f of this.cutters(l)) if (pts.length > 2) pts = cutBy(pts, f);
          if (pts.length > 2 && (region || this.holds(l, polar(V3.mean(pts))))) polys.push({ l, pts, bare: true });
        };
        all.forEach((f, own) => {
          const F = [];
          for (let i = 0; i <= K; i++) for (let j = 0; j <= K; j++) for (let k = 0; k <= K; k++) F.push(f(polar(at(i, j, k))));
          const V = (p) => F[(p[0] * (K + 1) + p[1]) * (K + 1) + p[2]];
          for (let i = 0; i < K; i++)
            for (let j = 0; j < K; j++)
              for (let k = 0; k < K; k++) {
                const c = Array.from({ length: 8 }, (_, b) => [i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2)]),
                  z = c.map(V);
                if (!z.every(isFinite) || z.every((x) => x > 0) || z.every((x) => x <= 0)) continue;
                for (const t of TET) {
                  const A = t.filter((q) => z[q] > 0),
                    B = t.filter((q) => z[q] <= 0);
                  if (!A.length || !B.length) continue;
                  const X3 = (p, q) => V3.mix(at(...c[p]), at(...c[q]), z[p] / (z[p] - z[q]));
                  add(
                    A.length === 1
                      ? B.map((q) => X3(A[0], q))
                      : B.length === 1
                        ? A.map((q) => X3(q, B[0]))
                        : [X3(A[0], B[0]), X3(A[0], B[1]), X3(A[1], B[1]), X3(A[1], B[0])],
                    own,
                  );
                }
              }
        });
        /* where a solid region meets the walls of the box, it is closed off flat */
        if (region)
          for (let a = 0; a < 3; a++)
            for (const side of [0, 1]) {
              const [u, v] = [0, 1, 2].filter((q) => q !== a),
                M = 16,
                pt = (i, j) => {
                  const p = [];
                  p[a] = bb[a][side];
                  p[u] = bb[u][0] + ((bb[u][1] - bb[u][0]) * i) / M;
                  p[v] = bb[v][0] + ((bb[v][1] - bb[v][0]) * j) / M;
                  return p;
                };
              for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) add([pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)], -1);
            }
      } else if (l.type === 'dots') {
        for (const q of l.pts) {
          const p = q.map((c) => Formula.value(c, e));
          if (!inside(p)) continue;
          const s = put(W(p));
          if (l.tag && !tags.some((t) => t.l === l)) tags.push({ l, pin: W(p), shift: [-16, 13] });
          marks.push({ kind: 'dot', a: s, rgb: rgbOf(col), color: col, wide: l.on ? 8 : 6 });
          marks.push({ kind: 'drop', a: s, b: put(W([p[0], p[1], bz[0]])), rgb: rgbOf(this.soft), color: this.soft });
          if (ax.labels === true)
            words.push([W(p), 11, -12, `${l.name && l.pts.length === 1 ? l.name + ' ' : ''}(${p.map(show).join(', ')})`]);
        }
      } else if (l.type === 'vector' || l.type === 'field') {
        const f = l.comps.map((c) => Formula.parse(c).run),
          list = [];
        if (l.type === 'vector') {
          const p = f.map((k) => k(e)),
            o = [this.val(l.ox, 0), this.val(l.oy, 0), this.val(l.oz, 0)];
          if (p.every(isFinite)) list.push([o, p.map((x, i) => x + o[i]), 1, p]);
        } else {
          const n = clamp(Math.round(this.val(ax.density, 16) / 2.6), 3, 10),
            at = [];
          for (let i = 0; i < n; i++)
            for (let j = 0; j < n; j++)
              for (let k = 0; k < n; k++) {
                const p = [bx, by, bz].map((b, q) => b[0] + ((b[1] - b[0]) * ([i, j, k][q] + 0.5)) / n);
                [e.x, e.y, e.z] = p;
                const d = f.map((q) => q(e));
                if (d.every(isFinite) && Math.hypot(...d) > 1e-9) at.push([p, d, Math.hypot(...d)]);
              }
          const top = Math.max(...at.map((a) => a[2]), 1e-9);
          for (const [p, d, m] of at) {
            const q = Math.sqrt(m / top),
              k = ((bx[1] - bx[0]) / n) * (0.3 + 0.5 * q);
            list.push([p, p.map((x, i) => x + (d[i] / m) * k), 0.45 + 0.55 * q]);
          }
        }
        for (const [a, b, alpha, p] of list) {
          const big = l.type === 'vector';
          if (l.tag && !tags.some((q) => q.l === l)) tags.push({ l, pin: big ? V3.mix(W(a), W(b), 0.5) : W(a), shift: [0, 0] });
          marks.push({
            kind: 'arrow',
            a: put(W(a)),
            b: put(W(b)),
            rgb: rgbOf(col),
            color: col,
            alpha,
            wide: big ? (l.on ? 5 : 3.6) : 1.7,
            head: big ? 14 : 7,
          });
          if (big && ax.labels === true) words.push([W(b), 10, -13, `${l.name ? l.name + ' = ' : ''}⟨${p.map(show).join(', ')}⟩`]);
        }
      }
    }
    const alpha = clamp(this.val(ax.opacity, 1), 0.15, 1);
    const paint = (l, zm, n3) => {
      const t = clamp((zm - bz[0]) / (bz[1] - bz[0]), 0, 1),
        lit = 0.55 + 0.45 * light(n3);
      let c;
      if (l.color % 6 === 0) {
        const u = t * 2.999,
          a = RAMP[Math.floor(u)],
          b = RAMP[Math.floor(u) + 1];
        c = a.map((x, i) => x + (b[i] - x) * (u % 1));
      } else {
        const k = [1, 3, 5].map((u) => parseInt(PAL[l.color % 6].slice(u, u + 2), 16));
        c = k.map((x) => (t < 0.5 ? x * (0.55 + 0.9 * t) : x + (255 - x) * (t - 0.5) * 0.9));
      }
      return c.map((x) => Math.round(x * lit));
    };
    const mesh = ax.mesh !== false;
    raw.forEach(({ l, G, n, m }) => {
      const D = G.map((p) => (inside(p) ? put(W(p)) : -1)),
        w = (k) => at.slice(D[k] * 3, D[k] * 3 + 3);
      if (!m) {
        const color = PAL[l.color % 6];
        for (let i = 0; i < n; i++)
          if (D[i] >= 0 && D[i + 1] >= 0)
            marks.push({ kind: 'line', l, w: w(i), a: D[i], b: D[i + 1], rgb: rgbOf(color), color, wide: l.on ? 5 : 3.4 });
        return;
      }
      const lim = this.cutters(l);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const ids = [i * (m + 1) + j, (i + 1) * (m + 1) + j, (i + 1) * (m + 1) + j + 1, i * (m + 1) + j + 1];
          if (ids.some((k) => D[k] < 0) || (lim.length && ids.some((k) => lim.some((f) => !(f(polar(G[k])) >= 0))))) {
            /* a piece that leaves the box is cut along its faces, unless it jumps across a pole. The last two numbers
               of a point say where it is in the piece */
            let c = ids.map((k, n) => [...G[k], ...CELL[n]]);
            if (
              !c.every((p) => p.every(isFinite)) ||
              [bx, by, bz].some((b, k) => Math.max(...c.map((p) => p[k])) - Math.min(...c.map((p) => p[k])) > 1.5 * (b[1] - b[0]))
            )
              continue;
            for (let k = 0; k < 3 && c.length; k++)
              for (const [lim, s] of [
                [box[k][0], 1],
                [box[k][1], -1],
              ])
                c = c.flatMap((p, a) => {
                  const o = c[(a + 1) % c.length],
                    u = (p[k] - lim) * s,
                    v = (o[k] - lim) * s;
                  return [...(u >= 0 ? [p] : []), ...(u < 0 !== v < 0 ? [V3.mix(p, o, u / (u - v))] : [])];
                });
            for (const f of lim) if (c.length > 2) c = cutBy(c, f);
            if (c.length < 3) continue;
            const d = ids.map((k) => W(G[k]));
            faces.push({
              l,
              w: V3.mean(c.map(W)),
              ids: c.map((p) => put(W(p))),
              cells: mesh ? c.map((p) => p.slice(3)) : null,
              rgb: paint(l, V3.mean(c)[2], V3.cross(V3.sub(d[2], d[0]), V3.sub(d[3], d[1]))),
              alpha: (l.alpha ?? 1) * alpha,
              mesh,
            });
            continue;
          }
          const zm = ids.reduce((s, k) => s + G[k][2], 0) / 4,
            d = ids.map(w);
          faces.push({
            l,
            w: V3.mix(d[0], d[2], 0.5),
            ids: ids.map((k) => D[k]),
            cells: mesh ? CELL : null,
            rgb: paint(l, zm, V3.cross(V3.sub(d[2], d[0]), V3.sub(d[3], d[1]))),
            alpha: (l.alpha ?? 1) * alpha,
            mesh,
          });
        }
    });
    for (const { l, pts } of polys) {
      const d = pts.map(W);
      faces.push({
        l,
        w: V3.mean(d),
        ids: d.map(put),
        rgb: paint(l, V3.mean(pts)[2], V3.cross(V3.sub(d[1], d[0]), V3.sub(d[2], d[0]))),
        alpha: l.type === 'region' ? alpha * 0.62 : alpha,
      });
    }
    for (const f of faces) f.fill = `rgb(${f.rgb})`;
    return { at: new Float32Array(at), faces, marks, words, tags, even, W, win: { x: bx, y: by, z: bz }, soft: this.soft };
  }

  /* where every point of a shape is on the screen, and how far away */
  project(geo, { cy, sy, cp, sp, S, x: X, y: Y }) {
    const { at } = geo,
      q = (geo.seen ??= new Float32Array(at.length));
    for (let i = 0; i < at.length; i += 3) {
      const b = at[i] * sy + at[i + 1] * cy,
        d = b * cp - at[i + 2] * sp,
        k = (6 / (6 + d)) * S;
      q[i] = X + (at[i] * cy - at[i + 1] * sy) * k;
      q[i + 1] = Y - (at[i + 2] * cp + b * sp) * k;
      q[i + 2] = d;
    }
    return q;
  }

  paint3(geo, view) {
    const { g, w, h } = this,
      { faces, marks } = geo,
      q = this.project(geo, view),
      card = Painter.get(),
      deep = (f) => {
        let s = 0;
        for (const id of f.ids) s += q[id * 3 + 2];
        return s / f.ids.length;
      };
    if (card) {
      const dense = this.c.width / w;
      return g.drawImage(card.draw(geo, view, { w, h, dense, paper: rgbOf(this.paper), depth: deep }), 0, 0, w, h);
    }
    /* without a graphics card, everything is painted from the back to the front */
    const items = (geo.items ??= [...faces, ...marks]),
      z = (geo.z ??= new Float32Array(items.length)),
      order = (geo.order ??= Uint32Array.from(items.keys())),
      X = (i) => q[i * 3],
      Y = (i) => q[i * 3 + 1],
      Z = (i) => q[i * 3 + 2];
    items.forEach((f, i) => {
      z[i] =
        f.ids !== undefined
          ? deep(f)
          : f.kind === 'line'
            ? Z(f.a) - 0.01
            : f.kind === 'dot'
              ? Z(f.a) - 0.02
              : f.kind === 'drop'
                ? Math.max(Z(f.a), Z(f.b)) + 0.02
                : (Z(f.a) + Z(f.b)) / 2 - (f.head > 7 ? 0.05 : 0);
    });
    order.sort((a, b) => z[b] - z[a]);
    for (const i of order) {
      const f = items[i];
      g.beginPath();
      if (f.ids) {
        g.moveTo(X(f.ids[0]), Y(f.ids[0]));
        for (let k = 1; k < f.ids.length; k++) g.lineTo(X(f.ids[k]), Y(f.ids[k]));
        g.closePath();
        g.globalAlpha = f.alpha;
        g.fillStyle = f.fill;
        g.fill();
        g.globalAlpha = 1;
        if (f.mesh) ((g.strokeStyle = 'rgb(255 255 255 / .22)'), (g.lineWidth = 0.7), g.stroke());
        else if (f.mesh === undefined && f.alpha === 1) ((g.strokeStyle = f.fill), (g.lineWidth = 0.8), g.stroke());
        continue;
      }
      const x = X(f.a),
        y = Y(f.a);
      if (f.kind === 'dot') {
        g.arc(x, y, f.wide, 0, 7);
        g.fillStyle = f.color;
        g.fill();
        g.lineWidth = 1.5;
        g.strokeStyle = this.paper;
        g.stroke();
        continue;
      }
      const tx = X(f.b),
        ty = Y(f.b);
      g.strokeStyle = g.fillStyle = f.color;
      g.lineWidth = f.wide || 1;
      g.moveTo(x, y);
      if (f.kind !== 'arrow') {
        if (f.kind === 'drop') g.setLineDash([3, 4]);
        g.lineTo(tx, ty);
        g.stroke();
        g.setLineDash([]);
        continue;
      }
      const an = Math.atan2(ty - y, tx - x),
        head = Math.min(f.head, Math.hypot(tx - x, ty - y) * 0.6);
      g.globalAlpha = f.alpha;
      g.lineTo(tx - Math.cos(an) * head * 0.7, ty - Math.sin(an) * head * 0.7);
      g.stroke();
      g.beginPath();
      g.moveTo(tx, ty);
      for (const o of [-0.42, 0.42]) g.lineTo(tx - Math.cos(an + o) * head, ty - Math.sin(an + o) * head);
      g.fill();
      g.globalAlpha = 1;
    }
  }

  /* the floor, the axes and their numbers */
  axes3({ W, win: { x: bx, y: by, z: bz } }, P, { cy, sy, sp }) {
    const { g, view: v } = this,
      ax = this.m.axes || {},
      mid = (b) => (b[0] + b[1]) / 2;
    const seg = (a, b, c, wd) => {
      const p = P(W(a)),
        q = P(W(b));
      g.beginPath();
      g.moveTo(p[0], p[1]);
      g.lineTo(q[0], q[1]);
      g.strokeStyle = c;
      g.lineWidth = wd;
      g.stroke();
    };
    const z = sp >= 0 ? bz[0] : bz[1],
      T = (b, n, s) =>
        s > 0 && (b[1] - b[0]) / s < 60
          ? Array.from(
              { length: Math.floor(b[1] / s + 1e-9) - Math.ceil(b[0] / s - 1e-9) + 1 },
              (_, i) => +((Math.ceil(b[0] / s - 1e-9) + i) * s).toPrecision(12),
            )
          : ticks(...b, n);
    if (ax.grid !== false) {
      for (const t of T(bx, 6, +ax.tx)) seg([t, by[0], z], [t, by[1], z], this.line, 1);
      for (const t of T(by, 6, +ax.ty)) seg([bx[0], t, z], [bx[1], t, z], this.line, 1);
    }
    /* axes on the edges nearest the reader, z on the outline */
    const ny = cy > 0 ? by[0] : by[1],
      nx = sy > 0 ? bx[0] : bx[1],
      fx = nx === bx[0] ? bx[1] : bx[0],
      c = [mid(bx), mid(by), z],
      names = ax.names || ['x', 'y', 'z'];
    const off = (p, d) => {
      const a = P(W(p)),
        b = P(W([c[0], c[1], p[2]])),
        l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      return [a[0] + ((a[0] - b[0]) / l) * d, a[1] + ((a[1] - b[1]) / l) * d];
    };
    const mark = (list, at, name, m) => {
      if (ax.nums !== false) for (const t of list) this.text(show(t), ...off(at(t), 16), { color: this.soft, size: 12 });
      this.text(name, ...off(at(m), 36), { math: 'name', size: 15 });
    };
    seg([bx[0], ny, z], [bx[1], ny, z], this.soft, 1.4);
    seg([nx, by[0], z], [nx, by[1], z], this.soft, 1.4);
    const many = clamp(Math.round(4 * Math.sqrt(v.zoom)), 3, 10);
    mark(T(bx, many, +ax.tx), (t) => [t, ny, z], names[0], mid(bx));
    mark(
      T(by, many, +ax.ty).filter((t) => Math.abs(t - ny) > (by[1] - by[0]) * 0.04),
      (t) => [nx, t, z],
      names[1],
      mid(by),
    );
    const zc = [
      [fx, ny],
      [nx, ny === by[0] ? by[1] : by[0]],
    ].sort((a, b) => P(W([...a, z]))[0] - P(W([...b, z]))[0])[0];
    seg([...zc, bz[0]], [...zc, bz[1]], this.soft, 1.4);
    mark(
      T(bz, many, +ax.tz).filter((t) => t - bz[0] > (bz[1] - bz[0]) * 0.08),
      (t) => [...zc, t],
      names[2],
      mid(bz),
    );
  }

  /* the part of each surface that faces the reader, found on a coarse grid of what is in front */
  mark3(geo, P) {
    const { w, h } = this,
      { tags, seen: q } = geo,
      quads = [...geo.faces, ...geo.marks.filter((f) => f.kind === 'line')],
      C = 18,
      nx = Math.ceil(w / C),
      ny = Math.ceil(h / C),
      top = Array(nx * ny).fill(null),
      depth = new Float32Array(nx * ny);
    for (const f of quads) {
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity,
        z = 0;
      const ids = f.ids || [f.a, f.b];
      for (const id of ids) {
        const x = q[id * 3],
          y = q[id * 3 + 1];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        z += q[id * 3 + 2] / ids.length;
      }
      const a = Math.max(0, Math.floor(x0 / C)),
        b = Math.min(nx - 1, Math.floor(x1 / C)),
        c = Math.max(0, Math.floor(y0 / C)),
        d = Math.min(ny - 1, Math.floor(y1 / C));
      for (let i = a; i <= b; i++)
        for (let j = c; j <= d; j++) {
          const k = j * nx + i;
          if (!top[k] || z <= depth[k]) ((top[k] = f), (depth[k] = z));
        }
    }
    const seen = new Map();
    top.forEach((f, k) => {
      if (!f) return;
      const around = [-1, 1, -nx, nx].filter((d) => top[k + d]?.l === f.l).length,
        p = P(f.w);
      if (!seen.has(f.l)) seen.set(f.l, []);
      seen.get(f.l).push([p[0], p[1], false, f.w, around]);
    });
    const list = this.L.filter((l) => l.tag).map((l) => {
      const pin = tags.find((t) => t.l === l),
        s = seen.get(l) || [],
        full = s.filter((c) => c[4] === 4);
      let all = pin
        ? (() => {
            const p = P(pin.pin);
            return [[p[0] + pin.shift[0], p[1] + pin.shift[1], true, pin.pin]];
          })()
        : full.length
          ? full
          : s;
      const hid = !all.length && quads.find((q) => q.l === l);
      if (hid)
        all = quads
          .filter((q) => q.l === l)
          .filter((_, i, a) => i % Math.ceil(a.length / 40) === 0)
          .map((q) => {
            const p = P(q.w);
            return [p[0], p[1], true, q.w];
          });
      const inside = all.filter((c) => c[0] > 14 && c[0] < w - 14 && c[1] > 14 && c[1] < h - 14),
        o = all[0];
      return { l, cand: inside, away: o && [o[0], o[1]], color: PAL[l.color % 6] };
    });
    this.mark(
      list,
      [0, 0, w, h],
      (s) => ({ w: s[3], s: s[2] ? [s[0] - P(s[3])[0], s[1] - P(s[3])[1]] : [0, 0] }),
      (o) => {
        const p = P(o.w);
        return [p[0] + o.s[0], p[1] + o.s[1]];
      },
    );
  }

  /* drag to turn or move, wheel or pinch to zoom, click a vertex to recolor it */
  listen() {
    const c = this.c,
      down = new Map();
    let hit, far, gap;
    const at = (e) => {
      const b = c.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    const near = (e) => {
      const [x, y] = at(e);
      return this.hits?.find((t) => Math.hypot(t.x - x, t.y - y) < t.r);
    };
    c.addEventListener('pointerdown', (e) => {
      try {
        c.setPointerCapture(e.pointerId);
      } catch {}
      down.set(e.pointerId, at(e));
      if (down.size === 1) {
        ((hit = near(e)), (far = 0));
        this.tr = hit ? null : this.trace(...at(e));
        if (this.tr) this.onpick?.(this.tr.id);
        this.draw();
      }
      gap = 0;
    });
    c.addEventListener('pointermove', (e) => {
      const p = down.get(e.pointerId);
      if (!p) return void (c.style.cursor = near(e) || this.trace(...at(e)) ? 'pointer' : 'grab');
      const q = at(e),
        dx = q[0] - p[0],
        dy = q[1] - p[1],
        v = this.view;
      down.set(e.pointerId, q);
      if (this.tr && down.size === 1) return ((this.tr = this.trace(...q, this.tr.id) || this.tr), this.draw());
      if (down.size === 2) {
        this.tr = null;
        const [a, b] = [...down.values()],
          d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (gap) this.zoom(d / gap, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        gap = d;
        far = 99;
        return;
      }
      far += Math.abs(dx) + Math.abs(dy);
      if (far < 4) return;
      if (hit) this.moved.pos[hit.i] = [(q[0] - this.w / 2 - v.px) / hit.R, (q[1] - this.h / 2 - v.py) / hit.R];
      else if (this.m.view === '3d') ((v.yaw += dx * 0.009), (v.pitch = clamp(v.pitch + dy * 0.009, -1.5, 1.5)));
      else ((v.px += dx), (v.py += dy));
      this.touch();
      this.draw();
    });
    const up = (e) => {
      if (down.delete(e.pointerId) && hit && far < 4 && e.type === 'pointerup') this.recolor(hit.i);
      if (!down.size) hit = null;
      if (this.tr && !this.tr.stay) ((this.tr = null), this.draw());
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom(Math.exp(-e.deltaY * 0.0015), at(e));
      },
      { passive: false },
    );
    c.addEventListener('blur', () => {
      this.focus = undefined;
      this.draw();
    });
    c.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key],
        v = this.view;
      if (d && this.hits?.length)
        this.focus =
          ((this.focus ?? -1) + (d[0] || d[1]) + this.hits.length + (this.focus === undefined && (d[0] || d[1]) < 0 ? 1 : 0)) %
          this.hits.length;
      else if (d && this.m.view === '3d') ((v.yaw += d[0] * 0.12), (v.pitch = clamp(v.pitch + d[1] * 0.12, -1.5, 1.5)));
      else if (d) ((v.px -= d[0] * 30), (v.py -= d[1] * 30));
      else if (e.key === '+' || e.key === '=') this.zoom(1.2);
      else if (e.key === '-') this.zoom(1 / 1.2);
      else if ((e.key === 'Enter' || e.key === ' ') && this.focus !== undefined) this.recolor(this.focus);
      else return;
      e.preventDefault();
      this.touch();
      this.draw();
    });
  }
  recolor(i) {
    const l = this.L.find((x) => x.type === 'graph');
    this.moved.col[i] = (this.moved.col[i] % this.graph(l).k) + 1;
    this.draw();
  }
  /* zooming keeps the place under the pointer where it is */
  zoom(f, q) {
    const v = this.view,
      was = v.zoom;
    v.zoom = clamp(was * f, 0.02, 200);
    if (this.m.view === '3d' || this.L?.some((l) => /^(graph|solid|tilings|squares|lattice)$/.test(l.type)))
      v.zoom = clamp(was * f, 0.3, 12);
    else {
      const k = v.zoom / was,
        d = q ? [q[0] - this.w / 2, q[1] - this.h / 2] : [0, 0];
      v.px = d[0] - (d[0] - v.px) * k;
      v.py = d[1] - (d[1] - v.py) * k;
    }
    this.touch();
    this.draw();
  }
}
