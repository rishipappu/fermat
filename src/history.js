/* The earlier versions of a lab, kept in its .flab file as history.json: { versions: [{ id, at, kept, by, app, files, lab }], parts }.
   Anything long in a lab is put in parts once, under a hash of what it says, and { "$part": hash } stands in its place. So a version
   costs only what changed in it. The file can come from anyone, so read() trusts none of it. */
const { createHash, randomBytes } = require('node:crypto');
const { tr } = require('./i18n');

const LONG = 300;
const MOST = 200;
const MOST_TEXT = 12 * 1024 * 1024;
const MOST_FILES = 100 * 1024 * 1024;
const MOST_OPEN = 64 * 1024 * 1024;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/* how long someone works before the next version is kept */
const APART = 10 * MINUTE;
const ID = /^[a-z0-9]{1,24}$/;

const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 24);
const partOf = (x) => (isObject(x) && typeof x.$part === 'string' ? x.$part : null);
const time = (x) => (typeof x === 'string' && Date.parse(x)) || 0;
const text = (x, most) => (typeof x === 'string' ? x.slice(0, most) : '');

/* who saved something: a number made up for this computer, and a name if they gave one */
function person(x) {
  if (!isObject(x) || !/^[\w-]{1,40}$/.test(x.id)) return undefined;
  const name = text(x.name, 80);
  return { id: x.id, ...(name && { name }) };
}

const files = (x) => (Array.isArray(x) ? x.filter((key) => /^(doc|img):[\w-]{1,80}$/.test(key)).slice(0, 500) : []);
const none = () => ({ versions: [], parts: {} });

function read(data) {
  const from = JSON.parse(data.toString('utf8'));
  const parts = {};
  /* a part under the wrong hash could later stand in for something else */
  for (const [key, value] of Object.entries(isObject(from?.parts) ? from.parts : {}))
    if (/^[0-9a-f]{24}$/.test(key) && hash(JSON.stringify(value)) === key) parts[key] = value;
  const versions = (Array.isArray(from?.versions) ? from.versions : [])
    .filter((v) => isObject(v) && ID.test(v.id) && time(v.at) && isObject(v.lab))
    .slice(-MOST)
    .map((v) => ({
      id: v.id,
      at: new Date(time(v.at)).toISOString(),
      kept: new Date(time(v.kept) || time(v.at)).toISOString(),
      by: person(v.by),
      app: text(v.app, 20),
      files: files(v.files),
      lab: v.lab,
    }));
  return { versions, parts };
}

function pack(x, parts) {
  if (x === null || typeof x !== 'object') {
    if (typeof x !== 'string' || x.length < LONG) return x;
  } else x = Array.isArray(x) ? x.map((y) => pack(y, parts)) : Object.fromEntries(Object.entries(x).map(([k, y]) => [k, pack(y, parts)]));
  const json = JSON.stringify(x);
  if (json.length < LONG) return x;
  const key = hash(json);
  parts[key] ??= JSON.parse(json);
  return { $part: key };
}

/* what stands behind one { $part }, with the parts in it still packed */
function look(x, parts) {
  const key = partOf(x);
  return key ? (Object.hasOwn(parts, key) ? parts[key] : undefined) : x;
}

function unpack(x, parts, left = { size: MOST_OPEN }) {
  const key = partOf(x);
  if (key) {
    if (!Object.hasOwn(parts, key)) throw new Error(tr('A part of this version is missing.'));
    x = parts[key];
    left.size -= JSON.stringify(x).length;
    if (left.size < 0) throw new Error(tr('This version is too large.'));
  }
  if (Array.isArray(x)) return x.map((y) => unpack(y, parts, left));
  return isObject(x) ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, unpack(y, parts, left)])) : x;
}

/* calls found() with the key of every part in x, once */
function visit(x, parts, found, seen) {
  const key = partOf(x);
  if (key) {
    if (seen.has(key) || !Object.hasOwn(parts, key)) return;
    seen.add(key);
    found(key);
    x = parts[key];
  }
  if (x && typeof x === 'object') for (const y of Object.values(x)) visit(y, parts, found, seen);
}

/* leaves out the parts that no version uses */
function tidy({ versions, parts }) {
  const used = {};
  const seen = new Set();
  for (const v of versions) visit(v.lab, parts, (key) => (used[key] = parts[key]), seen);
  return { versions, parts: used };
}

/* every version of the last day stays, then the last one of each hour, and after a month the last one of each day */
function thin(versions, now) {
  const group = (v) => {
    const at = time(v.at);
    if (now - at < DAY) return v.id;
    return now - at < 30 * DAY ? `hour ${Math.floor(at / HOUR)}` : `day ${Math.floor(at / DAY)}`;
  };
  return versions.filter((v, i) => i === versions.length - 1 || group(v) !== group(versions[i + 1])).slice(-MOST);
}

