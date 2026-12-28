/* The library is one folder on this computer. Each folder inside it is a section in Fermat, with the same name, and
   every change made in Fermat is made to the files themselves. The page names folders and books, never paths, and can
   only read PDFs that are in the library. */
const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const { writeSafely } = require('./store');

const DEPTH = 6;
const MOST = 2000;
const NAME = 80;
const CHUNK = 64 * 1024 * 1024;
const COLORS = ['burgundy', 'copper', 'olive', 'forest', 'teal', 'blue', 'violet', 'graphite'];

class Library {
  /* suggested: where the library goes unless the reader picks another place. crowded: folders that hold much more than
     textbooks, so the library gets a folder of its own inside them. trash: moves a file or folder to the system's trash */
  constructor(file, { suggested, crowded = [], trash }) {
    this.file = file;
    this.suggested = suggested;
    this.crowded = crowded;
    this.trash = trash;
    this.root = null;
    this.colors = {};
    this.old = null;
    this.chosen = null;
    this.offered = new Map();
    this.offers = 0;
    this.allowed = new Map();
    this.listed = new Map();
    this.last = '';
  }

  async load() {
    try {
      const saved = JSON.parse(await fs.readFile(this.file, 'utf8'));
      if (typeof saved.root === 'string') this.root = saved.root;
      if (saved.colors && typeof saved.colors === 'object') this.colors = saved.colors;
      /* version 0.4.1 and earlier listed one folder where it was, and books opened by themselves */
      const books = Array.isArray(saved.books) ? saved.books.filter((b) => typeof b === 'string') : [];
      const folder = typeof saved.folder === 'string' ? saved.folder : null;
      if (!this.root && (folder || books.length)) this.old = { folder, books };
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Could not read the library list: ${error.message}`);
    }
  }

  save() {
    writeSafely(this.file, JSON.stringify({ root: this.root, colors: this.colors, ...this.old }, null, 2));
    return this.list();
  }

  /* ---- where the library is ---- */

  /* what the first screen shows */
  async setup() {
    return { place: this.chosen || this.root || this.suggested, old: (await this.oldBooks()).length };
  }

  choose(folder) {
    const crowded = path.parse(folder).root === folder || this.crowded.includes(folder);
    this.chosen = crowded ? path.join(folder, 'Fermat') : folder;
    return this.setup();
  }

  /* bring: copy the books that an older version listed */
  async start({ bring } = {}) {
    const root = this.chosen || this.root || this.suggested;
    await fs.mkdir(root, { recursive: true });
    const old = bring ? await this.oldBooks() : [];
    this.root = root;
    this.chosen = null;
    for (const { file, from } of old) {
      if (inside(root, file)) continue;
      const to = from
        ? path.join(root, safeName(path.basename(from)), path.dirname(path.relative(from, file)))
        : path.join(root, 'My textbooks');
      await copyInto(file, to);
    }
    this.old = null;
    return this.save();
  }

  async oldBooks() {
    if (!this.old) return [];
    const { folder, books } = this.old;
    const files = [];
    if (folder) await collect(folder, DEPTH, files).catch(() => {});
    const all = [
      ...files.map((file) => ({ file, from: folder })),
      ...books.filter((file) => !files.includes(file)).map((file) => ({ file, from: null })),
    ];
    const there = await Promise.all(
      all.map(({ file }) =>
        fs.stat(file).then(
          (s) => s.isFile() && s.size > 0,
          () => false,
        ),
      ),
    );
    return all.filter((_, i) => there[i]);
  }

  /* ---- adding ---- */

  /* things dropped or chosen. Nothing is copied until the reader says so, and the page only gets a number for each */
  async offer(paths) {
    const items = [];
    let skipped = 0;
    for (const from of paths) {
      const stat = await fs.stat(from).catch(() => null);
      const files = [];
      if (stat?.isDirectory()) await collect(from, DEPTH, files).catch(() => {});
      else if (stat?.size && /\.pdf$/i.test(from)) files.push(from);
      if (!files.length) {
        skipped++;
        continue;
      }
      const key = String(++this.offers);
      const folder = stat.isDirectory();
      this.offered.set(key, { from, folder, files });
      items.push({ key, name: path.basename(from), folder, count: files.length });
    }
    return { items, skipped };
  }

  /* a folder is added as a folder, with the folders inside it. Books go into one that is there, a new one, or none ('') */
  async add({ keys, folder, name }) {
    const items = keys.map((key) => this.offered.get(key)).filter(Boolean);
    let last = null;
    let into = null;
    for (const item of items) {
      if (item.folder) {
        if (inside(this.root, item.from)) continue;
        last = await freePath(this.root, safeName(path.basename(item.from)));
        await fs.mkdir(last);
        for (const file of item.files) await copyInto(file, path.join(last, path.dirname(path.relative(item.from, file))));
      } else {
        into ??= name === undefined ? this.dir(folder) : await this.make(name);
        const [file] = item.files;
        last = await (inside(this.root, file) ? moveInto(file, into) : copyInto(file, into));
      }
    }
    this.offered.clear();
    const library = await this.save();
    const book = last && this.allowed.has(last) ? `${path.basename(last)}|${this.allowed.get(last)}` : null;
    return { folder: last ? this.sectionOf(last) : null, book, library };
  }

  /* the section that a file or folder is in: the first folder on the way to it */
  sectionOf(file) {
    const [first, ...rest] = path.relative(this.root, file).split(path.sep);
    return rest.length || !this.allowed.has(file) ? first : '';
  }

  async make(name) {
    const dir = await freePath(this.root, safeName(name));
    await fs.mkdir(dir);
    return dir;
  }

  async createFolder(name) {
    const folder = path.basename(await this.make(name));
    return { folder, book: null, library: await this.save() };
  }

  /* ---- folders ---- */

  /* the folder called this, or the library itself for '' */
  dir(id) {
    if (id === '') return this.root;
    if (!this.listed.has(id)) throw new Error('That folder is not in the library.');
    return path.join(this.root, id);
  }

  async renameFolder(id, name) {
    const from = this.dir(id);
    const wanted = safeName(name);
    if (!id || wanted === id) return { folder: id, library: await this.list() };
    /* changing only capitals is the same folder on some systems */
    const to = wanted.toLowerCase() === id.toLowerCase() ? path.join(this.root, wanted) : await freePath(this.root, wanted);
    await fs.rename(from, to);
    const now = path.basename(to);
    if (this.colors[id]) this.colors[now] = this.colors[id];
    delete this.colors[id];
    return { folder: now, library: await this.save() };
  }

  /* everything that goes with the folder, to tell the reader before it is moved to the trash */
  async contents(id) {
    const all = await fs.readdir(this.dir(id), { recursive: true, withFileTypes: true });
    const files = all.filter((f) => f.isFile() && !f.name.startsWith('.'));
    const books = files.filter((f) => /\.pdf$/i.test(f.name)).length;
    return { books, others: files.length - books };
  }

  async removeFolder(id) {
    if (!id) throw new Error('The library itself cannot be removed.');
    await this.trash(this.dir(id));
    delete this.colors[id];
    return this.save();
  }

  colorFolder(id, color) {
    this.dir(id);
    if (COLORS.includes(color)) this.colors[id] = color;
    else delete this.colors[id];
    return this.save();
  }

  /* ---- books: each is named by its folder and its id, 'file name|size' ---- */

  find(from, book) {
    const found = this.listed.get(from)?.find((b) => `${b.name}|${b.size}` === book);
    if (!found) throw new Error('That textbook is not in the folder.');
    return found;
  }

  /* a file can get another name on the way, so the page is told its new id */
  async done(size, file) {
    const library = await this.save();
    return { now: `${path.basename(file)}|${size}`, folder: this.sectionOf(file), library };
  }

  async moveBook(from, book, { folder, name }) {
    const { path: file, size } = this.find(from, book);
    return this.done(size, await moveInto(file, name === undefined ? this.dir(folder) : await this.make(name)));
  }

  async renameBook(from, book, title) {
    const { path: file, size, name } = this.find(from, book);
    const wanted = `${safeName(title, 120)}.pdf`;
    if (wanted === name) return this.done(size, file);
    const dir = path.dirname(file);
    const to = wanted.toLowerCase() === name.toLowerCase() ? path.join(dir, wanted) : await freePath(dir, wanted);
    await fs.rename(file, to);
    return this.done(size, to);
  }

  async removeBook(from, book) {
    await this.trash(this.find(from, book).path);
    return this.save();
  }

  /* ---- reading ---- */

  async list() {
    const allowed = new Map();
    const listed = new Map();
    const folders = [];
    let problem = '';
    const section = async (id, files) => {
      const books = [];
      for (const file of files) {
        const stat = await fs.stat(file).catch(() => null);
        if (!stat?.isFile() || !stat.size) continue;
        allowed.set(file, stat.size);
        books.push({ path: file, name: path.basename(file), size: stat.size });
      }
      listed.set(id, books);
      if (id || books.length) folders.push({ id, name: id || 'Not in a folder', color: this.colors[id] || '', books });
    };
    if (this.root) {
      try {
        const entries = (await fs.readdir(this.root, { withFileTypes: true })).filter((e) => !e.name.startsWith('.'));
        const names = entries.filter((e) => e.isDirectory()).map((e) => e.name);
        for (const name of names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
          const files = [];
          await collect(path.join(this.root, name), DEPTH, files).catch(() => {});
          await section(name, files);
        }
        await section(
          '',
          entries.filter((e) => e.isFile() && /\.pdf$/i.test(e.name)).map((e) => path.join(this.root, e.name)),
        );
      } catch {
        problem = `Fermat could not find ${this.root}. It may have been moved, renamed or disconnected. You can choose another folder in Settings.`;
      }
    }
    this.allowed = allowed;
    this.listed = listed;
    const now = JSON.stringify([this.root, problem, folders]);
    const changed = now !== this.last;
    this.last = now;
    return { root: this.root, problem, folders, changed };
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

const inside = (dir, file) => {
  const way = path.relative(dir, file);
  return !!way && !way.startsWith('..') && !path.isAbsolute(way);
};

/* a name every system accepts for a file or folder */
function safeName(name, most = NAME) {
  const safe = String(name || '')
    .replace(/\s*:\s+/g, ' - ')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, most)
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)?$/i.test(safe) ? `${safe || 'New folder'}${safe && ' -'}` : safe;
}

/* "Algebra (2)" when there already is an "Algebra" */
async function freePath(dir, name) {
  const taken = new Set((await fs.readdir(dir)).map((n) => n.toLowerCase()));
  const { name: stem, ext } = /\.pdf$/i.test(name) ? path.parse(name) : { name, ext: '' };
  let free = name;
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${stem} (${n})${ext}`;
  return path.join(dir, free);
}

/* the same book, by name and size, is not added twice */
async function already(file, dir) {
  const there = path.join(dir, path.basename(file));
  const [a, b] = await Promise.all([fs.stat(file), fs.stat(there).catch(() => null)]);
  return b?.size === a.size ? there : null;
}

/* copied under a hidden name first, so a copy that is cut short is never listed */
async function copyInto(file, dir) {
  await fs.mkdir(dir, { recursive: true });
  const same = await already(file, dir);
  if (same) return same;
  const to = await freePath(dir, path.basename(file));
  const part = path.join(dir, `.${path.basename(to)}.part`);
  try {
    await fs.copyFile(file, part, constants.COPYFILE_FICLONE);
    await fs.rename(part, to);
  } catch (error) {
    await fs.rm(part, { force: true }).catch(() => {});
    throw error;
  }
  return to;
}

async function moveInto(file, dir) {
  if (path.dirname(file) === dir) return file;
  const to = await freePath(dir, path.basename(file));
  await fs.rename(file, to);
  return to;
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
