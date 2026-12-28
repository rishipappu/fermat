/* Shared helpers, saved labs, files and the Lab's own settings. */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const copy = (x) => JSON.parse(JSON.stringify(x));
const uid = () => Math.random().toString(36).slice(2, 10);
const CROSS = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';

/* ---- text with formulas ---- */
const texHtml = (s, block, strict) => {
  try {
    return katex.renderToString(s, { displayMode: block, throwOnError: !!strict });
  } catch (e) {
    if (strict) throw e;
    return esc(block ? `$$${s}$$` : `$${s}$`);
  }
};
/* the parts of a written text: headings, lists, tables, figures and paragraphs */
function Blocks(md) {
  return String(md)
    .trim()
    .split(/\n\s*\n/)
    .filter((b) => b.trim())
    .map((b) => {
      b = b.trim();
      const L = b.split('\n').map((l) => l.trim()),
        f = /^!\[([\s\S]*)\]\(img:([\w-]+)(?:\|(\d+))?\)$/.exec(b);
      if (f) return { t: 'fig', s: f[1], id: f[2], w: Math.min(100, Math.max(20, +(f[3] || 60))) };
      if (/^#+ /.test(b)) return { t: 'h', s: b.replace(/^#+ /, '') };
      if (L.length > 1 && L.every((l) => /^\|.*\|$/.test(l))) {
        const rows = L.filter((l) => !/^\|[\s:|-]+\|$/.test(l) || !l.includes('-')).map((l) =>
            l
              .slice(1, -1)
              .split('|')
              .map((c) => c.trim().replace(/&#124;/g, '|')),
          ),
          n = Math.max(...rows.map((r) => r.length));
        return { t: 'table', rows: rows.map((r) => [...r, ...Array(n - r.length).fill('')]) };
      }
      if (L.every((l) => /^[-*] /.test(l))) return { t: 'ul', items: L.map((l) => l.slice(2)) };
      if (L.every((l) => /^\d+[.)] /.test(l))) return { t: 'ol', items: L.map((l) => l.replace(/^\d+[.)] /, '')) };
      return { t: 'p', s: L.join(' ') };
    });
}
Blocks.text = (b) =>
  b.t === 'fig'
    ? `![${b.s}](img:${b.id}|${b.w})`
    : b.t === 'h'
      ? `## ${b.s}`
      : b.t === 'table'
        ? b.rows
            .map(
              (r, i) =>
                `| ${r.map((c) => c.replace(/\$[^$]+\$/g, (m) => m.replace(/\|/g, '\\vert ')).replace(/\|/g, '&#124;')).join(' | ')} |${i ? '' : `\n|${'---|'.repeat(r.length)}`}`,
            )
            .join('\n')
        : b.t === 'ul'
          ? b.items.map((x) => `- ${x}`).join('\n')
          : b.t === 'ol'
            ? b.items.map((x, i) => `${i + 1}. ${x}`).join('\n')
            : b.s;
/* tells screen readers where a line between two parts of the window is */
function measure(grip, now, min, max) {
  for (const [k, v] of Object.entries({ now, min, max })) grip.setAttribute(`aria-value${k}`, Math.round(v));
}
function rich(text, inline) {
  const kept = [],
    keep = (h) => `\u0001${kept.push(h) - 1}\u0001`;
  let s = String(text)
    .replace(/\u0001/g, '')
    .replace(/\\\$/g, () => keep('$'))
    .replace(/```\w*\n?([\s\S]*?)(```|$)/g, (_, c) => '\n\n' + keep(`<pre>${esc(c.trimEnd())}</pre>`) + '\n\n')
    .replace(/`([^`\n]+)`/g, (_, c) => keep(`<code>${esc(c)}</code>`))
    .replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_, a, b) => keep(texHtml(a ?? b, true)))
    .replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)|\$ ([^$\n]+?) \$|\\\((.+?)\\\)/g, (_, a, b, c) => keep(texHtml(a ?? b ?? c, false)));
  s = esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  const back = (h) => h.replace(/\u0001(\d+)\u0001/g, (_, i) => kept[i]);
  if (inline) return back(s);
  return back(
    s
      .split(/\n\s*\n/)
      .map((b) => {
        const L = b.trim().split('\n');
        if (!b.trim()) return '';
        if (L.every((l) => /^\s*[-*] /.test(l))) return `<ul>${L.map((l) => `<li>${l.replace(/^\s*[-*] /, '')}</li>`).join('')}</ul>`;
        if (L.every((l) => /^\s*\d+[.)] /.test(l)))
          return `<ol start="${parseInt(L[0])}">${L.map((l) => `<li>${l.replace(/^\s*\d+[.)] /, '')}</li>`).join('')}</ol>`;
        const [x] = Blocks(b);
        if (x.t === 'table')
          return `<table>${x.rows.map((r) => `<tr>${r.map((c) => `<td>${c.replace(/&amp;#124;/g, '|')}</td>`).join('')}</tr>`).join('')}</table>`;
        if (x.t === 'fig')
          return `<figure style="--w:${x.w}%">${Figs.src(x.id) ? `<img src="${Figs.src(x.id)}" alt="">` : '[Figure]'}<figcaption>${x.s}</figcaption></figure>`;
        if (/^\u0001\d+\u0001$/.test(b.trim())) return b.trim();
        return `<p>${b
          .trim()
          .replace(/^#+ (.*)$/gm, '<b>$1</b>')
          .replace(/\n/g, ' ')}</p>`;
      })
      .join(''),
  );
}
/* a letter set as math */
const GREEK = { θ: '\\theta', φ: '\\varphi', ρ: '\\rho', π: '\\pi', α: '\\alpha', β: '\\beta', λ: '\\lambda', μ: '\\mu' };
const letter = (k) => texHtml(GREEK[k] || k);
/* a selection as text, with its formulas as LaTeX */
function selected(root) {
  const s = getSelection();
  if (s.isCollapsed || !s.rangeCount || !root.contains(s.anchorNode)) return '';
  const box = document.createElement('div');
  box.append(s.getRangeAt(0).cloneContents());
  for (const k of box.querySelectorAll('.katex')) {
    const t = k.querySelector('annotation')?.textContent;
    t ? k.replaceWith(`$${t}$`) : k.remove();
  }
  return box.textContent.replace(/\s+/g, ' ').trim().slice(0, 1500);
}