/* is the state that is about to be replaced worth keeping? It is after ten minutes of work, or after a break, or when someone else
   made it. state: as in add(). by: who saves now */
function isDue({ versions }, state, { by, now }) {
  const newest = versions.at(-1);
  const long = (date) => Math.abs(now - time(date)) >= APART;
  return !newest || long(newest.kept) || long(state.at) || (!!state.by && state.by.id !== by.id);
}

/* state: { lab, at, by, app, files }, where files are the keys of what the lab uses. sizeOf tells how large one is, and current are
   the ones the lab has anyway */
function add(history, state, { now, sizeOf, current }) {
  const parts = { ...history.parts };
  const { lab, at, by, app, files } = state;
  const version = { id: randomBytes(5).toString('hex'), at, kept: new Date(now).toISOString(), by, app, files, lab: pack(lab, parts) };
  /* the lab itself stays readable, whatever its size */
  if (partOf(version.lab)) version.lab = parts[partOf(version.lab)];
  let next = tidy({ versions: thin([...history.versions, version], now), parts });
  const heavy = () => Object.values(next.parts).reduce((n, x) => n + JSON.stringify(x).length, 0) > MOST_TEXT;
  while (next.versions.length > 1 && heavy())
    next = tidy({ ...next, versions: next.versions.slice(Math.max(1, Math.floor(next.versions.length / 10))) });
  /* a document that was replaced can be large. The oldest versions with files of their own go first */
  for (;;) {
    const extra = filesOf(next).filter((key) => !current.includes(key));
    if (extra.reduce((n, key) => n + (sizeOf(key) || 0), 0) <= MOST_FILES) return next;
    const first = next.versions.find((v) => v.files.some((key) => extra.includes(key)));
    next = tidy({ ...next, versions: next.versions.filter((v) => v !== first) });
  }
}
const filesOf = ({ versions }) => [...new Set(versions.flatMap((v) => v.files))];

const open = ({ versions, parts }, id) => {
  const version = versions.find((v) => v.id === id);
  if (!version) throw new Error(tr('That version is not in the lab any more.'));
  return unpack(version.lab, parts);
};

/* the versions without the questions and answers in them */
const withoutChats = ({ versions, parts }) => tidy({ versions: versions.map((v) => ({ ...v, lab: { ...v.lab, chat: [] } })), parts });
const hasChats = ({ versions, parts }) => versions.some((v) => !!look(v.lab.chat, parts)?.length);

/* for the list of versions, the newest first: what each one changed in the one before it. now: the lab as it is */
function list({ versions, parts }, now) {
  parts = { ...parts };
  const all = [...versions, { ...now, id: '', lab: pack(now.lab, parts) }].map(({ id, at, by, lab: packed }) => {
    const lab = look(packed, parts) || {};
    const items = look(lab.items, parts);
    return {
      id,
      at: time(at),
      name: by?.name || '',
      title: text(look(lab.title, parts), 80),
      doc: JSON.stringify(look(lab.doc, parts) ? content(look(lab.doc, parts)) : null),
      messages: look(lab.chat, parts)?.length || 0,
      tabs: new Map(
        (Array.isArray(items) ? items : []).map((packedItem, i) => {
          const item = look(packedItem, parts) || {};
          return [String(item.id ?? i), { tool: text(look(item.tool, parts), 20), is: JSON.stringify(packedItem) }];
        }),
      ),
    };
  });
  return all
    .map((v, i) => {
      const was = all[i - 1] || { tabs: new Map(), doc: 'null', messages: 0, title: v.title };
      const tools = (tabs) => tabs.map(([, tab]) => tab.tool).filter((tool) => tool && tool !== 'new');
      return {
        id: v.id,
        at: v.at,
        name: v.name,
        title: v.title,
        renamed: v.title !== was.title,
        doc: v.doc !== was.doc ? (v.doc === 'null' ? 'removed' : was.doc === 'null' ? 'added' : 'changed') : '',
        added: tools([...v.tabs].filter(([id]) => !was.tabs.has(id) || was.tabs.get(id).tool === 'new')),
        removed: tools([...was.tabs].filter(([id]) => !v.tabs.has(id))),
        changed: tools(
          [...v.tabs].filter(([id, tab]) => was.tabs.has(id) && was.tabs.get(id).tool !== 'new' && was.tabs.get(id).is !== tab.is),
        ),
        messages: v.messages - was.messages,
      };
    })
    .reverse();
}
/* a document without its preview picture, which is drawn again at times */
const content = (doc) => ({ ...doc, thumb: '' });

module.exports = { none, read, add, isDue, open, list, filesOf, withoutChats, hasChats, person };
