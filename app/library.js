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
    moving = null /* the book being moved and the folder it is in, while the pop-up is open for that */,
    run = 0;
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.mjs';
  let edits = store.get(KEY) || {};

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
        length: f.size,
        disableAutoFetch: true,
        disableStream: true,
        rangeChunkSize: 262144,
        cMapUrl: V + 'cmaps/',
        standardFontDataUrl: V + 'standard_fonts/',
        wasmUrl: V + 'wasm/',
        iccUrl: V + 'iccs/',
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
      it.bad = e?.name === 'PasswordException' ? 'This PDF is locked with a password' : 'Fermat could not read this PDF';
    } finally {
      it.done = true;
      Object.assign(it, edits[it.id] || {});
      api.named(it);
      task.destroy().catch(() => {});
    }
  }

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
      return out;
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
      toc: hit?.toc || [],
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
        L = [];
      let l = null;
      for (const i of (await g.getTextContent()).items) {
        if (!i.str) continue;
        const t = pdfjsLib.Util.transform(v.transform, i.transform),
          h = Math.hypot(t[2], t[3]),
          x = t[4],
          y = t[5];
        if (!h || x < -1 || y < 0 || x > v.width || y > v.height || Math.abs(t[1]) > 0.1 * h) continue;
        if (l && Math.abs(y - l.y) < 0.6 * Math.max(h, l.h) && x >= l.r - 0.35 * l.h && x - l.r < 2.5 * l.h) {
          if (i.str.trim()) {
            if (x - l.r > 0.16 * l.h && !/\s$/.test(l.s) && !/^\s/.test(i.str)) l.s += ' ';
            l.s += i.str;
            l.r = x + i.width;
          } else l.s += l.s.endsWith(' ') ? '' : ' ';
          if (h > l.h) {
            l.h = h;
            l.y = y;
          }
        } else if (i.str.trim()) L.push((l = { x, y, h, r: x + i.width, s: i.str, f: i.fontName }));
      }
      return (b.pages[p] = L.map((l) =>
        [(l.x / v.width) * 100, ((l.y - l.h * 0.78) / v.height) * 100, ((l.r - l.x) / v.width) * 100, (l.h / v.height) * 100]
          .map((n) => +n.toFixed(2))
          .concat(l.s.trim().replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/ﬀ/g, 'ff').replace(/ﬃ/g, 'ffi').replace(/ﬄ/g, 'ffl'), l.f),
      ));
    });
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

  /* the list */
  const keep = (it) => {
    edits[it.id] = Object.fromEntries(['title', 'author', 'year', 'edition'].map((k) => [k, it[k] || '']));
    store.set(KEY, edits);
  };
  const val = (v, it) =>
    v
      ? esc(v)
      : it.done
        ? '<span class="nf">Not found</span>'
        : '<span class="sr">Loading</span><span class="sk tx" aria-hidden="true"></span>';
  /* what the computer calls its own file browser */
  const FILES = /Windows/.test(navigator.userAgent) ? 'File Explorer' : /Mac/.test(navigator.userAgent) ? 'Finder' : 'your file manager';
  const PENCIL = 'M4 20l1-5L16.500 3.500l4 4L9 19z M14 6l4 4',
    TRASH = 'M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500',
    svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`,
    icon = (what, name, tip, d) => `<button class="ed1" data-a="${what}" aria-label="${esc(name)}" title="${esc(tip)}">${svg(d)}</button>`;
  const HEAD = `<div class="bh" aria-hidden="true">${['Cover', 'Title', 'Author', 'Published', 'Edition', 'Notes', ''].map((t) => `<span>${t}</span>`).join('')}</div>`;
  const count = (n) => (n === 1 ? '1 textbook' : n + ' textbooks');
  function section(f, books, q) {
    const title =
      naming === f.id
        ? `<form class="fn"><label class="sr" for="fname">Folder name</label><input id="fname" value="${esc(f.name)}" maxlength="80" autocomplete="off"><button class="pri">Save</button><button type="button" class="ghost" data-f="cancel">Cancel</button></form>`
        : `<h3>${esc(f.name)}</h3><button data-f="rename" aria-label="Rename ${esc(f.name)}" title="Rename folder">${svg(PENCIL)}</button>${f.onDisk ? `<button data-f="open" aria-label="Open ${esc(f.name)} in ${FILES}" title="Open in ${FILES}">${svg('M3.500 18.500v-13h6l2 2.500h7.500v3M3.500 18.500l3-7.500h15l-3 7.500z')}</button>` : ''}<button data-f="remove" aria-label="Remove ${esc(f.name)}" title="Remove folder&#10;Your files stay where they are.">${svg(TRASH)}</button><small>${q ? `${books.length} of ${count(f.ids.length)}` : count(f.ids.length)}</small>`;
    return `<section class="fo" data-id="${esc(f.id)}" aria-label="${esc(f.name)}"><div class="fh">${title}</div>${
      books.length ? `${HEAD}<div class="bks">${books.map((it) => row(it, f)).join('')}</div>` : ''
    }${f.problem || !f.ids.length ? `<p class="nf">${esc(f.problem || 'There are no textbooks in this folder.')}</p>` : ''}</section>`;
  }
  const folderOf = (el) => folders.find((f) => f.id === el.closest('.fo').dataset.id);
  const bookOf = (el) => items.find((i) => i.id === el.closest('.bk').dataset.id);
  function row(it, f) {
    if (editing === f.id + '|' + it.id)
      return `<div class="bk ed" data-id="${esc(it.id)}"><form>${[
        ['title', 'Title'],
        ['author', 'Author'],
        ['year', 'Published'],
        ['edition', 'Edition'],
      ]
        .map(([k, l]) => `<div><label for="e-${k}">${l}</label><input id="e-${k}" value="${esc(it[k] || '')}" autocomplete="off"></div>`)
        .join(
          '',
        )}<div><button class="pri">Save details</button> <button type="button" class="ghost" data-a="cancel">Cancel</button></div></form></div>`;
    const o = it.bad ? 'disabled' : '',
      c = api.notes(it.id).length;
    return `<div class="bk" data-id="${esc(it.id)}"><button class="cv${it.cover || it.done ? '' : ' sk'}" data-a="open" ${o} tabindex="-1" aria-hidden="true">${it.cover ? `<img src="${esc(it.cover)}" alt="" loading="lazy" decoding="async">` : ''}</button><div><div class="tt"><a class="bt" ${it.bad ? '' : 'href="#" data-a="open"'}>${esc(it.title)}</a> <span class="bi">${icon('edit', `Edit details of ${it.title}`, 'Edit details', PENCIL)}${icon('move', `Move ${it.title} to another folder`, 'Move to another folder', 'M3 19V5h6.500l2 2.500H21V19zM8 13.300h7.500M12.500 10.300l3 3-3 3')}${icon('remove', `Remove ${it.title} from ${f.name}`, 'Remove from this folder\nYour file stays where it is.', TRASH)}</span></div><small>${esc(it.bad || it.note || (it.count ? it.count + ' pages' : 'Loading…'))}</small></div><span data-k="By">${val(it.author, it)}</span><span data-k="Published">${val(it.year, it)}</span><span data-k="Edition">${val(it.edition, it)}</span><span data-k="Notes">${c ? `<button class="ghost nb" data-a="notes" ${o} aria-label="View ${c === 1 ? '1 note' : c + ' notes'}">${c === 1 ? '1 note' : c + ' notes'}</button>` : '<span class="nf">None</span>'}</span><div class="bx"><button class="pri" data-a="open" ${o}>Read</button></div></div>`;
  }
  /* remember details and covers, so the list is complete as soon as the app opens */
  function remember() {
    const small = async (i) => {
      if (!i.cover?.startsWith('data:')) return i.cover || '';
      const m = new Image();
      m.src = i.cover;
      await m.decode();
      const c = document.createElement('canvas');
      c.width = Math.min(COVER, m.width);
      c.height = Math.round((c.width * m.height) / m.width);
      c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.7);
    };
    const l = items.filter((i) => !i.bad && i.count).slice(0, 500);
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
      `${it.cover ? `<img src="${esc(it.cover)}" alt="Cover of ${esc(it.title)}">` : ''}<div><h1>${esc(it.title)}</h1><dl>${[
        ['Author', it.author],
        ['Published', it.year],
        ['Edition', it.edition],
        ['Pages', it.count],
      ]
        .filter((x) => x[1])
        .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
        .join('')}</dl><button class="w" id="nr">Read this book</button></div>`;
    $('nr').onclick = () => go(it);
    drawNotes();
  }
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
          lead = n.kind && n.kind !== 'book' ? n.label + (first ? ': ' + first.content : '') : n.text || first?.content || '',
          parts = [lead, n.text, ...n.msgs.map((m) => m.content)].map(plain);
        return { n, lead: n.show && !q ? n.show : lead, parts, hay: [n.name, n.sec, n.label, ...parts].join(' ').toLowerCase() };
      })
      .filter((x) => ws.every((w) => x.hay.includes(w)));
    const when = (n) => +n.id.slice(1) || 0;
    l.sort((a, b) => ($('no').value === 'new' ? when(b.n) - when(a.n) : a.n.page - b.n.page || a.n.y - b.n.y));
    $('nc2').textContent = q ? `${l.length} of ${all.length} notes` : all.length === 1 ? '1 note' : all.length + ' notes';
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
          } else {
            t = t.length > 260 ? t.slice(0, 260) + '…' : t;
            if (t.split('$').length % 2 === 0) t = t.slice(0, t.lastIndexOf('$')) + '…';
            h = api.md(t);
          }
          return `<button class="nn" data-n="${esc(n.id)}"><b>${mark(n.name || 'Untitled note')}</b><span>${h}</span><small>Page ${esc(n.pl)}${n.sec ? ', ' + mark(n.sec) : ''}</small></button>`;
        })
        .join('') ||
      `<p class="nf">${all.length ? 'No notes match that search.' : 'No notes in this book yet. Open it, ask a question, then choose Save note.'}</p>`;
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
    const l = items
      .filter((i) => !q || [i.title, i.author, i.year, i.edition].join(' ').toLowerCase().includes(q))
      .sort((a, b) =>
        k === 'year'
          ? (+b.year || 0) - (+a.year || 0)
          : k === 'author'
            ? last(a.author).localeCompare(last(b.author))
            : a.title.replace(/^(a|an|the)\s/i, '').localeCompare(b.title.replace(/^(a|an|the)\s/i, '')),
      );
    $('bl').innerHTML =
      folders
        .map((f) => [f, l.filter((i) => f.ids.includes(i.id))])
        .filter(([f, books]) => !q || books.length || naming === f.id)
        .map(([f, books]) => section(f, books, q))
        .join('') || `<p class="nf">${folders.length ? 'No textbooks match.' : 'Your textbooks will be listed here.'}</p>`;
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
      onDisk: f.onDisk,
      problem: f.problem,
      ids: [...new Set(f.books.map((b) => make(b).id))],
    }));
    delete $('lm').dataset.done;
    items = found.folders
      .flatMap((f) => f.books)
      .map(make)
      .filter((i) => !seen.has(i.id) && seen.add(i.id))
      .map((i) => {
        const same = now.get(i.id);
        if (same && same.done && !same.bad) {
          same.file = i.file;
          return same;
        }
        const w = was.get(i.id);
        if (w?.cover && w.count) {
          for (const k of ['title', 'author', 'year', 'edition', 'cover', 'count']) i[k] = w[k];
          Object.assign(i, edits[i.id] || {});
          /* covers saved by older versions are too small for the grid, so those books are read again */
          i.done = w.wide === COVER;
        }
        return i;
      });
    if (editing && !folders.some((f) => f.ids.some((id) => editing === f.id + '|' + id))) editing = null;
    if (!folders.some((f) => f.id === naming)) naming = null;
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
        for (const el of $('bl').querySelectorAll('.bk:not(.ed)')) if (el.dataset.id === it.id) el.outerHTML = row(it, folderOf(el));
      },
      say = () => {
        $('lm').innerHTML = `<span class="spin"></span>Reading details, ${n} of ${todo.length}`;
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
    list(added.library);
    const f = [...$('bl').children].find((e) => e.dataset.id === added.folder),
      el = [...(f?.querySelectorAll('.bk') || [])].find((e) => e.dataset.id === added.book);
    (el || f)?.scrollIntoView({ block: el ? 'nearest' : 'start' });
  }
  async function pickFolder() {
    const added = await Fermat.library.pickFolder();
    if (added) reveal(added);
  }
  /* a book is chosen first, then the folder to keep it in */
  async function pickBook() {
    const f = await Fermat.library.pickBook();
    if (f) chooseFolder(fromName(f.name).title || f.name);
  }
  function chooseFolder(title, move = null) {
    moving = move;
    const others = folders.filter((f) => f !== move?.from);
    $('adh').textContent = move ? 'Move to a folder' : 'Add to a folder';
    $('ado').textContent = move ? 'Move textbook' : 'Add textbook';
    $('adb').textContent = title;
    $('adf').innerHTML = '';
    for (const { id, name } of others) $('adf').add(new Option(name, id));
    $('adf').add(new Option('New folder', ''));
    $('adt').value = '';
    fresh();
    if (!$('adding').open) $('adding').showModal();
    $(others.length ? 'adf' : 'adt').focus();
  }
  function fresh() {
    $('adn').hidden = !!$('adf').value;
    $('adt').required = !$('adf').value;
  }
  async function folderChosen() {
    const to = { folder: $('adf').value, name: $('adt').value };
    $('adding').close();
    if (!moving) return reveal(await Fermat.library.addBook(to));
    const { it, from } = moving,
      had = new Set(folders.map((f) => f.id));
    list(await Fermat.library.moveBook(from.id, it.id, to));
    const into = folders.find((f) => (to.folder ? f.id === to.folder : !had.has(f.id)));
    offerUndo(`Moved ${it.title} to ${into.name}.`);
  }
  async function removeBook(it, f) {
    list(await Fermat.library.removeBook(f.id, it.id));
    offerUndo(`Removed ${it.title} from ${f.name}. Your file and notes are kept.`);
  }
  function toast(text, undo = false) {
    $('lu').hidden = false;
    $('lub').hidden = !undo;
    $('lu').querySelector('span').textContent = text;
  }
  function offerUndo(text) {
    toast(text, true);
    $('lub').focus();
  }
  /* rename or remove a folder. Only the list changes, never the files */
  async function folderAction(what, f) {
    if (what === 'open') {
      const problem = await Fermat.library.openFolder(f.id);
      if (problem) toast(Lib.cannotOpen(f.name, FILES));
      return;
    }
    naming = what === 'rename' ? f.id : null;
    if (what !== 'remove') {
      draw();
      if (naming) $('fname').select();
      else focusFolder(f.id);
      return;
    }
    list(await Fermat.library.removeFolder(f.id));
    offerUndo(`Removed ${f.name}. Your files and notes are kept.`);
  }
  const focusFolder = (id) =>
    [...$('bl').children]
      .find((e) => e.dataset.id === id)
      ?.querySelector('[data-f=rename]')
      ?.focus();
  async function rename(f) {
    const now = await Fermat.library.renameFolder(f.id, $('fname').value);
    naming = null;
    $('lu').hidden = true;
    list(now);
    focusFolder(f.id);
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
    Fermat.library.list().then(list);
    /* files can be added or removed while the app is open */
    addEventListener('focus', async () => {
      if ($('lib').hidden) return;
      const f = await Fermat.library.list();
      if (f.changed) list(f);
    });
    for (const [id, pick] of [
      ['bf', pickFolder],
      ['b1', pickBook],
    ])
      $(id).onclick = () => {
        $('addm').hidePopover();
        pick();
      };
    $('adf').addEventListener('change', () => {
      fresh();
      /* the list takes the focus back as it closes */
      if (!$('adf').value) setTimeout(() => $('adt').focus());
    });
    $('adding').addEventListener('submit', (e) => {
      e.preventDefault();
      folderChosen();
    });
    $('adc').onclick = $('adding').querySelector('.x').onclick = () => $('adding').close();
    $('lux').onclick = () => ($('lu').hidden = true);
    $('lub').onclick = async () => {
      $('lu').hidden = true;
      list(await Fermat.library.undo());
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
    $('ls').addEventListener('change', draw);
    $('bl').addEventListener('click', (e) => {
      const act = e.target.closest('[data-f]');
      if (act) return folderAction(act.dataset.f, folderOf(act));
      const b = e.target.closest('[data-a]');
      if (!b) return;
      e.preventDefault();
      const it = bookOf(b);
      if (b.dataset.a === 'open') go(it);
      else if (b.dataset.a === 'notes') showNotes(it);
      else if (b.dataset.a === 'move') chooseFolder(it.title, { it, from: folderOf(b) });
      else if (b.dataset.a === 'remove') removeBook(it, folderOf(b));
      else {
        editing = b.dataset.a === 'edit' ? folderOf(b).id + '|' + it.id : null;
        draw();
        if (editing) $('e-title').focus();
      }
    });
    $('bl').addEventListener('submit', (e) => {
      e.preventDefault();
      if (e.target.matches('.fn')) return rename(folderOf(e.target));
      const it = bookOf(e.target),
        v = {};
      for (const k of ['title', 'author', 'year', 'edition']) v[k] = $('e-' + k).value.trim();
      v.title ||= it.title;
      Object.assign(it, v);
      keep(it);
      remember();
      editing = null;
      draw();
    });
  }
  return {
    start,
    open: openPdf,
    pickFolder,
    pickBook,
    say: (t) => msg(t),
    cannotOpen: (name) => `Fermat could not open ${name}. It may have been moved, renamed or disconnected.`,
    refresh: () => {
      if (showing) drawNotes();
      else draw();
    },
  };
})();
