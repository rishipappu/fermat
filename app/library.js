/* Library page: lists the PDFs, reads their details and covers, and opens them for the reader.
   Files are read through the main process, and nothing here leaves the computer. */
const Lib = (() => {
  const $ = (i) => document.getElementById(i),
    SHELF = 'shelf',
    KEY = 'edits',
    COVER = 320;
  let esc,
    onOpen,
    api,
    showing = null,
    items = [],
    folders = [],
    editing = null /* the book whose details are being changed, as 'folder id|book id' */,
    naming = null /* the folder being renamed */,
    only = null /* the one folder that is shown, or null for all of them */,
    closed = new Set(store.get('closed') || []) /* folders whose textbooks are folded away */,
    popup = { mode: 'add', items: [] } /* what the pop-up is open for: 'add' or 'move' */,
    root = '',
    trouble = '' /* why the library cannot be listed */,
    back = null /* takes back the last move */,
    run = 0;
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.mjs';
  let edits = store.get(KEY) || {};
  let isListed;
  const listed = new Promise((r) => (isListed = r));

  /* read a file in slices, so a large PDF is not loaded whole */
  class Slices extends pdfjsLib.PDFDataRangeTransport {
    constructor(f) {
      super(f.size, null);
      this.f = f;
    }
    requestDataRange(a, b) {
      Fermat.read(this.f.path, a, b)
        .then((x) => {
          if (!this.gone) this.onDataRange(a, x);
        })
        .catch(() => {
          if (!this.gone) {
            this.gone = true;
            this.lost?.();
          }
        });
    }
    abort() {
      this.gone = true;
    }
  }
  /* two PDF engines that stay running: one for the open book, one for the list */
  const eng = {},
    engine = (k) => (eng[k] && !eng[k].destroyed ? eng[k] : (eng[k] = new pdfjsLib.PDFWorker({ name: 'fermat-' + k })));
  /* what was already read from a book, so it opens straight away next time */
  const VER = 'v1|';
  let dbp;
  const db = () =>
    (dbp ??= new Promise((ok, no) => {
      const q = indexedDB.open('fermat', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('books');
      q.onsuccess = () => ok(q.result);
      q.onerror = no;
      q.onblocked = no;
    }));
  const wrap = (q) =>
    new Promise((ok, no) => {
      q.onsuccess = () => ok(q.result);
      q.onerror = no;
    });
  const stored = async (id) => {
    try {
      return await Promise.race([
        db().then((d) =>
          wrap(
            d
              .transaction('books')
              .objectStore('books')
              .get(VER + id),
          ),
        ),
        new Promise((r) => setTimeout(r, 500)),
      ]);
    } catch {
      return null;
    }
  };
  async function stash(id, v) {
    try {
      const o = (await db()).transaction('books', 'readwrite').objectStore('books');
      o.put({ ...v, at: Date.now() }, VER + id);
      const ks = await wrap(o.getAllKeys());
      if (ks.length > 50) {
        const all = await Promise.all(ks.map(async (k) => [k, (await wrap(o.get(k)))?.at || 0]));
        all
          .sort((a, b) => a[1] - b[1])
          .slice(0, ks.length - 50)
          .forEach(([k]) => o.delete(k));
      }
    } catch {}
  }
  const rest = () => new Promise((r) => (window.requestIdleCallback || ((f) => setTimeout(f, 25)))(r, { timeout: 400 }));
  /* a book you are about to open, or have just closed, is kept ready */
  const hot = new Map();
  const ready = (it) => {
    const h = hot.get(it.id);
    hot.delete(it.id);
    return h || load(it.file, 'read');
  };
  const park = (id, t) => {
    if (hot.has(id))
      hot.get(id) !== t &&
        hot
          .get(id)
          .destroy()
          .catch(() => {});
    hot.delete(id);
    hot.set(id, t);
    while (hot.size > 2) {
      const [k, o] = hot.entries().next().value;
      hot.delete(k);
      o.destroy().catch(() => {});
    }
  };
  function warm(it) {
    if (!it || !it.file || it.bad || hot.has(it.id) || !$('lib') || $('lib').hidden) return;
    const t = load(it.file, 'read');
    t.promise.catch(() => {});
    park(it.id, t);
  }
  const load = (f, k = 'list') => {
    const range = new Slices(f),
      V = new URL('vendor/pdfjs/', location).href,
      t = pdfjsLib.getDocument({
        worker: engine(k),
        range,
        enableHWA: Gpu.on,
        length: f.size,
        disableAutoFetch: true,
        disableStream: true,
        rangeChunkSize: 262144,
        cMapUrl: V + 'cmaps/',
        standardFontDataUrl: V + 'standard_fonts/',
        wasmUrl: V + 'wasm/',
        iccUrl: V + 'iccs/',
        /* the names of a book's fonts tell letters in equations from letters in words */
        fontExtraProperties: k === 'read',
      });
    range.lost = () => t.destroy().catch(() => {});
    return t;
  };

  const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
  const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const edition = (s) => {
    let best = 0;
    for (const m of s.matchAll(/\b(?:(\d{1,2})\s*(?:st|nd|rd|th)|([a-z]+))[\s-]+(?:\w+\s+)?ed(?:ition|n)?\b/gi)) {
      const n = m[1] ? +m[1] : ORD.indexOf(m[2].toLowerCase());
      if (n > best && n < 40) best = n;
    }
    return best ? nth(best) : '';
  };
  const flip = (s) =>
    s
      .split(/\s*;\s*|\s+and\s+|\s*&\s*/)
      .map((a) => a.trim())
      .filter(Boolean)
      .map((a) => {
        const m = a.match(/^([^,]+),\s*([^,]+)$/);
        return m && !/\s\S+\s/.test(m[1]) ? m[2].trim() + ' ' + m[1].trim() : a;
      })
      .join(', ');
  function fromName(f) {
    let s = f
        .replace(/\.pdf$/i, '')
        .replace(/\((?:[^()]*(?:z-?lib|libgen|1lib|annas)[^()]*)\)/gi, '')
        .replace(/_ /g, ': ')
        .replace(/_/g, ' ')
        .trim(),
      author = '',
      year = '';
    const pub = s.match(/^(.+? - .+?)-([^-]*?)\s*\(?(1[89]\d\d|20\d\d)\)?$/);
    if (pub) {
      s = pub[1];
      year = pub[3];
    }
    const m = s.match(/^(.*\S)\s*\(([^()]+)\)$/);
    if (m && !/\d|edition|\bed\b/i.test(m[2])) {
      s = m[1];
      author = m[2];
    } else {
      const d = s.match(/^([^–]{4,70}?)\s+[-–]\s+(.{4,})$/);
      if (d && /^\p{Lu}[\p{L}.'’]+(?:,?\s+\p{Lu}[\p{L}.'’]*){1,3}$/u.test(d[1])) {
        author = d[1];
        s = d[2];
      }
    }
    return { title: s.replace(/\s+/g, ' ').trim(), author: flip(author), year };
  }
  const okTitle = (t) =>
    t && t.length > 3 && /[a-z]{3}/i.test(t) && !/untitled|microsoft word|\.(dvi|tex|indd|docx?|qxd|pdf|ps)\b|^[\d_\W]+$/i.test(t);
  const tidy = (t) =>
    t
      .replace(/\s*[([][^()[\]]*\bed(?:ition|n)?\b\.?[^()[\]]*[)\]]/i, '')
      .replace(/^(.*?),\s*(A|An|The)(?=\s*(?::|$))/, '$2 $1')
      .replace(/\s+/g, ' ')
      .trim();

  async function details(it, step) {
    const task = load(it.file);
    try {
      const d = await task.promise;
      it.count = d.numPages;
      const pg = await d.getPage(1),
        v = pg.getViewport({ scale: 1 }),
        c = document.createElement('canvas'),
        vp = pg.getViewport({ scale: COVER / v.width });
      c.width = COVER;
      c.height = Math.round(vp.height);
      it.ar = v.height / v.width;
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      it.cover = c.toDataURL('image/jpeg', 0.8);
      step?.(it);
      const info = (await d.getMetadata().catch(() => ({}))).info || {},
        n = fromName(it.file.name);
      let front = '';
      front = (
        await Promise.all(
          Array.from({ length: Math.min(8, d.numPages) }, async (_, i) => {
            try {
              const c = await (await d.getPage(i + 1)).getTextContent();
              return c.items.map((i) => i.str + (i.hasEOL ? '\n' : '')).join('') + '\n';
            } catch {
              return '';
            }
          }),
        )
      ).join('');
      const near =
        !/\s/.test(n.title) &&
        n.title.length < 60 &&
        front.match(new RegExp([...n.title].filter((c) => /[\p{L}\d]/u.test(c)).join('\\s*'), 'i'));
      const raw = okTitle(info.Title) ? info.Title : near ? near[0] : n.title;
      it.title = tidy(raw) || it.file.name;
      const cat = (front.match(/^Names?:\s*([\s\S]{3,300}?)\n?\s*Title:/m) || [])[1]
        ?.replace(/\n/g, ' ')
        .split('|')
        .map((a) =>
          a
            .replace(/,\s*(author|editor|1[89]\d\d-?|20\d\d-?).*$/, '')
            .replace(/\.\s*$/, '')
            .trim(),
        )
        .filter(Boolean)
        .map((a) => flip(a.replace(/\b(\p{Lu})$/u, '$1.')))
        .join(', ');
      it.author =
        cat ||
        (info.Author && /[a-z]{2}/i.test(info.Author) && !/^(admin|user|administrator|unknown|owner)$/i.test(info.Author.trim())
          ? flip(info.Author.replace(/[;,\s]+$/, ''))
          : '') ||
        n.author;
      it.edition = edition(raw + ' ' + it.file.name) || edition(front);
      const now = new Date().getFullYear() + 1,
        ys = [
          ...front.matchAll(
            /(?:©|\(c\)|copyright|published(?:\s+in)?)[^\n]{0,40}?\b(1[89]\d\d|20\d\d)(?:\s*[,–-]\s*(1[89]\d\d|20\d\d))*/gi,
          ),
        ]
          .flatMap((m) => m[0].match(/\b(1[89]\d\d|20\d\d)\b/g))
          .map(Number)
          .filter((y) => y <= now);
      const one =
        /^(1st|)$/.test(it.edition) &&
        (front.match(/first published(?:\s+in)?\s+(1[89]\d\d|20\d\d)/i) || front.match(/\bedition,?\s+(?:[a-z]+\s+)?(1[89]\d\d|20\d\d)/i));
      it.year = one ? one[1] : ys.length ? String(Math.max(...ys)) : n.year;
    } catch (e) {
      it.bad = e?.name === 'PasswordException' ? tr('This PDF is locked with a password') : tr('Fermat could not read this PDF');
    } finally {
      it.done = true;
      Object.assign(it, edits[it.id] || {});
      api.named(it);
      task.destroy().catch(() => {});
    }
  }

  /* the thin horizontal lines on a page, which are fraction bars and the tops of roots */
  function ruled(ops, v) {
    const { OPS, Util } = pdfjsLib,
      saved = [],
      out = [];
    let m = v.transform;
    ops.fnArray.forEach((f, i) => {
      const a = ops.argsArray[i];
      if (f === OPS.save) saved.push(m);
      else if (f === OPS.restore) m = saved.pop() || m;
      else if (f === OPS.transform) m = Util.transform(m, a);
      else if (f === OPS.constructPath || f === OPS.paintSolidColorImageMask) {
        const b = f === OPS.constructPath ? a[2] : [0, 0, 1, 1];
        if (!b) return;
        const [x0, x1] = [m[0] * b[0] + m[2] * b[1], m[0] * b[2] + m[2] * b[3]].map((x) => x + m[4]).sort((p, q) => p - q),
          [y0, y1] = [m[1] * b[0] + m[3] * b[1], m[1] * b[2] + m[3] * b[3]].map((y) => y + m[5]);
        if (Math.abs(y1 - y0) < 1.2 && x1 - x0 > 2) out.push({ x: x0, r: x1, y: (y0 + y1) / 2 });
      }
    });
    return out;
  }
  const LIGATURES = { ﬁ: 'fi', ﬂ: 'fl', ﬀ: 'ff', ﬃ: 'ffi', ﬄ: 'ffl' };
  /* the pieces of text on a page, joined into lines. Each line keeps the pieces it was made from */
  function grouped(items, v) {
    const L = [];
    let l = null;
    for (const i of items) {
      if (!i.str) continue;
      const t = pdfjsLib.Util.transform(v.transform, i.transform),
        h = Math.hypot(t[2], t[3]),
        x = t[4],
        y = t[5];
      if (!h || x < -1 || y < 0 || x > v.width || y > v.height || Math.abs(t[1]) > 0.1 * h) continue;
      const piece = { s: i.str, x, r: x + i.width, y, h, f: i.fontName };
      if (l && Math.abs(y - l.y) < 0.6 * Math.max(h, l.h) && x >= l.r - 0.35 * l.h && x - l.r < 2.5 * l.h) {
        if (i.str.trim()) {
          if (x - l.r > 0.16 * l.h && !/\s$/.test(l.s) && !/^\s/.test(i.str)) l.s += ' ';
          l.parts.push({ ...piece, at: l.s.length });
          l.s += i.str;
          l.r = x + i.width;
        } else l.s += l.s.endsWith(' ') ? '' : ' ';
        if (h > l.h) {
          l.h = h;
          l.y = y;
        }
      } else if (i.str.trim()) L.push((l = { x, y, h, r: x + i.width, s: i.str, f: i.fontName, parts: [{ ...piece, at: 0 }] }));
    }
    return L;
  }

  /* the contents list that came with a PDF, if it is any good */
  const known = (toc, count) => (toc && Outline.usable(toc, count) ? toc : []);
  /* a PDF in the shape the reader expects */
  async function openPdf(it) {
    const task = ready(it),
      [d, hit] = await Promise.all([task.promise, stored(it.id)]);
    const size = async (p) => (await d.getPage(p)).getViewport({ scale: 1 });
    let mid,
      labels = hit?.labels;
    if (!hit) [mid, labels] = await Promise.all([size(Math.min(d.numPages, 20)), d.getPageLabels().catch(() => null)]);
    /* the outline can hold hundreds of links, so look them all up together while the first page is drawn */
    const outline = async () => {
      const flat = [],
        walk = (o, depth) => {
          for (const x of o) {
            flat.push([depth, x]);
            if (x.items?.length && depth < 6) walk(x.items, depth + 1);
          }
        };
      walk((await d.getOutline().catch(() => null)) || [], 0);
      const ps = await Promise.all(
        flat.map(async ([, x]) => {
          try {
            const t = typeof x.dest === 'string' ? await d.getDestination(x.dest) : x.dest;
            return t ? (typeof t[0] === 'number' ? t[0] : await d.getPageIndex(t[0])) + 1 : 0;
          } catch {
            return 0;
          }
        }),
      );
      const out = [],
        real = [];
      flat.forEach(([k, x], i) => {
        real.length = k;
        const up = real.filter(Boolean).length,
          ok = ps[i] && x.title.trim();
        real[k] = !!ok;
        if (ok) out.push([up, x.title.replace(/\s+/g, ' ').trim(), ps[i]]);
      });
      return known(out, d.numPages);
    };
    let begin;
    const late = hit
      ? null
      : new Promise((r) => {
          begin = () => {
            begin = () => {};
            outline()
              .catch(() => [])
              .then(r);
          };
        });
    const b = {
      id: it.id,
      title: it.title,
      author: it.author,
      count: d.numPages,
      toc: known(hit?.toc, d.numPages),
      late,
      begin: () => begin?.(),
      pages: {},
      ar: hit?.ar || mid.height / mid.width,
      label: (p) => labels?.[p - 1] || String(p),
    };
    let shut = false;
    const lines = (b.lines = async (p) => {
      if (b.pages[p]) return b.pages[p];
      const g = await d.getPage(p),
        v = g.getViewport({ scale: 1 }),
        L = grouped((await g.getTextContent()).items, v);
      return (b.pages[p] = L.map((l) =>
        [(l.x / v.width) * 100, ((l.y - l.h * 0.78) / v.height) * 100, ((l.r - l.x) / v.width) * 100, (l.h / v.height) * 100]
          .map((n) => +n.toFixed(2))
          .concat(
            l.s.trim().replace(/[ﬀ-ﬄ]/g, (c) => LIGATURES[c]),
            l.f,
          ),
      ));
    });
    /* the letters of a selection on one page, with their places and fonts, and the lines drawn on the page. picked holds
       [line, from, to] for each line of text */
    b.letters = async (p, picked) => {
      const g = await d.getPage(p),
        v = g.getViewport({ scale: 1 }),
        [text, ops] = await Promise.all([g.getTextContent(), g.getOperatorList()]),
        L = grouped(text.items, v),
        name = (f) => {
          try {
            return g.commonObjs.get(f).name || '';
          } catch {
            return '';
          }
        },
        pieces = [];
      for (const [i, from, to] of picked) {
        const l = L[i];
        if (!l) continue;
        /* the reader's text is trimmed, and has two or three letters where the page has one joined letter */
        let at = 0;
        const place = [],
          lead = l.s.length - l.s.trimStart().length;
        [...l.s.trim()].forEach((c) => {
          for (let k = 0; k < c.length; k++) place.push(at);
          at += (LIGATURES[c] || c).length;
        });
        for (const q of l.parts) {
          let s = '',
            a = -1,
            z = 0;
          for (let k = 0; k < q.s.length; k++) {
            const w = place[q.at + k - lead];
            if (w === undefined || w < from || w >= to) continue;
            s += LIGATURES[q.s[k]] || q.s[k];
            if (a < 0) a = k;
            z = k + 1;
          }
          const w = (q.r - q.x) / q.s.length;
          if (s) pieces.push({ s, x: q.x + a * w, r: q.x + z * w, y: q.y, h: q.h, font: name(q.f) });
        }
      }
      return { pieces, rules: ruled(ops, v) };
    };
    b.draw = async (p, c, w, job = {}) => {
      const g = await d.getPage(p),
        v = g.getViewport({ scale: 1 }),
        vp = g.getViewport({ scale: w / v.width });
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      if (job.off) throw { name: 'RenderingCancelledException' };
      const t = g.render({ canvasContext: c.getContext('2d'), viewport: vp });
      job.cancel = () => t.cancel();
      await Promise.all([t.promise, lines(p)]);
      return { ar: v.height / v.width };
    };
    b.blob = async (p) => {
      const c = document.createElement('canvas');
      await b.draw(p, c, 1100);
      return new Promise((r, j) => c.toBlob((x) => (x ? r(x) : j()), 'image/png'));
    };
    /* read the text in small groups while the browser is idle, starting at the open page, and give way to drawing */
    b.index = async (tick, { from = 1, busy = () => false, fast = () => false } = {}) => {
      const old = hit && (await stored('text|' + it.id));
      if (old?.pages) {
        for (const p in old.pages) b.pages[p] ??= old.pages[p];
      } else {
        const L = Array.from({ length: b.count }, (_, i) => ((i + from - 1) % b.count) + 1);
        let k = 0;
        for (let i = 0; i < L.length && !shut; i += 8) {
          while (busy() && !shut) await new Promise((r) => setTimeout(r, 25));
          if (!fast()) await rest();
          await Promise.all(
            L.slice(i, i + 8).map((p) =>
              lines(p).catch(() => {
                b.pages[p] ??= [];
              }),
            ),
          );
          if (++k % 6 === 0 && !shut) tick();
        }
      }
      if (shut) return;
      b.indexed = true;
      tick();
      if (!old?.pages) {
        await stash('text|' + it.id, { pages: b.pages });
        if (!hit) stash(it.id, { toc: (await late).map((t) => t.slice(0, 3)), labels, ar: b.ar });
      }
    };
    b.close = () => {
      shut = true;
      park(it.id, task);
    };
    return b;
  }

  /* the text of a whole book, from what was read before or from the PDF */
  async function whole(it) {
    const [text, info] = await Promise.all([stored('text|' + it.id), stored(it.id)]);
    if (text?.pages && info)
      return { pages: text.pages, toc: known(info.toc, Object.keys(text.pages).length), label: (p) => info.labels?.[p - 1] || String(p) };
    const b = await openPdf(it);
    b.begin();
    const toc = (await b.late) || b.toc;
    await b.index(() => {}, { fast: () => true });
    b.close();
    return { pages: b.pages, toc, label: b.label };
  }
  /* the places in all textbooks that are most about some words. The first words count most */
  async function search(terms, tell = () => {}) {
    const flat = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
    const list = terms
      .map((t) => flat(String(t)).match(/[\p{L}\d']{2,}/gu) || [])
      .filter((ws) => ws.length)
      .slice(0, 8)
      .map((ws, i) => {
        const stems = ws.map((w) =>
            w.replace(/(?:ings?|es|s|ed)$/, (e) => (w.length - e.length > 3 ? '' : e)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
          ),
          part = stems.map((s) => `(?<![\\p{L}])${s}[\\p{L}']*`);
        return { w: 1 / (1 + i * 0.3), all: new RegExp(part.join('[^\\p{L}]{1,3}'), 'gu'), each: part.map((p) => new RegExp(p, 'u')) };
      });
    const hits = [],
      books = items.filter((i) => !i.bad);
    let n = 0;
    for (const it of books) {
      tell(
        books.length > 1
          ? tr('Looking in your textbooks, {n} of {books}', { n: ++n, books: books.length })
          : tr('Looking in your textbook'),
      );
      let b;
      try {
        b = await whole(it);
      } catch {
        continue;
      }
      const toc = b.toc.length ? b.toc : (store.get('outlines') || {})[it.id]?.toc || [],
        first = toc.length ? Math.min(...toc.filter((t) => /\d/.test(t[1])).map((t) => t[2]), Infinity) : 1;
      for (const [k, lines] of Object.entries(b.pages)) {
        const p = +k,
          text = flat(lines.map((l) => l[4]).join(' ')),
          /* what the page belongs to: headings on it, or the last one before it */
          here = toc.filter((t) => t[2] === p),
          under = toc.filter((t) => t[2] < p).at(-1);
        let score = 0,
          top = null,
          head = null;
        for (const t of list) {
          const c = text.match(t.all)?.length || 0;
          let s = c ? 4 + Math.min(4, c - 1) * 0.6 : t.each.length > 1 && t.each.every((r) => r.test(text)) ? 1.2 : 0;
          for (const h of here) {
            const name = flat(h[1]),
              k = name.match(t.all) ? 9 : t.each.length > 1 && t.each.every((r) => r.test(name)) ? 5 : 0;
            if (k) s += k;
            if (k && k * t.w >= (head?.[1] || 0)) head = [h, k * t.w];
          }
          if (s && !top) top = t;
          score += s * t.w;
        }
        /* a table of contents or an index names everything */
        if (p < first || lines.filter((l) => /(?:\. ?){6}/.test(l[4])).length > 3) score *= 0.15;
        if (score < 2) continue;
        const bare = (s) => flat(s).replace(/[^\p{L}]/gu, ''),
          line =
            (head && lines.find((l) => l[4].length < 120 && bare(l[4]).endsWith(bare(head[0][1])))) ||
            lines.find((l) => flat(l[4]).match(top.all)) ||
            lines.find((l) => top.each.some((r) => r.test(flat(l[4])))),
          above = here
            .filter((h) => {
              const at = lines.find((l) => bare(l[4]).endsWith(bare(h[1])));
              return at && line && at[1] <= line[1] + 0.5;
            })
            .at(-1);
        hits.push({ it, page: p, label: b.label(p), score, section: (head?.[0] || above || under)?.[1] || '', line });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    const seen = new Set();
    return hits
      .filter((h) => h.score >= hits[0].score * 0.14 && !seen.has(h.it.id + h.section) && seen.add(h.it.id + h.section))
      .slice(0, 6);
  }

  /* the list */
  const keep = (it) => {
    edits[it.id] = Object.fromEntries(['title', 'author', 'year', 'edition'].map((k) => [k, it[k] || '']));
    store.set(KEY, edits);
  };
  const val = (v, it) =>
    v
      ? esc(v)
      : it.done
        ? `<span class="nf">${tr('Not found')}</span>`
        : `<span class="sr">${tr('Loading')}</span><span class="sk tx" aria-hidden="true"></span>`;
  /* what the computer calls its own file browser */
  const on = (system) => navigator.userAgent.includes(system),
    FILES = on('Windows') ? tr('File Explorer') : on('Mac') ? tr('Finder') : tr('your file manager'),
    BIN = on('Windows') ? tr('Recycle Bin') : on('Mac') ? tr('Trash') : tr('trash'),
    NEW = '/new';
  const DOTS = 'M5 12h.010M12 12h.010M19 12h.010',
    MOVE = 'M3 19V5h6.500l2 2.500H21V19zM8 13.300h7.500M12.500 10.300l3 3-3 3',
    PENCIL = 'M4 20l1-5L16.500 3.500l4 4L9 19z M14 6l4 4',
    TRASH = 'M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500',
    OPEN = 'M3.500 18.500v-13h6l2 2.500h7.500v3M3.500 18.500l3-7.500h15l-3 7.500z',
    svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const HEAD = `<div class="bh" aria-hidden="true">${[tr('Cover'), tr('Title'), tr('Author'), tr('Published'), tr('Edition'), tr('Notes'), ''].map((t) => `<span>${t}</span>`).join('')}</div>`;
  const count = (n) => tr.n('{n} textbook', '{n} textbooks', n);
  function section(f, books, q, folds) {
    const open = !folds || !closed.has(f.id);
    const title =
      naming === f.id
        ? `<form class="fn"><label class="sr" for="fname">${tr('Folder name')}</label><input id="fname" value="${esc(f.name)}" maxlength="80" autocomplete="off"><button class="pri">${tr('Save')}</button><button type="button" class="ghost" data-f="cancel">${tr('Cancel')}</button></form>`
        : `<h3>${folds ? `<button data-f="fold" class="fb" aria-expanded="${open}">${svg('M9 6l6 6-6 6')}${esc(f.name)}</button>` : esc(f.name)}</h3><button data-f="menu" aria-haspopup="menu" aria-label="${tr('Options for {name}', { name: esc(f.name) })}" title="${tr('Folder options')}">${svg(DOTS)}</button><small>${q ? tr('{n} of {all}', { n: books.length, all: count(f.ids.length) }) : count(f.ids.length)}</small>`;
    return `<section class="fo" data-id="${esc(f.id)}" aria-label="${esc(f.name)}"><div class="fh">${title}</div>${
      !open
        ? ''
        : books.length
          ? `<div class="bks">${books.map((it) => row(it, f)).join('')}</div>`
          : f.ids.length
            ? ''
            : `<p class="nf">${tr('There are no textbooks in this folder.')}</p>`
    }</section>`;
  }
  const folderOf = (el) => folders.find((f) => f.id === el.closest('.fo').dataset.id);
  const bookOf = (el) => items.find((i) => i.id === el.closest('.bk').dataset.id);
  function row(it, f) {
    if (editing === f.id + '|' + it.id)
      return `<div class="bk ed" data-id="${esc(it.id)}"><form>${[
        ['title', tr('Title')],
        ['author', tr('Author')],
        ['year', tr('Published')],
        ['edition', tr('Edition')],
      ]
        .map(([k, l]) => `<div><label for="e-${k}">${l}</label><input id="e-${k}" value="${esc(it[k] || '')}" autocomplete="off"></div>`)
        .join(
          '',
        )}<div><small>${tr('A new title also renames the PDF.')}</small><button class="pri">${tr('Save details')}</button> <button type="button" class="ghost" data-a="cancel">${tr('Cancel')}</button></div></form></div>`;
    const o = it.bad ? 'disabled' : '',
      c = api.notes(it.id).length;
    return `<div class="bk" data-id="${esc(it.id)}"><button class="cv${it.cover || it.done ? '' : ' sk'}" data-a="open" ${o} tabindex="-1" aria-hidden="true">${it.cover ? `<img alt="" loading="lazy" decoding="async">` : ''}</button><div><div class="tt"><a class="bt" ${it.bad ? '' : 'href="#" data-a="open"'}>${esc(it.title)}</a></div><small${it.bad || it.note || !it.count ? '' : ' class="pc"'}>${esc(it.bad || it.note || (it.count ? tr.n('{n} page', '{n} pages', it.count) : tr('Loading…')))}</small></div><span data-k="By">${val(it.author, it)}</span><span data-k="Published">${val(it.year, it)}</span><span data-k="Edition">${val(it.edition, it)}</span><span data-k="Notes">${c ? `<button class="ghost nb" data-a="notes" ${o} aria-label="${tr.n('View {n} note', 'View {n} notes', c)}">${tr.n('{n} note', '{n} notes', c)}</button>` : `<span class="nf">${tr('None')}</span>`}</span><button class="mo" data-a="menu" aria-haspopup="menu" aria-label="${tr('Options for {title}', { title: esc(it.title) })}" title="${tr('Options')}">${svg(DOTS)}</button></div>`;
  }
  /* remember details and covers, so the list is complete as soon as the app opens */
  function remember() {
    const small = async (i) => {
      if (i.small || !i.cover?.startsWith('data:')) return i.cover || '';
      const m = new Image();
      m.src = i.cover;
      await m.decode();
      const c = document.createElement('canvas');
      c.width = Math.min(COVER, m.width);
      c.height = Math.round((c.width * m.height) / m.width);
      c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
      i.small = true;
      return (i.cover = c.toDataURL('image/jpeg', 0.7));
    };
    const l = items.filter((i) => !i.bad && i.count).slice(0, 1000);
    Promise.all(
      l.map(async (i) => ({
        id: i.id,
        title: i.title,
        author: i.author,
        year: i.year,
        edition: i.edition,
        count: i.count,
        cover: await small(i).catch(() => ''),
        wide: COVER,
      })),
    ).then((a) => {
      store.set(SHELF, a);
    });
  }
  const recall = () => new Map((store.get(SHELF) || []).map((i) => [i.id, i]));
  const go = (it, noteId) => onOpen(it, noteId);
  /* notes page for one book */
  const plain = (s) =>
    String(s || '')
      .replace(/\*\*|[$\\{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  function showNotes(it) {
    showing = it;
    $('lt').hidden = $('ll').hidden = true;
    $('np').hidden = false;
    $('lib').scrollTop = 0;
    $('nq').value = '';
    $('nm2').textContent = '';
    $('nd').innerHTML =
      `${it.cover ? `<img src="${esc(it.cover)}" alt="${tr('Cover of {title}', { title: esc(it.title) })}">` : ''}<div><h1>${esc(it.title)}</h1><dl>${[
        [tr('Author'), it.author],
        [tr('Published'), it.year],
        [tr('Edition'), it.edition],
        [tr('Pages'), it.count],
      ]
        .filter((x) => x[1])
        .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
        .join('')}</dl><button class="w" id="nr">${tr('Read this book')}</button></div>`;
    $('nr').onclick = () => go(it);
    drawNotes();
  }
  const labCount = (n) => {
    const now = api.labs(),
      c = (n.labs || []).filter((l) => !now || now.some((x) => x.id === l.id)).length;
    return c ? `, ${tr.n('{n} lab', '{n} labs', c)}` : '';
  };
  function drawNotes() {
    const all = api.notes(showing.id),
      q = $('nq').value.trim().toLowerCase(),
      ws = q.split(/\s+/).filter(Boolean);
    const mark = (t) => {
      if (!ws.length) return esc(t);
      const re = new RegExp('(' + ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
      return t
        .split(re)
        .map((x, i) => (i % 2 ? `<mark>${esc(x)}</mark>` : esc(x)))
        .join('');
    };
    const l = all
      .map((n) => {
        const first = n.msgs.find((m) => m.role === 'user'),
          lead = n.kind && n.kind !== 'book' ? tr(n.label) + (first ? ': ' + first.content : '') : n.text || first?.content || '',
          parts = [lead, n.text, ...n.msgs.map((m) => m.content)].map(plain);
        return { n, lead: n.show && !q ? n.show : lead, parts, hay: [n.name, n.sec, n.label, ...parts].join(' ').toLowerCase() };
      })
      .filter((x) => ws.every((w) => x.hay.includes(w)));
    const when = (n) => +n.id.slice(1) || 0;
    l.sort((a, b) => ($('no').value === 'new' ? when(b.n) - when(a.n) : a.n.page - b.n.page || a.n.y - b.n.y));
    $('nc2').textContent = q
      ? tr.n('{found} of {n} note', '{found} of {n} notes', all.length, { found: l.length })
      : tr.n('{n} note', '{n} notes', all.length);
    $('nl').innerHTML =
      l
        .map(({ n, lead, parts }) => {
          let t = lead,
            h;
          if (q) {
            const at = parts.find((p) => ws.some((w) => p.toLowerCase().includes(w))) || parts[0],
              k = Math.max(0, Math.min(...ws.map((w) => at.toLowerCase().indexOf(w)).filter((i) => i >= 0), 1e9)),
              from = k < 1e9 && k > 50 ? k - 40 : 0;
            h = (from ? '…' : '') + mark(at.slice(from, from + 220));
          } else if (n.show) h = api.rich(Equations.cut(t, 260));
          else {
            t = t.length > 260 ? t.slice(0, 260) + '…' : t;
            if (t.split('$').length % 2 === 0) t = t.slice(0, t.lastIndexOf('$')) + '…';
            h = api.md(t);
          }
          return `<button class="nn" data-n="${esc(n.id)}"><b>${q ? mark(Equations.bare(n.name || '')) : api.rich(n.name || tr('Untitled note'))}</b><span>${h}</span><small>${tr('Page {n}', { n: esc(n.pl) })}${n.sec ? ', ' + mark(n.sec) : ''}${labCount(n)}</small></button>`;
        })
        .join('') ||
      `<p class="nf">${all.length ? tr('No notes match that search.') : tr('No notes in this book yet. Open it, ask a question, then choose Save note.')}</p>`;
  }
  function closeNotes() {
    showing = null;
    $('np').hidden = true;
    $('lt').hidden = $('ll').hidden = false;
    draw();
  }
  /* list or grid */
  function setView(v) {
    $('ll').classList.toggle('grid', v === 'grid');
    for (const b of $('vw').children) b.setAttribute('aria-pressed', b.dataset.v === v);
  }
  function draw() {
    const q = $('lq').value.trim().toLowerCase(),
      k = $('ls').value,
      last = (s) => (s || '\uffff').split(',')[0].split(' ').at(-1);
    const words = q.split(/\s+/).filter(Boolean),
      has = (text) => words.every((w) => text.toLowerCase().includes(w));
    const l = [...items].sort((a, b) =>
      k === 'year'
        ? (+b.year || 0) - (+a.year || 0)
        : k === 'author'
          ? last(a.author).localeCompare(last(b.author))
          : a.title.replace(/^(a|an|the)\s/i, '').localeCompare(b.title.replace(/^(a|an|the)\s/i, ''), undefined, { numeric: true }),
    );
    $('bl').innerHTML =
      folders
        /* a search looks in every folder, and finds folders by name with all that is in them */
        .filter((f) => q || only === null || f.id === only)
        .map((f) => {
          const ids = new Set(f.ids);
          return [f, l.filter((i) => ids.has(i.id) && (!q || has([f.name, i.title, i.author, i.year, i.edition].join(' '))))];
        })
        .filter(([f, books]) => !q || books.length || has(f.name) || naming === f.id)
        .map(([f, books]) => section(f, books, q, !q && only === null))
        .join('') ||
      `<p class="nf">${esc(trouble || (folders.length ? tr('No textbooks or folders match.') : tr('Your textbooks will be listed here.')))}</p>`;
    if ($('bl').querySelector('.bks')) $('bl').insertAdjacentHTML('afterbegin', HEAD);
    paint($('bl'));
    drawFolders(q);
  }
  /* covers are long, so they are handed over as they are and not written into the page's text */
  function paint(el) {
    const covers = new Map(items.map((i) => [i.id, i.cover]));
    for (const img of el.querySelectorAll('.cv img:not([src])')) img.src = covers.get(img.closest('.bk').dataset.id) || '';
  }
  /* the list of folders beside the textbooks */
  function drawFolders(q) {
    const entry = (id, name, n) =>
      `<button ${id === null ? '' : `data-id="${esc(id)}"`} aria-current="${!q && only === id}"><span>${esc(name)}</span><small>${n}</small></button>`;
    $('fl').hidden = !folders.length;
    $('fl').innerHTML = entry(null, tr('All textbooks'), items.length) + folders.map((f) => entry(f.id, f.name, f.ids.length)).join('');
    $('fold').hidden = !!q || only !== null || folders.length < 2;
    $('fold').textContent = folders.some((f) => !closed.has(f.id)) ? tr('Collapse all') : tr('Expand all');
  }
  function fold(ids, shut) {
    for (const id of ids) closed[shut ? 'add' : 'delete'](id);
    store.set('closed', [...closed]);
    draw();
  }
  const msg = (t) => {
    $('lm').textContent = t;
    delete $('lm').dataset.done;
  };
  const make = (f) => ({ id: f.name + '|' + f.size, file: f, title: fromName(f.name).title || f.name });
  /* show the books the main process found: known ones at once, then read details of the new ones */
  async function list(found) {
    const was = recall(),
      now = new Map(items.map((i) => [i.id, i])),
      seen = new Set();
    folders = found.folders.map((f) => ({
      id: f.id,
      name: f.name,
      ids: [...new Set(f.books.map((b) => make(b).id))],
    }));
    root = found.root;
    trouble = found.problem;
    if (!root) hello();
    delete $('lm').dataset.done;
    items = found.folders
      .flatMap((f) => f.books)
      .map(make)
      .filter((i) => !seen.has(i.id) && seen.add(i.id))
      .map((i) => {
        const same = now.get(i.id);
        if (same && same.done && !same.bad) {
          /* the open book reads from this object, so a file that moved is still found */
          Object.assign(same.file, i.file);
          return same;
        }
        const w = was.get(i.id);
        if (w?.cover && w.count) {
          for (const k of ['title', 'author', 'year', 'edition', 'cover', 'count']) i[k] = w[k];
          Object.assign(i, edits[i.id] || {});
          /* covers saved by older versions are too small for the grid, so those books are read again */
          i.done = i.small = w.wide === COVER;
        }
        return i;
      });
    if (editing && !folders.some((f) => f.ids.some((id) => editing === f.id + '|' + id))) editing = null;
    if (!folders.some((f) => f.id === naming)) naming = null;
    if (!folders.some((f) => f.id === only)) only = null;
    draw();
    const me = ++run,
      todo = items.filter((i) => !i.done);
    if (!todo.length) {
      msg('');
      $('lm').dataset.done = 1;
      return;
    }
    let k = 0,
      n = 0;
    const step = (it) => {
        if (me !== run) return;
        for (const el of $('bl').querySelectorAll('.bk:not(.ed)'))
          if (el.dataset.id === it.id) {
            const at = el.parentElement;
            el.outerHTML = row(it, folderOf(el));
            paint(at);
          }
      },
      say = () => {
        $('lm').innerHTML = `<span class="spin"></span>${tr('Reading details, {n} of {todo}', { n, todo: todo.length })}`;
      };
    say();
    const next = async () => {
      while (k < todo.length && me === run) {
        const it = todo[k++];
        await details(it, step);
        if (me !== run) return;
        n++;
        step(it);
        if (n < todo.length) say();
        else {
          msg('');
          $('lm').dataset.done = 1;
          remember();
          if (!editing && !naming) draw();
        }
      }
    };
    await Promise.all([next(), next()]);
  }
  /* show what was just added, even when a filter was hiding it */
  function reveal(added) {
    $('lq').value = '';
    $('lu').hidden = true;
    if (only !== added.folder) only = null;
    if (closed.delete(added.folder)) store.set('closed', [...closed]);
    list(added.library);
    const f = sectionOf(added.folder),
      el = [...(f?.querySelectorAll('.bk') || [])].find((e) => e.dataset.id === added.book);
    (el || f)?.scrollIntoView({ block: el ? 'nearest' : 'start' });
  }
  const sectionOf = (id) => [...$('bl').querySelectorAll('.fo')].find((e) => e.dataset.id === id);
  const focusFolder = (id) => sectionOf(id)?.querySelector('[data-f=menu]')?.focus();

  /* the pop-up that adds and moves textbooks, and makes folders */
  const WORDS = {
    add: [tr('Add a folder or textbook'), tr('Move to library')],
    move: [tr('Move to a folder'), tr('Move textbook')],
  };
  function openPopup(mode, move = null) {
    popup = { mode, move, items: [] };
    $('adh').textContent = WORDS[mode][0];
    $('adb').textContent = move ? move.it.title : '';
    $('adf').innerHTML = `<option value="${NEW}">${tr('{x}New Folder', { x: svg('M12 5v14M5 12h14') })}</option>`;
    for (const f of folders) if (f.id && f !== move?.from) $('adf').add(new Option(f.name, f.id));
    if (move?.from.id !== '') $('adf').add(new Option(tr('No folder'), ''));
    /* a new folder is the first choice, but is only made when it is asked for */
    $('adf').selectedIndex = 1;
    $('adt').value = $('ade').textContent = '';
    drawPopup();
    if (!$('adding').open) $('adding').showModal();
    $(mode === 'add' ? 'bf' : 'adf').focus();
  }
  const TAKEN = tr('Your labs are kept in that folder. Choose another one for your books.');
  const UNSAFE = tr('That folder is part of Fermat, and is emptied when Fermat is updated or removed. Choose another one.');
  const pdfs = (n) => tr.n('{n} PDF', '{n} PDFs', n);
  function drawPopup() {
    const { mode, items } = popup,
      loose = items.filter((i) => !i.folder).length,
      /* folders that are added keep their own name, so there is nothing to ask when only they are on the list */
      asks = mode === 'move' || loose > 0 || !items.length,
      fresh = asks && $('adf').value === NEW,
      empty = mode === 'add' && !items.length;
    $('adb').hidden = mode !== 'move';
    $('adz').hidden = $('adl').hidden = mode !== 'add';
    $('adz').classList.toggle('small', items.length > 0);
    $('adl').innerHTML = items
      .map(
        (i) =>
          `<li>${svg(i.folder ? 'M3 19V5h6.500l2 2.500H21V19z' : 'M5.500 18.500V6A2.500 2.500 0 0 1 8 3.500h10.500V16H8a2.500 2.500 0 0 0 0 5h10.500v-5')}<span>${esc(i.name)}${i.folder ? `<small>${tr('A new folder with {count}', { count: pdfs(i.count) })}</small>` : ''}</span><button type="button" class="ghost" data-k="${esc(i.key)}" aria-label="${tr('Take {name} off the list', { name: esc(i.name) })}" title="${tr('Take off the list')}">${svg('M7 7l10 10M17 7L7 17')}</button></li>`,
      )
      .join('');
    $('adw').hidden = !asks;
    $('adn').hidden = !fresh;
    $('adt').required = fresh;
    $('adk').textContent =
      mode === 'move'
        ? ''
        : empty && fresh
          ? tr('The folder is made in {root}.', { root })
          : tr(
              'Fermat moves the PDFs into {root}, so they are no longer where they are now. Nothing is copied, and any other files stay where they are.',
              { root },
            );
    $('ado').textContent = empty && fresh ? tr('Make folder') : WORDS[mode][1];
    $('ado').disabled = empty && !fresh;
  }
  async function offer(asked) {
    const { items, skipped } = await asked;
    if (popup.mode !== 'add' || !$('adding').open) openPopup('add');
    popup.items.push(...items);
    $('ade').textContent = skipped ? tr('Only PDFs, and folders with PDFs in them, can be added.') : '';
    drawPopup();
    if (items.length) $('ado').focus();
  }
  async function popupDone() {
    const { mode, move, items } = popup,
      name = $('adt').value,
      to = $('adf').value === NEW ? { name } : { folder: $('adf').value };
    $('ado').disabled = true;
    if (mode === 'add') $('ado').textContent = tr('Moving…');
    try {
      if (mode === 'move') await moveBook(move.it, move.from, to);
      else reveal(await (!items.length ? Fermat.library.createFolder(name) : Fermat.library.add({ keys: items.map((i) => i.key), ...to })));
      $('adding').close();
    } catch (error) {
      console.warn(error);
      $('ade').textContent = tr('That did not work. Check that there is enough space, and that no other program is using the file.');
      Fermat.library.list().then(list);
    }
    drawPopup();
  }

  /* changes to books. A file can get another name on the way, and what was saved for it follows */
  function follow(it, now) {
    const was = it.id;
    if (was === now) return;
    const copies = folders.filter((f) => f.ids.includes(was)).length > 1;
    if (edits[was]) edits[now] = edits[was];
    if (!copies) {
      delete edits[was];
      it.id = now;
      if (hot.has(was)) hot.set(now, hot.get(was));
      hot.delete(was);
      api.renamed(was, now);
    }
    store.set(KEY, edits);
  }
  async function moveBook(it, from, to) {
    const { now, folder, library } = await Fermat.library.moveBook(from.id, it.id, to);
    follow(it, now);
    list(library);
    remember();
    toast(tr('Moved {title} to {name}.', { title: it.title, name: folders.find((f) => f.id === folder)?.name }), async () => {
      const undone = await Fermat.library.moveBook(folder, now, { folder: from.id });
      follow(it, undone.now);
      list(undone.library);
      remember();
    });
  }
  async function renameBook(it, f, title) {
    const { now, library } = await Fermat.library.renameBook(f.id, it.id, title);
    follow(it, now);
    list(library);
    remember();
  }
  /* nothing is deleted for good: it goes to the system's trash, after a question */
  function ask(title, text, then) {
    $('suh').textContent = title;
    $('sub').textContent = text;
    $('suo').textContent = tr('Move to the {BIN}', { BIN });
    $('sure').returnValue = '';
    $('sure').onsubmit = () => attempt(then);
    $('sure').showModal();
  }
  async function attempt(change, name = '') {
    try {
      await change();
    } catch (error) {
      console.warn(error);
      list(await Fermat.library.list());
      toast(
        name
          ? tr('Fermat could not change {name}. Close any program that is using it, then try again.', { name })
          : tr('Fermat could not change that. Close any program that is using it, then try again.'),
      );
    }
  }
  function toast(text, undo = null) {
    back = undo;
    $('lu').hidden = false;
    $('lub').hidden = !undo;
    $('lu').querySelector('span').textContent = text;
    if (undo) $('lub').focus();
    fade($('lu'));
  }
  const removeBook = (it, f) =>
    ask(
      tr('Remove {title}?', { title: it.title }),
      tr('The PDF moves to the {BIN}, so you can still get it back from there. Fermat keeps your notes.', { BIN }),
      async () => list(await Fermat.library.removeBook(f.id, it.id)),
    );

  /* changes to folders */
  async function folderAction(what, f) {
    naming = what === 'rename' ? f.id : null;
    if (what === 'fold') {
      fold([f.id], !closed.has(f.id));
      sectionOf(f.id).querySelector('[data-f=fold]').focus();
    } else if (what === 'open') {
      const problem = await Fermat.library.openFolder(f.id);
      if (problem) toast(Lib.cannotOpen(f.name, FILES));
    } else if (what === 'remove') {
      const { books, others } = await Fermat.library.contents(f.id);
      ask(
        tr('Remove {name}?', { name: f.name }),
        books + others
          ? tr('The folder moves to the {BIN} with everything in it: {n}. You can still get it back from there. Fermat keeps your notes.', {
              BIN,
              n: [books && pdfs(books), others && tr.n('{n} other file', '{n} other files', others)].filter(Boolean).join(tr(' and ')),
            })
          : tr('The empty folder moves to the {BIN}.', { BIN }),
        async () => list(await Fermat.library.removeFolder(f.id)),
      );
    } else {
      draw();
      if (naming) $('fname').select();
      else focusFolder(f.id);
    }
  }
  function rename(f) {
    const name = $('fname').value;
    naming = null;
    $('lu').hidden = true;
    return attempt(async () => {
      const now = name.trim() ? await Fermat.library.renameFolder(f.id, name) : { folder: f.id, library: await Fermat.library.list() };
      if (only === f.id) only = now.folder;
      if (closed.delete(f.id)) {
        closed.add(now.folder);
        store.set('closed', [...closed]);
      }
      list(now.library);
      focusFolder(now.folder);
    }, f.name);
  }
  /* the options of a textbook or a folder, in one menu beside its button */
  function openMenu(by, entries) {
    $('opts').innerHTML = entries
      .map(([, name, d], i) => `<button role="menuitem" tabindex="-1" data-i="${i}">${svg(d)}${esc(name)}</button>`)
      .join('');
    $('opts').setAttribute('aria-label', by.getAttribute('aria-label'));
    $('opts').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      $('opts').hidePopover();
      entries[b.dataset.i][0]();
    };
    $('opts').onbeforetoggle = (e) => by.setAttribute('aria-expanded', e.newState === 'open');
    $('opts').showPopover({ source: by });
    const at = by.getBoundingClientRect(),
      box = $('opts').getBoundingClientRect();
    $('opts').style.left = Math.max(8, Math.min(innerWidth - box.width - 8, by.dataset.f ? at.left : at.right - box.width)) + 'px';
    $('opts').style.top = (at.bottom + box.height + 12 < innerHeight ? at.bottom + 4 : Math.max(8, at.top - box.height - 4)) + 'px';
    $('opts').firstElementChild.focus();
    /* the event of a scroll that ended just before the click comes after it, and must not close the menu */
    $('lib').onscroll = () => Math.abs(by.getBoundingClientRect().top - at.top) > 2 && $('opts').hidePopover();
  }
  const folderMenu = (f) =>
    [
      f.id && [() => folderAction('rename', f), tr('Rename folder'), PENCIL],
      [() => folderAction('open', f), tr('Open in {FILES}', { FILES }), OPEN],
      f.id && [() => folderAction('remove', f), tr('Move to the {BIN}', { BIN }), TRASH],
    ].filter(Boolean);
  const bookMenu = (it, f) => [
    [() => edit(it, f), tr('Edit details'), PENCIL],
    [() => openPopup('move', { it, from: f }), tr('Move to another folder'), MOVE],
    [() => showFile(it, f), tr('Show in {FILES}', { FILES }), OPEN],
    [() => removeBook(it, f), tr('Move to the {BIN}', { BIN }), TRASH],
  ];
  function edit(it, f) {
    editing = f.id + '|' + it.id;
    draw();
    $('e-title').focus();
  }
  async function showFile(it, f) {
    const problem = await Fermat.library.showBook(f.id, it.id);
    if (problem) toast(Lib.cannotOpen(it.title, FILES));
  }

  /* the first start: where the books go, and what to do with those an older version listed */
  function drawHello({ place, old }) {
    $('hep').querySelector('span').textContent = place;
    $('heo').hidden = !old;
    $('heo').querySelector('span').textContent = tr(
      'Move the {count} already in Fermat into it. Nothing is copied, so the PDFs are no longer where they are now.',
      { count: count(old) },
    );
  }
  async function hello() {
    if ($('hello').open) return;
    $('hello').showModal();
    drawHello(await Fermat.library.setup());
    $('heg').focus();
  }
  async function begin() {
    $('heg').disabled = true;
    $('heg').textContent = tr('Getting ready…');
    try {
      const found = await Fermat.library.start({ bring: $('heb').checked && !$('heo').hidden });
      $('hello').close();
      list(found);
    } catch (error) {
      console.warn(error);
      $('hee').textContent = tr('Fermat could not use that folder. Choose another one, or check that there is enough space.');
    }
    $('heg').textContent = tr('Use this folder');
    $('heg').disabled = false;
  }
  function start(o) {
    esc = o.esc;
    onOpen = o.openBook;
    api = o;
    setView(store.get('view') === 'grid' ? 'grid' : 'list');
    $('vw').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      store.set('view', b.dataset.v);
      setView(b.dataset.v);
    };
    draw();
    Fermat.library.list().then((l) => {
      list(l);
      isListed();
    });
    /* files can be added or removed while the app is open */
    addEventListener('focus', async () => {
      if ($('lib').hidden) return;
      const f = await Fermat.library.list();
      if (f.changed) list(f);
    });
    $('add').onclick = () => openPopup('add');
    /* the whole box opens the folder picker, apart from the button for single PDFs */
    $('adz').onclick = (e) => offer(e.target.closest('#b1') ? Fermat.library.pickBooks() : Fermat.library.pickFolder());
    $('adl').onclick = (e) => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      popup.items = popup.items.filter((i) => i.key !== b.dataset.k);
      drawPopup();
    };
    /* files can be dropped anywhere on the library, not only on the pop-up */
    const files = (e) => !$('lib').hidden && root && e.dataTransfer?.types.includes('Files');
    addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      if (!files(e)) return void (e.dataTransfer.dropEffect = 'none');
      e.dataTransfer.dropEffect = 'copy';
      if (!$('adding').open) openPopup('add');
      $('adz').classList.add('over');
    });
    addEventListener('dragleave', (e) => {
      if (!e.relatedTarget) $('adz').classList.remove('over');
    });
    addEventListener('drop', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      $('adz').classList.remove('over');
      if (files(e)) offer(Fermat.library.drop([...e.dataTransfer.files]));
    });
    $('adf').addEventListener('change', () => {
      drawPopup();
      /* the list takes the focus back as it closes */
      if ($('adf').value === NEW) setTimeout(() => $('adt').focus());
    });
    $('adding').addEventListener('submit', (e) => {
      e.preventDefault();
      popupDone();
    });
    $('adc').onclick = $('adding').querySelector('.x').onclick = () => $('adding').close();
    $('suc').onclick = () => $('sure').close();
    $('hello').addEventListener('cancel', (e) => e.preventDefault());
    $('hello').addEventListener('submit', (e) => {
      e.preventDefault();
      begin();
    });
    $('hec').onclick = async () => {
      const now = await Fermat.library.pickRoot();
      $('hee').textContent = now?.unsafe ? UNSAFE : now?.taken ? TAKEN : '';
      if (now) drawHello(now);
    };
    $('lux').onclick = () => ($('lu').hidden = true);
    $('lub').onclick = () => {
      $('lu').hidden = true;
      attempt(back);
    };
    $('bl').addEventListener('keydown', (e) => {
      if (naming && e.key === 'Escape') folderAction('cancel', folderOf(e.target));
    });
    for (const ev of ['pointerover', 'focusin'])
      $('bl').addEventListener(ev, (e) => {
        const b = e.target.closest('[data-a=open]');
        if (b) warm(bookOf(b));
      });
    rest().then(() => engine('read'));
    $('nbk').onclick = closeNotes;
    $('nq').addEventListener('input', drawNotes);
    $('no').addEventListener('change', drawNotes);
    $('nl').addEventListener('click', (e) => {
      const b = e.target.closest('.nn');
      if (b) go(showing, b.dataset.n);
    });
    $('lq').addEventListener('input', draw);
    $('opts').onkeydown = (e) => {
      const all = [...$('opts').children],
        now = all.indexOf(document.activeElement),
        to = { ArrowDown: now + 1, ArrowUp: now - 1 + all.length, Home: 0, End: all.length - 1 }[e.key];
      if (e.key === 'Tab') $('opts').hidePopover();
      if (to === undefined) return;
      e.preventDefault();
      all[to % all.length].focus();
    };
    /* a click beside an open menu, or on its own button, only closes it */
    let shut = null;
    addEventListener(
      'pointerdown',
      () => {
        shut = $('opts').matches(':popover-open') && $('bl').querySelector('[aria-haspopup][aria-expanded=true]');
      },
      true,
    );
    $('bl').addEventListener(
      'click',
      (e) => {
        const by = e.target.closest('[aria-haspopup]');
        if (!shut || !e.detail || (by && by !== shut)) return;
        e.preventDefault();
        e.stopPropagation();
        $('opts').matches(':popover-open') && $('opts').hidePopover();
      },
      true,
    );
    $('fold').onclick = () => {
      const ids = folders.map((f) => f.id);
      fold(
        ids,
        ids.some((id) => !closed.has(id)),
      );
    };
    $('fl').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      only = b.dataset.id ?? null;
      $('lq').value = '';
      naming = editing = null;
      draw();
      $('lib').scrollTop = Math.min($('lib').scrollTop, $('ll').offsetTop);
      $('fl').querySelector('[aria-current=true]').focus();
    };
    $('ls').addEventListener('change', draw);
    $('bl').addEventListener('click', (e) => {
      const act = e.target.closest('[data-f]');
      if (act?.dataset.f === 'menu') return openMenu(act, folderMenu(folderOf(act)));
      if (act) return folderAction(act.dataset.f, folderOf(act));
      const b = e.target.closest('[data-a]');
      if (!b) return;
      e.preventDefault();
      const it = bookOf(b);
      if (b.dataset.a === 'open') go(it);
      else if (b.dataset.a === 'notes') showNotes(it);
      else if (b.dataset.a === 'menu') openMenu(b, bookMenu(it, folderOf(b)));
      else {
        editing = null;
        draw();
      }
    });
    $('bl').addEventListener('submit', (e) => {
      e.preventDefault();
      if (e.target.matches('.fn')) return rename(folderOf(e.target));
      const it = bookOf(e.target),
        f = folderOf(e.target),
        title = it.title,
        v = {};
      for (const k of ['title', 'author', 'year', 'edition']) v[k] = $('e-' + k).value.trim();
      v.title ||= it.title;
      Object.assign(it, v);
      keep(it);
      remember();
      editing = null;
      draw();
      if (v.title !== title) attempt(() => renameBook(it, f, v.title), title);
    });
  }
  return {
    start,
    open: openPdf,
    search,
    find: (id) => items.find((i) => i.id === id && !i.bad),
    ready: () => listed,
    add: () => openPopup('add'),
    /* the books folder was changed in the settings */
    async reload() {
      if ($('hello').open) $('hello').close();
      list(await Fermat.library.list());
    },
    say: (t) => msg(t),
    cannotOpen: (name) => tr('Fermat could not open {name}. It may have been moved, renamed or disconnected.', { name }),
    refresh: () => {
      if (showing) drawNotes();
      else draw();
    },
  };
})();
