/* Builds a contents list for a PDF that has none.
   1. Read the book's own printed contents pages and find where each title starts.
   2. Otherwise collect chapter and section headings from the pages.
   3. Otherwise list the book by page ranges.
   A line is [x%, y%, width%, height%, text, font]. An entry is [depth, title, PDF page]. */
const Outline = (() => {
  const norm = (s) =>
    s
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '');
  const FRONT =
    /^(preface|foreword|introduction|prologue|epilogue|acknowledge?ments?|dedication|about the authors?|notation|list of (symbols|figures|tables|notation)|appendix|appendices|bibliography|references|index|glossary|copyright.*|title page|cover|epigraph|further reading|picture credits|afterword|solutions?( to .*)?|answers?( to .*)?)$/i;
  const NUM = /^(\d{1,3}(?:\.\d{1,3})*|[A-Z](?:\.\d{1,3})+)[.:]?\s+(?=\S)/;
  const PART = /^(part\s+([ivxlc]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b|[IVXLC]+[.:]\s)/i;
  const CHAP = /^(chapter|lecture|unit|module)\s+(\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b[.:]?\s*/i;
  const rom = (s) => {
    const v = { i: 1, v: 5, x: 10, l: 50, c: 100 };
    let n = 0;
    s = s.toLowerCase();
    for (let i = 0; i < s.length; i++) n += v[s[i]] < (v[s[i + 1]] || 0) ? -v[s[i]] : v[s[i]];
    return n;
  };
  /* pieces on one baseline become one row */
  function rows(L) {
    const R = [];
    for (const l of [...L].sort((a, b) => a[1] + a[3] - b[1] - b[3])) {
      const r = R.at(-1);
      if (r && Math.abs(l[1] + l[3] - r.b) < 0.55 * Math.min(l[3], r.h)) r.c.push(l);
      else R.push({ b: l[1] + l[3], h: l[3], c: [l] });
    }
    return R.map((r) => {
      r.c.sort((a, b) => a[0] - b[0]);
      return {
        x: r.c[0][0],
        y: r.c[0][1],
        h: Math.max(...r.c.map((l) => l[3])),
        c: r.c.map((l) => l[4].trim()).filter(Boolean),
        f: r.c[0][5],
        l: r.c,
      };
    }).filter((r) => r.c.length);
  }
  const isHead = (s) => /^((table of|brief|detailed|full)\s+)?contents( in (brief|detail))?$/i.test(s.trim());

  /* a small raised number inside another piece of the line, such as the 2 in R², is not a page number */
  const raised = (l, L) => /^[\d\s]+$/.test(l[4]) && L.some((o) => o !== l && o[0] < l[0] - 1 && o[0] + o[2] > l[0] + 1);
  /* Some PDFs keep a title and its page number in one piece, "2.3 Differentiation 105". The numbers at the ends of the lines
     are page numbers if most lines have one and they count upwards */
  function tails(E) {
    const at = [];
    E.forEach((e, i) => {
      const m = e.no ? [0, e.s, e.no] : e.s.match(/^(.*\p{L}.*?)\s+(\d{1,4}|[ivxlc]{1,7})$/u);
      if (!m || /\b(chapter|part|section|appendix)$/i.test(m[1])) return;
      const n = /^\d/.test(m[2]) ? +m[2] : rom(m[2]) - 1000;
      let from = null;
      for (const a of at) if (a.n <= n && a.v > (from?.v || 0)) from = a;
      at.push({ i, n, s: m[1], no: m[2], v: (from?.v || 0) + 1, from });
    });
    let b = at.reduce((a, z) => (!a || z.v > a.v ? z : a), null);
    if (!b || b.v < 3 || b.v < E.length * 0.6) return 0;
    let found = 0;
    for (; b; b = b.from) {
      const e = E[b.i];
      if (!e.no) found++;
      e.s = b.s.replace(/(\s?[.·…•_])+\s*$/, '');
      e.no = b.no;
    }
    return found;
  }

  function printed(P, count) {
    const lim = Math.min(count, Math.max(40, Math.round(count * 0.08)));
    let first = 0;
    for (let p = 1; p <= lim && !first; p++)
      if ((P[p] || []).some((l) => isHead(l[4]) && l[1] < 45) && (P[p].length > 5 || (P[p + 1] || []).length > 5)) first = p;
    if (!first) return null;
    const out = [];
    let last = first,
      numbered = 0,
      plain = 0;
    for (let p = first; p <= Math.min(count, first + 24); p++) {
      const E = [];
      let withNo = 0;
      for (const r of rows(P[p] || [])) {
        const flat = r.l.filter((l) => l[4].trim() && !raised(l, r.l));
        let c = flat.map((l) => l[4].trim());
        if (c.some(isHead) || (r.y < 14 && /^([ivxlc\d]+\s+)?contents(\s+[ivxlc\d]+)?$/i.test(c.join(' ')))) continue;
        let no = '';
        let s = c.join(' ').replace(/\s+/g, ' ');
        if (/\s(page|p\.)\s+(\d{1,4}|[ivxlc]+)$/i.test(s)) {
          const k = s.match(/^(.*)\s(?:page|p\.)\s+(\S+)$/i);
          c = [k[1], k[2]];
          s = c.join(' ');
        }
        if (/^(\d{1,4}|[ivxlc]+)$/i.test(s)) continue;
        const m = s.match(/^(.*?)(?:\s*(?:[.·…•_]\s?){3,}\s*|\s+)(\d{1,4}|[ivxlc]{1,7})$/i);
        if (m && m[1] && ((c.length > 1 && /^(\d{1,4}|[ivxlc]+)$/i.test(c.at(-1))) || /(?:[.·…•_]\s?){3,}\s*\S+$/.test(s))) {
          s = m[1];
          no = m[2];
          withNo++;
        }
        s = s
          .replace(/[\s.·…•_]{4,}$/, '')
          .replace(/(\s[.·])+\s*$/, '')
          .trim();
        if (!/\p{L}/u.test(s) && !/^\d+$/.test(s)) continue;
        E.push({ x: r.x, h: r.h, f: r.f, s, no, p, cut: flat.length < r.l.length });
      }
      withNo += tails(E);
      if (p > first) {
        const cont = (P[p] || []).some((l) => l[1] < 14 && /contents/i.test(l[4]) && l[4].length < 40),
          short = E.length && E.filter((e) => e.s.length < 95).length / E.length > 0.92;
        if (
          numbered > plain
            ? !((withNo >= 3 && withNo >= E.length * 0.4) || cont)
            : !(cont || (E.length > 7 && short && E.filter((e) => NUM.test(e.s)).length >= E.length * 0.5))
        )
          break;
      }
      numbered += withNo;
      plain += E.length - withNo;
      out.push(...E);
      last = p;
    }
    if (out.length < 3) return null;
    const useNo = numbered >= out.length * 0.4,
      E = [];
    let hold = null;
    const starts = (s) => NUM.test(s) || PART.test(s) || CHAP.test(s) || FRONT.test(s);
    for (const e of out) {
      if (hold) {
        const joins = !starts(e.s) && hold.p === e.p && e.x >= hold.x - 0.6;
        if (joins && (useNo ? !PART.test(hold.s) || e.x > hold.x + 1 : e.x > hold.x + 1.2 && NUM.test(hold.s) && hold.f === e.f)) {
          hold.s += ' ' + e.s;
          hold.no = e.no;
          if (e.no || !useNo) {
            E.push(hold);
            hold = null;
          }
          continue;
        }
        E.push(hold);
        hold = null;
      }
      if (useNo && !e.no) hold = { ...e };
      else E.push({ ...e });
    }
    if (hold) E.push(hold);
    return { E: E.filter((e) => e.s.length > 1 && e.s.length < 220), first, last, useNo };
  }

  /* scanned books often have a letter or two read wrongly, such as IR for the double-struck R */
  const alike = (a, b) => {
    let i = 0,
      k = 0;
    while (i < a.length && a[i] === b[i]) i++;
    while (k < Math.min(a.length, b.length) - i && a.at(-1 - k) === b.at(-1 - k)) k++;
    return Math.max(a.length, b.length) - i - k <= 6 && i + k >= 8;
  };

  /* where in the book could this title start? */
  function finder(P, count, from, skip) {
    const at = new Map();
    const add = (k, p, h) => {
      if (k.length < 3) return;
      let a = at.get(k);
      if (!a) at.set(k, (a = new Map()));
      a.set(p, Math.max(a.get(p) || 0, h));
    };
    /* a title at the top of a page in small print, or on many pages, is not where the chapter starts */
    const { body, rep } = layout(P, count),
      running = (l) =>
        (l[1] < 9 || l[1] > 91) && (l[3] < body * 0.95 || (l[3] < body * 1.3 && (rep.get(norm(l[4]).replace(/\d+/g, '')) || 0) > 2));
    for (let p = 1; p <= count; p++) {
      if (p >= from && p <= skip) continue;
      const L = (P[p] || []).filter((l) => l[4].trim() && !running(l)).slice(0, 400);
      for (let i = 0; i < L.length; i++) {
        let s = '';
        for (let k = i; k < Math.min(L.length, i + 4); k++) {
          s += norm(L[k][4]);
          if (s.length > 160) break;
          add(s, p, L[i][3] * (L[i][1] < 4 ? 0.3 : 1) * (k > i && Math.abs(L[k][3] - L[k - 1][3]) > L[k][3] * 0.6 ? 0.7 : 1));
        }
      }
    }
    return (s) => {
      const full = norm(s),
        bare = norm(s.replace(NUM, '').replace(CHAP, '').replace(PART, '')),
        r = new Map();
      for (const [k, w] of [
        [full, 1.25],
        [bare, 1],
      ])
        for (const [p, h] of at.get(k) || []) r.set(p, Math.max(r.get(p) || 0, h * w));
      return r;
    };
  }

  /* "Review Exercises for Chapter 1" ends a chapter, so it belongs beside the sections and not under the last one, unless
     the book lists other parts of sections without numbers too */
  const CLOSE = /^(chapter\s+(\d+\s+)?)?(review|summary|(supplementary|additional|miscellaneous)\s+(exercises|problems))\b/i;
  function depths(E) {
    const parts = E.some((e) => PART.test(e.s) && !/^[ivxlc]\.\s*$/i.test(e.s)),
      base = parts ? 1 : 0,
      seen = [],
      left = E.find((e) => NUM.test(e.s))?.x,
      parted = E.some((e) => ![NUM, PART, CHAP, FRONT, CLOSE].some((k) => k.test(e.s)) && e.x > left + 0.7);
    let prev = null;
    for (const [i, e] of E.entries()) {
      const n = e.s.match(NUM),
        next = E[i + 1]?.s,
        ends = !next || PART.test(next) || CHAP.test(next) || FRONT.test(next) || /^\d+[.:]?\s/.test(next);
      let d;
      if (PART.test(e.s)) d = 0;
      else if (CHAP.test(e.s)) d = base;
      else if (n) d = base + n[1].split('.').length - 1;
      else if (ends && !parted && CLOSE.test(e.s) && seen.findLast((q) => q.n)?.d > base) d = base + 1;
      else {
        const same = seen.findLast((q) => Math.abs(q.x - e.x) < 0.7 && q.p === e.p) || seen.findLast((q) => Math.abs(q.x - e.x) < 0.7);
        const chap = seen.findLast((q) => q.n);
        d =
          same && !same.n
            ? same.d
            : FRONT.test(e.s) && (!chap || e.x <= chap.x0 + 0.7)
              ? 0
              : same
                ? same.d
                : prev && e.x > prev.x + 0.7
                  ? Math.min(prev.d + 1, 4)
                  : 0;
      }
      e.d = d;
      const q = { x: e.x, p: e.p, d, n: !!n, x0: e.x };
      if (n) {
        const c = seen.find((z) => z.n);
        q.x0 = c ? Math.min(c.x0, e.x) : e.x;
      }
      seen.push(q);
      prev = q;
    }
    let last = -1;
    for (const e of E) {
      e.d = Math.min(e.d, last + 1);
      last = e.d;
    }
    return E;
  }

  function place(C, P, count, label) {
    const { E, useNo } = C,
      find = finder(P, count, C.first, C.last),
      cand = E.map((e) => find(e.s));
    const isRom = (s) => /^[ivxlc]+$/i.test(s);
    if (useNo) {
      const vote = { a: new Map(), r: new Map() };
      E.forEach((e, i) => {
        if (!e.no) return;
        const k = isRom(e.no) ? 'r' : 'a',
          n = k === 'r' ? rom(e.no) : +e.no;
        for (const p of cand[i].keys()) vote[k].set(p - n, (vote[k].get(p - n) || 0) + 1);
      });
      const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0],
        oa = top(vote.a),
        or = top(vote.r),
        byLabel = new Map();
      for (let p = 1; p <= count; p++) {
        const l = String(label(p)).toLowerCase();
        if (!byLabel.has(l)) byLabel.set(l, p);
      }
      const off = oa && oa[1] >= 2 ? oa[0] : null;
      E.forEach((e, i) => {
        if (!e.no) return;
        let g;
        if (isRom(e.no)) g = or && (or[1] > 1 || (or[0] >= 0 && or[0] < 6)) ? rom(e.no) + or[0] : byLabel.get(e.no.toLowerCase());
        else g = off !== null ? +e.no + off : byLabel.get(e.no);
        if (!g) return;
        const near = [g, g + 1, g - 1].find((p) => cand[i].has(p));
        e.page = near || g;
      });
      for (let i = E.length - 1; i >= 0; i--) if (!E[i].page && !E[i].no && E[i + 1]?.page) E[i].page = E[i + 1].page;
    } else {
      /* no page numbers printed: pick the longest run of matches that goes forward through the book */
      const best = [];
      E.forEach((e, i) => {
        const c = [...cand[i]]
          .filter(([p]) => p > C.last || FRONT.test(e.s))
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10);
        for (const [p, h] of c) {
          let v = 1 + Math.min(h, 6) * 0.12,
            from = null;
          for (const b of best)
            if (b.i < i && b.p <= p && b.v + 1 + Math.min(h, 6) * 0.12 > v) {
              v = b.v + 1 + Math.min(h, 6) * 0.12;
              from = b;
            }
          best.push({ i, p, v, from });
        }
      });
      let b = best.sort((x, y) => y.v - x.v)[0];
      while (b) {
        E[b.i].page = b.p;
        b = b.from;
      }
      for (let i = E.length - 1; i >= 0; i--) if (!E[i].page && PART.test(E[i].s) && E[i + 1]?.page) E[i].page = E[i + 1].page;
    }
    /* a title that lost a raised number is copied from the heading in the book, if the heading is the same otherwise */
    const plain = (s) => norm(s).replace(/\d+/g, '');
    for (const e of E)
      if (e.cut && e.page) {
        const no = e.s.match(NUM)?.[1],
          l = no && (P[e.page] || []).find((l) => l[4].match(NUM)?.[1] === no && alike(plain(l[4]), plain(e.s)));
        if (l) e.s = l[4];
      }
    return E.filter((e) => e.page >= 1 && e.page <= count);
  }

  /* the size of most of the text, and what repeats at the top or bottom of the pages */
  function layout(P, count) {
    const wt = new Map(),
      rep = new Map();
    for (let p = 1; p <= count; p++)
      for (const l of P[p] || []) {
        const k = l[3].toFixed(1);
        wt.set(k, (wt.get(k) || 0) + l[4].length);
        const t = norm(l[4]).replace(/\d+/g, '');
        if (t.length > 2 && (l[1] < 9 || l[1] > 91)) rep.set(t, (rep.get(t) || 0) + 1);
      }
    return { body: +([...wt].sort((a, b) => b[1] - a[1])[0] || [1.5])[0], rep };
  }

  function headings(P, count) {
    const { body, rep } = layout(P, count),
      fw = new Map();
    for (let p = 1; p <= count; p++)
      for (const l of P[p] || []) if (Math.abs(l[3] - body) < 0.12) fw.set(l[5], (fw.get(l[5]) || 0) + l[4].length);
    const ft = [...fw].sort((a, b) => b[1] - a[1])[0],
      text = ft?.[0],
      steady = ft && ft[1] > 0.4 * [...fw.values()].reduce((a, b) => a + b, 0),
      H = [];
    for (let p = 1; p <= count; p++) {
      const R = rows(P[p] || []).filter(
        (r) => !((r.y < 9 || r.y > 91) && r.h < body * 1.3 && (rep.get(norm(r.c.join(' ')).replace(/\d+/g, '')) || 0) > 2),
      );
      for (let i = 0; i < R.length; i++) {
        const r = R[i];
        let s = r.c.join(' ').replace(/\s+/g, ' ').trim();
        if (s.length > 110 || (!/\p{L}{2}/u.test(s) && !/^\d{1,2}$/.test(s))) continue;
        const big = r.h / body,
          odd = steady ? r.f !== text : s.length < 56 && NUM.test(s);
        const wrap = () => {
          let k = i + 1;
          while (
            R[k] &&
            k < i + 3 &&
            Math.abs(R[k].h - R[i].h) < 0.1 * r.h &&
            R[k].f === R[i].f &&
            big > 1.12 &&
            R[k].y - R[k - 1].y < r.h * 2 &&
            s.length < 90 &&
            !NUM.test(R[k].c.join(' '))
          ) {
            s += ' ' + R[k].c.join(' ');
            k++;
          }
          i = k - 1;
        };
        if (CHAP.test(s) && (big > 1.12 || odd) && s.length < 90 && r.y < 42 && i < 4) {
          const rest = s.replace(CHAP, '');
          if (/^\p{Ll}/u.test(rest)) continue;
          const t = R[i + 1];
          if (!rest && t && t.h >= body * 1.12) {
            let x = t.c.join(' '),
              k = i + 2;
            while (R[k] && Math.abs(R[k].h - t.h) < 0.1 * t.h && R[k].f === t.f && x.length < 90) {
              x += ' ' + R[k].c.join(' ');
              k++;
            }
            s = s.trim() + ' ' + x;
            i = k - 1;
          }
          H.push({ s, page: p, k: 'c', big });
          continue;
        }
        if (/^\d{1,2}$/.test(s)) {
          const t = R[i + 1];
          if (big > 1.5 && t && t.h > body * 1.4 && r.y < 45) {
            s += ' ' + t.c.join(' ');
            i++;
            H.push({ s, page: p, k: 'c', big });
          }
          continue;
        }
        const n = s.match(NUM);
        if (
          n &&
          (big > 1.12 || odd) &&
          /^\p{Lu}|^[^\p{L}]*\p{Lu}/u.test(s.slice(n[0].length)) &&
          !/[=<>≤≥]/.test(s) &&
          !/[,;:]$|[a-z]\.$|[a-z]{2}[.;?!]\s/.test(s) &&
          !/^[A-Z]\.(0|\d+\.)/.test(n[1])
        ) {
          wrap();
          if (s.length < 110)
            H.push({
              s,
              page: p,
              k: 'n',
              num: n[1],
              lv: n[1].split('.').length,
              big,
              top: r.y < 30 && i < 3,
              g: steady ? r.f + '|' + r.h.toFixed(1) : '|' + (big > 1.12 ? r.h.toFixed(1) : 'body'),
            });
          continue;
        }
        if (FRONT.test(s) && big > 1.2) {
          H.push({ s, page: p, k: 'f', big });
          continue;
        }
        if (big > 1.45 && r.y < 60 && r.c[0].length > 1 && /^\p{Lu}/u.test(s) && s.length > 3) {
          wrap();
          H.push({ s, page: p, k: 'b', big });
        }
      }
    }
    /* numbered headings must count upwards; that drops list items, captions and references */
    const cmp = (a, b) => {
      const x = a.split('.').map((v) => (/\d/.test(v) ? +v : 900 + v.charCodeAt(0))),
        y = b.split('.').map((v) => (/\d/.test(v) ? +v : 900 + v.charCodeAt(0)));
      for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const d = (x[i] ?? -1) - (y[i] ?? -1);
        if (d) return d;
      }
      return 0;
    };
    /* real section headings share one look; keep the largest look that covers most chapters */
    const look = new Set();
    for (const lv of [2, 3, 4]) {
      const G = new Map();
      H.filter((h) => h.k === 'n' && h.lv === lv).forEach((h) => {
        const g = G.get(h.g) || G.set(h.g, { c: new Set(), big: h.big }).get(h.g);
        g.c.add(
          h.num
            .split('.')
            .slice(0, lv - 1)
            .join(),
        );
      });
      const most = Math.max(0, ...[...G.values()].map((g) => g.c.size));
      const top = [...G].filter(([, g]) => g.c.size >= most * 0.5).sort((a, b) => b[1].big - a[1].big)[0];
      if (top)
        for (const [k, g] of G) if (Math.abs(g.big - top[1].big) < 0.06 && k.split('|')[0] === top[0].split('|')[0]) look.add(lv + k);
    }
    const N = H.filter((h) => h.k === 'n' && h.lv > 1 && look.has(h.lv + h.g)).filter(
      (h, i, a) => !a.slice(i + 1, i + 60).some((z) => z.num === h.num && norm(z.s) === norm(h.s)),
    );
    let run = [];
    const B = [];
    N.forEach((h) => {
      let v = 1,
        from = null;
      for (const b of B.slice(-400))
        if (b.v + 1 > v && cmp(b.h.num, h.num) < 0) {
          v = b.v + 1;
          from = b;
        }
      B.push({ h, v, from });
    });
    let b = B.reduce((a, z) => (!a || z.v > a.v ? z : a), null);
    while (b) {
      run.push(b.h);
      b = b.from;
    }
    const good = new Set(run),
      nums = run.length >= 5,
      chaps = H.filter((h) => h.k === 'c').length >= 2;
    let o = 0;
    const ones = H.filter(
      (h) =>
        h.k === 'n' && h.lv === 1 && (h.big > 1.3 || (h.top && h.big > 1.08)) && +h.num <= o + 2 && +h.num >= o && ((o = +h.num), true),
    );
    const out = H.filter(
      (h) => h.k === 'c' || h.k === 'f' || (good.has(h) && nums) || (ones.includes(h) && !chaps) || (h.k === 'b' && !nums && !chaps),
    );
    const E = [],
      used = new Set();
    for (const h of out) {
      const key = norm(h.s);
      if (used.has(key)) continue;
      used.add(key);
      E.push({ s: h.s, page: h.page, d: h.k === 'n' ? Math.max(0, h.lv - 1) : 0 });
    }
    if (nums && !chaps && !ones.length)
      E.forEach((e) => {
        const n = e.s.match(NUM);
        if (n) e.d = Math.max(0, n[1].split('.').length - 2);
      });
    let last = -1;
    for (const e of E) {
      e.d = Math.min(e.d, last + 1);
      last = e.d;
    }
    return E.length >= 3 && E.length < count * 3 ? E : null;
  }

  /* Scanning software can write a contents list of its own, with every line it took for a heading: equations, exercises, and
     the lines of the printed contents pages. Such a list is worse than one built from the book */
  function usable(toc, count) {
    if (toc.length < 3) return false;
    const math = toc.filter(([, t]) => !/\p{L}{3}/u.test(t.replace(NUM, '')) && /[=<>|+^•()[\]]/.test(t)).length;
    if (toc.length >= 40 && math > toc.length * 0.1) return false;
    const list = toc.find(([, t]) => isHead(t));
    /* links to chapters lead to the chapters, not to the page that lists them */
    return !(list && count >= 60 && toc.filter(([, t, p]) => p === list[2] && /\s\d{1,4}$/.test(t)).length >= 2);
  }

  function build({ pages: P, count, label = String, skip = {} }) {
    if (!skip.printed) {
      const C = printed(P, count);
      if (C) {
        const E = depths(place(C, P, count, label));
        if (E.length >= 3 && E.length >= C.E.length * 0.5) {
          E.sort((a, b) => a.page - b.page);
          return { how: 'printed', toc: E.map((e) => [e.d, e.s, e.page]) };
        }
      }
    }
    if (!skip.headings) {
      const E = headings(P, count);
      if (E) return { how: 'headings', toc: E.map((e) => [e.d, e.s, e.page]) };
    }
    const step = count < 60 ? 10 : count < 300 ? 20 : 25,
      toc = [];
    for (let p = 1; p <= count; p += step) toc.push([0, `Pages ${label(p)} to ${label(Math.min(count, p + step - 1))}`, p]);
    return { how: 'pages', toc };
  }
  /* raise the version when the lists it builds get better, so that books are read again */
  return { build, usable, version: 2 };
})();
