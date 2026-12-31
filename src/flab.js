/* A .flab file is one saved lab: a ZIP with lab.json, history.json for its earlier versions, and the document and pictures that they
   use beside it. lab.json also says who made the lab and when, in meta. It can come from anyone, so everything in it is checked. */
const { tr } = require('./i18n');
const { Unreadable, broken, opened, parts, raw, unpack, stored, squeezed, zip } = require('./zip');

const FORMAT = 'fermat-lab';
const VERSION = 1;
const MOST_JSON = 64 * 1024 * 1024;
const MOST_FILE = 1024 * 1024 * 1024;
const OWN = ['lab.json', 'history.json'];
const KEY = /^(doc|img):[\w-]{1,80}$/;

/* the lab as it was saved, what is known about it (meta), a Map of the keys of its files to where they are, the keys that its earlier
   versions use (earlier), and where those versions are (history) */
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
    if (top.version > VERSION) throw new Unreadable(tr('It was made by a newer version of Fermat. Update Fermat to open it.'));
    if (!top.lab || typeof top.lab !== 'object' || Array.isArray(top.lab)) throw broken();
    const files = new Map();
    const earlier = new Set();
    for (const f of Array.isArray(top.files) ? top.files : [])
      if (KEY.test(f?.key) && typeof f.path === 'string' && !OWN.includes(f.path) && all.has(f.path)) {
        files.set(f.key, all.get(f.path));
        if (f.earlier) earlier.add(f.key);
      }
    return { lab: top.lab, meta: top.meta, files, earlier, history: all.get('history.json') || null };
  });
}

/* one of the files that read() found */
const readPart = (file, part) => opened(file, (handle, size) => unpack(handle, size, part, MOST_FILE));

const readHistory = (file, part) => opened(file, (handle, size) => unpack(handle, size, part, MOST_JSON));

/* pictures are named after what they are */
function kind(key, data) {
  if (key.startsWith('doc:')) return data.subarray(0, 1024).includes('%PDF') ? 'pdf' : 'bin';
  return data[0] === 0xff && data[1] === 0xd8 ? 'jpg' : 'png';
}

/* a part of another .flab, without unpacking it */
const copied = (from, part) => ({
  method: part.method,
  crc: part.crc,
  size: part.size,
  body: opened(from, (handle, size) => raw(handle, size, part)),
});

/* files: [{ key, data }], or [{ key, from, part }] for one that is copied. history: the versions, or { from, part } */
function pack(lab, files, { meta, history } = {}) {
  const named = files.map(({ key, data, from, part, earlier }) => {
    const made = data ? stored(data) : copied(from, part);
    const first = data || (part.method ? null : made.body);
    const [type, id] = key.split(':');
    const ending = first ? kind(key, first) : type === 'doc' ? 'pdf' : 'png';
    return { key, earlier, path: `files/${type === 'doc' ? 'document' : 'fig'}-${id}.${ending}`, made };
  });
  const list = named.map(({ key, path, earlier }) => ({ key, path, ...(earlier && { earlier }) }));
  const json = Buffer.from(JSON.stringify({ format: FORMAT, version: VERSION, ...(meta && { meta }), lab, files: list }));
  return zip([
    { name: 'lab.json', ...squeezed(json) },
    ...(history ? [{ name: 'history.json', ...(history.part ? copied(history.from, history.part) : squeezed(history.data)) }] : []),
    ...named.map(({ path, made }) => ({ name: path, ...made })),
  ]);
}

module.exports = { read, readPart, readHistory, pack, Unreadable };
