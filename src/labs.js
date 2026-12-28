/* Saved labs, one JSON file each, and the documents, pictures and fonts that belong to them. */
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { writeSafely } = require('./store');

const ID = /^[a-z0-9]{1,24}$/;
const KEY = /^(doc|img|font):.{1,80}$/s;

class Labs {
  constructor(folder) {
    this.folder = folder;
    this.files = path.join(folder, 'files');
  }

  file(id) {
    if (typeof id !== 'string' || !ID.test(id)) throw new Error('That is not the name of a lab');
    return path.join(this.folder, `${id}.json`);
  }

  /* every saved lab, or null when there never was one */
  load() {
    if (!fs.existsSync(this.folder)) return null;
    const names = new Set(fs.readdirSync(this.folder).map((name) => /^([a-z0-9]+)\.json(\.bak)?$/.exec(name)?.[1]));
    return [...names]
      .filter(Boolean)
      .map((id) => this.read(id))
      .filter(Boolean);
  }

  /* a damaged file is set aside, and the last good copy is used */
  read(id) {
    const file = this.file(id);
    for (const name of [file, `${file}.bak`]) {
      try {
        const lab = JSON.parse(fs.readFileSync(name, 'utf8'));
        if (lab?.id === id && Array.isArray(lab.items) && Array.isArray(lab.chat)) return lab;
        throw new Error('it is not a lab');
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        console.error(`Could not read ${name}: ${error.message}`);
        if (name === file) fs.renameSync(file, `${file}.damaged`);
      }
    }
    return null;
  }

  /* true once it is on disk */
  save(id, json) {
    try {
      const file = this.file(id);
      if (JSON.parse(json).id !== id) return false;
      fs.mkdirSync(this.folder, { recursive: true });
      if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
      writeSafely(file, json);
      return true;
    } catch (error) {
      console.error(`Could not save a lab: ${error.message}`);
      return false;
    }
  }

  remove(id) {
    const file = this.file(id);
    /* the copy goes first, so a lab that was deleted cannot come back from it */
    fs.rmSync(`${file}.bak`, { force: true });
    fs.rmSync(file, { force: true });
  }

  /* keys hold names that people chose, such as a font's, so files are not named after them */
  place(key) {
    if (typeof key !== 'string' || !KEY.test(key)) throw new Error('That is not the name of a file in a lab');
    return path.join(this.files, `${key.split(':')[0]}-${createHash('sha256').update(key).digest('hex').slice(0, 32)}`);
  }

  readFile(key) {
    return fs.promises.readFile(this.place(key)).catch((error) => {
      if (error.code !== 'ENOENT') console.error(`Could not read a file of a lab: ${error.message}`);
      return null;
    });
  }

  async writeFile(key, bytes) {
    const file = this.place(key);
    try {
      await fs.promises.mkdir(this.files, { recursive: true });
      await fs.promises.writeFile(`${file}.new`, bytes, { flush: true });
      await fs.promises.rename(`${file}.new`, file);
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

module.exports = { Labs };
