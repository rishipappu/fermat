/* Notes and settings, one JSON file each. Writes are grouped, and replace the old file only once the
   new one is complete. The last good copy is kept as .bak, so a damaged file never costs the notes. */
const fs = require('node:fs');
const path = require('node:path');

const KEYS = [
  'notes',
  'edits',
  'shelf',
  'font',
  'outlines',
  'theme',
  'view',
  'highlight',
  'highlightregular',
  'colors',
  'closed',
  'opens',
  'prefs',
  'lab',
];

class Store {
  constructor(dir) {
    this.dir = dir;
    this.waiting = new Map();
    this.timer = null;
    /* true from a restored backup until the page has read it, so the page cannot write what it had before over it */
    this.closed = false;
    fs.mkdirSync(dir, { recursive: true });
  }

  file(key) {
    return path.join(this.dir, `${key}.json`);
  }

  load() {
    this.flush();
    this.closed = false;
    const all = {};
    for (const key of KEYS) {
      const value = this.read(key);
      if (value !== undefined) all[key] = value;
    }
    return all;
  }

  read(key) {
    const file = this.file(key);
    for (const name of [file, `${file}.bak`]) {
      try {
        const text = fs.readFileSync(name, 'utf8');
        const value = JSON.parse(text);
        if (name === file) fs.copyFileSync(file, `${file}.bak`);
        else fs.copyFileSync(file, `${file}.damaged`);
        return value;
      } catch (error) {
        if (error.code !== 'ENOENT') console.error(`Could not read ${name}: ${error.message}`);
      }
    }
    return undefined;
  }

  set(key, json) {
    if (this.closed || !KEYS.includes(key) || typeof json !== 'string') return;
    this.waiting.set(key, json);
    this.timer ??= setTimeout(() => this.flush(), 400);
  }

  /* puts other notes and settings in place of these, which are kept in a folder beside them */
  replace(values) {
    this.flush();
    fs.cpSync(this.dir, path.join(path.dirname(this.dir), `${path.basename(this.dir)}-before-restore`), { recursive: true, force: true });
    for (const key of KEYS) {
      if (Object.hasOwn(values, key)) writeSafely(this.file(key), JSON.stringify(values[key]));
      else for (const name of [this.file(key), `${this.file(key)}.bak`]) fs.rmSync(name, { force: true });
    }
    this.closed = true;
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    for (const [key, json] of this.waiting) {
      try {
        writeSafely(this.file(key), json);
        this.waiting.delete(key);
      } catch (error) {
        console.error(`Could not save ${key}: ${error.message}`);
      }
    }
  }
}

/* part: what the file is called until it is complete */
function writeSafely(file, data, part = `${file}.new`) {
  fs.writeFileSync(part, data, { flush: true });
  fs.renameSync(part, file);
}

module.exports = { Store, KEYS, writeSafely };
