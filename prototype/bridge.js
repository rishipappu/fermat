/* The browser version of the bridge in src/preload.js, for the prototype on claude.ai.
   Notes and settings stay in this browser, books come from file pickers, and Claude answers without a key. */
{
  const KEYS = ['notes', 'edits', 'shelf', 'font', 'outlines', 'theme', 'view', 'highlight', 'highlightregular'];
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
  /* key -> { file, folder }, where folder names the folder it came from, and is empty for a book added by itself */
  let files = new Map();
  /* { id, name, root, books }: root is the name of a folder on this computer, and books are keys in files */
  let folders = [];
  let picked = null;
  let before = null;
  const newId = () => crypto.randomUUID();
  const ready = (async () => {
    try {
      const all = table('readonly');
      const [keys, values] = await Promise.all([all.then((t) => wrap(t.getAllKeys())), all.then((t) => wrap(t.getAll()))]);
      keys.forEach((key, i) => files.set(key, values[i]));
    } catch {}
    try {
      folders = JSON.parse(localStorage.getItem('fermat.folders'));
    } catch {}
    if (Array.isArray(folders)) return;
    /* earlier versions of the prototype had one folder, and books opened by themselves */
    folders = [];
    for (const [key, { folder }] of files) {
      const name = folder || 'My textbooks';
      let into = folders.find((f) => f.name === name);
      if (!into) folders.push((into = { id: newId(), name, root: folder || null, books: [] }));
      into.books.push(key);
    }
    remember();
  })();
  function remember() {
    try {
      localStorage.setItem('fermat.folders', JSON.stringify(folders));
    } catch {}
  }
  /* keep in this browser exactly the books that are in a folder */
  async function sync() {
    remember();
    const wanted = new Set(folders.flatMap((f) => f.books));
    try {
      const kept = new Set(await wrap((await table('readonly')).getAllKeys()));
      for (const key of kept) if (!wanted.has(key)) await wrap((await table('readwrite')).delete(key));
      for (const key of wanted) if (!kept.has(key) && files.has(key)) await wrap((await table('readwrite')).put(files.get(key), key));
    } catch (error) {
      console.warn('Some books will need to be chosen again after a reload', error?.name);
    }
  }
  const idOf = (key) => files.has(key) && `${files.get(key).file.name}|${files.get(key).file.size}`;
  const library = () => ({
    folders: folders.map(({ id, name, root, empty, books }) => {
      const here = books.filter((key) => files.has(key)).map((key) => ({ path: key, file: files.get(key).file }));
      return {
        id,
        name,
        onDisk: !!root,
        problem: empty && !here.length ? 'There are no PDFs in this folder.' : '',
        books: here.map(({ path, file }) => ({ path, name: file.name, size: file.size })),
      };
    }),
    changed: false,
  });
  const freeName = (name, except) => {
    const wanted = name.trim() || 'New folder';
    const taken = new Set(folders.filter((f) => f !== except).map((f) => f.name.toLowerCase()));
    let free = wanted;
    for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${wanted} (${n})`;
    return free;
  };
  const create = (name, root = null) => {
    const folder = { id: newId(), name: freeName(name), root, books: [] };
    folders.push(folder);
    return folder;
  };
  const choose = (setup) =>
    new Promise((ok) => {
      const input = document.createElement('input');
      input.type = 'file';
      Object.assign(input, setup);
      input.addEventListener('change', () => ok([...input.files]));
      input.addEventListener('cancel', () => ok([]));
      input.click();
    });
  async function pickFolder() {
    const all = await choose({ webkitdirectory: true, multiple: true });
    if (!all.length) return null;
    await ready;
    const root = all[0].webkitRelativePath.split('/')[0];
    const found = all.filter((f) => /\.pdf$/i.test(f.name) && !f.name.startsWith('.'));
    /* a page only learns a folder's name, so it is taken to be the same folder when it shares a book */
    const same = folders.find(
      (f) =>
        f.root === root &&
        (!f.books.length ||
          found.some((n) => f.books.some((key) => key.endsWith(n.webkitRelativePath) && files.get(key)?.file.size === n.size))),
    );
    const folder = same || create(root, root);
    folder.empty = !found.length;
    before = null;
    for (const file of found) {
      const key = folder.books.find((k) => k.endsWith(file.webkitRelativePath)) || `${folder.id}/${file.webkitRelativePath}`;
      files.set(key, { file, folder: root });
      if (!folder.books.includes(key)) folder.books.push(key);
    }
    sync();
    return { folder: folder.id, library: library() };
  }
  async function pickBook() {
    const [file] = await choose({ accept: '.pdf,application/pdf' });
    if (!file) return null;
    await ready;
    picked = file;
    return { name: file.name };
  }
  async function addBook({ folder: id, name }) {
    const file = picked;
    before = null;
    const folder = folders.find((f) => f.id === id) || create(name);
    const book = `${file.name}|${file.size}`;
    const has = folder.books.some((key) => idOf(key) === book);
    if (!has) {
      const key = `${folder.id}/${newId()}/${file.name}`;
      files.set(key, { file, folder: '' });
      folder.books.push(key);
    }
    sync();
    return { folder: folder.id, book, library: library() };
  }
  async function renameFolder(id, name) {
    const folder = folders.find((f) => f.id === id);
    if (folder && name.trim()) folder.name = freeName(name, folder);
    before = null;
    remember();
    return library();
  }
  const keep = () => (before = structuredClone(folders));
  async function removeFolder(id) {
    keep();
    folders = folders.filter((f) => f.id !== id);
    sync();
    return library();
  }
  function take(from, book) {
    keep();
    const folder = folders.find((f) => f.id === from);
    const mine = folder.books.filter((key) => idOf(key) === book);
    folder.books = folder.books.filter((key) => !mine.includes(key));
    return mine[0];
  }
  async function removeBook(from, book) {
    take(from, book);
    sync();
    return library();
  }
  async function moveBook(from, book, { folder: id, name }) {
    const key = take(from, book);
    const folder = folders.find((f) => f.id === id) || create(name);
    if (!folder.books.some((k) => idOf(k) === book)) folder.books.push(key);
    sync();
    return library();
  }
  async function undo() {
    if (before) folders = before;
    before = null;
    sync();
    return library();
  }

  /* answers: Claude through the page, with the book tools run by the app as usual */
  let tell = () => {};
  const running = new Map();
  const waiting = new Map();
  let calls = 0;
  const service = { id: 'gemini', ready: true, ending: '', model: 'proto', models: [{ id: 'proto', name: 'Claude, in this prototype' }] };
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
    library: {
      list: () => ready.then(library),
      pickFolder,
      pickBook,
      addBook,
      renameFolder,
      openFolder: async () => 'prototype',
      removeFolder,
      removeBook,
      moveBook,
      undo,
    },
    read: async (path, from, to) => {
      await ready;
      return new Uint8Array(await files.get(path).file.slice(from, to).arrayBuffer());
    },
    ai: {
      status: async () => ({ service: service.id, services: [service] }),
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
    },
    updates: { status: async () => ({ version: '', state: 'unsupported' }), check: () => {}, install: () => {}, onStatus: () => {} },
    openKeyPage: () => {},
    onCommand: () => {},
  };
}
