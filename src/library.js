/* Which textbooks Fermat knows about: one folder, plus books opened one at a time.
   The page can only read PDFs that are on this list. */
const fs = require('node:fs/promises');
const path = require('node:path');
const { writeSafely } = require('./store');

const DEPTH = 6;
const MOST = 2000;
const CHUNK = 64 * 1024 * 1024;

class Library {
  constructor(file) {
    this.file = file;
    this.known = { folder: null, books: [] };
    this.allowed = new Map();
    this.last = '';
  }

  async load() {
    try {
      const saved = JSON.parse(await fs.readFile(this.file, 'utf8'));
      if (typeof saved.folder === 'string') this.known.folder = saved.folder;
      if (Array.isArray(saved.books)) this.known.books = saved.books.filter((b) => typeof b === 'string');
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Could not read the library list: ${error.message}`);
    }
  }

  save() {
    writeSafely(this.file, JSON.stringify(this.known, null, 2));
  }

  async setFolder(folder) {
    this.known.folder = folder;
    this.save();
    return this.list();
  }

  async addBook(file) {
    this.known.books = [file, ...this.known.books.filter((b) => b !== file)].slice(0, 200);
    this.save();
    const library = await this.list();
    const size = this.allowed.get(file);
    return { path: file, id: `${path.basename(file)}|${size}`, library };
  }

  async list() {
    const { folder } = this.known;
    let problem = '';
    const files = [];
    if (folder) {
      try {
        await collect(folder, DEPTH, files);
        if (!files.length) problem = `There are no PDFs in ${path.basename(folder)}. Choose another folder.`;
      } catch {
        problem = `Fermat could not find ${folder}. It may have been moved, renamed or disconnected.`;
      }
    }
    const books = [];
    const allowed = new Map();
    for (const file of new Set([...this.known.books, ...files])) {
      const stat = await fs.stat(file).catch(() => null);
      if (!stat?.isFile() || !stat.size) continue;
      allowed.set(file, stat.size);
      books.push({ path: file, name: path.basename(file), size: stat.size });
    }
    this.allowed = allowed;
    const now = JSON.stringify([folder, problem, books]);
    const changed = now !== this.last;
    this.last = now;
    return { folder: folder ? path.basename(folder) || folder : '', books, problem, changed };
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
