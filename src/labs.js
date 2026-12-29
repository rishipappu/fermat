/* Saved labs. Each one is a .flab file in the labs folder, named after its title, and a folder in there is a folder in
   Fermat. What only matters on this computer, such as how far a lab was scrolled, is kept in Fermat's own data folder.
   So are documents and pictures until the lab they belong to is saved, and fonts. */
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { writeSafely } = require('./store');
const { inside, safeName } = require('./library');
const flab = require('./flab');

const ID = /^[a-z0-9]{1,24}$/;
const KEY = /^(doc|img|font):.{1,80}$/s;
const NAME = 'Fermat Labs';
const MOST = 2000;
/* parts of a lab that are not in its file. The first few are kept beside it, the others are only about right now */
const HERE = ['view', 'sel', 'cur'];
const LEFT_OUT = [...HERE, 'folder', 'saved', 'trash', 'figs'];

class Labs {
  /* data: Fermat's own folder for labs. config: the file that says where the labs folder is. books: tells where the
     textbooks are now. crowded and program are as in library.js */
  constructor(data, { config, suggested, books = () => null, crowded = [], program = null, trash }) {
    this.data = data;
    this.config = config;
    this.suggested = suggested;
    this.books = books;
    this.crowded = crowded;
    this.program = program;
    this.trash = trash;
    this.files = path.join(data, 'files');
    this.stateFile = path.join(data, 'here.json');
    this.known = new Map(); /* path -> what was read from it */
    this.byId = new Map();
    this.state = readJson(this.stateFile) || {};
    const { root } = readJson(config) || {};
    this.root = typeof root === 'string' ? root : null;
    this.chosen = !!this.root;
  }

  /* ---- where the labs are ---- */

  /* the Windows installer asks, and leaves the answer in a file */
  installed(file) {
    if (this.chosen) return;
    let place = '';
    try {
      place = fs
        .readFileSync(file, 'utf16le')
        .replace(/^\uFEFF/, '')
        .trim();
    } catch {}
    const { place: safe, problem } = path.isAbsolute(place) ? this.check(path.normalize(place)) : {};
    if (safe && !problem) this.use(safe);
  }

  /* beside the textbooks, unless that is not a place for them */
  usual() {
    const beside = this.books() && path.join(path.dirname(this.books()), NAME);
    return beside && !this.check(beside).problem ? beside : this.suggested;
  }

  /* a folder that holds much more than labs gets a folder for them. problem: 'program' or 'books' */
  check(folder) {
    const books = this.books();
    const crowded = path.parse(folder).root === folder || this.crowded.includes(folder) || (books && inside(folder, books));
    const place = crowded ? path.join(folder, NAME) : folder;
    const within = (dir) => !!dir && (place === dir || inside(dir, place));
    return { place, problem: within(this.program) ? 'program' : within(books) ? 'books' : '' };
  }

  use(root) {
    this.root = root;
    this.chosen = true;
    fs.mkdirSync(path.dirname(this.config), { recursive: true });
    writeSafely(this.config, JSON.stringify({ root }, null, 2));
  }

  choose(folder) {
    const { place, problem } = this.check(folder);
    if (!problem) {
      fs.mkdirSync(place, { recursive: true });
      this.use(place);
    }
    return { place, problem };
  }

  /* ---- reading ---- */

  /* a folder nobody chose is used from the moment something is put in it */
  settle() {
    if (!this.chosen) this.use(this.usual());
    fs.mkdirSync(this.root, { recursive: true });
  }

