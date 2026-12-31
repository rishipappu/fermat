/* A backup is a ZIP with the notes, chats and settings, and every lab as its .flab file. The books are left out, because
   they are large, and so are the API keys, because a backup is easy to pass on by mistake. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { KEYS } = require('./store');
const { tr } = require('./i18n');
const { Unreadable, broken, opened, parts, unpack, stored, squeezed, zip } = require('./zip');

const FORMAT = 'fermat-backup';
const VERSION = 1;
const INFO = 'fermat-backup.json';
const MOST_PARTS = 5000;
const MOST = 1024 * 1024 * 1024;
/* a ZIP of this kind ends at 4 GB, and it is put together in memory */
const MOST_ALL = 1.5 * 1024 * 1024 * 1024;

function make({ store, labs }) {
  store.flush();
  const list = [{ name: INFO, ...squeezed(Buffer.from(JSON.stringify({ format: FORMAT, version: VERSION }))) }];
  for (const [key, value] of Object.entries(store.load()))
    list.push({ name: `store/${key}.json`, ...squeezed(Buffer.from(JSON.stringify(value))) });
  let size = 0;
  for (const { file, folder } of labs.all()) {
    size += fs.statSync(file).size;
    if (size > MOST_ALL) throw new Error(tr('Your labs are too large for one backup. Copy the labs folder instead.'));
    list.push({ name: ['labs', folder, path.basename(file)].filter(Boolean).join('/'), ...stored(fs.readFileSync(file)) });
  }
  return zip(list);
}

/* Notes and settings take the place of the ones that are here, which are set aside in a folder of their own first. Labs are
   added beside the ones that are here, and one that is here already is not added twice. */
function restore(file, { store, labs }) {
  const { values, found } = opened(file, (handle, size) => {
    const all = parts(handle, size, MOST_PARTS);
    const json = (part) => {
      try {
        return JSON.parse(unpack(handle, size, part, MOST).toString('utf8'));
      } catch {
        throw broken();
      }
    };
    const info = all.has(INFO) && json(all.get(INFO));
    if (info?.format !== FORMAT || !Number.isInteger(info.version)) throw new Unreadable(tr('It is not a Fermat backup.'));
    if (info.version > VERSION) throw new Unreadable(tr('It was made by a newer version of Fermat. Update Fermat to open it.'));
    const values = {};
    for (const key of KEYS) if (all.has(`store/${key}.json`)) values[key] = json(all.get(`store/${key}.json`));
    const found = [];
    for (const [name, part] of all) {
      const [top, ...rest] = name.split('/');
      if (top !== 'labs' || !/\.flab$/i.test(name) || rest.length > 2) continue;
      found.push({ folder: rest.length === 2 ? rest[0] : '', name: rest.at(-1), data: () => readAgain(file, part) });
    }
    return { values, found };
  });
  store.replace(values);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fermat-restore-'));
  const bad = [];
  let count = 0;
  try {
    for (const [n, { folder, name, data }] of found.entries()) {
      const place = path.join(dir, `${n}.flab`);
      try {
        fs.writeFileSync(place, data());
        const { why } = labs.bring(place, labs.ensure(folder), path.parse(name).name);
        if (why) bad.push(name);
        else count++;
      } catch (error) {
        console.error(`Could not restore a lab: ${error.message}`);
        bad.push(name);
      }
      fs.rmSync(place, { force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { labs: count, bad };
}
const readAgain = (file, part) => opened(file, (handle, size) => unpack(handle, size, part, MOST));

module.exports = { make, restore };
