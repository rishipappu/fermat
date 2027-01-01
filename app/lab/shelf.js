/* The page of labs, laid out like the page of textbooks: folders, a list or a grid, search and sorting.
   The folders are real ones inside the labs folder, with one .flab file for each lab. */
const Shelf = (() => {
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`,
    NEW = '/new';
  const D = {
    dots: 'M5 12h.010M12 12h.010M19 12h.010',
    fold: 'M9 6l6 6-6 6',
    edit: 'M4 20l1-5L16.500 3.500l4 4L9 19z M14 6l4 4',
    move: 'M3 19V5h6.500l2 2.500H21V19zM8 13.300h7.500M12.500 10.300l3 3-3 3',
    trash: 'M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500',
    save: 'M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14',
    show: 'M3 19V5h6.500l2 2.500H21V19z',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    plus: 'M12 5v14M5 12h14',
    add: 'M3 19V5h6.500l2 2.500H21V19zM12 16.500v-6M9 13.500h6',
  };
  const el = $('home'),
    bl = $('hbl');
  let only = null /* the one folder that is shown */,
    editing = null,
    naming = null,
    closed = new Set(Keep.get('folded', []));
  const all = () => Labs.list(),
    named = (l) => l.title || tr('Untitled lab');
  const order = (a, b) => a.localeCompare(b, undefined, { numeric: true });
  const folders = () => [...Labs.folders].sort(order);
  /* what the computer makes of a change, or a message when it could not be made */
  async function attempt(run) {
    try {
      const done = await run();
      Labs.refresh();
      return { done };
    } catch (e) {
      Labs.refresh();
      draw();
      toast(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
      return null;
    }
  }
  const make = async (name) => (await attempt(() => Fermat.labs.createFolder(name)))?.done;
  const change = (id, o) => Labs.put({ ...Labs.find(id), ...o }) || toast(tr('That change could not be saved.'));
  const count = (n) => tr.n('{n} lab', '{n} labs', n);

  /* ---- drawing ---- */
  const when = (t) => {
    const d = new Date(t),
      n = new Date();
    return d.toDateString() === n.toDateString()
      ? tr('Today')
      : d.toLocaleDateString(LANGUAGE, { month: 'short', day: 'numeric', ...(d.getFullYear() !== n.getFullYear() && { year: 'numeric' }) });
  };
  const time = (t) =>
    t
      ? `<time datetime="${new Date(t).toISOString()}" title="${esc(new Date(t).toLocaleString(LANGUAGE))}">${esc(when(t))}</time>`
      : `<span class="nf">${tr('Not yet')}</span>`;
  /* what kind of tab it is when there is one, else only how many there are */
  const kinds = (l) => l.items.filter((i) => App.TOOLS[i.tool] && !i.start);
  const tabs = (l) => {
    const t = kinds(l);
    return t.length > 1 ? tr.n('{n} tab', '{n} tabs', t.length) : t.length ? App.TOOLS[t[0].tool].name : '';
  };
  /* for the search, every kind there is */
  const allTabs = (l) =>
    kinds(l)
      .map((i) => App.TOOLS[i.tool].name)
      .join(' ');
  /* the picture of a lab: the open work if there is any, else the document */
  const isModel = (t) => t === '2d' || t === '3d' || t === 'concept';
  const look = (l) =>
    [l.items[l.cur], ...l.items].find(
      (i) => i && isModel(i.tool) && i.models?.some((m) => m.layers?.length || (m.exprs?.length && Rows.drawn(m).exprs.length)),
    );
  function pic(l) {
    const w = [l.items[l.cur], ...l.items].find((i) => i && (i.proof || i.board?.els?.length || i.plan?.length));
    if (look(l)) return '<canvas aria-hidden="true"></canvas>';
    if (w)
      return w.proof
        ? `<span class="pg paper">${w.tex ? TexDoc.render(w.proof).html : rich(w.proof.slice(0, 700))}</span>`
        : w.board?.els?.length
          ? `<span class="bdp">${Board.thumb(w.board)}</span>`
          : `<span class="pg">${w.plan.map((s) => `<p>${rich(s.t, true)}</p>`).join('')}</span>`;
    if (/^data:image\/jpeg;base64,[\w+/=]+$/.test(l.doc?.thumb || '')) return `<img src="${l.doc.thumb}" alt="">`;
    if (l.doc) return `<span class="pg">${rich((l.doc.text || l.doc.name).slice(0, 900))}</span>`;
    return `<span class="none">${svg('M9 3h6M10 3v6l-5.500 9.500a1.700 1.700 0 0 0 1.500 2.500h12a1.700 1.700 0 0 0 1.500-2.500L14 9V3M7.500 15h9')}</span>`;
  }
  /* models are drawn when they come into view, so a long list opens quickly */
  const seen = new IntersectionObserver(
    (list) => {
      for (const e of list)
        if (e.isIntersecting) {
          seen.unobserve(e.target);
          const l = all().find((x) => x.id === e.target.closest('.bk')?.dataset.id),
            m = l && look(l);
          if (m)
            try {
              Model.thumb(e.target, m);
            } catch {}
        }
    },
    { root: el, rootMargin: '200px' },
  );
  const cell = (k, html, none = tr('None')) => `<span data-k="${k}">${html || `<span class="nf">${none}</span>`}</span>`;
  function row(l) {
    if (editing === l.id)
      return `<div class="bk ed" data-id="${esc(l.id)}"><form><div><label for="he-t">${tr('Title')}</label><input id="he-t" maxlength="80" autocomplete="off" value="${esc(l.title || '')}"></div><div class="wide"><label for="he-d">${tr('Description')}</label><input id="he-d" maxlength="300" autocomplete="off" value="${esc(l.desc || '')}"></div><div><button class="pri">${tr('Save details')}</button> <button type="button" class="gh" data-a="cancel">${tr('Cancel')}</button></div></form></div>`;
    const t = tabs(l);
    return `<div class="bk" data-id="${esc(l.id)}"><button class="cv pv" data-a="open" tabindex="-1" aria-hidden="true">${pic(l)}</button><div><a class="bt" href="#" data-a="open">${esc(named(l))}</a><small>${esc(l.desc || tr('No description'))}</small></div>${cell('Document', l.doc && esc(l.doc.name))}${cell('Tabs', esc(t))}${cell('Saved', time(l.savedAt || l.updated))}<button class="mo" data-a="menu" aria-haspopup="menu" aria-label="${tr('Options for {x}', { x: esc(named(l)) })}" title="${tr('Options')}">${svg(D.dots)}</button></div>`;
  }
  const HEAD = `<div class="bh" aria-hidden="true">${[tr('Preview'), tr('Title'), tr('Document'), tr('Tabs'), tr('Last saved'), ''].map((t) => `<span>${t}</span>`).join('')}</div>`;
  function section(f, list, total, q, folds) {
    const open = !folds || !closed.has(f),
      name = f || tr('Not in a folder');
    const head =
      naming === f && f
        ? `<form class="fn"><label class="sr" for="hname">${tr('Folder name')}</label><input id="hname" maxlength="80" autocomplete="off" value="${esc(f)}"><button class="pri">${tr('Save')}</button><button type="button" class="gh" data-f="cancel">${tr('Cancel')}</button></form>`
        : `<h3>${folds ? `<button class="fb" data-f="fold" aria-expanded="${open}">${svg(D.fold)}${esc(name)}</button>` : esc(name)}</h3>${f ? `<button class="mo" data-f="menu" aria-haspopup="menu" aria-label="${tr('Options for {f}', { f: esc(f) })}" title="${tr('Folder options')}">${svg(D.dots)}</button>` : ''}<small>${q ? tr('{n} of {all}', { n: list.length, all: count(total) }) : count(total)}</small>`;
    return `<section class="fo" data-id="${esc(f)}" aria-label="${esc(name)}"><div class="fh">${head}</div>${!open ? '' : list.length ? `<div class="bks">${list.map(row).join('')}</div>` : total ? '' : `<p class="nf">${tr('There are no labs in this folder.')}</p>`}</section>`;
  }
  function draw() {
    const q = $('hq').value.trim().toLowerCase(),
      words = q.split(/\s+/).filter(Boolean),
      labs = all(),
      names = folders(),
      by = $('hsort').value;
    if (only !== null && only !== '' && !names.includes(only)) only = null;
    const has = (s) => words.every((w) => s.toLowerCase().includes(w)),
      saved = (l) => l.savedAt || l.updated;
    labs.sort((a, b) => (by === 'title' ? order(named(a), named(b)) : by === 'new' ? b.created - a.created : saved(b) - saved(a)));
    const loose = labs.some((l) => !l.folder),
      list = [...names, ...(loose ? [''] : [])];
    seen.disconnect();
    bl.innerHTML = list
      .filter((f) => q || only === null || f === only)
      .map((f) => {
        const own = labs.filter((l) => (l.folder || '') === f);
        return [
          f,
          own.filter((l) => !q || has([f, l.title, l.desc, l.doc?.name, allTabs(l), ...l.items.map((i) => i.prob)].join(' '))),
          own.length,
        ];
      })
      .filter(([f, l]) => !q || l.length || has(f))
      .map(([f, l, n]) =>
        f || names.length
          ? section(f, l, n, q, !q && only === null)
          : `<section class="fo" data-id="" aria-label="${tr('Your labs')}"><div class="bks">${l.map(row).join('')}</div></section>`,
      )
      .join('');
    if (bl.querySelector('.bks')) bl.insertAdjacentHTML('afterbegin', HEAD);
    bl.querySelectorAll('canvas').forEach((c) => seen.observe(c));
    const lost = Labs.bad.map((b) => tr('{name} could not be opened. {why}', b)).join(' ');
    $('hm').textContent = Labs.problem
      ? Labs.problem
      : bl.querySelector('.fo')
        ? lost
        : lost && !q
          ? lost
          : q
            ? tr('No labs or folders match “{x}”.', { x: $('hq').value.trim() })
            : tr('You have no labs yet. Start one with New lab, or open a lab file.');
    const entry = (id, name, n) =>
      `<button ${id === null ? '' : `data-id="${esc(id)}"`} aria-current="${!q && only === id}"><span>${esc(name)}</span><small>${n}</small></button>`;
    $('hfl').innerHTML =
      entry(null, tr('All labs'), labs.length) +
      names.map((f) => entry(f, f, labs.filter((l) => l.folder === f).length)).join('') +
      `<button data-new>${svg(D.plus)}<span>${tr('New folder')}</span></button>`;
    $('hfold').hidden = !!q || only !== null || list.length < 2;
    $('hfold').textContent = list.some((f) => !closed.has(f)) ? tr('Collapse all') : tr('Expand all');
    const grid = Keep.get('labview') === 'grid';
    el.classList.toggle('grid', grid);
    for (const b of $('hvw').children) b.setAttribute('aria-pressed', (b.dataset.v === 'grid') === grid);
  }
  const rowOf = (id) => [...bl.querySelectorAll('.bk')].find((e) => e.dataset.id === id),
    sectionOf = (f) => [...bl.querySelectorAll('.fo')].find((e) => e.dataset.id === f);
  const focusRow = (id) => (rowOf(id)?.querySelector('.mo') || $('new')).focus();

  /* ---- choosing a folder in a window ---- */
  const picker = (now) =>
    `<label for="lf0">${tr('Folder')}</label><select id="lf0" name="folder"><option value="${NEW}">${tr('+ New folder')}</option><option value="" ${now ? '' : 'selected'}>${tr('No folder')}</option>${folders()
      .map((f) => `<option value="${esc(f)}" ${f === now ? 'selected' : ''}>${esc(f)}</option>`)
      .join(
        '',
      )}</select><div id="lfn" hidden><label for="lfn0">${tr('New folder name')}</label><input id="lfn0" name="folderName" maxlength="80" autocomplete="off"></div>`;
  const wire = () => {
    $('lf0').onchange = () => {
      const on = $('lf0').value === NEW;
      $('lfn').hidden = !on;
      if (on) setTimeout(() => $('lfn0').focus());
    };
  };
  const chosen = async (r) => (r.folder === NEW ? (await make(r.folderName)) || '' : r.folder || '');

  /* ---- what the menus do ---- */
  async function move(l) {
    const p = ask$({
      title: tr('Move to a folder'),
      body: `<p>${esc(named(l))}</p>${picker(l.folder)}`,
      focus: 'lf0',
      buttons: [
        ['no', tr('Cancel')],
        ['ok', tr('Move lab'), 'pri'],
      ],
    });
    wire();
    const r = await p,
      was = l.folder || '';
    if (r.did !== 'ok') return focusRow(l.id);
    const to = await chosen(r);
    if (to === was) return focusRow(l.id);
    if (!(await attempt(() => Fermat.labs.move(l.id, to)))) return;
    closed.delete(to);
    draw();
    focusRow(l.id);
    toast(
      to ? tr('Moved {title} to {name}.', { title: named(l), name: to }) : tr('Moved {title} out of its folder.', { title: named(l) }),
      async () => {
        if (await attempt(() => Fermat.labs.move(l.id, was))) draw();
      },
    );
  }
  async function remove(l) {
    const r = await ask$({
      title: tr('Delete “{x}”?', { x: named(l) }),
      body: `<p>${tr('Its file moves to the {BIN}, so you can still get it back from there.', { BIN })}</p>`,
      buttons: [
        ['no', tr('Cancel')],
        ['ok', tr('Delete'), 'pri'],
      ],
    });
    if (r.did !== 'ok') return focusRow(l.id);
    await App.drop(l);
    Labs.refresh();
    draw();
    $('new').focus();
  }
  async function newFolder() {
    const r = await ask$({
      title: tr('New folder'),
      body: `<label for="lfn0">${tr('Folder name')}</label><input id="lfn0" name="folderName" maxlength="80" autocomplete="off">`,
      focus: 'lfn0',
      buttons: [
        ['no', tr('Cancel')],
        ['ok', tr('Make folder'), 'pri'],
      ],
    });
    if (r.did !== 'ok') return $('hfl').querySelector('[data-new]').focus();
    const name = await make(r.folderName);
    if (!name) return;
    only = name;
    $('hq').value = '';
    draw();
    $('hfl').querySelector('[aria-current=true]').focus();
  }
  async function rename(f, name) {
    naming = null;
    if (name.trim() && name.trim() !== f) {
      const to = (await attempt(() => Fermat.labs.renameFolder(f, name)))?.done;
      if (!to) return;
      if (closed.delete(f)) (closed.add(to), Keep.set('folded', [...closed]));
      if (only === f) only = to;
      f = to;
    }
    draw();
    sectionOf(f)?.querySelector('[data-f=menu]')?.focus();
  }
  async function removeFolder(f) {
    const inside = (await attempt(() => Fermat.labs.contents(f)))?.done;
    if (!inside) return;
    const things = [
      ...(inside.labs ? [count(inside.labs)] : []),
      ...(inside.others ? [tr.n('{n} other file', '{n} other files', inside.others)] : []),
    ].join(tr(' and '));
    const r = things
      ? await ask$({
          title: tr('Delete “{f}”?', { f }),
          body: `<p>${tr('The folder moves to the {BIN} with {things} in it. You can still get it back from there.', { BIN, things })}</p>`,
          buttons: [
            ['no', tr('Cancel')],
            ['ok', tr('Delete'), 'pri'],
          ],
        })
      : { did: 'ok' };
    if (r.did !== 'ok') return sectionOf(f)?.querySelector('[data-f=menu]')?.focus();
    if (!(await attempt(() => Fermat.labs.removeFolder(f)))) return;
    closed.delete(f);
    if (only === f) only = null;
    draw();
    $('new').focus();
    if (!things)
      toast(tr('Deleted {f}.', { f }), async () => {
        await make(f);
        draw();
      });
  }

  /* ---- lab files ---- */
  async function twin(l) {
    const files = {};
    for (const k of [...(l.doc?.file ? ['doc:' + l.doc.file] : []), ...Figs.ids(l.items).map((x) => 'img:' + x)]) {
      const f = await Files.get(k);
      if (f) files[k] = f;
    }
    const c = Flab.renamed({ lab: l, files }),
      now = Date.now();
    Object.assign(c.lab, { title: tr('{title} (copy)', { title: named(l) }).slice(0, 80), created: now, updated: now, savedAt: now });
    for (const [k, f] of Object.entries(c.files)) await Files.set(k, f);
    if (!Labs.put(c.lab)) return toast(tr('The copy could not be saved.'));
    Labs.refresh();
    draw();
    focusRow(c.lab.id);
  }
  async function save(l) {
    try {
      const name = await Fermat.labs.saveCopy(l.id);
      if (name) toast(tr('Saved {name}.', { name }));
    } catch {
      toast(tr('The file could not be saved. Try again.'));
    }
  }
  const isLab = (f) => /\.flab$/i.test(f.name),
    isDoc = (f) => /\.(pdf|txt|md|tex)$/i.test(f.name);
  /* files can be dropped anywhere on this page */
  el.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('Files')) (e.preventDefault(), (e.dataTransfer.dropEffect = 'copy'), el.classList.add('over'));
  });
  el.addEventListener('dragleave', (e) => {
    if (!el.contains(e.relatedTarget)) el.classList.remove('over');
  });
  el.addEventListener('drop', async (e) => {
    e.preventDefault();
    el.classList.remove('over');
    const l = [...e.dataTransfer.files],
      own = l.filter(isLab);
    if (own.length) App.opened(await Fermat.labs.drop(own, only || ''));
    else if (l[0] && isDoc(l[0])) App.make(l[0]);
    else if (l.length) toast(tr('Drop a lab file, or a homework file: PDF, Markdown, LaTeX or text.'));
  });

  /* ---- buttons ---- */
  const labMenu = (l) => [
    [
      tr('Edit details'),
      () => {
        editing = l.id;
        draw();
        $('he-t').focus();
      },
      '',
      D.edit,
    ],
    [tr('Move to another folder'), () => move(l), '', D.move],
    [tr('Duplicate'), () => twin(l), '', D.copy],
    [
      tr('Show in {FILES}', {
        FILES: /Mac/.test(navigator.userAgent)
          ? tr('Finder')
          : /Win/.test(navigator.userAgent)
            ? tr('File Explorer')
            : tr('your file manager'),
      }),
      () => attempt(() => Fermat.labs.show(l.id)),
      '',
      D.show,
    ],
    [tr('Save a copy (.flab)'), () => save(l), '', D.save],
    [tr('Delete'), () => remove(l), '', D.trash],
  ];
  bl.onclick = (e) => {
    const f = e.target.closest('[data-f]'),
      b = e.target.closest('[data-a]');
    if (f) {
      const id = f.closest('.fo').dataset.id,
        a = f.dataset.f;
      if (a === 'menu')
        return menu(f, [
          [
            tr('Rename folder'),
            () => {
              naming = id;
              draw();
              $('hname').select();
            },
            '',
            D.edit,
          ],
          [tr('Delete folder'), () => removeFolder(id), '', D.trash],
        ]);
      if (a === 'fold') {
        closed.has(id) ? closed.delete(id) : closed.add(id);
        Keep.set('folded', [...closed]);
        draw();
        return sectionOf(id).querySelector('[data-f=fold]').focus();
      }
      naming = null;
      draw();
      return sectionOf(id).querySelector('[data-f=menu]').focus();
    }
    if (!b) return;
    e.preventDefault();
    const l = all().find((x) => x.id === b.closest('.bk').dataset.id);
    if (b.dataset.a === 'open') return App.enter(l);
    if (b.dataset.a === 'menu') return menu(b, labMenu(l));
    editing = null;
    draw();
    focusRow(l.id);
  };
  bl.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.matches('.fn')) return rename(e.target.closest('.fo').dataset.id, $('hname').value);
    const id = editing;
    change(id, { title: $('he-t').value.trim(), desc: $('he-d').value.trim() });
    editing = null;
    draw();
    focusRow(id);
  });
  bl.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !(editing || naming)) return;
    const id = editing,
      f = naming;
    editing = naming = null;
    draw();
    id ? focusRow(id) : sectionOf(f)?.querySelector('[data-f=menu]')?.focus();
  });
  $('hfl').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('new' in b.dataset) return newFolder();
    only = b.dataset.id ?? null;
    editing = naming = null;
    $('hq').value = '';
    draw();
    $('hfl').querySelector('[aria-current=true]').focus();
  };
  $('hfold').onclick = () => {
    const l = [...folders(), ''],
      shut = l.some((f) => !closed.has(f));
    closed = new Set(shut ? l : []);
    Keep.set('folded', [...closed]);
    draw();
  };
  $('hq').oninput = draw;
  $('hsort').value = Keep.get('labsort', 'saved');
  $('hsort').onchange = () => {
    Keep.set('labsort', $('hsort').value);
    draw();
  };
  $('hvw').onclick = (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (v) (Keep.set('labview', v), draw());
  };
  return {
    draw,
    save,
    picker,
    wire,
    chosen,
    make,
    get only() {
      return only || '';
    },
    start() {
      editing = naming = null;
      $('hq').value = '';
      draw();
    },
  };
})();