/* ---- keeping things ---- */
/* the size of columns and other small choices */
const Keep = {
  all: store.get('lab') || {},
  get: (k, d) => Keep.all[k] ?? d,
  set(k, v) {
    if (v === undefined) delete Keep.all[k];
    else Keep.all[k] = v;
    store.set('lab', Keep.all);
  },
};
/* saved labs. The main process keeps each one in a file of its own */
const Labs = (() => {
  const all = Fermat.labs.load();
  let list = all || [];
  return {
    /* nothing was ever saved on this computer */
    first: !all,
    list: () => copy(list),
    find: (id) => copy(list.find((l) => l.id === id) || null),
    /* true when it was written */
    put(l) {
      if (!Fermat.labs.save(l.id, JSON.stringify(l))) return false;
      list = [copy(l), ...list.filter((x) => x.id !== l.id)];
      return true;
    },
    drop(id) {
      list = list.filter((l) => l.id !== id);
      Fermat.labs.remove(id);
    },
  };
})();
/* documents, pictures and fonts, as bytes. One that could not be written stays open until Fermat closes */
const Files = (() => {
  const mem = new Map();
  return {
    get: async (k) => mem.get(k) || (await Fermat.labs.readFile(k)),
    async set(k, bytes) {
      const ok = await Fermat.labs.writeFile(k, bytes).catch(() => false);
      if (!ok) mem.set(k, bytes);
      return ok;
    },
    del(k) {
      mem.delete(k);
      Fermat.labs.removeFile(k);
    },
  };
})();

