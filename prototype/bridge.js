/* The browser version of the bridge in src/preload.js, for the prototype on claude.ai.
   Notes and settings stay in this browser, books come from file pickers, and Claude answers without a key. */
{
  const KEYS = ['notes', 'edits', 'shelf', 'font', 'outlines', 'theme', 'view', 'highlight', 'highlightregular', 'colors', 'closed'];
  /* where earlier versions of the prototype kept the same things */
  const OLD = { notes: 'fermat-proto-2', edits: 'fermat-library-edits', outlines: 'fermat-outlines', font: 'fermat-font' };
  const read = (key) => {
    try {
      const text = localStorage.getItem('fermat.' + key) ?? localStorage.getItem(OLD[key]);
      return key === 'font' && /^(serif|sans)$/.test(text) ? text : (JSON.parse(text) ?? undefined);
    } catch {
      return undefined;
    }
  };
  function load() {
    const all = Object.fromEntries(KEYS.map((key) => [key, read(key)]).filter(([, value]) => value !== undefined));
    /* the sample notes went away with the sample books */
    if (Array.isArray(all.notes?.notes)) all.notes.notes = all.notes.notes.filter((n) => !(n.sample && n.msgs.every((m) => m.sample)));
    return all;
  }

  /* the chosen books are kept in this browser, so they are still listed after a reload */
  const wrap = (q) =>
    new Promise((ok, no) => {
      q.onsuccess = () => ok(q.result);
      q.onerror = () => no(q.error);
    });
  let dbp;
  const table = async (mode) => {
    dbp ??= new Promise((ok, no) => {
      const q = indexedDB.open('fermat-files', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('files');
      q.onsuccess = () => ok(q.result);
      q.onerror = () => no(q.error);
    });
    return (await dbp).transaction('files', mode).objectStore('files');
  };
  /* path -> { file, name }, for paths inside the pretend books folder, such as 'Algebra/groups.pdf' */
  const files = new Map();
  const PLACES = ['Documents/Fermat', 'D:/School/Textbooks', 'Dropbox/Fermat'];
  /* folders: name -> true */
  let disk = { root: null, folders: {} };
  let place = 0;
  let old = [];
  const parts = (path) => [path.includes('/') ? path.slice(0, path.indexOf('/')) : '', path.slice(path.lastIndexOf('/') + 1)];
  const ready = (async () => {
    try {
      const all = table('readonly');
      const [keys, values] = await Promise.all([all.then((t) => wrap(t.getAllKeys())), all.then((t) => wrap(t.getAll()))]);
      keys.forEach((key, i) => files.set(key, values[i]));
    } catch {}
    try {
      const saved = JSON.parse(localStorage.getItem('fermat.disk'));
      if (saved) return void (disk = saved);
    } catch {}
    /* earlier versions of the prototype only listed books, as version 0.4.1 of the app does */
    let folders;
    try {
      folders = JSON.parse(localStorage.getItem('fermat.folders'));
    } catch {}
    old = Array.isArray(folders)
      ? folders.flatMap((f) => f.books.filter((key) => files.has(key)).map((key) => [f.name, files.get(key).file]))
      : [...files.values()].map((v) => [v.folder || 'My textbooks', v.file]);
    files.clear();
  })();
  async function sync() {
    try {
      localStorage.setItem('fermat.disk', JSON.stringify(disk));
      const kept = new Set(await wrap((await table('readonly')).getAllKeys()));
      for (const key of kept) if (!files.has(key)) await wrap((await table('readwrite')).delete(key));
      for (const [key, value] of files) if (!kept.has(key)) await wrap((await table('readwrite')).put(value, key));
    } catch (error) {
      console.warn('Some books will need to be chosen again after a reload', error?.name);
    }
  }
  const bookId = ({ file, name }) => `${name}|${file.size}`;
  function library() {
    const names = Object.keys(disk.folders).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const books = (id) =>
      [...files].filter(([path]) => parts(path)[0] === id).map(([path, v]) => ({ path, name: v.name, size: v.file.size }));
    const folders = names.map((id) => ({ id, name: id, books: books(id) }));
    const loose = books('');
    if (loose.length) folders.push({ id: '', name: 'Not in a folder', books: loose });
    return { root: disk.root, problem: '', folders, changed: false };
  }
  const changed = () => {
    sync();
    return library();
  };
  /* the same rules for names as in src/library.js */
  const safeName = (name, most = 80) =>
    String(name)
      .replace(/\s*:\s+/g, ' - ')
      .replace(/[<>:"/\\|?*]/g, '-')
      .replace(/\s+/g, ' ')
      .slice(0, most)
      .replace(/^[\s.]+|[\s.]+$/g, '') || 'New folder';
  function free(name, taken) {
    const lower = taken.map((t) => t.toLowerCase());
    const [, stem, ext] = name.match(/^(.*?)(\.pdf)?$/i);
    let now = name;
    for (let n = 2; lower.includes(now.toLowerCase()); n++) now = `${stem} (${n})${ext || ''}`;
    return now;
  }
  const inFolder = (id) => [...files].filter(([path]) => parts(path)[0] === id);
  const make = (name) => {
    const id = free(safeName(name), Object.keys(disk.folders));
    disk.folders[id] = true;
    return id;
  };
  const target = ({ folder, name }) => (name === undefined ? folder : make(name));
  function put(file, name, id) {
    const there = inFolder(id);
    const same = there.find(([, v]) => bookId(v) === `${name}|${file.size}`);
    if (same) return same[0];
    const now = free(
      name,
      there.map(([, v]) => v.name),
    );
    const path = (id ? id + '/' : '') + now;
    files.set(path, { file, name: now });
    return path;
  }
  const find = (id, book) => inFolder(id).find(([, v]) => bookId(v) === book);

  /* things that were dropped or chosen, until they are added */
  const offered = new Map();
  let offers = 0;
  function offer(groups) {
    const items = [];
    let skipped = 0;
    for (const { name, folder, all } of groups) {
      const found = all.filter((f) => /\.pdf$/i.test(f.name) && !f.name.startsWith('.') && f.size);
      if (!found.length) {
        skipped++;
        continue;
      }
      const key = String(++offers);
      offered.set(key, { name, folder, found });
      items.push({ key, name, folder, count: found.length });
    }
    return { items, skipped };
  }
  const choose = (setup) =>
    new Promise((ok) => {
      const input = document.createElement('input');
      input.type = 'file';
      Object.assign(input, setup);
      input.addEventListener('change', () => ok([...input.files]));
      input.addEventListener('cancel', () => ok([]));
      input.click();
    });
  const single = (file) => ({ name: file.name, folder: false, all: [file] });
  async function pickFolder() {
    const all = await choose({ webkitdirectory: true, multiple: true });
    return offer(all.length ? [{ name: all[0].webkitRelativePath.split('/')[0], folder: true, all }] : []);
  }
  const pickBooks = async () => offer((await choose({ accept: '.pdf,application/pdf', multiple: true })).map(single));

  /* a page can only look inside a dropped folder while the drop is happening */
  let dropped = [];
  addEventListener('drop', (e) => (dropped = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean)), true);
  const fileOf = (entry) => new Promise((ok, no) => entry.file(ok, no));
  async function inside(entry) {
    if (entry.isFile) return [await fileOf(entry)];
    const reader = entry.createReader();
    const all = [];
    for (;;) {
      const some = await new Promise((ok, no) => reader.readEntries(ok, no));
      if (!some.length) return (await Promise.all(all.map(inside))).flat();
      all.push(...some);
    }
  }
  const drop = async (list) =>
    offer(
      dropped.length
        ? await Promise.all(dropped.map(async (e) => ({ name: e.name, folder: e.isDirectory, all: await inside(e) })))
        : list.map(single),
    );

  const librarian = {
    /* back to how version 0.4.1 kept books, to see the first start again */
    forget: () => {
      const folders = Object.keys(disk.folders).map((name) => ({ name, books: inFolder(name).map(([path]) => path) }));
      const loose = inFolder('').map(([path]) => path);
      localStorage.setItem('fermat.folders', JSON.stringify(loose.length ? [...folders, { name: 'My textbooks', books: loose }] : folders));
      localStorage.removeItem('fermat.disk');
    },
    list: () => ready.then(library),
    setup: async () => {
      await ready;
      return { place: disk.root && !place ? disk.root : PLACES[place], old: old.length };
    },
    /* the real app opens the system's folder window here */
    pickRoot: async () => {
      place = (place + 1) % PLACES.length;
      return librarian.setup();
    },
    start: async ({ bring } = {}) => {
      disk.root = (await librarian.setup()).place;
      if (bring)
        for (const [name, file] of old) {
          const id = safeName(name);
          disk.folders[id] = true;
          put(file, file.name, id);
        }
      old = [];
      return changed();
    },
    pickFolder,
    pickBooks,
    drop,
    add: async ({ keys, ...to }) => {
      let into;
      let folder = null;
      let book = null;
      for (const key of keys) {
        const { name, folder: whole, found } = offered.get(key);
        if (whole) folder = make(name);
        else folder = into ??= target(to);
        const paths = found.map((file) => put(file, file.name, folder));
        book = whole ? null : bookId(files.get(paths[0]));
      }
      offered.clear();
      return { folder, book, library: changed() };
    },
    createFolder: async (name) => ({ folder: make(name), book: null, library: changed() }),
    renameFolder: async (id, name) => {
      const others = Object.keys(disk.folders).filter((f) => f !== id);
      const now = free(safeName(name), others);
      if (now !== id) {
        for (const [path, v] of inFolder(id)) {
          files.delete(path);
          files.set(now + path.slice(id.length), v);
        }
        delete disk.folders[id];
        disk.folders[now] = true;
      }
      return { folder: now, library: changed() };
    },
    contents: async (id) => ({ books: inFolder(id).length, others: 0 }),
    removeFolder: async (id) => {
      for (const [path] of inFolder(id)) files.delete(path);
      delete disk.folders[id];
      return changed();
    },
    openFolder: async () => 'prototype',
    showBook: async () => 'prototype',
    moveBook: async (from, book, to) => {
      const [path, { file, name }] = find(from, book);
      const folder = target(to);
      files.delete(path);
      const now = put(file, name, folder);
      return { now: bookId(files.get(now)), folder, library: changed() };
    },
    renameBook: async (from, book, title) => {
      const [path, { file }] = find(from, book);
      files.delete(path);
      const now = put(file, `${safeName(title, 120)}.pdf`, from);
      return { now: bookId(files.get(now)), folder: from, library: changed() };
    },
    removeBook: async (from, book) => {
      files.delete(find(from, book)[0]);
      return changed();
    },
  };

  /* answers: Claude through the page, with the book tools run by the app as usual */
  let tell = () => {};
  const running = new Map();
  const waiting = new Map();
  let calls = 0;
  /* a web page cannot run the model, so its download is only acted out here, and Claude answers in its place */
  const SIZE = 3.45e9;
  const local = { id: 'local', state: 'absent', done: 0, total: SIZE, model: 'proto' };
  local.models = [{ id: 'proto', name: 'Qwen 3.5 4B (best answers)' }];
  let news = () => {};
  let pretend;
  const status = () => ({ service: 'local', services: [{ ...local, ready: local.state === 'ready' }] });
  function become(state, done = local.done) {
    Object.assign(local, { state, done });
    if (['absent', 'paused', 'ready'].includes(state)) {
      clearInterval(pretend);
      try {
        localStorage.setItem('fermat.model', JSON.stringify([state, done]));
      } catch {}
    }
    news(status());
  }
  try {
    const [state, done] = JSON.parse(localStorage.getItem('fermat.model'));
    Object.assign(local, { state, done });
  } catch {}
  function act() {
    clearInterval(pretend);
    become('downloading');
    pretend = setInterval(() => {
      if (local.done < SIZE) return become('downloading', Math.min(SIZE, local.done + SIZE / 20));
      clearInterval(pretend);
      become('checking');
      setTimeout(() => local.state === 'checking' && become('ready'), 1500);
    }, 400);
  }
  const PROBLEMS = {
    none: 'Answers work only on claude.ai while you are signed in.',
    not_granted: 'Fermat was not allowed to answer here. Ask again and choose to allow it.',
    rate_limited: 'You have reached your Claude usage limit for now. Wait a little, then ask again.',
  };
  /* join pictures top to bottom when there are more than one question can carry */
  async function join(blobs) {
    const all = await Promise.all(blobs.map((b) => createImageBitmap(b)));
    const c = document.createElement('canvas');
    c.width = Math.max(...all.map((i) => i.width));
    c.height = all.reduce((sum, i) => sum + i.height, 0);
    let y = 0;
    for (const image of all) {
      c.getContext('2d').drawImage(image, 0, y);
      y += image.height;
    }
    return new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
  async function ask(id, { messages, images, tools }) {
    const stop = new AbortController();
    running.set(id, stop);
    try {
      const sample = await self.claude?.use('sample');
      if (!sample) throw { code: 'none' };
      const limits = await sample.limits().catch(() => ({}));
      let pictures = limits.images ? images.map((i) => new Blob([i.data], { type: i.type })) : [];
      if (pictures.length > (limits.images?.maxCount || 20)) pictures = [await join(pictures)];
      const options = {
        signal: stop.signal,
        modelTier: 'default',
        cache: false,
        ...(pictures.length ? { images: pictures } : {}),
        onText: ({ text }) => {
          /* thinking still counts as a sign of life */
          tell(/^Thinking\b.{0,3}$/.test(text) ? { id, type: 'busy' } : { id, type: 'text', text });
        },
      };
      const run = (name) => (input) =>
        new Promise((ok, no) => {
          const callId = `${id}-${++calls}`;
          waiting.set(callId, ({ content, isError }) => (isError ? no(new Error(content)) : ok(content)));
          tell({ id, type: 'tool', callId, name, input });
        });
      const helpers = tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema, execute: run(t.name) }));
      let reply;
      try {
        reply = await sample(messages, helpers.length ? { ...options, tools: helpers } : options);
      } catch (error) {
        if (!helpers.length || stop.signal.aborted || PROBLEMS[error?.code]) throw error;
        console.warn('Asking again without book search', error?.code);
        reply = await sample(messages, options);
      }
      return { text: reply.text, truncated: !!reply.truncated };
    } catch (error) {
      if (stop.signal.aborted) return { error: { code: 'cancelled' } };
      return { error: { code: error?.code || 'unknown', message: PROBLEMS[error?.code] } };
    } finally {
      running.delete(id);
    }
  }

  window.Fermat = {
    store: {
      load,
      set: (key, json) => {
        const put = (text) => localStorage.setItem('fermat.' + key, text);
        try {
          put(json);
        } catch {
          /* covers are the largest part, and can be drawn again */
          try {
            if (key === 'shelf') put(JSON.stringify(JSON.parse(json).map((book) => ({ ...book, cover: '' }))));
          } catch {}
        }
      },
    },
    library: librarian,
    read: async (path, from, to) => {
      await ready;
      return new Uint8Array(await files.get(path).file.slice(from, to).arrayBuffer());
    },
    ai: {
      status: async () => status(),
      setService: async () => {},
      setKey: async () => ({ error: 'bad_format' }),
      clearKey: async () => {},
      setModel: async () => {},
      ask,
      cancel: (id) => running.get(id)?.abort(),
      toolResult: (callId, result) => {
        waiting.get(callId)?.(result);
        waiting.delete(callId);
      },
      onEvent: (handler) => {
        tell = handler;
      },
      download: act,
      pause: () => become('paused'),
      remove: async () => become('absent', 0),
      onStatus: (handler) => {
        news = handler;
      },
    },
    updates: { status: async () => ({ version: '', state: 'unsupported' }), check: () => {}, install: () => {}, onStatus: () => {} },
    openKeyPage: () => {},
    /* the prototype is the Reader alone */
    gpu: async () => false,
    onCommand: () => {},
  };
}