  /* everything the page shows. first: no lab was ever kept on this computer */
  load() {
    let problem = '';
    const bad = [];
    const folders = [];
    const found = [];
    if (!this.chosen) this.root = this.usual();
    try {
      const look = (dir, folder) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.name.startsWith('.') || found.length >= MOST) continue;
          const file = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (folder) continue;
            folders.push(entry.name);
            look(file, entry.name);
          } else if (/\.flab$/i.test(entry.name)) found.push({ file, folder });
        }
      };
      /* it is made when the first lab is saved. On a drive that is not connected, even the folder around it is missing */
      if (fs.existsSync(this.root)) look(this.root, '');
      else if (this.chosen && !fs.existsSync(path.dirname(this.root))) throw new Error('missing');
    } catch {
      problem = `Fermat could not find ${this.root}. It may have been moved, renamed or disconnected. You can choose another folder in Settings.`;
    }
    if (!problem) this.bringOld(found);

    const known = new Map();
    this.byId.clear();
    for (const { file, folder } of found) {
      try {
        const { mtimeMs, size } = fs.statSync(file);
        let it = this.known.get(file);
        if (it?.mtimeMs !== mtimeMs || it.size !== size) it = this.open(file, mtimeMs, size);
        known.set(file, { ...it, folder });
      } catch (error) {
        console.error(`Could not read ${file}: ${error.message}`);
        bad.push({
          name: path.basename(file),
          folder,
          why: error instanceof flab.Unreadable ? error.message : 'It could not be read.',
        });
      }
    }
    /* a copy that was made in the file manager is a lab of its own. The one Fermat already knew keeps the name */
    const all = [...known.values()].sort((a, b) => this.known.has(b.file) - this.known.has(a.file) || a.mtimeMs - b.mtimeMs);
    this.known = known;
    for (const it of all) {
      if (this.byId.has(it.lab.id))
        try {
          const id = this.free();
          this.write(it.file, { ...it, lab: { ...it.lab, id } }, it.folder);
        } catch (error) {
          console.error(`Could not tell two labs apart: ${error.message}`);
          this.known.delete(it.file);
        }
      else this.byId.set(it.lab.id, it);
    }
    return {
      first: !all.length && !bad.length && !fs.existsSync(this.stateFile),
      root: this.root,
      problem,
      bad,
      folders: folders.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      labs: [...this.byId.values()].map((it) => this.whole(it)),
    };
  }

  whole(it) {
    return { ...it.lab, ...this.state[it.lab.id], folder: it.folder, saved: true };
  }

  open(file, mtimeMs, size) {
    const { lab, files } = flab.read(file);
    if (!Array.isArray(lab.items) || !Array.isArray(lab.chat)) throw new flab.Unreadable('It is damaged, or it is not a Fermat lab.');
    if (typeof lab.id !== 'string' || !ID.test(lab.id)) lab.id = this.free();
    return { file, mtimeMs, size, lab: without(lab, LEFT_OUT), files };
  }

  free() {
    let id;
    do id = randomBytes(5).toString('hex');
    while (this.byId.has(id));
    return id;
  }

  /* labs from before the labs folder were JSON files in Fermat's data folder. The old file stays, set aside */
  bringOld(found) {
    if (!fs.existsSync(this.data)) return;
    for (const name of fs.readdirSync(this.data)) {
      if (!/^[a-z0-9]{1,24}\.json$/.test(name) || name === 'here.json') continue;
      const file = path.join(this.data, name);
      const lab = readJson(file);
      if (lab?.id !== name.slice(0, -5) || !Array.isArray(lab.items) || !Array.isArray(lab.chat)) continue;
      if (!this.save(lab.id, JSON.stringify(lab))) continue;
      found.push({ file: this.byId.get(lab.id).file, folder: '' });
      fs.renameSync(file, `${file}.moved`);
    }
  }

  /* ---- saving ---- */

  /* true once it is on disk */
  save(id, json) {
    try {
      const all = JSON.parse(json);
      if (!ID.test(id) || all.id !== id) return false;
      this.settle();
      const lab = without(all, LEFT_OUT);
      const was = this.byId.get(id);
      const folder = was ? was.folder : typeof all.folder === 'string' ? this.folder(all.folder, true) : '';
      const there = was && fs.existsSync(was.file);
      /* the time of saving alone is not a change, and neither is scrolling */
      if (!there || JSON.stringify({ ...was.lab, savedAt: 0 }) !== JSON.stringify({ ...lab, savedAt: 0 })) {
        const undo = [...(all.trash || []).map((f) => `doc:${f}`), ...(all.figs || []).map((f) => `img:${f}`)];
        for (const key of undo)
          if (there && was.files.has(key) && !keysOf(lab).includes(key) && !fs.existsSync(this.place(key)))
            this.putAway(key, flab.readPart(was.file, was.files.get(key)));
        const dir = path.join(this.root, folder);
        fs.mkdirSync(dir, { recursive: true });
        const file = there && was.lab.title === lab.title ? was.file : freeFile(dir, lab.title, was?.file);
        this.write(file, { lab, files: was?.files || new Map(), file: there ? was.file : null }, folder);
        if (there && was.file !== file) {
          fs.rmSync(was.file, { force: true });
          this.known.delete(was.file);
        }
      }
      this.remember(id, Object.fromEntries(HERE.filter((k) => all[k] !== undefined).map((k) => [k, all[k]])));
      return true;
    } catch (error) {
      console.error(`Could not save a lab: ${error.message}`);
      return false;
    }
  }

  /* from: an earlier version of the lab, whose files are copied over */
  write(file, { lab, files, file: from }, folder) {
    const parts = [];
    const used = [];
    for (const key of keysOf(lab)) {
      const own = this.place(key);
      if (fs.existsSync(own)) {
        parts.push({ key, data: plain(fs.readFileSync(own)) });
        used.push(own);
      } else if (from && files.has(key)) parts.push({ key, from, part: files.get(key) });
      else console.error(`A file of a lab is missing: ${key}`);
    }
    writeSafely(file, flab.pack(lab, parts), hidden(file));
    const { mtimeMs, size } = fs.statSync(file);
    const it = { ...this.open(file, mtimeMs, size), folder };
    this.known.set(file, it);
    this.byId.set(lab.id, it);
    for (const own of used) fs.rmSync(own, { force: true });
  }

  remember(id, here) {
    if (JSON.stringify(this.state[id]) === JSON.stringify(here)) return;
    this.state[id] = here;
    this.keepState();
  }
  keepState() {
    fs.mkdirSync(this.data, { recursive: true });
    writeSafely(this.stateFile, JSON.stringify(this.state));
  }

  find(id) {
    const it = this.byId.get(id);
    if (!it) throw new Error('That lab is not in the labs folder.');
    return it;
  }

  /* to the system's trash. A lab that was never saved has no file */
  async remove(id) {
    const it = this.byId.get(id);
    if (it && fs.existsSync(it.file)) await this.trash(it.file);
    if (it) this.known.delete(it.file);
    this.byId.delete(id);
    if (delete this.state[id]) this.keepState();
  }

  move(id, folder) {
    const it = this.find(id);
    if (it.folder === folder) return;
    const file = freeFile(path.join(this.root, this.folder(folder)), it.lab.title);
    carry(it.file, file);
    this.known.delete(it.file);
    const now = { ...it, file, folder };
    this.known.set(file, now);
    this.byId.set(id, now);
  }

  /* ---- folders ---- */

  /* the name of a folder that is there. make: it may be new */
  folder(name, make) {
    if (name === '') return '';
    if (make) name = safeName(name);
    if (typeof name !== 'string' || name !== path.basename(name) || /^\.+$/.test(name))
      throw new Error('That is not the name of a folder.');
    if (!make && !fs.existsSync(path.join(this.root, name))) throw new Error('That folder is not there any more.');
    return name;
  }
  /* the folder with this name, which is made if it is not there */
  ensure(name) {
    if (!name) return '';
    this.settle();
    const safe = this.folder(name, true);
    fs.mkdirSync(path.join(this.root, safe), { recursive: true });
    return safe;
  }
  /* every lab, as { file, folder } */
  all() {
    this.load();
    return [...this.byId.values()].map(({ file, folder }) => ({ file, folder }));
  }
  createFolder(name) {
    this.settle();
    const dir = freeDir(this.root, safeName(name));
    fs.mkdirSync(dir, { recursive: true });
    return path.basename(dir);
  }
  renameFolder(from, name) {
    const wanted = safeName(name);
    if (!from || wanted === from) return from;
    const old = path.join(this.root, this.folder(from));
    const to = wanted.toLowerCase() === from.toLowerCase() ? path.join(this.root, wanted) : freeDir(this.root, wanted);
    fs.renameSync(old, to);
    return path.basename(to);
  }
  /* what goes with a folder, to tell the reader before it is removed */
  contents(name) {
    const all = fs.readdirSync(path.join(this.root, this.folder(name)), { recursive: true, withFileTypes: true });
    const files = all.filter((f) => f.isFile() && !f.name.startsWith('.'));
    const labs = files.filter((f) => /\.flab$/i.test(f.name)).length;
    return { labs, others: files.length - labs };
  }
  async removeFolder(name) {
    if (!name) throw new Error('The labs folder itself cannot be removed.');
    await this.trash(path.join(this.root, this.folder(name)));
  }

  /* ---- a .flab from somewhere else ---- */

  /* puts a copy in the labs folder, unless the lab is there already. { id } of the lab to open, or { why } not */
  bring(file, folder = '', name = path.parse(file).name) {
    try {
      if (this.known.has(file)) return { id: this.known.get(file).lab.id };
      const { mtimeMs, size } = fs.statSync(file);
      const it = this.open(file, mtimeMs, size);
      const same = this.byId.get(it.lab.id);
      if (same && alike(same, it)) return { id: it.lab.id };
      if (same) it.lab.id = this.free();
      this.settle();
      const dir = path.join(this.root, this.folder(folder));
      const place = freeFile(dir, it.lab.title || name);
      /* two labs in one folder can be told apart by their titles */
      if (it.lab.title && fs.existsSync(path.join(dir, `${safeName(it.lab.title)}.flab`))) it.lab.title = path.basename(place, '.flab');
      this.write(place, it, folder);
      return { id: it.lab.id };
    } catch (error) {
      console.error(`Could not open ${file}: ${error.message}`);
      return { name: path.basename(file), why: error instanceof flab.Unreadable ? error.message : 'The file could not be read.' };
    }
  }

  /* ---- documents, pictures and fonts, before they are part of a file ---- */

  /* keys hold names that people chose, such as a font's, so files are not named after them */
  place(key) {
    if (typeof key !== 'string' || !KEY.test(key)) throw new Error('That is not the name of a file in a lab');
    return path.join(this.files, `${key.split(':')[0]}-${createHash('sha256').update(key).digest('hex').slice(0, 32)}`);
  }

  async readFile(key) {
    const own = this.place(key);
    try {
      if (fs.existsSync(own)) return plain(await fs.promises.readFile(own));
      for (const it of this.byId.values()) if (it.files.has(key)) return flab.readPart(it.file, it.files.get(key));
    } catch (error) {
      console.error(`Could not read a file of a lab: ${error.message}`);
    }
    return null;
  }

  putAway(key, bytes) {
    fs.mkdirSync(this.files, { recursive: true });
    writeSafely(this.place(key), bytes);
  }

  writeFile(key, bytes) {
    try {
      this.putAway(key, bytes);
      return true;
    } catch (error) {
      console.error(`Could not save a file of a lab: ${error.message}`);
      return false;
    }
  }

  removeFile(key) {
    return fs.promises.rm(this.place(key), { force: true });
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(`Could not read ${file}: ${error.message}`);
    return null;
  }
}

