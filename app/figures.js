/* Finds figures, charts and tables on a rendered page so each can be selected as one unit.
   Works from the page picture plus the positions of its text lines [x, y, w, h, text], all in % of the page. */
const Figures = (() => {
  const CAP = /^(fig(?:ure|\.)?|table|chart|diagram|graph|plot)\s*\.?\s*(\d+(?:[.\-–]\d+)*[a-z]?)(?![\d\w])/i;
  function shapes(src, L, ar) {
    const W = 480,
      H = Math.round(W * ar),
      c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff';
    x.fillRect(0, 0, W, H);
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, W, H);
    x.fillStyle = '#fff';
    for (const l of L)
      x.fillRect((l[0] / 100) * W - 1.5, ((l[1] - l[3] * 0.12) / 100) * H - 1, (l[2] / 100) * W + 3, ((l[3] * 1.3) / 100) * H + 2);
    const d = x.getImageData(0, 0, W, H).data,
      S = 4,
      gw = Math.ceil(W / S),
      gh = Math.ceil(H / S),
      g = new Uint8Array(gw * gh),
      box = new Map();
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = (j * W + i) * 4;
        if (Math.min(d[k], d[k + 1], d[k + 2]) < 222) {
          const q = ((j / S) | 0) * gw + ((i / S) | 0);
          g[q] = 1;
          const b = box.get(q);
          if (b) {
            b[0] = Math.min(b[0], i);
            b[1] = Math.min(b[1], j);
            b[2] = Math.max(b[2], i);
            b[3] = Math.max(b[3], j);
          } else box.set(q, [i, j, i, j]);
        }
      }
    const seen = new Uint8Array(gw * gh),
      out = [];
    for (const s of box.keys()) {
      if (seen[s]) continue;
      seen[s] = 1;
      const st = [s],
        b = [1e9, 1e9, 0, 0];
      while (st.length) {
        const q = st.pop(),
          r = box.get(q);
        b[0] = Math.min(b[0], r[0]);
        b[1] = Math.min(b[1], r[1]);
        b[2] = Math.max(b[2], r[2]);
        b[3] = Math.max(b[3], r[3]);
        const qx = q % gw,
          qy = (q / gw) | 0;
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++) {
            const nx = qx + dx,
              ny = qy + dy;
            if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
            const n = ny * gw + nx;
            if (g[n] && !seen[n]) {
              seen[n] = 1;
              st.push(n);
            }
          }
      }
      out.push([(b[0] / W) * 100, (b[1] / H) * 100, ((b[2] - b[0] + 1) / W) * 100, ((b[3] - b[1] + 1) / H) * 100]);
    }
    /* longest unbroken strokes and ink share tell a drawing from a displayed formula */
    for (const r of out) {
      if (r[2] < 7 || r[3] < 2.5) continue;
      const x0 = ((r[0] / 100) * W) | 0,
        y0 = ((r[1] / 100) * H) | 0,
        x1 = Math.min(W, (x0 + (r[2] / 100) * W + 1) | 0),
        y1 = Math.min(H, (y0 + (r[3] / 100) * H + 1) | 0),
        on = (i, j) => {
          const k = (j * W + i) * 4;
          return Math.min(d[k], d[k + 1], d[k + 2]) < 222;
        };
      let hr = 0,
        vr = 0,
        ink = 0;
      for (let j = y0; j < y1; j++) {
        let n = 0;
        for (let i = x0; i < x1; i++)
          if (on(i, j)) {
            ink++;
            hr = Math.max(hr, ++n);
          } else n = 0;
      }
      for (let i = x0; i < x1; i++) {
        let n = 0;
        for (let j = y0; j < y1; j++)
          if (on(i, j)) vr = Math.max(vr, ++n);
          else n = 0;
      }
      hr = (hr / W) * 100;
      vr = (vr / H) * 100;
      r.drawn = r[3] >= 3.5 && (hr >= 12 || (vr >= 6 && hr >= 8) || (ink / ((x1 - x0) * (y1 - y0)) > 0.3 && r[2] >= 12 && r[3] >= 5));
    }
    return out;
  }
  const bot = (r) => r[1] + r[3],
    right = (r) => r[0] + r[2];
  const join = (rs) => {
    const x = Math.min(...rs.map((r) => r[0])),
      y = Math.min(...rs.map((r) => r[1]));
    return [x, y, Math.max(...rs.map(right)) - x, Math.max(...rs.map(bot)) - y];
  };
  const over = (a, b) =>
    Math.max(0, Math.min(right(a), right(b)) - Math.max(a[0], b[0])) * Math.max(0, Math.min(bot(a), bot(b)) - Math.max(a[1], b[1]));
  function find(src, L, ar) {
    if (!L.length) return [];
    const all = shapes(src, L, ar);
    const tally = {},
      hs = {};
    for (const l of L)
      if (l[2] > 35) {
        const k = Math.round(l[0]);
        tally[k] = (tally[k] || 0) + 1;
        const h = l[3].toFixed(1);
        hs[h] = (hs[h] || 0) + l[4].length;
      }
    const top = (o) => Object.keys(o).sort((a, b) => o[b] - o[a])[0],
      left = +(top(tally) ?? -9),
      bh = +(top(hs) ?? 1.5);
    const chars = (r) => L.reduce((n, l) => n + (over(l, r) > 0.6 * l[2] * l[3] ? l[4].length : 0), 0);
    let art = all.filter((r) => r[2] >= 7 && r[3] >= 2.5 && r[2] * r[3] < 7000);
    const rules = all.filter((r) => r[2] > 18 && r[3] < 1);
    const prose = (l) => l[2] > 50 && (l[4].match(/\b[a-z]{2,}\b/g) || []).length >= 6;
    art = art.filter((r) => {
      const p = L.filter((l) => prose(l) && over(l, r) > 0.6 * l[2] * l[3]);
      return p.length < 2;
    });
    const inArt = (l) => art.some((r) => over(l, r) > 0.5 * l[2] * l[3]);
    const Ls = [...L].sort((a, b) => a[1] - b[1]),
      body = (l) => !inArt(l) && (prose(l) || (Math.abs(l[0] - left) < 1.2 && l[3] > bh * 0.85 && /[a-z]{2}/.test(l[4]) && l[2] > 8));
    const caps = [];
    Ls.forEach((l, i) => {
      const m = l[4].match(CAP);
      if (!m || inArt(l)) return;
      const up = Ls.slice(0, i)
          .reverse()
          .find((k) => bot(k) <= l[1] + 0.4 && right(k) > l[0] && k[0] < right(l)),
        gap = up ? l[1] - bot(up) : 9;
      if (up && body(up) && gap < bh * 0.9 && !art.some((r) => bot(r) <= l[1] + 1 && l[1] - bot(r) < 4)) return;
      if (/^\s*(\([a-z]\))?\s*[a-z]{2}/.test(l[4].slice(m[0].length))) return;
      const block = [l];
      for (const k of Ls.slice(i + 1)) {
        const e = block.at(-1);
        if (k[1] < e[1] + 0.3) {
          if (Math.abs(k[1] - e[1]) < bh * 0.5) block.push(k);
          continue;
        }
        const mid = Math.abs(k[0] + k[2] / 2 - e[0] - e[2] / 2) < 2.5 && k[0] > left + 2 && !/[.)]$/.test(e[4]);
        if (
          k[1] - bot(e) > bh * (mid ? 1.3 : 0.62) ||
          Math.abs(k[3] - l[3]) > 0.25 ||
          block.length > 8 ||
          CAP.test(k[4]) ||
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
    for (const c of caps) {
      const walls = [...Ls.filter((l) => body(l) && !inCap(l)), ...caps.filter((k) => k !== c).map((k) => k.r)];
      const grab = (a, b) => {
        const rs = [
            ...art.filter((r) => r[1] >= a - 1.5 && bot(r) <= b + 1.5),
            ...rules.filter((r) => r[1] >= a - 0.5 && bot(r) <= b + 0.5),
          ],
          ls = Ls.filter((l) => l[1] >= a - 0.2 && bot(l) <= b + 0.6 && !inCap(l) && l[1] > 5 && l[1] < 95);
        return [...rs, ...ls];
      };
      const above = () => grab(Math.max(4.5, ...walls.filter((w) => bot(w) <= c.r[1] + 0.5).map(bot)), c.r[1]),
        below = () => grab(bot(c.r), Math.min(95, ...walls.filter((w) => w[1] >= bot(c.r) - 0.5).map((w) => w[1])));
      let got = c.table ? below() : above();
      if (!got.length || (!got.some((r) => r.length === 4) && got.length < 2)) {
        const o = c.table ? above() : below();
        if (o.length > got.length || o.some((r) => r.length === 4)) got = o;
      }
      if (!got.length) continue;
      got.forEach((r) => used.add(r));
      out.push({ rect: join([...got, c.r]), name: c.name, caption: c.block.map((l) => l[4]).join(' '), table: c.table });
    }
    const rs = rules.filter((r) => !used.has(r) && !out.some((o) => over(o.rect, r) > 0) && r[1] > 5).sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < rs.length;) {
      let j = i,
        b = rs[i];
      while (
        rs[j + 1] &&
        rs[j + 1][1] - bot(b) < 14 &&
        Math.min(right(b), right(rs[j + 1])) - Math.max(b[0], rs[j + 1][0]) > 0.7 * Math.min(b[2], rs[j + 1][2])
      )
        b = join([b, rs[++j]]);
      if (j > i) {
        const n = L.filter((l) => over(l, b) > 0.5 * l[2] * l[3]);
        if (n.length >= 2 && !n.some(prose)) out.push({ rect: b, name: 'Table', caption: '', table: true });
      }
      i = j + 1;
    }
    for (const r of art) {
      if (
        !r.drawn ||
        L.some((l) => prose(l) && over(l, r) > 0.6 * l[2] * l[3]) ||
        used.has(r) ||
        out.some((o) => over(o.rect, r) > 0.4 * r[2] * r[3])
      )
        continue;
      let b = r;
      for (let k = 0; k < 2; k++) {
        const near = [b[0] - 3, b[1] - 1.6, b[2] + 6, b[3] + 3.2];
        b = join([b, ...Ls.filter((l) => !body(l) && !inCap(l) && over(l, near) > 0.3 * l[2] * l[3])]);
      }
      if (b[2] >= 9 && b[3] >= 3.5) out.push({ rect: b, name: 'Figure', caption: '' });
    }
    const keep = [];
    for (const o of out.sort((a, b) => b.rect[2] * b.rect[3] - a.rect[2] * a.rect[3])) {
      const same = keep.find((k) => over(k.rect, o.rect) > 0.5 * o.rect[2] * o.rect[3]);
      if (same) {
        if (same.name.length < 7 && o.name.length > 6) {
          same.name = o.name;
          same.caption = o.caption;
        }
        continue;
      }
      keep.push(o);
    }
    return keep
      .filter((o) => o.rect[2] * o.rect[3] < 8200 && chars(o.rect) < 3500)
      .map((o) => {
        const x = Math.max(0, o.rect[0] - 1.2),
          y = Math.max(0, o.rect[1] - 0.8);
        return {
          ...o,
          rect: [x, y, Math.min(100, right(o.rect) + 1.2) - x, Math.min(100, bot(o.rect) + 0.8) - y].map((v) => +v.toFixed(2)),
        };
      })
      .sort((a, b) => a.rect[1] - b.rect[1]);
  }
  return { find };
})();
