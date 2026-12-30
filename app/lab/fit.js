/* Axes that fit what is drawn. It looks for the places that matter (roots, turning points, bends, breaks, crossings and closed curves) and frames them, with room to see where each graph is going. */
const Fit = (() => {
  const run = (s) => Formula.parse(String(s)).run,
    hull = (a) => a.reduce((s, x) => [Math.min(s[0], x), Math.max(s[1], x)], [Infinity, -Infinity]),
    ok = Number.isFinite;
  const join = (a, b) => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.max(a[1], b[1])]);
  /* most of the values, without the few that shoot off to infinity */
  function bulk(v, cut = 0.04) {
    v = v.filter(ok).sort((a, b) => a - b);
    if (!v.length) return null;
    const all = [v[0], v.at(-1)],
      mid = [v[Math.floor(v.length * cut)], v[Math.ceil(v.length * (1 - cut)) - 1]];
    return all[1] - all[0] <= 4 * (mid[1] - mid[0]) || mid[1] === mid[0] ? all : mid;
  }
  /* where a function of one variable does something. endless: it keeps waving, so only the first waves are framed */
  function places(f) {
    const at = new Set([0]),
      N = 2400;
    let line = true,
      edge = null,
      wave = 0,
      gaps = false;
    for (const s of [0.01, 0.1, 1, 10, 100, 1000]) {
      const h = (2 * s) / N,
        off = h * 0.381966,
        X = (i) => -s + off + i * h,
        y = Array.from({ length: N }, (_, i) => f(X(i))),
        top = Math.max(...y.filter(ok).map(Math.abs), 0),
        tiny = top * 1e-9,
        turns = [];
      const far = (x) => s === 0.01 || Math.abs(x) > s / 10.5;
      const found = [],
        put = (x) => {
          x = Math.abs(x) < 2 * h ? 0 : x;
          if (far(x)) found.push(x);
        };
      for (let i = 1; i < N - 1; i++) {
        const a = y[i - 1],
          b = y[i],
          c = y[i + 1];
        if (ok(a) !== ok(b)) {
          if (Math.abs(ok(a) ? a : b) > 1e6) continue;
          let u = X(i - 1),
            v = X(i);
          for (let k = 0; k < 40; k++) {
            const m = (u + v) / 2;
            ok(f(m)) === ok(a) ? (u = m) : (v = m);
          }
          (put(u), (edge = { x: +u.toPrecision(9), open: ok(b) ? 1 : -1 }), (gaps = true));
          continue;
        }
        if (!ok(a) || !ok(c) || Math.abs(b) > 1e9) continue;
        if (a < 0 !== b < 0) {
          let u = X(i - 1),
            v = X(i),
            fu = a;
          for (let k = 0; k < 50; k++) {
            const m = (u + v) / 2,
              z = f(m);
            z < 0 === fu < 0 ? ((u = m), (fu = z)) : (v = m);
          }
          put(u);
          if (Math.abs(f((u + v) / 2)) > Math.abs(a) + Math.abs(b)) gaps = true;
        }
        const d1 = b - a,
          d2 = c - b;
        if (Math.abs(d1) > tiny && Math.abs(d2) > tiny && d1 < 0 !== d2 < 0) {
          if (!(X(i) - turns.at(-1) < 3.5 * h)) turns.push(X(i));
          put(X(i) + (h * (a - c)) / (2 * (a - 2 * b + c)));
        }
        /* a bend: the slope stops growing and starts to shrink. Not tested where rounding would decide it */
        const e1 = c - 2 * b + a,
          e0 = i > 1 ? b - 2 * a + y[i - 2] : e1;
        if (Math.abs(e1) > 1e-12 && Math.abs(e1) > 1e-7 * (Math.abs(a) + Math.abs(b) + Math.abs(c)) + tiny) {
          line = false;
          if (Math.abs(e0) > 1e-7 * (Math.abs(a) + Math.abs(b)) + tiny && e0 < 0 !== e1 < 0 && s >= 0.1) put(X(i) - h / 2);
        }
      }
      if (turns.length > 10 && (turns.at(-1) > 0.8 * s) | (turns[0] < -0.8 * s)) {
        const g = turns
          .slice(1)
          .map((t, i) => t - turns[i])
          .sort((a, b) => a - b);
        wave = g[g.length >> 1];
        break;
      }
      found.forEach((x) => at.add(Math.abs(x) < 1e-6 ? 0 : x));
    }
    if (wave) return { at: [0], wave, line: false };
    /* a far feature of a curve that already has near ones is usually rounding or a side show */
    let l = [...at].sort((a, b) => Math.abs(a) - Math.abs(b));
    if (!ok(f(0)) && l.length > 1 && !gaps) l = l.filter((x) => x);
    if (l.length > 24) l = l.slice(0, 24);
    return { at: l, edge, line, gaps };
  }
  /* how far to each side of a lone point: less for a graph that shoots up at once */
  const reach = (f, c) => {
    for (const h of [5, 2.5]) {
      const a = Math.max(...[c - h, c + h].map(f).filter(ok).map(Math.abs)),
        b = Math.max(...[c - h / 4, c + h / 4].map(f).filter(ok).map(Math.abs), 1e-9);
      if (!(a / b > 300) || a < 100) return h;
    }
    return 1.25;
  };
  function span(p, half) {
    if (p.wave) return [-4 * p.wave, 4 * p.wave];
    let [a, b] = hull(p.at);
    const w = b - a;
    if (p.edge) {
      const e = p.edge,
        one = p.at.every((x) => (x - e.x) * e.open >= -1e-6 || x === 0);
      if (one)
        return e.open > 0
          ? [e.x - (w || 1) * 0.8, Math.max(b, e.x) + Math.max(4 * w, half)]
          : [Math.min(a, e.x) - Math.max(4 * w, half), e.x + (w || 1) * 0.8];
    }
    if (w < 1e-6) return [a - half, a + half];
    return [a - w, b + w];
  }
  const limit = (l, e, set) => {
    const c = (l.cond || []).map((c) => [run(c.f), c.strict]);
    return (v) =>
      c.every(([f, s]) => {
        const z = f(set ? set(v) : v);
        return s ? z > 0 : z >= -1e-9;
      });
  };

  /* the box of a curve or solid given by an equation, on a grid that grows until it holds all of it */
  function closed(f, d) {
    const n = d === 2 ? 90 : 22;
    const scan = (lo, hi) => {
      const step = lo.map((a, i) => (hi[i] - a) / n),
        F = new Float64Array((n + 1) ** d),
        P = (k) => {
          const p = [];
          for (let i = 0; i < d; i++) p.push(lo[i] + step[i] * ((Math.floor(k / (n + 1) ** i) % (n + 1)) + 0.0137));
          return p;
        };
      for (let k = 0; k < F.length; k++) F[k] = f(P(k));
      const box = Array.from({ length: d }, () => [Infinity, -Infinity]);
      let near = Infinity,
        hit = 0;
      for (let k = 0; k < F.length; k++)
        for (let i = 0; i < d; i++) {
          const u = (n + 1) ** i;
          if (Math.floor(k / u) % (n + 1) === n) continue;
          const a = F[k],
            b = F[k + u];
          if (!ok(a) || !ok(b) || a < 0 === b < 0 || Math.max(Math.abs(a), Math.abs(b)) > 1e7) continue;
          const p = P(k);
          p[i] += (step[i] * a) / (a - b);
          hit++;
          p.forEach((x, j) => (box[j] = [Math.min(box[j][0], x), Math.max(box[j][1], x)]));
          near = Math.min(near, Math.hypot(...p));
        }
      return { box, near, hit, step };
    };
    let first = null;
    for (const s of d === 2 ? [0.3, 1, 3, 10, 30, 100, 300, 1000] : [1, 3, 10, 30, 100]) {
      const r = scan(Array(d).fill(-s), Array(d).fill(s));
      if (!r.hit) continue;
      if (r.box.every((b, i) => b[0] > -s + 1.5 * r.step[i] && b[1] < s - 1.5 * r.step[i])) {
        const lo = r.box.map((b, i) => b[0] - r.step[i]),
          hi = r.box.map((b, i) => b[1] + r.step[i]),
          z = scan(lo, hi);
        /* the same shape has to be there on a grid three times as wide, or this was one piece of something larger */
        const far = scan(Array(d).fill(-3 * s), Array(d).fill(3 * s));
        if (far.hit && far.box.some((b, i) => b[0] < lo[i] - 2 * far.step[i] || b[1] > hi[i] + 2 * far.step[i])) {
          first ??= r.near;
          continue;
        }
        return { box: z.hit ? z.box : r.box, whole: true };
      }
      first ??= r.near;
    }
    if (first === null) return null;
    const h = first > 0.05 ? (d === 2 ? 3 : 2.2) * first : d === 2 ? 5 : 3;
    return { box: Array(d).fill([-h, h]) };
  }
  const trace = (l, e) => {
    const fs = l.comps.map(run),
      keys = Object.keys(l.dom || {}),
      D = keys.map((k) => l.dom[k].map((x) => Formula.value(x, e))),
      n = keys.length > 1 ? 36 : 500,
      out = [];
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= (keys.length > 1 ? n : 0); j++) {
        const v = {
          ...e,
          [keys[0]]: D[0][0] + ((D[0][1] - D[0][0]) * i) / n,
          ...(keys[1] && { [keys[1]]: D[1][0] + ((D[1][1] - D[1][0]) * j) / n }),
        };
        const p = fs.map((f) => f(v));
        if (p.every(ok)) out.push(p);
      }
    return out;
  };
  const boxOf = (pts, d) =>
    pts.length
      ? Array.from({ length: d }, (_, i) =>
          bulk(
            pts.map((p) => p[i]),
            0.02,
          ),
        )
      : null;
  /* a little room around, and the axis itself when it is close by */
  const room = ([a, b], k = 0.08) => {
    const w = b - a || Math.abs(a) || 2;
    if (a > 0 && a < 1.2 * w) a = 0;
    if (b < 0 && -b < 1.2 * w) b = 0;
    const p = (b - a || w) * k;
    return [a - p, b + p];
  };
  const tidy = ([a, b]) => {
    const q = 10 ** Math.floor(Math.log10((b - a) / 50));
    return [+(Math.floor(a / q) * q).toPrecision(8), +(Math.ceil(b / q) * q).toPrecision(8)];
  };

  function read(m, d) {
    const e = Object.fromEntries(Object.entries(m.vars || {}).map(([k, v]) => [k, v.v])),
      L = [];
    for (const x of m.exprs || [])
      if (!x.hide)
        try {
          for (const r of x.rs ?? [Tex.read(x.latex, d, !!m.axes?.deg)])
            if (r.type !== 'assign') L.push({ ...r, ...x.opt, dom: { ...r.dom, ...x.dom } });
        } catch {}
    return { e, L };
  }
  /* a sine or cosine of x in degrees needs a turn to look like one */
  const TURN = [-360, 360];
  const turns = (l) => /pi\/180/.test(l.expr) && !/θ/.test(l.expr);
  function two(m, shape) {
    const { e, L } = read(m, 2),
      curves = [];
    let X = null,
      Y = null,
      geo = false,
      weak = null;
    const put = (b) => {
      X = join(X, b[0]);
      Y = join(Y, b[1]);
    };
    for (const l of L) {
      if (l.type === 'curve' || l.type === 'curveY') {
        const f = run(l.expr),
          k = l.type === 'curve' ? 'x' : 'y',
          o = k === 'x' ? 'y' : 'x',
          has = limit(l, e),
          v = { ...e },
          g = (t) => {
            v[k] = t;
            const z = f(v);
            if (!l.cond) return z;
            v[o] = z;
            v.r = Math.hypot(t, z);
            v.θ = Math.atan2(v.y, v.x);
            return has(v) ? z : NaN;
          };
        curves.push({ g, k, p: places(g), cond: !!l.cond });
        if (turns(l)) k === 'x' ? (X = join(X, TURN)) : (Y = join(Y, TURN));
      } else if (l.type === 'points') {
        const f = run(l.expr),
          a = Math.ceil(Formula.value(l.from, e)),
          b = Math.floor(Formula.value(l.to, e)),
          ys = [];
        for (let n = a; n <= b && ys.length < 2000; n++) ys.push(f({ ...e, [l.var]: n, x: n, n }));
        const y = hull([...ys.filter(ok), 0]);
        put([[a - 0.5, b + 0.5], y]);
      } else if (l.type === 'dots') {
        const p = l.pts.map((q) => q.map((c) => Formula.value(c, e))).filter((q) => q.every(ok));
        if (p.length) {
          const b = boxOf(p, 2);
          put((p.length === 1 ? b.map((r) => join(r, [0, 0])) : b).map((r) => room(r, 0.25)));
        }
      } else if (l.type === 'vector') {
        const p = l.comps.map((c) => Formula.value(c, e)),
          o = [l.ox, l.oy].map((c) => (c === undefined ? 0 : Formula.value(c, e)));
        if (p.every(ok)) (put([hull([o[0], o[0] + p[0]]), hull([o[1], o[1] + p[1]])].map((r) => room(r, 0.2))), (geo = true));
      } else if (l.type === 'polar') {
        const f = run(l.expr),
          top = /θ/.test(l.expr.replace(/(sin|cos|tan)\s*\([^()]*\)/g, '')) ? 6 * Math.PI : 12 * Math.PI,
          pts = [];
        for (let i = 0; i <= 1500; i++) {
          const t = (top * i) / 1500,
            r = f({ ...e, θ: t });
          if (ok(r)) pts.push([r * Math.cos(t), r * Math.sin(t)]);
        }
        const b = boxOf(pts, 2);
        if (b) (put(b), (geo = true));
      } else if (l.type === 'param') {
        if (l.kind === 'Polar') {
          weak = [
            [-5, 5],
            [-5, 5],
          ];
          continue;
        }
        const b = boxOf(trace(l, e), 2);
        if (b) (put(b), (geo = true));
      } else if (l.type === 'field')
        ((weak = [
          [-5, 5],
          [-5, 5],
        ]),
          (geo = true));
      else if (l.type === 'implicit' || l.type === 'region') {
        const fs = (l.type === 'region' ? l.cond.map((c) => c.f) : [l.expr]).map(run),
          v = { ...e },
          c = closed(([x, y]) => {
            v.x = x;
            v.y = y;
            v.r = Math.hypot(x, y);
            v.θ = Math.atan2(y, x);
            return Math.min(...fs.map((f) => f(v)));
          }, 2);
        if (c?.whole) (put(c.box), (geo = true));
        else if (c) ((weak = weak ? weak.map((r, i) => join(r, c.box[i])) : c.box), (geo = true));
      }
    }
    if (curves.length) {
      /* graphs of functions: their own places, and where they cross each other */
      const cross = [],
        same = curves.filter((c) => c.k === 'x');
      for (let i = 0; i < same.length; i++)
        for (let j = i + 1; j < same.length; j++) {
          const p = places((x) => same[i].g(x) - same[j].g(x));
          if (p.wave) continue;
          for (const x of p.at) {
            const a = same[i].g(x),
              b = same[j].g(x);
            if (Math.abs(a - b) <= 1e-4 * (1 + Math.abs(a) + Math.abs(b))) cross.push(x);
          }
        }
      const strong = curves.filter((c) => !c.p.line),
        use = strong.length ? strong : curves,
        near = cross.length ? Math.max(...cross.map(Math.abs), 1e-9) : 0;
      for (const k of ['x', 'y']) {
        const own = use.filter((c) => c.k === k),
          all = curves.filter((c) => c.k === k);
        if (!all.length) continue;
        let R = null;
        for (const c of own) {
          const p = cross.length ? { ...c.p, at: c.p.at.filter((x) => Math.abs(x) <= 6 * near || !x) } : c.p;
          if (c.cond && c.p.edge) {
            const b = hull(c.p.at.filter((x) => ok(c.g(x)) || ok(c.g(x + 1e-6)) || ok(c.g(x - 1e-6))));
            R = join(R, room(ok(b[0]) && b[1] > b[0] ? b : span(p, 5), 0.25));
          } else R = join(R, span(p, reach(c.g, p.at[0])));
        }
        if (k === 'x' && cross.length) {
          const h = hull(cross),
            w = h[1] - h[0];
          R = join(R, [h[0] - 0.4 * (w || 0), h[1] + 0.4 * (w || 0)]);
        }
        const got = k === 'x' ? X : Y;
        R = join(R, got) || weak?.[0] || [-5, 5];
        let V = null;
        for (const c of all) {
          const vals = Array.from({ length: 801 }, (_, i) => c.g(R[0] + ((R[1] - R[0]) * i) / 800));
          let key = [...c.p.at, ...(k === 'x' ? cross : [])]
            .filter((x) => x >= R[0] && x <= R[1])
            .map(c.g)
            .filter((y) => ok(y) && Math.abs(y) < 1e9);
          const full = bulk(vals, c.p.gaps ? 0.12 : 0.04),
            out = full && ((y) => y < full[0] - 3 * (full[1] - full[0]) || y > full[1] + 3 * (full[1] - full[0]));
          if (!full) continue;
          let r = full;
          key = hull(key.filter((y) => !out(y) || full[0] === full[1]));
          /* steep ends are cut off when they would flatten the part that matters */
          const w = key[1] - key[0];
          if (!c.p.wave && ok(w) && w > 0 && full[1] - full[0] > 5 * w)
            r = [Math.max(full[0], key[0] - 1.2 * w), Math.min(full[1], key[1] + 1.2 * w)];
          c.r = join(r, ok(w) ? key : null);
          /* a straight line does not decide the height when there are curves */
          if (!strong.length || !c.p.line) V = join(V, c.r);
        }
        const beside = k === 'x' ? Y : X,
          h = beside && beside[1] - beside[0];
        /* next to a circle or a vector, a graph is cut off before it makes that shape tiny */
        if (V && h && geo) V = [Math.max(V[0], beside[0] - h), Math.min(V[1], beside[1] + h)];
        if (V && V[1] <= V[0]) V = null;
        if (k === 'x') ((X = R), (Y = join(Y, V || [-5, 5])));
        else ((Y = R), (X = join(X, V || [-5, 5])));
      }
    }
    if (weak) {
      if (!X) [X, Y] = weak;
      else if (!curves.length) ((X = join(X, weak[0])), (Y = join(Y, weak[1])));
    }
    if (!X || !Y) return null;
    X = room(X, curves.length ? 0 : 0.08);
    Y = room(Y);
    const w = X[1] - X[0],
      h = Y[1] - Y[0],
      need = h / shape;
    /* one unit is the same length both ways when that costs little room, and for shapes such as circles */
    const like = need / w,
      equal = m.axes?.own ? !!m.axes.equal : geo ? like < 12 && like > 1 / 12 : like < 1.8 && like > 1 / 1.8;
    if (!equal) return { range: { x: tidy(X), y: tidy(Y) }, equal: false };
    const s = Math.max(w, need),
      c = (X[0] + X[1]) / 2;
    return { range: { x: [c - s / 2, c + s / 2].map((x) => +x.toPrecision(5)) }, equal: true, cy: +((Y[0] + Y[1]) / 2).toPrecision(5) };
  }
  function three(m) {
    const { e, L } = read(m, 3);
    let B = [null, null, null],
      weak = null,
      flat = L.length > 0;
    const put = (b) => (B = B.map((r, i) => join(r, b[i])));
    for (const l of L) {
      if (l.type === 'surface') {
        const f = run(l.expr),
          a = l.axis ?? 2,
          [p, q] = [0, 1, 2].filter((i) => i !== a),
          N = ['x', 'y', 'z'],
          has = limit(l, e),
          v = { ...e },
          g = (s, t) => {
            v[N[p]] = s;
            v[N[q]] = t;
            if (a === 2) ((v.r = Math.hypot(s, t)), (v.θ = Math.atan2(t, s)));
            const z = f(v);
            if (!l.cond) return z;
            v[N[a]] = z;
            v.ρ = Math.hypot(v.x, v.y, v.z);
            v.r = Math.hypot(v.x, v.y);
            return has(v) ? z : NaN;
          };
        if (turns(l)) ((B[p] = join(B[p], TURN)), (B[q] = join(B[q], TURN)));
        if (a !== 2) flat = false;
        let S = null,
          T = null;
        /* looked at along three lines through the middle, and for peaks and pits away from it */
        for (const [c, s] of [
          [1, 0],
          [0, 1],
          [Math.SQRT1_2, Math.SQRT1_2],
        ]) {
          const k = places((t) => g(t * c, t * s)),
            r = k.wave
              ? [-3 * k.wave, 3 * k.wave]
              : k.line
                ? [-5, 5]
                : (() => {
                    const h = hull(k.at),
                      w = h[1] - h[0];
                    return w < 1e-6 ? [-3, 3] : [h[0] - 0.6 * w, h[1] + 0.6 * w];
                  })();
          if (!s || (s === c && !k.line))
            S = join(
              S,
              r.map((x) => x * c),
            );
          if (s === 1 || (s === c && !k.line))
            T = join(
              T,
              r.map((x) => x * s),
            );
        }
        const peaks = [];
        for (const R of [10, 100]) {
          const n = 60,
            G = (i, j) => g(-R + ((i + 0.013) * 2 * R) / n, -R + ((j + 0.017) * 2 * R) / n),
            grid = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => G(i, j))),
            hit = [];
          for (let i = 1; i < n; i++)
            for (let j = 1; j < n; j++) {
              const z = grid[i][j],
                o = [-1, 0, 1].flatMap((x) => [-1, 0, 1].filter((y) => x || y).map((y) => grid[i + x][j + y]));
              if (ok(z) && o.every(ok) && (o.every((y) => y > z) || o.every((y) => y < z)))
                hit.push([-R + (i * 2 * R) / n, -R + (j * 2 * R) / n]);
            }
          if (hit.length && hit.length <= 6) {
            peaks.push(...hit);
            break;
          }
          if (hit.length) break;
        }
        for (const [s, t] of peaks)
          if (Math.hypot(s, t) > 1) {
            S = join(S, [s - 3, s + 3]);
            T = join(T, [t - 3, t + 3]);
          }
        const vals = [];
        for (let i = 0; i <= 40; i++)
          for (let j = 0; j <= 40; j++) vals.push(g(S[0] + ((S[1] - S[0]) * i) / 40, T[0] + ((T[1] - T[0]) * j) / 40));
        const b = [];
        ((b[p] = S), (b[q] = T), (b[a] = bulk(vals, 0.02)));
        put(b);
        continue;
      }
      flat = false;
      if (l.type === 'param') {
        const b = boxOf(trace(l, e), 3);
        if (b) put(b);
      } else if (l.type === 'dots') {
        const p = l.pts.map((q) => q.map((c) => Formula.value(c, e))).filter((q) => q.every(ok));
        if (p.length) put(boxOf([...p, [0, 0, 0]], 3));
      } else if (l.type === 'vector') {
        const p = l.comps.map((c) => Formula.value(c, e));
        if (p.every(ok)) put(p.map((x) => hull([0, x])));
      } else if (l.type === 'field') weak = Array(3).fill([-3, 3]);
      else if (l.type === 'implicit3' || l.type === 'region') {
        const fs = (l.type === 'region' ? l.cond.map((c) => c.f) : [l.expr]).map(run),
          v = { ...e },
          c = closed(([x, y, z]) => {
            v.x = x;
            v.y = y;
            v.z = z;
            v.r = Math.hypot(x, y);
            v.θ = Math.atan2(y, x);
            v.ρ = Math.hypot(x, y, z);
            v.φ = Math.atan2(v.r, z);
            return Math.min(...fs.map((f) => f(v)));
          }, 3);
        if (c?.whole) put(c.box);
        else if (c) weak = weak ? weak.map((r, i) => join(r, c.box[i])) : c.box;
      }
    }
    if (weak) B = B[0] ? B.map((r, i) => join(r, weak[i])) : weak;
    if (!B[0] || !B[1]) return null;
    B[2] ||= [-3, 3];
    /* flat pictures have a height of their own. In the others one unit is the same length every way, so a steep surface is cut off */
    if (flat) {
      const [x, y] = B,
        w = Math.max(x[1] - x[0], y[1] - y[0]),
        even = (r) => {
          const c = (r[0] + r[1]) / 2;
          return tidy([c - w / 2, c + w / 2]);
        };
      return { range: { x: even(x), y: even(y) } };
    }
    const w = Math.max(B[0][1] - B[0][0], B[1][1] - B[1][0], 0.001);
    if (B[2][1] - B[2][0] > 2 * w) {
      const [a, b] = B[2],
        base = a >= 0 || Math.abs(a) < Math.abs(b) / 4 ? a : b <= 0 ? b - 2 * w : (a + b) / 2 - w;
      B[2] = [Math.max(a, base), Math.min(b, base + 2 * w)];
    }
    const S = Math.max(...B.map((r) => r[1] - r[0]));
    const [x, y, z] = B.map((r) => {
      const c = (r[0] + r[1]) / 2,
        h = Math.max((r[1] - r[0]) / 2, S * 0.3) * 1.08;
      return tidy([c - h, c + h]);
    });
    return { range: { x, y, z } };
  }
  /* shape: height over width of the picture */
  return (m, shape = 0.6) => {
    try {
      return m.view === '3d' ? three(m) : two(m, shape);
    } catch {
      return null;
    }
  };
})();
