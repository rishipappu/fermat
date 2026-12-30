/* Finds figures, tables and examples on a rendered page so each can be selected as one unit.
   Works from the page picture plus the positions of its text lines [x, y, w, h, text, font], all in % of the page.

   1. ink():     reads the picture: long straight strokes (rules), and what is left once the text is painted over
   2. tables():  groups of rules with text in columns between them
   3. captions:  each takes the drawing or table beside it, up to the nearest paragraph
   4. drawings and tables without a caption
   5. examples:  from their heading down to where the next thing starts */
const Figures = (() => {
  const CAP = /^(fig(?:ure|\.)?|table|chart|diagram|graph|plot)\s*\.?\s*(\d+(?:[.\-–]\d+)*[a-z]?)(?![\d\w])/i;
  const EXAMPLE = /^((?:worked |solved )?examples?)\b\s*(\d+(?:[.\-–]\d+)*[a-z]?|[A-Z](?=[.:)\s]))?/i;
  const HEADING =
    /^(?:worked |solved )?(theorem|lemma|proposition|corollary|definition|examples?|exercises?|problems?|remarks?|notes?|conjecture|axioms?|claim|fact|algorithm|property|properties|quick check|guided practice|chapter|section|summary|figure|table)\b/i;
  const ANSWER = /^(solution|constructing|answer|proof|explanation|\(?[a-z0-9]{1,3}[.)])(?![a-z])/i;
  const DONE = /[□■◻◼▢◇◆♦♢△▲▷▶◁◀⊲⊳∎]\s*$/;
  const right = (r) => r[0] + r[2],
    bot = (r) => r[1] + r[3],
    within = (v, a, b) => v >= a && v <= b;
  const join = (rs) => {
    const x = Math.min(...rs.map((r) => r[0])),
      y = Math.min(...rs.map((r) => r[1]));
    return [x, y, Math.max(...rs.map(right)) - x, Math.max(...rs.map(bot)) - y];
  };
  const wide = (a, b) => Math.min(right(a), right(b)) - Math.max(a[0], b[0]),
    tall = (a, b) => Math.min(bot(a), bot(b)) - Math.max(a[1], b[1]),
    over = (a, b) => Math.max(0, wide(a, b)) * Math.max(0, tall(a, b)),
    /* most of a lies in b */
    inside = (a, b, share = 0.6) => over(a, b) > share * a[2] * a[3];
  const top = (o) => Object.keys(o).sort((a, b) => o[b] - o[a])[0];

  /* straight strokes, as [from, to, place, thickness] in pixels. Thick ones are filled areas, not rules */
  function strokes(on, len, count, least, thick) {
    const out = [];
    let live = [];
    for (let j = 0; j <= count; j++) {
      const next = [];
      for (let i = 0, from = -1; j < count && i <= len; i++) {
        if (i < len && on(i, j)) {
          if (from < 0) from = i;
          continue;
        }
        if (from >= 0 && i - from >= least) {
          const old = live.find((r) => !r.taken && Math.min(r.b, i) - Math.max(r.a, from) > 0.7 * Math.max(r.b - r.a, i - from));
          if (old) {
            old.taken = true;
            next.push({ a: Math.min(old.a, from), b: Math.max(old.b, i), j: old.j, n: old.n + 1 });
          } else next.push({ a: from, b: i, j, n: 1 });
        }
        from = -1;
      }
      for (const r of live) if (!r.taken && r.n <= thick) out.push(r);
      live = next;
    }
    /* a scanned rule leans a little, so it comes in steps */
    out.sort((r, s) => r.a - s.a);
    for (let k = 0; k < out.length; k++)
      for (let m = k + 1; m < out.length; m++) {
        const r = out[k],
          s = out[m];
        if (s.a - r.b > 6) break;
        if (Math.abs(s.a - r.b) <= 6 && Math.abs(s.j - r.j) <= 2) {
          r.b = Math.max(r.b, s.b);
          r.n = Math.max(r.j + r.n, s.j + s.n) - Math.min(r.j, s.j);
          r.j = Math.min(r.j, s.j);
          out.splice(m, 1);
          m = k;
        }
      }
    return out.map((r) => [r.a, r.b, r.j, r.n]);
  }

  /* the size of most of the text */
  function common(L) {
    const n = {};
    for (const l of L) n[l[3].toFixed(1)] = (n[l[3].toFixed(1)] || 0) + l[4].length;
    return +(top(n) ?? 1.5);
  }
  function ink(src, L, ar, bh) {
    const W = 840,
      H = Math.round(W * ar),
      c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff';
    x.fillRect(0, 0, W, H);
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data,
      /* 0 paper, 1 pale, 2 ink, 3 colored ink */
      g = new Uint8Array(W * H);
    for (let i = 0, k = 0; i < g.length; i++, k += 4) {
      const lum = 0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2];
      const color = Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2]) > 60;
      if (lum < 228) g[i] = color ? 3 : lum < 208 ? 2 : 1;
    }
    /* a picture can carry text that is cut off or covered. Pieces of tall brackets are not text either */
    const box = (l, up = 0, down = 1) => [
        Math.max(0, Math.floor((l[0] / 100) * W - 2)),
        Math.min(W, Math.ceil((right(l) / 100) * W + 2)),
        Math.max(0, Math.floor(((l[1] - l[3] * up) / 100) * H - 1)),
        Math.min(H, Math.ceil(((l[1] + l[3] * down) / 100) * H + 1)),
      ],
      shown = L.filter((l) => {
        if (/^[\s\ue000-\uf8ff]*$/.test(l[4])) return false;
        const [x0, x1, y0, y1] = box(l),
          n = [0, 0, 0, 0];
        for (let y = y0; y < y1; y++) for (let i = x0; i < x1; i++) if (g[y * W + i]) n[Math.floor(((i - x0) * 4) / (x1 - x0))]++;
        return n.filter((v) => v > 0.05 * ((x1 - x0) / 4) * (y1 - y0)).length > (l[4].length > 7 ? 3 : 0);
      });
    const pct = (a, b, w, h) => [(a / W) * 100, (b / H) * 100, (w / W) * 100, (h / H) * 100];
    const hs = strokes((i, j) => g[j * W + i] > 0, W, H, W * 0.045, 5),
      vs = strokes((j, i) => g[j * W + i] > 0, H, W, Math.max(H * 0.022, ((bh * 1.9) / 100) * H), 5);
    /* paint over the text, but not the rules that touch it */
    const keep = new Uint8Array(W * H);
    for (const [a, b, j, n] of hs) for (let y = j; y < j + n; y++) keep.fill(1, y * W + a, y * W + b);
    for (const [a, b, i, n] of vs) for (let y = a; y < b; y++) keep.fill(1, y * W + i, y * W + i + n);
    for (const l of L) {
      const [x0, x1, y0, y1] = box(l, 0.12, 1.18);
      for (let y = y0; y < y1; y++) for (let k = y * W + x0; k < y * W + x1; k++) if (!keep[k]) g[k] = 0;
    }
    /* pieces of touching ink */
    const label = new Int32Array(W * H),
      pieces = [null],
      stack = [];
    for (let s = 0; s < g.length; s++) {
      if (g[s] < 2 || label[s]) continue;
      const id = pieces.length,
        p = { id, a: W, b: H, c: 0, d: 0, ink: 0, color: 0, bent: 0, at: s };
      pieces.push(p);
      label[s] = id;
      stack.push(s);
      while (stack.length) {
        const q = stack.pop(),
          i = q % W,
          j = (q / W) | 0;
        p.ink++;
        if (g[q] === 3) p.color++;
        if (!keep[q]) p.bent++;
        if (i < p.a) p.a = i;
        if (i > p.c) p.c = i;
        if (j < p.b) p.b = j;
        if (j > p.d) p.d = j;
        for (let y = Math.max(0, j - 1); y <= Math.min(H - 1, j + 1); y++)
          for (let k = Math.max(0, i - 1); k <= Math.min(W - 1, i + 1); k++) {
            const n = y * W + k;
            if (g[n] > 1 && !label[n]) {
              label[n] = id;
              stack.push(n);
            }
          }
      }
    }
    for (const p of pieces) if (p) p.r = pct(p.a, p.b, p.c - p.a + 1, p.d - p.b + 1);
    const flat = hs.map(([a, b, j, n]) => pct(a, j, b - a, n)),
      upright = vs.map(([a, b, i, n]) => pct(i, a, n, b - a));
    return {
      shown,
      hs: flat,
      vs: upright,
      pieces: pieces.slice(1),
      /* groups of pieces that lie close together */
      clusters(use) {
        const S = 7,
          gw = Math.ceil(W / S),
          gh = Math.ceil(H / S),
          cell = new Uint8Array(gw * gh),
          of = new Int32Array(gw * gh),
          ok = new Uint8Array(pieces.length);
        for (const p of use) ok[p.id] = 1;
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (ok[label[j * W + i]]) cell[((j / S) | 0) * gw + ((i / S) | 0)] = 1;
        const out = [];
        for (let s = 0; s < cell.length; s++) {
          if (!cell[s] || of[s]) continue;
          out.push([]);
          of[s] = out.length;
          stack.push(s);
          while (stack.length) {
            const q = stack.pop(),
              i = q % gw,
              j = (q / gw) | 0;
            for (let y = Math.max(0, j - 2); y <= Math.min(gh - 1, j + 2); y++)
              for (let k = Math.max(0, i - 3); k <= Math.min(gw - 1, i + 3); k++) {
                const n = y * gw + k;
                if (cell[n] && !of[n]) {
                  of[n] = out.length;
                  stack.push(n);
                }
              }
          }
        }
        for (const p of use) out[of[((((p.at / W) | 0) / S) | 0) * gw + (((p.at % W) / S) | 0)] - 1].push(p);
        return out.map((ps) => {
          const r = join(ps.map((p) => p.r)),
            sum = (k) => ps.reduce((n, p) => n + p[k], 0),
            area = ((r[2] * W) / 100) * ((r[3] * H) / 100);
          /* a drawing has a stroke that runs both across and down, or boxes, or color, or is mostly ink. A formula has none of these */
          /* a formula that came as a picture: many letters, and only straight lines among them */
          const letters = ps.filter((p) => p.r[2] < 2.5 && p.r[3] < 2.2 && p.ink > 5).length,
            across = flat.filter((h) => h[2] > 0.5 * r[2] && inside(h, r)).length,
            down = upright.filter((v) => inside(v, r)).length,
            /* a table that is a picture, or a graph with axes or a grid */
            lined =
              across > 2 ||
              (across > 1 && down > 1) ||
              (r[2] >= 12 && r[3] >= 6 && across > 0 && upright.some((v) => v[3] > 0.6 * r[3] && inside(v, r))),
            curved = ps.some((p) => p.r[2] >= 5 && p.r[3] >= 3.5 && p.bent > 0.3 * p.ink);
          r.letters = letters;
          r.drawn =
            !(
              letters > 4 &&
              !lined &&
              !curved &&
              shown.filter((l) => inside(l, r)).length < 2 &&
              sum('color') < 80 &&
              sum('ink') / area < 0.3
            ) &&
            r[2] >= 6 &&
            r[3] >= 3 &&
            (lined ||
              ps.some((p) => p.r[2] >= 5 && p.r[3] >= 3.5) ||
              ps.filter((p) => p.r[2] >= 3 && p.r[3] >= 1.2 && flat.filter((h) => inside(h, p.r) && h[2] > 0.7 * p.r[2]).length > 1)
                .length > 1 ||
              (r[2] >= 8 && r[3] >= 4 && sum('color') > 80) ||
              (r[2] >= 12 && r[3] >= 5 && sum('ink') / area > 0.3));
          return r;
        });
      },
    };
  }

  /* what kind of text each line is */
  function read(L) {
    const xs = {},
      fs = {};
    for (const l of L) {
      const n = l[4].length;
      if (l[5]) fs[l[5]] = (fs[l[5]] || 0) + n;
      if (l[2] > 35) xs[Math.round(l[0])] = (xs[Math.round(l[0])] || 0) + 1;
    }
    const bh = common(L),
      font = top(fs),
      left = +(top(xs) ?? -9),
      Ls = [...L].sort((a, b) => a[1] - b[1]);
    /* lines side by side are one row */
    const rows = [];
    for (const l of Ls) {
      const r = rows.findLast((o) => tall(o.parts[0], l) > 0.5 * Math.min(o.parts[0][3], l[3]));
      if (r) {
        r.parts.push(l);
        Object.assign(r, join(r.parts));
      } else rows.push(Object.assign([...l.slice(0, 4)], { parts: [l] }));
    }
    for (const r of rows) {
      r.parts.sort((a, b) => a[0] - b[0]);
      for (const l of r.parts) l.row = r;
    }
    rows.sort((a, b) => a[1] - b[1]);
    const full = Math.max(30, ...L.filter((l) => Math.abs(l[0] - left) < 1.5).map((l) => l[2]));
    const words = (l) => (l[4].match(/\b[A-Z]?[a-z]+\b/g) || []).filter((w) => w.length > 1).length;
    const size = (l) => l[3] > bh * 0.85 && l[3] < bh * 1.18;
    const prose = (l) => l[2] > 0.6 * full && words(l) >= 6;
    /* running heads and page numbers */
    const edge = new Set();
    const lone = (r) => r.parts.some((l) => /^[\divxlc]+$|^\d+\s|\s\d+$/i.test(l[4]));
    if (rows[0] && rows[0][1] < 12 && (rows[0][1] < 5 || lone(rows[0])) && (!rows[1] || rows[1][1] - bot(rows[0]) > bh * 0.5))
      edge.add(rows[0]);
    for (const r of rows.slice(-2)) {
      const up = rows[rows.indexOf(r) - 1];
      if (r[1] > 88 && !r.parts.some(prose) && (r[2] < 12 || r[1] > 95 || !up || edge.has(up) || r[1] - bot(up) > bh * 2)) edge.add(r);
    }
    return { bh, font, left, full, Ls, rows, words, size, prose, edge };
  }

  /* covers, title pages and copyright pages. Their pictures and logos are decoration, not figures.
     at is { page, count, title } of the book */
  function front(T, { page, count, title = '' }) {
    if (!(page <= 8 || page === count)) return false;
    const rows = T.rows.filter((r) => !T.edge.has(r)),
      texts = T.Ls.filter((l) => !T.edge.has(l.row)).map((l) => l[4]);
    /* a worksheet or the first page of a chapter */
    if (rows.some((r) => /^\(?(\d{1,2}|[a-z])[.)]\s/.test(r.parts[0][4])) || texts.some((t) => CAP.test(t) && /^[A-Z]/.test(t)))
      return false;
    if (/\bISBN\b|all rights reserved|creative commons/i.test(texts.join(' '))) return true;
    if (T.Ls.filter(T.prose).length > 2) return false;
    if (page === 1) return true;
    /* the title again, in the largest letters of the page */
    const plain = (t) => t.toLowerCase().replace(/[^\p{L}\d]/gu, ''),
      most = Math.max(...T.Ls.map((l) => l[3])),
      big = plain(
        T.Ls.filter((l) => l[3] > 0.75 * most)
          .map((l) => l[4])
          .join(''),
      ),
      name = plain(title);
    return page <= 8 && big.length > 5 && name.length > 5 && (name.includes(big) || big.includes(name));
  }

  function find(src, lines, ar, at = {}) {
    if (!lines.length) return [];
    const I = ink(src, lines, ar, common(lines));
    const L = I.shown.map((l) => [...l]);
    if (!L.length) return [];
    const T = read(L),
      { bh, font, left, full, Ls, rows, words, size, prose, edge } = T;
    const head = Math.max(0, ...[...edge].filter((r) => r[1] < 50).map(bot)),
      foot = Math.min(100, ...[...edge].filter((r) => r[1] > 50).map((r) => r[1]));

    /* tables: rules of the same width with columns of text between them, or rules that cross */
    /* a word with a frame around it, in the middle of a sentence */
    const framed = I.pieces.filter(
      (p) =>
        p.r[3] < bh * 2.4 &&
        p.r[3] > bh * 0.8 &&
        p.r[2] > 3 &&
        L.some(
          (l) =>
            tall(l, p.r) > 0.5 * l[3] &&
            l.row[2] > 0.5 * full &&
            words(l) > 1 &&
            (l[0] < p.r[0] - 1.5 || right(l) > right(p.r) + 1.5) &&
            wide(l, p.r) > -2,
        ),
    );
    const hs = I.hs
        .filter((r) => !framed.some((p) => inside(r, p.r)))
        .filter((r) => r[1] > head - 0.5 && r[1] < foot)
        /* bold letters that run together in a scan */
        .filter(
          (r) =>
            r[2] > 12 ||
            !L.some((l) => within(r[1] + r[3], l[1], l[1] + l[3] * 0.85) && inside([r[0], 0, r[2], 1], [l[0], 0, l[2], 1], 0.9)),
        )
        .sort((a, b) => a[1] - b[1]),
      vs = I.vs;
    const between = (a, b) => rows.filter((r) => r[1] > a - 0.6 && bot(r) < b + 0.9 && !edge.has(r));
    const para = (r, box) =>
      (!box || r[0] < box[0] + 3) && r.parts.length === 1 && words(r.parts[0]) >= 6 && (prose(r.parts[0]) || /[.:]$/.test(r.parts[0][4]));
    const listed = (r) => /^(\d+|[A-Z]|\([a-z\d]+\))[.)]?\s/.test(r.parts[0][4]) && !/^\d+$/.test(r.parts[0][4]);
    /* more than straight strokes: a plot or a diagram */
    const drawnIn = (box) => {
      const ps = I.pieces.filter((p) => p.r[2] > 1.5 && p.r[3] > 1.2 && inside(p.r, box)),
        sum = (k) => ps.reduce((n, p) => n + p[k], 0);
      return sum('bent') > Math.max(60, 0.2 * sum('ink'));
    };
    /* a table's first and last rows can stand outside its rules */
    const reach = (box) => {
      for (const up of [true, false])
        for (;;) {
          const mid = (k) => k[1] + k[3] / 2,
            r = up ? rows.findLast((k) => mid(k) < box[1] && wide(k, box) > 0) : rows.find((k) => mid(k) > bot(box) && wide(k, box) > 0);
          if (!r || edge.has(r) || (up ? box[1] - bot(r) : r[1] - bot(box)) > bh * 0.75 || r[0] < box[0] - 2 || right(r) > right(box) + 2)
            break;
          if (r.parts.some((l) => prose(l) || CAP.test(l[4])) || (r.parts.length < 2 && r[0] < left + 3)) break;
          box = join([box, r]);
        }
      return box;
    };
    const tables = [];
    const taken = new Set();
    for (let i = 0; i < hs.length; i++) {
      if (taken.has(hs[i])) continue;
      const g = [hs[i]];
      let box = hs[i],
        sure = false;
      for (let j = i + 1; j < hs.length; j++) {
        const r = hs[j];
        if (taken.has(r) || wide(r, box) < 0.8 * Math.min(r[2], box[2])) continue;
        const same = Math.abs(r[0] - box[0]) < 2 && Math.abs(right(r) - right(box)) < 2,
          part = r[0] > box[0] - 2 && right(r) < right(box) + 2,
          grows = r[0] < box[0] + 2 && right(r) > right(box) - 2 && r[1] - bot(g.at(-1)) < bh * 4;
        if (!same && !part && !grows) continue;
        const rs = between(bot(g.at(-1)), r[1]).filter((k) => wide(k, box) > 0);
        if (!rs.length && r[1] - bot(g.at(-1)) > 1.5) break;
        /* the names of the columns can look like a sentence */
        const text = rs.filter((k) => para(k, box)).length - (g.length === 1 && rs.length === 1),
          out = rs.filter((k) => k.parts.some((l) => prose(l) && (l[0] < box[0] - 3 || right(l) > right(box) + 3)));
        const held = vs.some(
          (v) =>
            v[0] > box[0] + 1.5 &&
            v[0] < right(box) - 1.5 &&
            v[1] < bot(g.at(-1)) + 1 &&
            bot(v) > r[1] - 1 &&
            !rs.some((k) => k.parts.some((l) => l[0] < v[0] - 1 && right(l) > v[0] + 1)),
        );
        if (rs.some((k) => k.parts.some((l) => CAP.test(l[4])))) break;
        /* two rules around one row, then a third: the names of the columns, and all the rest */
        const named =
          g.length === 2 && box[3] < bh * 3 && box[2] < 0.92 * full && same && !out.length && between(g[0][1], bot(g[1])).length === 1;
        sure ||= named;
        if (!held && !named && (out.length || text > 0 || rs.some((k) => HEADING.test(k.parts[0][4]) && k[0] < box[0] + 5))) break;
        g.push(r);
        box = join([box, r]);
      }
      if (g.length < 2) continue;
      const rs = between(box[1], bot(box)).filter((k) => wide(k, box) > 0),
        cols = rs.filter((k) => k.parts.length > 1 || /(^|\s)[$−-]?[\d.,]+%?(\s+[$−-]?[\d.,]+%?)+(\s|$)/.test(k.parts[0][4])).length,
        inner = (v) => v[0] > box[0] + 1.5 && right(v) < right(box) - 1.5,
        outer = g.filter((k) => k[2] > 0.92 * box[2]).length,
        bars = vs.filter((v) => v[0] > box[0] - 1 && v[0] < right(box) + 1 && tall(v, box) > 0.5 * v[3] && v[3] > bh * 1.5);
      /* the bars of fractions and roots are short, and differ in width */
      if (rs.length < 2 || box[3] < bh * 2.2 || box[2] < 8 || outer < 2 || (box[2] < 12 && !bars.some(inner))) continue;
      /* a frame around text, or a list between two rules */
      if (g.length < 3 && !bars.some(inner) && (bars.length > 1 || rs.filter(listed).length > 0.3 * rs.length || cols < 0.7 * rs.length))
        continue;
      if (drawnIn(box)) continue;
      if (!sure && cols < (outer > 2 ? 0.2 : 0.4) * rs.length && !bars.some((v) => inner(v) && v[3] > 0.5 * box[3])) continue;
      g.forEach((r) => taken.add(r));
      bars.forEach((r) => taken.add(r));
      /* row names can stand outside the rules */
      const names = L.filter(
        (l) => within(l[1] + l[3] / 2, box[1], bot(box)) && !prose(l) && l[0] < right(box) + 3 && right(l) > box[0] - 3,
      );
      tables.push(Object.assign(reach(join([box, ...bars, ...names])), { table: true, drawn: true }));
    }
    /* a few rules that cross, such as a truth table */
    for (const v of vs) {
      if (taken.has(v)) continue;
      const cross = hs.filter((r) => !taken.has(r) && v[0] > r[0] + 1 && v[0] < right(r) - 1 && r[1] > v[1] - 1 && r[1] < bot(v) + 0.5);
      if (cross.length !== 1) continue;
      /* names above the rule and values below it. In a graph, the lines cross further down */
      if (cross[0][1] - v[1] > Math.max(0.4 * v[3], bh * 2.2)) continue;
      const box = join([v, ...cross]),
        rs = between(box[1], bot(box)).filter((k) => wide(k, box) > 0 && !k.parts.some(prose)),
        cells = rs.flatMap((k) => k.parts).filter((l) => within(l[0] + l[2] / 2, box[0], right(box)));
      if (rs.length < 2 || cells.length < 4 || rs.some((k) => para(k)) || rs.filter(listed).length > 0.3 * rs.length) continue;
      const full = join([box, ...cells]);
      if (drawnIn(full)) continue;
      cross.forEach((r) => taken.add(r));
      vs.filter((k) => inside(k, full)).forEach((r) => taken.add(r));
      tables.push(Object.assign(reach(full), { table: true, drawn: true }));
    }
    /* a table printed sideways, whose text is not among the lines */
    const sides = vs.filter((v) => !taken.has(v) && v[3] > 20 && v[2] < 1).sort((a, b) => a[0] - b[0]);
    while (sides.length) {
      const v = sides.shift(),
        g = [v, ...sides.filter((k) => Math.abs(k[1] - v[1]) < 1.5 && Math.abs(bot(k) - bot(v)) < 1.5)];
      g.forEach((k) => sides.includes(k) && sides.splice(sides.indexOf(k), 1));
      const box = join(g);
      if (g.length < 2 || box[2] < 6 || rows.some((k) => inside(k, box, 0.3)) || hs.some((h) => inside(h, box) && h[2] > 0.5 * box[2]))
        continue;
      if (I.pieces.filter((p) => p.r[2] < 3 && p.r[3] < 3 && inside(p.r, box)).length < 60) continue;
      g.forEach((k) => taken.add(k));
      tables.push(Object.assign(box, { table: true, drawn: true }));
    }
    const inTable = (l) => tables.some((t) => inside(l, t, 0.5));

    /* a line down the side of a passage, and frames around text, are not drawings */
    const beside = (v) => L.filter((l) => l[0] > v[0] && l[0] - right(v) < 4 && tall(l, v) > 0.5 * l[3]);
    const bars = vs.filter((v) => !taken.has(v) && v[2] < 1 && v[0] < left + 4 && beside(v).some((l) => words(l) > 4) && v[3] > bh * 1.8);
    const frames = [];
    const pieces = I.pieces.filter((p) => {
      if (framed.includes(p)) return false;
      const r = p.r;
      if (r[3] < 0.9 || r[2] < 0.7) return p.ink < 400 && r[2] < 4 && r[3] < 2.5;
      if (tables.some((t) => inside(r, t))) return false;
      if (bars.some((v) => right(r) < v[0] + 1.5 && tall(r, v) > 0 && r[2] < 6)) return false;
      const text = L.filter((l) => inside(l, r));
      if (r[2] > 40 && text.filter(prose).length > 1) {
        frames.push(r);
        return false;
      }
      /* a frame with a sentence in it, or a framed word in a sentence */
      if (p.bent < 0.3 * p.ink && I.hs.filter((h) => inside(h, r) && h[2] > 0.8 * r[2]).length > 1) {
        if (r[2] > 25 && text.some((l) => words(l) > 3)) {
          frames.push(r);
          return false;
        }
        if (r[3] < bh * 2.2 && text.some((l) => l.row[2] > 0.6 * full || words(l) > 5)) return false;
      }
      return true;
    });
    const art = I.clusters(pieces).filter((r) => r[2] * r[3] < 7500 && L.filter((l) => prose(l) && !inTable(l) && inside(l, r)).length < 2);
    const solid = [...tables, ...art.filter((r) => r[2] >= 5 && r[3] >= 2)];
    const inArt = (l) => tables.some((r) => inside(l, r, 0.5)) || art.some((r) => r.drawn && inside(l, r, 0.5));
    /* the running text, which nothing may reach over */
    const body = (l) =>
      !inArt(l) &&
      l[3] > bh * 0.8 &&
      (prose(l) ||
        (l.row.parts[0] === l &&
          !solid.some((r) => r.drawn && tall(r, l) > 0.5 * l[3]) &&
          Math.abs(l[0] - left) < 1.2 &&
          /[a-z]{2}/.test(l[4]) &&
          l[2] > 6));

    /* captions */
    const caps = [];
    Ls.forEach((l, i) => {
      const m = l[4].match(CAP);
      /* a caption starts with a capital, unlike "graph 98" in an index */
      if (!m || !/[A-Z]/.test(m[1][0]) || (inArt(l) && !tables.length)) return;
      const up = Ls.slice(0, i).findLast((k) => bot(k) <= l[1] + 0.4 && wide(k, l) > 0),
        gap = up ? l[1] - bot(up) : 9;
      if (up && body(up) && gap < bh * 0.9 && !solid.some((r) => bot(r) <= l[1] + 1 && l[1] - bot(r) < 4)) return;
      if (/^\s*(\([a-z]\))?\s*[a-z]{2}/.test(l[4].slice(m[0].length))) return;
      const block = [l];
      for (const k of Ls.slice(i + 1)) {
        const e = block.at(-1);
        if (k[1] < e[1] + 0.3) {
          if (Math.abs(k[1] - e[1]) < bh * 0.5 && k[0] > e[0]) block.push(k);
          continue;
        }
        if (wide(k, join(block)) <= 0) continue;
        const mid = Math.abs(k[0] + k[2] / 2 - e[0] - e[2] / 2) < 2.5 && k[0] > left + 2 && !/[.)]$/.test(e[4]);
        if (
          k[1] - bot(e) > bh * (mid ? 1.3 : 0.62) ||
          Math.abs(k[3] - l[3]) > 0.25 ||
          block.length > 12 ||
          CAP.test(k[4]) ||
          (/[.)]$/.test(e.row.parts.at(-1)[4]) && right(e.row) < right(join(block)) - 6 && k[0] > l[0] + 1) ||
          (HEADING.test(k[4]) && /\d/.test(k[4].slice(0, 16))) ||
          (Math.abs(k[0] - l[0]) > 2.5 && Math.abs(k[0] + k[2] / 2 - l[0] - l[2] / 2) > 2.5)
        )
          break;
        block.push(k);
      }
      caps.push({
        l,
        block,
        table: /^t/i.test(m[1]),
        name:
          (/^t/i.test(m[1]) ? 'Table ' : /^f/i.test(m[1]) ? 'Figure ' : m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() + ' ') + m[2],
        r: join(block),
      });
    });
    const inCap = (l) => caps.some((c) => c.block.includes(l)),
      out = [],
      used = new Set();
    const loose = Ls.filter((l) => !body(l) && !inCap(l) && !edge.has(l.row)),
      walls = [
        ...Ls.filter((l) => body(l) && !inCap(l)),
        ...caps.map((c) => c.r),
        ...hs.filter(
          (r) =>
            !taken.has(r) &&
            r[2] < 40 &&
            r[1] > 70 &&
            Math.abs(r[0] - left) < 2 &&
            !Ls.some((l) => l[1] > r[1] && l[3] > bh * 0.95 && !edge.has(l.row)),
        ),
      ];
    const rules = [...hs, ...vs].filter((r) => !taken.has(r) && !bars.includes(r));

    /* everything that belongs with a drawing: more drawings a little further off, and labels close by */
    function grow(box, lo, hi, { x0 = 0, x1 = 100, alone = false } = {}) {
      const fits = (r) => r[1] >= lo - 0.8 && bot(r) <= hi + 0.8 && r[0] >= x0 && right(r) <= x1,
        near = [
          ...solid.map((r) => [r, r.drawn ? (alone ? 6 : 10) : alone || r.letters > 2 ? 2.5 : 7, alone ? (r.drawn ? 12 : 5) : 24]),
          ...art.map((r) => [r, 2, 4]),
          ...rules.map((r) => [r, 2, 3]),
          ...loose.map((r) => [r, Math.max(1.5, bh * 1.1), 5, words(r) > 4 && r[2] > 12]),
        ].filter(([r]) => fits(r) && !used.has(r) && !(alone && (r.table || tables.some((t) => inside(r, t)))));
      for (let more = true; more;) {
        more = false;
        for (let k = near.length - 1; k >= 0; k--) {
          const [r, dy, dx, long] = near[k];
          /* a sentence is only a label when it stands over or under the drawing */
          if (-tall(r, box) < dy && -wide(r, box) < (long ? -0.7 * r[2] : dx)) {
            box = join([box, r]);
            near.splice(k, 1);
            more = true;
          }
        }
      }
      return box;
    }
    for (const c of caps) {
      const others = walls.filter((w) => w !== c.r),
        lo = Math.max(head, ...others.filter((w) => bot(w) <= c.r[1] + 0.5 && wide(w, c.r) > 0).map(bot)),
        hi = Math.min(foot, 96, ...others.filter((w) => w[1] >= bot(c.r) - 0.5 && wide(w, c.r) > 0).map((w) => w[1]));
      const free = solid.filter((r) => !used.has(r)),
        up = free.filter((r) => r[1] >= lo - 0.8 && bot(r) <= c.r[1] + 1).sort((a, b) => bot(b) - bot(a))[0],
        down = free.filter((r) => r[1] >= bot(c.r) - 1 && bot(r) <= hi + 0.8).sort((a, b) => a[1] - b[1])[0],
        side = free.find((r) => r.drawn && tall(r, c.r) > 0.6 * c.r[3] && wide(r, c.r) < 1 && -wide(r, c.r) < 7),
        du = up ? c.r[1] - bot(up) + (c.table ? 3 : 0) : 99,
        dd = down ? down[1] - bot(c.r) + (c.table ? 0 : 8) : 99;
      let box = null;
      if (side && Math.min(du, dd) > 2)
        box = grow(side, side[1] - 3, bot(side) + 3, side[0] < c.r[0] ? { x1: c.r[0] } : { x0: right(c.r) });
      else if (du < 99 || dd < 99) {
        /* figures side by side, each with its own caption */
        const next = caps.map((k) => k.r).filter((k) => k !== c.r && tall(k, c.r) > 0),
          limits = {
            x0: Math.max(
              0,
              ...next.filter((k) => right(k) <= c.r[0]).map((k) => Math.min((right(k) + c.r[0]) / 2, (du <= dd ? up : down)[0])),
            ),
            x1: Math.min(
              100,
              ...next.filter((k) => k[0] >= right(c.r)).map((k) => Math.max((k[0] + right(c.r)) / 2, right(du <= dd ? up : down))),
            ),
          };
        box = du <= dd ? grow(up, lo, c.r[1], limits) : grow(down, bot(c.r), hi, limits);
      } else {
        /* nothing drawn: a table or figure made of text alone */
        const a = loose.filter((l) => l[1] >= lo - 0.2 && bot(l) <= c.r[1] + 0.6),
          b = loose.filter((l) => l[1] >= bot(c.r) - 0.2 && bot(l) <= hi + 0.6),
          got = c.table ? (b.length > 1 ? b : a) : a.length > 1 ? a : b;
        if (got.length > 1) box = join(got);
      }
      if (!box) continue;
      [...solid, ...art].forEach((r) => inside(r, box, 0.5) && used.add(r));
      out.push({ rect: join([box, c.r]), name: c.name, caption: c.block.map((l) => l[4]).join(' '), table: c.table });
    }

    /* drawings and tables without a caption */
    for (const r of solid) {
      if (!r.drawn || used.has(r) || out.some((o) => inside(r, o.rect, 0.4))) continue;
      const lo = Math.max(head, ...walls.filter((w) => bot(w) <= r[1] + 0.8 && wide(w, r) > 0).map(bot)),
        hi = Math.min(foot, ...walls.filter((w) => w[1] >= bot(r) - 0.8 && wide(w, r) > 0).map((w) => w[1]));
      const box = r.table ? r : grow(r, lo, hi, { alone: true });
      if (box[2] < 8 || box[3] < 3) continue;
      solid.forEach((k) => inside(k, box, 0.5) && used.add(k));
      out.push({ rect: box, name: r.table ? 'Table' : 'Figure', caption: '', table: !!r.table });
    }
    const keep = [];
    for (const o of out.sort((a, b) => b.rect[2] * b.rect[3] - a.rect[2] * a.rect[3])) {
      const same = keep.find((k) => inside(o.rect, k.rect, 0.5));
      if (!same) keep.push(o);
      else if (same.name.length < 7 && o.name.length > 6) Object.assign(same, { name: o.name, caption: o.caption });
    }

    /* examples */
    const pitches = {};
    for (let i = 1; i < rows.length; i++)
      if (rows[i].parts.some(prose) && rows[i - 1].parts.some(prose)) {
        const k = (rows[i][1] - rows[i - 1][1]).toFixed(1);
        pitches[k] = (pitches[k] || 0) + 1;
      }
    const pitch = +(top(pitches) ?? bh * 1.3);
    const text = rows.filter((r) => !edge.has(r) && r[1] < foot),
      starts = (r) => {
        const l = r.parts[0];
        return l[0] < left + 6 || bars.some((v) => l[0] - v[0] < 4 && tall(l, v) > 0);
      },
      strong = (l) => (font && l[5] ? l[5] !== font : true);
    const notes = hs.find(
      (r) =>
        !taken.has(r) &&
        r[1] > 50 &&
        r[2] < 45 &&
        Math.abs(r[0] - left) < 3 &&
        text.filter((k) => k[1] > r[1]).every((k) => k.parts.every((l) => l[3] < bh * 0.95)),
    );
    const end = notes ? notes[1] : foot;
    text.forEach((r, i) => {
      const l = r.parts[0],
        m = l[4].match(EXAMPLE);
      if (!m || !starts(r) || r[1] > end || keep.some((o) => inside(l, o.rect))) return;
      const rest = l[4].slice(m[0].length),
        prev = text[i - 1],
        space = prev ? r[1] - prev[1] : 99;
      /* "Example 3.4 shows that" at the start of a line is not a heading */
      if (/^e/.test(l[4]) || /^\s*[,;)]/.test(rest)) return;
      if (!strong(l) && (/^\s*[a-z]/.test(rest) || !(m[2] || /^\s*[.:]/.test(rest)) || (space < pitch * 1.25 && !/^\s*[.:(]/.test(rest))))
        return;
      if (!m[2] && !/^\s*([.:(]|$)/.test(rest) && !strong(l)) return;
      const bar = bars.find((v) => l[0] > v[0] && l[0] - v[0] < 4 && within(r[1] + r[3] / 2, v[1] - 1, bot(v)));
      const frame = frames.find((f) => inside(l, f) && r[1] - f[1] < bh * 3);
      let got = [r];
      if (bar || frame) {
        const b = bar || frame;
        got = text.filter((k) => k[1] + k[3] / 2 > Math.min(r[1], b[1]) && k[1] + k[3] / 2 < bot(b) && k[1] >= r[1] - 0.1);
        got.push(bar ? [b[0], Math.min(b[1], r[1]), b[2], bot(b) - Math.min(b[1], r[1])] : b);
      } else {
        /* the space that sets examples apart in this book */
        const spaced = space > pitch * 1.25,
          apart = spaced ? Math.max(pitch * 1.3, pitch + 0.45, prev ? Math.min(space, pitch * 1.9) * 0.8 : 0) : pitch * 2.2;
        for (let k = i + 1; k < text.length; k++) {
          const a = text[k - 1],
            b = text[k],
            f = b.parts[0],
            words0 = f[4],
            gap = b[1] - a[1],
            blank = keep.find((o) => tall(o.rect, [0, bot(a), 100, Math.max(0.1, b[1] - bot(a))]) > 0 || inside(b, o.rect)),
            /* a formula that is a picture has no lines of text */
            pictured = I.pieces.some(
              (p) => p.r[3] > 0.6 && p.r[1] > bot(a) - 0.6 && bot(p.r) < b[1] + 0.6 && p.r[0] > left && p.r[0] < left + full,
            ),
            runs = (q) => q.parts.some((p) => size(p) && (prose(p) || (words(p) >= 2 && Math.abs(p[0] - left) < 1.2)));
          if (b[1] > end || DONE.test(a.parts.at(-1)[4])) break;
          if (hs.some((h) => !taken.has(h) && h[2] > 0.8 * full && h[1] > bot(a) - 0.3 && h[1] < b[1] + 0.3)) break;
          if (starts(b) && strong(f) && HEADING.test(words0) && !CAP.test(words0)) break;
          if (EXAMPLE.test(words0) && /\d/.test(words0.slice(0, 14)) && starts(b) && gap > pitch * 1.25) break;
          if (f[3] > bh * 1.13 && words(f) > 0 && !prose(f) && f[0] < left + 20) break;
          if (starts(b) && strong(f) && /^\d+(\.\d+)+\.?\s+[A-Z]/.test(words0) && gap > pitch * 1.1) break;
          if (!blank && !ANSWER.test(words0)) {
            if (runs(a) && runs(b) && gap > apart && !pictured && !/[:,]$/.test(a.parts.at(-1)[4])) break;
            if (!runs(a) && prose(f) && f[0] - left > 1.5 && gap > pitch * 1.7) break;
            /* with no space around examples, a new paragraph is the only sign that one is over */
            if (!spaced && runs(b) && f[0] - l[0] > 1.5 && f[0] - l[0] < 6 && /^[A-Z]/.test(words0) && prose(f)) break;
          }
          got.push(b);
        }
      }
      const rect = join(got.map((k) => [...k].slice(0, 4)));
      /* drawings in it are part of it */
      const all = join([rect, ...keep.filter((o) => inside(o.rect, [0, rect[1] - 1, 100, rect[3] + 2], 0.8)).map((o) => o.rect)]);
      const name =
        m[1].replace(/\w+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).replace(/ E/, ' e') + (m[2] ? ' ' + m[2] : '');
      out.push({ rect: all, name, caption: '', kind: 'example', label: [l[0], l[1], (l[2] * m[0].length) / l[4].length, l[3]] });
    });

    const pad = (r, dx, dy) => {
      /* a little room around it, but not over the next line of text */
      const near = rows.filter((k) => wide(k, r) > 0),
        x = Math.max(0, r[0] - dx),
        y = Math.max(0, r[1] - dy, ...near.filter((k) => k[1] + k[3] / 2 < r[1]).map((k) => Math.min(bot(k), r[1]))),
        z = Math.min(100, bot(r) + dy, ...near.filter((k) => k[1] + k[3] / 2 > bot(r)).map((k) => Math.max(k[1], bot(r))));
      return [x, y, Math.min(100, right(r) + dx) - x, z - y].map((v) => +v.toFixed(2));
    };
    const bare = front(T, at),
      wanted = (o) => !bare || /\d/.test(o.name);
    return [
      ...out.filter((o) => o.kind && wanted(o)).map((o) => ({ ...o, rect: pad(o.rect, 1, 0.5) })),
      ...keep.filter((o) => wanted(o) && o.rect[2] * o.rect[3] < 8200).map((o) => ({ ...o, rect: pad(o.rect, 1.2, 0.8) })),
    ].sort((a, b) => a.rect[1] - b.rect[1]);
  }
  return { find };
})();