/* figures in proofs, named {fig-id} in the LaTeX: pictures kept as files, and in memory while a lab is open */
const Figs = (() => {
  const mem = new Map(),
    OK = /^data:image\/(png|jpeg);base64,[\w+/=]+$/;
  const ids = (x) => [...new Set([...JSON.stringify(x ?? '').matchAll(/\(img:([\w-]+)|\{fig-(\w+)\}/g)].map((m) => m[1] || m[2]))];
  /* any picture becomes a PNG or JPEG of a sensible size */
  const redraw = (img, W = img.naturalWidth || 800, H = img.naturalHeight || 600) => {
    const s = Math.min(1, 1600 / Math.max(W, H)),
      c = document.createElement('canvas'),
      g = c.getContext('2d');
    c.width = W * s;
    c.height = H * s;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const u = c.toDataURL('image/png');
    return u.length < 900000 ? u : c.toDataURL('image/jpeg', 0.88);
  };
  return {
    ids,
    src: (id) => mem.get(id) || '',
    async read(f) {
      const u = URL.createObjectURL(f),
        i = new Image();
      try {
        i.src = u;
        await i.decode();
        return redraw(i);
      } finally {
        URL.revokeObjectURL(u);
      }
    },
    async add(url) {
      const id = uid();
      mem.set(id, url);
      (lab.figs ??= []).push(id);
      if (!(await Files.set('img:' + id, new TextEncoder().encode(url))))
        toast('The figure is in your proof, but it could not be saved on this computer.');
      return id;
    },
    async load(l) {
      await Promise.all(
        ids(l.items)
          .filter((id) => !mem.has(id))
          .map(async (id) => {
            const f = await Files.get('img:' + id),
              u = f ? new TextDecoder().decode(f) : '';
            if (OK.test(u)) mem.set(id, u);
          }),
      );
    },
    /* pictures that no saved text uses any more */
    tidy(l, kept) {
      const use = new Set(ids(kept));
      for (const id of new Set([...(l?.figs || []), ...ids(l)])) if (!use.has(id)) (Files.del('img:' + id), mem.delete(id));
    },
  };
})();

/* ---- message at the bottom, with undo ---- */
let undoIt, toastT;
function toast(text, back) {
  clearTimeout(toastT);
  undoIt = back;
  $('toast').hidden = !text;
  $('toast').firstElementChild.textContent = text;
  $('toast').lastElementChild.hidden = !back;
  if (text) toastT = setTimeout(() => ($('toast').hidden = true), back ? 12000 : 6000);
}
$('toast').lastElementChild.onclick = () => {
  const f = undoIt;
  toast('');
  f?.();
};

/* ---- a question in a window. Resolves to the value of the button, with the fields ---- */
function ask$({ title, body = '', buttons, focus }) {
  const d = $('dlg'),
    f = d.firstElementChild;
  f.innerHTML = `<h2>${esc(title)}</h2>${body}<div class="end">${buttons.map(([v, t, c]) => `<button value="${v}" class="${c || 'gh'}" ${v === 'no' ? 'formnovalidate' : ''}>${esc(t)}</button>`).join('')}</div>`;
  d.returnValue = 'no';
  d.showModal();
  (focus ? $(focus) : f.querySelector('.pri'))?.focus();
  return new Promise(
    (ok) =>
      (d.onclose = () =>
        ok({
          did: d.returnValue || 'no',
          ...Object.fromEntries(
            [...f.querySelectorAll('input,textarea')].filter((x) => x.type !== 'file').map((x) => [x.name, x.value.trim()]),
          ),
        })),
  );
}
/* Enter in a one-line field presses the main button, not the first one */
$('dlg').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('input')) {
    e.preventDefault();
    $('dlg').querySelector('.end .pri').click();
  }
});

/* a small menu under a button */
function menu(at, items) {
  const m = $('menu');
  m.innerHTML = items.map(([t, , c], i) => `<button role="menuitem" data-i="${i}" class="${c || ''}">${esc(t)}</button>`).join('');
  m.onclick = (e) => {
    const i = e.target.dataset.i;
    if (i !== undefined) (m.hidePopover(), items[i][1]());
  };
  m.showPopover();
  under(m, at);
  m.firstElementChild.focus();
}
function under(m, at) {
  const r = at.getBoundingClientRect(),
    b = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - b.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(r.bottom + 5, innerHeight - b.height - 8)) + 'px';
}
$('menu').onkeydown = (e) => {
  const l = [...$('menu').children],
    d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (d) (e.preventDefault(), l[(l.indexOf(document.activeElement) + d + l.length) % l.length].focus());
};

/* ---- settings ---- */
/* the theme, highlight color and font are the same as in the Reader. Only the LaTeX editor has settings of its own */
const Conf = { mono: 'Fira Code', msize: 14, nums: true, fonts: [], ...Keep.get('editor', {}) };
const PRESET = ['Fira Code', 'JetBrains Mono', 'Source Code Pro', 'IBM Plex Mono'],
  LOCAL = ['Consolas', 'Cascadia Code', 'Menlo', 'Monaco', 'SF Mono', 'Ubuntu Mono', 'Courier New'];
