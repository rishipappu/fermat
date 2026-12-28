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
    this.removed = null;
  }

  async load() {
    try {
      const saved = JSON.parse(await fs.readFile(this.file, 'utf8'));
      this.folders = Array.isArray(saved.folders) ? saved.folders.map(folderFrom).filter(Boolean) : fromOneFolder(saved);
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Could not read the library list: ${error.message}`);
    }
  }

  save() {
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
    const folder = { id: randomUUID(), name: this.freeName(name), path: from, books: [] };
    this.folders.push(folder);
    return folder;
  }

  /* a folder on this computer: every PDF in it is listed, now and later */
  async addFolder(from) {
    const folder = this.folders.find((f) => f.path === from) || this.create(path.basename(from) || from, from);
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
    if (!folder.books.includes(file)) folder.books.push(file);
    const library = await this.save();
    return { folder: folder.id, book: `${path.basename(file)}|${this.allowed.get(file)}`, library };
  }

  /* renaming and removing change only this list, never the files or folders on the computer */
  async renameFolder(id, name) {
    const folder = this.folders.find((f) => f.id === id);
    if (folder && String(name || '').trim()) folder.name = this.freeName(name, folder);
    return this.save();
  }

  async removeFolder(id) {
    const at = this.folders.findIndex((f) => f.id === id);
    if (at >= 0) this.removed = { at, folder: this.folders.splice(at, 1)[0] };
    return this.save();
  }

  async restoreFolder() {
    if (this.removed) {
      const { at, folder } = this.removed;
      folder.name = this.freeName(folder.name);
      this.folders.splice(at, 0, folder);
      this.removed = null;
    }
    return this.save();
  }

  async list() {
    const allowed = new Map();
    const folders = [];
    for (const { id, name, path: from, books: added } of [...this.folders]) {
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
      for (const file of new Set([...added, ...files])) {
        const stat = await fs.stat(file).catch(() => null);
        if (!stat?.isFile() || !stat.size) continue;
        allowed.set(file, stat.size);
        books.push({ path: file, name: path.basename(file), size: stat.size });
      }
      folders.push({ id, name, problem, books });
    }
    this.allowed = allowed;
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

function folderFrom(saved) {
  if (typeof saved?.id !== 'string' || typeof saved.name !== 'string') return null;
  return { id: saved.id, name: saved.name, path: typeof saved.path === 'string' ? saved.path : null, books: strings(saved.books) };
}

/* version 0.4.1 and earlier had one folder, and a list of books opened by themselves */
function fromOneFolder({ folder, books }) {
  const from = typeof folder === 'string' ? folder : null;
  const alone = strings(books).filter(
    (file) => !from || path.relative(from, file).startsWith('..') || path.isAbsolute(path.relative(from, file)),
  );
  return [
    ...(from ? [{ id: randomUUID(), name: path.basename(from) || from, path: from, books: [] }] : []),
    ...(alone.length ? [{ id: randomUUID(), name: 'My textbooks', path: null, books: alone }] : []),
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
