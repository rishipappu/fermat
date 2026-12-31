/* The labs folder and .flab files, without starting the app. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { Labs } = require('../src/labs');
const flab = require('../src/flab');
const { tempDir } = require('./helpers');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.7 not really');
const lab = (more) => ({ id: 'abc123', title: 'Homework: 3/4', desc: '', items: [], cur: -1, chat: [], doc: null, updated: 1, ...more });

async function setup(options = {}) {
  const dir = await tempDir();
  const removed = [];
  const make = () =>
    new Labs(path.join(dir, 'data', 'labs'), {
      config: path.join(dir, 'data', 'labs.json'),
      suggested: path.join(dir, 'Documents', 'Fermat Labs'),
      crowded: [path.join(dir, 'Documents')],
      program: path.join(dir, 'program'),
      books: () => null,
      trash: async (file) => (removed.push(path.basename(file)), fs.rmSync(file, { recursive: true })),
      ...options,
    });
  fs.mkdirSync(path.join(dir, 'Documents'));
  const labs = make();
  const root = path.join(dir, 'Documents', 'Fermat Labs');
  return { dir, root, labs, make, removed, names: () => fs.readdirSync(root).sort() };
}
const save = (labs, l) => labs.save(l.id, JSON.stringify(l));

test('a lab is a file named after its title, with its document and pictures inside', async () => {
  const { labs, root, make, names } = await setup();
  assert.equal(labs.load().first, true);
  labs.writeFile('doc:d1', PDF);
  labs.writeFile('img:p1', Buffer.from(`data:image/png;base64,${PNG.toString('base64')}`));
  const mine = lab({ doc: { file: 'd1' }, items: [{ proof: 'x \\includegraphics{fig-p1}' }], view: { top: 4 } });
  assert.equal(save(labs, mine), true);
  assert.deepEqual(names(), ['Homework - 3-4.flab']);
  assert.deepEqual(fs.readdirSync(labs.files), []);

  /* any ZIP program can open it */
  const file = path.join(root, names()[0]);
  const { lab: kept, files } = flab.read(file);
  assert.equal(kept.view, undefined);
  assert.deepEqual(flab.readPart(file, files.get('img:p1')), PNG);

  const again = make().load();
  assert.equal(again.first, false);
  assert.deepEqual(again.labs[0].view, { top: 4 });
  assert.equal(again.labs[0].title, 'Homework: 3/4');
  assert.deepEqual(Buffer.from(await labs.readFile('doc:d1')), PDF);
  fs.rmSync(path.dirname(root), { recursive: true });
});

test('scrolling writes no lab, and a new title renames the file', async () => {
  const { labs, root, names, make } = await setup();
  labs.load();
  labs.writeFile('doc:d1', PDF);
  save(labs, lab({ doc: { file: 'd1' } }));
  const file = path.join(root, names()[0]);
  const { ino } = fs.statSync(file);
  save(labs, lab({ doc: { file: 'd1' }, view: { top: 90 }, savedAt: 8 }));
  assert.equal(fs.statSync(file).ino, ino);
  save(labs, lab({ doc: { file: 'd1' }, title: 'Graphs' }));
  assert.deepEqual(names(), ['Graphs.flab']);
  assert.deepEqual(Buffer.from((await make().load().labs.length) ? await labs.readFile('doc:d1') : ''), PDF);
  /* a replaced document can be brought back until the lab is closed */
  save(labs, lab({ title: 'Graphs', trash: ['d1'] }));
  assert.deepEqual(Buffer.from(await labs.readFile('doc:d1')), PDF);
  save(labs, lab({ title: 'Graphs', doc: { file: 'd1' } }));
  assert.equal(flab.read(path.join(root, 'Graphs.flab')).files.size, 1);
});

