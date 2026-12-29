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