/* a font is on this computer when text in it is not the width of the font behind it */
const hasFont = (f) => {
  const g = document.createElement('canvas').getContext('2d'),
    w = (x) => ((g.font = `40px ${x}`), g.measureText('mmmiiiWWW==>{}').width);
  return ['serif', 'sans-serif'].every((b) => Math.abs(w(`"${f}", ${b}`) - w(b)) > 0.5);
};
const onLook = [];
function applyConf() {
  const r = document.documentElement;
  r.style.setProperty('--mono', `"${Conf.mono.replace(/["\\]/g, '')}", ui-monospace, Menlo, Consolas, monospace`);
  r.style.setProperty('--msize', Conf.msize + 'px');
  r.classList.toggle('nonums', !Conf.nums);
  $('th').title = $('th').ariaLabel = Theme.now() === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  $('aa').title = $('aa').ariaLabel = `Use a ${r.dataset.font === 'serif' ? 'sans-serif' : 'serif'} font beside your work`;
  onLook.forEach((f) => f());
}
function setConf(o) {
  Object.assign(Conf, o);
  Keep.set('editor', Conf);
  applyConf();
}
/* drawings take their colors from the page, so they are drawn again when those change */
new MutationObserver(applyConf).observe(document.documentElement, { attributeFilter: ['data-mode', 'data-colors', 'data-font'] });
/* fonts the reader uploaded */
const fontsReady = Promise.all(
  (Conf.fonts || []).map(async (n) => {
    const b = await Files.get('font:' + n);
    if (b)
      try {
        document.fonts.add(await new FontFace(n, b).load());
      } catch {}
  }),
);
$('ffile').onchange = async () => {
  const f = $('ffile').files[0];
  $('ffile').value = '';
  if (!f) return;
  const n = f.name
    .replace(/\.\w+$/, '')
    .replace(/["\\]/g, '')
    .slice(0, 60);
  try {
    const data = await f.arrayBuffer();
    document.fonts.add(await new FontFace(n, data).load());
    await Files.set('font:' + n, new Uint8Array(data));
    setConf({ mono: n, fonts: [...new Set([...Conf.fonts, n])] });
    drawEditor();
  } catch {
    $('fnote').textContent = 'That file could not be read as a font.';
  }
};

/* the part of the settings window about the LaTeX editor */
function drawEditor() {
  const opt = (l) =>
    l
      .map(
        (f) =>
          `<option value="${esc(f)}" ${f === Conf.mono ? 'selected' : ''}>${esc(f === 'Fira Code' ? 'Fira Code (default)' : f === 'ui-monospace' ? 'System mono' : f)}</option>`,
      )
      .join('');
  $('mf').innerHTML =
    `<optgroup label="Included">${opt(PRESET)}</optgroup><optgroup label="On this computer">${opt([...LOCAL.filter(hasFont), 'ui-monospace'])}</optgroup>${Conf.fonts.length ? `<optgroup label="Uploaded">${opt(Conf.fonts)}</optgroup>` : ''}`;
  $('ms').value = Conf.msize;
  $('ln0').checked = Conf.nums;
}
drawEditor();
$('mf').onchange = () => setConf({ mono: $('mf').value });
$('ms').onchange = () => setConf({ msize: ($('ms').value = Math.min(28, Math.max(10, +$('ms').value || 14))) });
$('ln0').onchange = () => setConf({ nums: $('ln0').checked });
$('fup').onclick = () => $('ffile').click();
$('set').onclick = () => Settings.open();
$('aa').onclick = () => {
  const font = document.documentElement.dataset.font === 'serif' ? 'sans' : 'serif';
  document.documentElement.dataset.font = font;
  store.set('font', font);
};
$('th').onclick = () => Theme.set(Theme.now() === 'dark' ? 'light' : 'dark');
function net() {
  const on = navigator.onLine;
  document.documentElement.classList.toggle('offline', !on);
  $('net').title = $('net').ariaLabel = on ? 'Online' : 'Offline. Your work still saves, but the assistant can’t answer';
}
addEventListener('online', net);
addEventListener('offline', net);
$('net').onclick = () => toast($('net').title + '.');
net();