test('folders, moving and removing', async () => {
  const { labs, names, removed, make } = await setup();
  labs.load();
  save(labs, lab());
  assert.equal(labs.createFolder('Math 184'), 'Math 184');
  assert.equal(labs.createFolder('Math 184'), 'Math 184 (2)');
  labs.move('abc123', 'Math 184');
  assert.deepEqual(names(), ['Math 184', 'Math 184 (2)']);
  assert.equal(labs.renameFolder('Math 184', 'math 184'), 'math 184');
  const now = labs.load();
  assert.deepEqual(now.folders, ['math 184', 'Math 184 (2)']);
  assert.equal(now.labs[0].folder, 'math 184');
  assert.deepEqual(labs.contents('math 184'), { labs: 1, others: 0 });
  save(labs, lab({ desc: 'changed', folder: 'elsewhere' }));
  assert.equal(make().load().labs[0].folder, 'math 184');
  save(labs, lab({ id: 'def', title: 'New', folder: 'math 184' }));
  assert.equal(labs.contents('math 184').labs, 2);
  await labs.remove('abc123');
  await labs.removeFolder('Math 184 (2)');
  assert.deepEqual(removed, ['Homework - 3-4.flab', 'Math 184 (2)']);
  for (const bad of ['..', '../data', 'nowhere']) assert.throws(() => labs.move('def', bad));
  assert.equal(labs.save('../x', '{"id":"../x"}'), false);
});

test('a lab from somewhere else is copied in once, and never replaces another', async () => {
  const { labs, dir, root, names, make } = await setup();
  labs.load();
  labs.writeFile('doc:d1', PDF);
  save(labs, lab({ doc: { file: 'd1' } }));
  const outside = path.join(dir, 'from a friend.flab');
  fs.copyFileSync(labs.find('abc123').file, outside);
  assert.deepEqual(labs.bring(outside), { id: 'abc123' });
  save(labs, lab({ doc: { file: 'd1' }, desc: 'I changed mine' }));
  const { id } = labs.bring(outside);
  assert.notEqual(id, 'abc123');
  assert.equal(names().length, 2);
  assert.deepEqual(Buffer.from(await labs.readFile('doc:d1')), PDF);
  /* a copy made in the file manager is a lab of its own */
  fs.copyFileSync(path.join(root, names()[0]), path.join(root, 'copy.flab'));
  assert.equal(
    new Set(
      make()
        .load()
        .labs.map((l) => l.id),
    ).size,
    3,
  );
});

test('damaged and newer files are refused with a reason', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { labs, dir, root } = await setup();
  labs.load();
  save(labs, lab());
  const file = path.join(dir, 'x.flab');
  const why = (data) => (fs.writeFileSync(file, data), labs.bring(file).why);
  const good = flab.pack(lab(), []);
  assert.match(why('hello'), /not a Fermat file/);
  assert.match(why(''), /not a Fermat file/);
  assert.match(why(good.subarray(0, good.length - 30)), /not a Fermat file/);
  for (let i = 0; i < good.length; i += 3) {
    const bad = Buffer.from(good);
    bad[i] ^= 0xff;
    fs.writeFileSync(file, bad);
    labs.bring(file); /* may be fine when the byte does not matter, but never throws */
  }
  /* the JSON inside with a higher version */
  const newer = zlib.deflateRawSync;
  zlib.deflateRawSync = (data) => newer(Buffer.from(data.toString().replace('"version":1', '"version":2')));
  const crc = zlib.crc32;
  zlib.crc32 = (data) => crc(Buffer.from(data.toString().replace('"version":1', '"version":2')));
  const two = flab.pack(lab(), []);
  Object.assign(zlib, { deflateRawSync: newer, crc32: crc });
  assert.match(why(two), /newer version of Fermat/);
  fs.writeFileSync(path.join(root, 'broken.flab'), 'no');
  assert.deepEqual(labs.load().bad[0].name, 'broken.flab');
});

test('where the labs folder may be', async () => {
  const { labs, dir, make } = await setup({ books: () => path.join(dir2(), 'Books', 'Fermat') });
  function dir2() {
    return path.join(path.sep, 'x');
  }
  assert.equal(labs.usual(), path.join(dir2(), 'Books', 'Fermat Labs'));
  assert.equal(labs.check(path.join(dir2(), 'Books', 'Fermat', 'a')).problem, 'books');
  assert.equal(labs.check(path.join(dir2(), 'Books')).place, path.join(dir2(), 'Books', 'Fermat Labs'));
  assert.equal(labs.check(path.join(dir, 'program')).problem, 'program');
  const place = path.join(dir, 'Documents', 'My labs é');
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'labs-folder.txt'), place, 'utf16le');
  labs.installed(path.join(dir, 'data', 'labs-folder.txt'));
  assert.equal(make().root, place);
});