const without = (lab, keys) => Object.fromEntries(Object.entries(lab).filter(([k]) => !keys.includes(k)));

/* the files that a lab uses: its document, and the pictures named in its texts */
function keysOf(lab) {
  const doc = typeof lab.doc?.file === 'string' && /^[\w-]{1,80}$/.test(lab.doc.file) ? [`doc:${lab.doc.file}`] : [];
  const figs = [...JSON.stringify(lab).matchAll(/\(img:([\w-]{1,80})|\{fig-(\w{1,80})\}/g)].map((m) => `img:${m[1] || m[2]}`);
  return [...doc, ...new Set(figs)];
}

/* pictures were once kept as the text of a data URL */
function plain(data) {
  const head = data.subarray(0, 40).toString('latin1');
  const url = /^data:image\/(?:png|jpeg);base64,/.exec(head);
  return url ? Buffer.from(data.toString('latin1', url[0].length), 'base64') : data;
}

const alike = (a, b) =>
  JSON.stringify({ ...a.lab, savedAt: 0 }) === JSON.stringify({ ...b.lab, savedAt: 0 }) &&
  [...a.files].every(([key, part]) => b.files.get(key)?.crc === part.crc);

/* a file that is not complete yet is hidden, so it is never listed */
const hidden = (file) => path.join(path.dirname(file), `.${path.basename(file)}.new`);

function free(dir, stem, ending, own) {
  const taken = new Set(fs.existsSync(dir) ? fs.readdirSync(dir).map((n) => n.toLowerCase()) : []);
  if (own && path.dirname(own) === dir) taken.delete(path.basename(own).toLowerCase());
  let name = stem + ending;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem} (${n})${ending}`;
  return path.join(dir, name);
}
const freeDir = (dir, name) => free(dir, name, '');
const freeFile = (dir, title, own) => free(dir, safeName(title || 'Untitled lab'), '.flab', own);

/* to another folder, also when that is on another drive */
function carry(from, to) {
  try {
    fs.renameSync(from, to);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    fs.copyFileSync(from, hidden(to));
    fs.renameSync(hidden(to), to);
    fs.rmSync(from);
  }
}

module.exports = { Labs };
