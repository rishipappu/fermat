/* Which textbooks Fermat knows about, in folders. A folder can follow one on this computer, and any folder can
   hold books that were added one at a time from anywhere.
   The page can only read PDFs that are on this list. */
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { writeSafely } = require('./store');

const DEPTH = 6;
const MOST = 2000;
const NAME = 80;
const CHUNK = 64 * 1024 * 1024;

class Library {
  constructor(file) {
    this.file = file;
    this.folders = [];
    this.allowed = new Map();
    this.last = '';
    this.picked = null;
    this.listed = new Map();
    this.before = null;
  }

  async load() {
    try {
      const saved = JSON.parse(await fs.readFile(this.file, 'utf8'));
      this.folders = Array.isArray(saved.folders) ? saved.folders.map(folderFrom).filter(Boolean) : fromOneFolder(saved);
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Could not read the library list: ${error.message}`);
    }
  }

  save(undoable = false) {
    if (!undoable) this.before = null;
    writeSafely(this.file, JSON.stringify({ folders: this.folders }, null, 2));
    return this.list();
  }

  /* each folder's name is different, so the list to choose from is clear */
  freeName(name, except) {
    const wanted =
      String(name || '')
        .trim()
        .slice(0, NAME) || 'New folder';
    const taken = new Set(this.folders.filter((f) => f !== except).map((f) => f.name.toLowerCase()));
    let free = wanted;
    for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${wanted} (${n})`;
    return free;
  }

  create(name, from = null) {
    const folder = { id: randomUUID(), name: this.freeName(name), path: from, books: [], hidden: [] };
    this.folders.push(folder);
    return folder;
  }

  /* a folder on this computer: every PDF in it is listed, now and later */
  async addFolder(from) {
    const folder = this.folders.find((f) => f.path === from) || this.create(path.basename(from) || from, from);
    /* choosing the folder again brings back the books that were taken out of it */
    folder.hidden = [];
    return { folder: folder.id, library: await this.save() };
  }

  /* the page never names a file to add: it is always the one last chosen in the file dialog */
  pick(file) {
    this.picked = file;
    return { name: path.basename(file) };
  }

  async addBook({ folder: id, name }) {
    const file = this.picked;
    if (!file) throw new Error('No textbook was chosen.');
    const folder = this.folders.find((f) => f.id === id) || this.create(name);
    this.picked = null;
    put(file, folder);
    const library = await this.save();
    return { folder: folder.id, book: `${path.basename(file)}|${this.allowed.get(file)}`, library };
  }

  /* renaming and removing change only this list, never the files or folders on the computer */
  async renameFolder(id, name) {
    const folder = this.folders.find((f) => f.id === id);
    if (folder && String(name || '').trim()) folder.name = this.freeName(name, folder);
    return this.save();
  }

  /* where a folder is on this computer, or nothing for one made in Fermat */
  where(id) {
    return this.folders.find((f) => f.id === id)?.path || null;
  }

  async removeFolder(id) {
    this.remember();
    this.folders = this.folders.filter((f) => f.id !== id);
    return this.save(true);
  }

  /* a book is named by its folder and its id, 'file name|size', so the page never names a file */
  take(from, book) {
    const folder = this.folders.find((f) => f.id === from);
    const files = (this.listed.get(from) || []).filter((b) => `${b.name}|${b.size}` === book).map((b) => b.path);
    if (!folder || !files.length) throw new Error('That textbook is not in the folder.');
    this.remember();
    folder.books = folder.books.filter((file) => !files.includes(file));
    if (folder.path) folder.hidden = [...new Set([...folder.hidden, ...files])];
    return files[0];
  }

  async removeBook(from, book) {
    this.take(from, book);
    return this.save(true);
  }

  async moveBook(from, book, { folder: id, name }) {
    const file = this.take(from, book);
    put(file, this.folders.find((f) => f.id === id) || this.create(name));
    return this.save(true);
  }

  /* the list as it was before the last move or removal, until something else changes it */
  remember() {
    this.before = structuredClone(this.folders);
  }

  async undo() {
    if (this.before) this.folders = this.before;
    return this.save();
  }

  async list() {
    const allowed = new Map();
    const folders = [];
    for (const { id, name, path: from, books: added, hidden } of [...this.folders]) {
      let problem = '';
      const files = [];
      if (from) {
        try {
          await collect(from, DEPTH, files);
          if (!files.length) problem = 'There are no PDFs in this folder.';
        } catch {
          problem = `Fermat could not find ${from}. It may have been moved, renamed or disconnected.`;
        }
      }
      const books = [];
      for (const file of new Set([...added, ...files.filter((f) => !hidden.includes(f))])) {
        const stat = await fs.stat(file).catch(() => null);
        if (!stat?.isFile() || !stat.size) continue;
        allowed.set(file, stat.size);
        books.push({ path: file, name: path.basename(file), size: stat.size });
      }
      folders.push({ id, name, onDisk: !!from, problem, books });
    }
    this.allowed = allowed;
    this.listed = new Map(folders.map((f) => [f.id, f.books]));
    const now = JSON.stringify(folders);
    const changed = now !== this.last;
    this.last = now;
    return { folders, changed };
  }

  async read(file, from, to) {
    const size = this.allowed.get(file);
    if (size === undefined) throw new Error('That file is not in the library.');
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to - from > CHUNK)
      throw new Error('That part of the file cannot be read.');
    const length = Math.min(to, size) - from;
    const handle = await fs.open(file, 'r');
    try {
      const buffer = new Uint8Array(length);
      let done = 0;
      while (done < length) {
        const { bytesRead } = await handle.read(buffer, done, length - done, from + done);
        if (!bytesRead) throw new Error('The file is shorter than it was.');
        done += bytesRead;
      }
      return buffer;
    } finally {
      await handle.close();
    }
  }
}

const strings = (list) => (Array.isArray(list) ? list.filter((s) => typeof s === 'string') : []);

function put(file, folder) {
  folder.hidden = folder.hidden.filter((f) => f !== file);
  if (!folder.books.includes(file)) folder.books.push(file);
}

/* hidden: books in the folder on this computer that were moved or removed in Fermat */
function folderFrom(saved) {
  if (typeof saved?.id !== 'string' || typeof saved.name !== 'string') return null;
  const { id, name, books, hidden } = saved;
  return { id, name, path: typeof saved.path === 'string' ? saved.path : null, books: strings(books), hidden: strings(hidden) };
}

/* version 0.4.1 and earlier had one folder, and a list of books opened by themselves */
function fromOneFolder({ folder, books }) {
  const from = typeof folder === 'string' ? folder : null;
  const alone = strings(books).filter(
    (file) => !from || path.relative(from, file).startsWith('..') || path.isAbsolute(path.relative(from, file)),
  );
  return [
    ...(from ? [{ id: randomUUID(), name: path.basename(from) || from, path: from, books: [], hidden: [] }] : []),
    ...(alone.length ? [{ id: randomUUID(), name: 'My textbooks', path: null, books: alone, hidden: [] }] : []),
  ];
}

async function collect(dir, depth, files) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') || files.length >= MOST) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (depth > 1) await collect(full, depth - 1, files).catch(() => {});
    } else if (/\.pdf$/i.test(entry.name)) files.push(full);
  }
}

module.exports = { Library };