test('labs from before the labs folder are brought along', async () => {
  const { labs, dir, names, make } = await setup();
  const old = path.join(dir, 'data', 'labs');
  fs.mkdirSync(old, { recursive: true });
  labs.writeFile('doc:d1', PDF);
  fs.writeFileSync(path.join(old, 'abc123.json'), JSON.stringify(lab({ doc: { file: 'd1' }, view: { top: 3 } })));
  const { first, labs: all } = labs.load();
  assert.equal(first, false);
  assert.equal(all.length, 1);
  assert.deepEqual(all[0].view, { top: 3 });
  assert.deepEqual(names(), ['Homework - 3-4.flab']);
  assert.equal(make().load().labs.length, 1);
});

/* the clock, which only moves when it is told to */
function clock(t) {
  let now = Date.parse('2026-12-30T09:00:00Z');
  t.mock.method(Date, 'now', () => now);
  return (minutes) => (now += minutes * 60_000);
}
const tab = (proof) => ({ id: 't1', tool: 'proof', proof });

test('a lab file says who made and changed it, and the page is not told', async (t) => {
  const pass = clock(t);
  const { labs, make } = await setup({ app: '0.7.0', name: () => ' Rishi ' });
  labs.load();
  save(labs, lab({ items: [tab('a')] }));
  const about = () => flab.read(labs.find('abc123').file).meta;
  const first = about();
  assert.equal(first.created, '2026-12-30T09:00:00.000Z');
  assert.equal(first.createdBy.name, 'Rishi');
  assert.equal(first.createdWith, '0.7.0');
  assert.equal(first.updates, 0);
  pass(1);
  save(labs, lab({ items: [tab('b')], updated: 2 }));
  assert.deepEqual(about(), { ...first, updated: '2026-12-30T09:01:00.000Z', updates: 1 });
  assert.equal(labs.versions('abc123')[0].name, 'Rishi');
  /* the same computer keeps its number, and someone else's Fermat has another */
  assert.equal(make().me().id, first.createdBy.id);
  const other = await setup();
  other.labs.load();
  assert.notEqual(other.labs.me().id, first.createdBy.id);
  assert.equal(other.labs.me().name, undefined);
  const [shown] = make().load().labs;
  for (const key of ['meta', 'history', 'createdBy', 'versions']) assert.ok(!(key in shown), key);
});

test('earlier versions are kept every ten minutes, with their documents, and can be opened', async (t) => {
  const pass = clock(t);
  const { labs, make } = await setup();
  labs.load();
  labs.writeFile('doc:d1', PDF);
  const chat = [{ role: 'user', text: 'Why? '.repeat(200) }];
  save(labs, lab({ items: [{ id: 't1', tool: 'new' }] }));
  save(labs, lab({ doc: { file: 'd1' }, items: [tab('first')], updated: 2, chat }));
  assert.equal(labs.versions('abc123').length, 1); /* an empty lab is not worth keeping */
  pass(1);
  save(labs, lab({ items: [tab('second')], updated: 3, trash: ['d1'], chat }));
  pass(5);
  save(labs, lab({ items: [tab('third')], updated: 4, chat }));
  /* a lab that is only tidied, or saved again, has no new version */
  pass(60);
  save(labs, lab({ items: [tab('third')], updated: 4, chat, aside: [] }));
  assert.equal(labs.versions('abc123').length, 2);
  save(labs, lab({ items: [tab('fourth'), { id: 't2', tool: 'plan' }], updated: 5, chat }));

  const again = make();
  again.load();
  const [now, third, first] = again.versions('abc123');
  assert.equal(now.id, '');
  assert.equal(now.name, '');
  assert.deepEqual([now.added, now.changed, now.messages], [['plan'], ['proof'], 0]);
  assert.deepEqual([third.doc, first.doc, first.messages], ['removed', 'added', 1]);
  assert.equal(again.version('abc123', first.id).items[0].proof, 'first');
  assert.deepEqual(again.version('abc123', third.id).chat, chat);
  /* the document that was taken out is still there for the first version */
  assert.deepEqual(Buffer.from(await again.readFile('doc:d1')), PDF);
  assert.throws(() => again.version('abc123', 'nothere'));

  /* going back keeps what was there, however soon */
  again.save('abc123', JSON.stringify({ ...again.version('abc123', first.id), id: 'abc123', updated: 6 }), true);
  assert.equal(again.version('abc123', again.versions('abc123')[1].id).items[0].proof, 'fourth');
  assert.deepEqual(Buffer.from(await again.readFile('doc:d1')), PDF);
});

