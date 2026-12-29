/* A .flab file is one saved lab: a ZIP with lab.json and the lab's document and pictures beside it. It can
   come from anyone, so everything in it is checked. */
const { Unreadable, broken, opened, parts, raw, unpack, stored, squeezed, zip } = require('./zip');

const FORMAT = 'fermat-lab';
const VERSION = 1;
const MOST_JSON = 64 * 1024 * 1024;
const MOST_FILE = 1024 * 1024 * 1024;
const KEY = /^(doc|img):[\w-]{1,80}$/;

/* { lab, files }: the lab as it was saved, and a Map of the keys of its files to where they are */
function read(file) {
  return opened(file, (handle, size) => {
    const all = parts(handle, size);
    if (!all.has('lab.json')) throw broken();
    let top;
    try {
      top = JSON.parse(unpack(handle, size, all.get('lab.json'), MOST_JSON).toString('utf8'));
    } catch {
      throw broken();
    }
    if (top?.format !== FORMAT || !Number.isInteger(top.version) || top.version < 1) throw broken();
    if (top.version > VERSION) throw new Unreadable('It was made by a newer version of Fermat. Update Fermat to open it.');
    if (!top.lab || typeof top.lab !== 'object' || Array.isArray(top.lab)) throw broken();
    const files = new Map();
    for (const f of Array.isArray(top.files) ? top.files : [])
      if (KEY.test(f?.key) && typeof f.path === 'string' && f.path !== 'lab.json' && all.has(f.path)) files.set(f.key, all.get(f.path));
    return { lab: top.lab, files };
  });
}

/* one of the files that read() found */
const readPart = (file, part) => opened(file, (handle, size) => unpack(handle, size, part, MOST_FILE));

/* pictures are named after what they are */
function kind(key, data) {
  if (key.startsWith('doc:')) return data.subarray(0, 1024).includes('%PDF') ? 'pdf' : 'bin';
  return data[0] === 0xff && data[1] === 0xd8 ? 'jpg' : 'png';
}

/* files: [{ key, data }], or [{ key, from, part }] for one that is copied from another .flab without unpacking it */
function pack(lab, files) {
  const named = files.map(({ key, data, from, part }) => {
    const made = data
      ? stored(data)
      : { method: part.method, crc: part.crc, size: part.size, body: opened(from, (handle, size) => raw(handle, size, part)) };
    const first = data || (part.method ? null : made.body);
    const [type, id] = key.split(':');
    const ending = first ? kind(key, first) : type === 'doc' ? 'pdf' : 'png';
    return { key, path: `files/${type === 'doc' ? 'document' : 'fig'}-${id}.${ending}`, made };
  });
  const json = Buffer.from(JSON.stringify({ format: FORMAT, version: VERSION, lab, files: named.map(({ key, path }) => ({ key, path })) }));
  return zip([{ name: 'lab.json', ...squeezed(json) }, ...named.map(({ path, made }) => ({ name: path, ...made }))]);
}

module.exports = { read, readPart, pack, Unreadable };