test('versions go along with a lab that is sent, and a long text is kept once', async (t) => {
  const pass = clock(t);
  const { labs, dir } = await setup();
  labs.load();
  const text = Array.from({ length: 4000 }, (_, i) => (i * 7919).toString(36)).join(' ');
  for (let n = 1; n <= 30; n++) {
    save(labs, lab({ doc: { kind: 'text', text }, items: [tab(`step ${n}`)], updated: n }));
    pass(11);
  }
  const { file } = labs.find('abc123');
  assert.ok(fs.statSync(file).size < 3 * text.length);
  const sent = path.join(dir, 'sent.flab');
  fs.copyFileSync(file, sent);
  const friend = await setup();
  friend.labs.load();
  const { id } = friend.labs.bring(sent);
  assert.equal(friend.labs.versions(id).length, 30);
  assert.equal(friend.labs.version(id, friend.labs.versions(id).at(-1).id).items[0].proof, 'step 1');
  /* a change by someone else never replaces the state before it */
  const made = flab.read(friend.labs.find(id).file).meta.createdBy;
  save(friend.labs, lab({ id, items: [tab('from a friend')], updated: 99 }));
  save(friend.labs, lab({ id, items: [tab('and more')], updated: 100 }));
  const { meta } = flab.read(friend.labs.find(id).file);
  assert.deepEqual(meta.createdBy, made);
  assert.notEqual(meta.updatedBy.id, made.id);
  assert.equal(friend.labs.versions(id).length, 31);
});

test('old versions become fewer, and clearing the chats clears them there too', async (t) => {
  const pass = clock(t);
  const { labs, make } = await setup();
  labs.load();
  for (let n = 1; n <= 40; n++) {
    save(labs, lab({ items: [tab(`step ${n}`)], updated: n, chat: [{ role: 'user', text: `secret ${n}` }] }));
    pass(12);
  }
  assert.equal(labs.versions('abc123').length, 40);
  pass(2 * 24 * 60);
  save(labs, lab({ items: [tab('later')], updated: 50 }));
  const left = labs.versions('abc123').length;
  assert.ok(left > 8 && left < 12, `${left} versions`);
  assert.deepEqual(labs.clearChats(), { labs: 1, bad: 0 });
  assert.deepEqual(labs.clearChats(), { labs: 0, bad: 0 });
  const again = make();
  again.load();
  const all = again.versions('abc123');
  assert.equal(all.length, left);
  for (const { id } of all.filter((v) => v.id)) assert.deepEqual(again.version('abc123', id).chat, []);
  const it = again.find('abc123');
  assert.ok(!flab.readHistory(it.file, it.history).toString().includes('secret'));
});

test('a history that was tampered with does not stop the lab', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { labs } = await setup();
  labs.load();
  const { root } = labs;
  const put = (history) =>
    fs.writeFileSync(path.join(root, 'x.flab'), flab.pack(lab(), [], { meta: { createdBy: 5, updated: 'x' }, history }));
  fs.mkdirSync(root, { recursive: true });
  const at = '2026-12-30T09:00:00.000Z';
  const wrong = {
    versions: [{ id: 'v1', at, lab: { items: { $part: 'a'.repeat(24) } } }, { id: '<b>', at, lab: {} }, 4],
    parts: { ['a'.repeat(24)]: [] },
  };
  for (const data of ['not json', '[]', 'null', JSON.stringify(wrong)]) {
    put({ data: Buffer.from(data) });
    labs.known.clear();
    assert.equal(labs.load().labs.length, 1);
    assert.equal(labs.versions('abc123').length, data.includes('v1') ? 2 : 1);
  }
  assert.throws(() => labs.version('abc123', 'v1'), /missing/);
  assert.equal(save(labs, lab({ desc: 'still saves', updated: 9 })), true);
});
