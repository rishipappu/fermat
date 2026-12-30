const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { PDFDocument, PDFHexString, StandardFonts } = require('pdf-lib');
const { fakeServer, launch, tempDir } = require('./helpers');

const load = async () => new Function(`${await fs.readFile(path.join(__dirname, '../app/outline.js'), 'utf8')}; return Outline;`)();

/* A made-up book as scanning software leaves it. Each line of the contents is [x, size, text], with the page number in the
   same piece of text as the title, and page 1 of the book is page 5 of the PDF */
const CONTENTS = [
  [
    [60, 11, 'Preface ii'],
    [60, 14, '1 Shapes on a Plane 1'],
    [78, 10, '1.1 Lines and Circles 1'],
    [78, 10, '1.2 Maps of the Plane 6'],
    [98, 10, 'Review Exercises for Chapter 1 11'],
    [60, 14, '2 Curved Surfaces and'],
    [78, 14, 'Their Areas 16'],
    [78, 10, '2.1 Spheres 17'],
    [78, 10, '2.2 Surfaces in Space 22'],
    [98, 10, 'Review Exercises for Chapter 2 28'],
  ],
  [
    [60, 14, '3 Flows 33'],
    [78, 10, '3.1 Rivers and Winds 33'],
    [78, 10, '3.2 Sources 40'],
    [98, 10, 'Review Exercises for Chapter 3 47'],
    [60, 11, 'Index 52'],
  ],
];
const TOC = [
  [0, 'Preface', 3],
  [0, '1 Shapes on a Plane', 5],
  [1, '1.1 Lines and Circles', 5],
  [1, '1.2 Maps of the Plane', 10],
  [1, 'Review Exercises for Chapter 1', 15],
  [0, '2 Curved Surfaces and Their Areas', 20],
  [1, '2.1 Spheres', 21],
  [1, '2.2 Surfaces in Space', 26],
  [1, 'Review Exercises for Chapter 2', 32],
  [0, '3 Flows', 37],
  [1, '3.1 Rivers and Winds', 37],
  [1, '3.2 Sources', 44],
  [1, 'Review Exercises for Chapter 3', 51],
  [0, 'Index', 56],
];
const COUNT = 64;
/* what the scanning software wrote: lines of the contents pages, and equations */
const JUNK = [
  ['Contents', 1],
  ['1 Shapes on a Plane 1', 1],
  ['2 Curved Surfaces and', 1],
  ['Their Areas 16', 1],
  ['3 Flows 33', 2],
  ...Array.from({ length: 50 }, (_, i) => [i % 2 ? `(a+ b) = ${i}` : `solution ${i}`, 5 + i]),
];

async function scanned(file) {
  const doc = await PDFDocument.create();
  doc.setTitle('Shapes and Flows');
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const pages = Array.from({ length: COUNT }, () => doc.addPage([432, 648]));
  const put = (p, x, y, size, text) => pages[p - 1].drawText(text, { x, y, size, font });
  CONTENTS.forEach((lines, i) => {
    put(i + 1, 50, 600, i ? 8 : 24, i ? 'iv Contents' : 'Contents');
    lines.forEach(([x, size, text], k) => put(i + 1, x, 550 - k * 24, size, text));
  });
  for (let p = 3; p <= COUNT; p++) {
    const heads = TOC.filter((t) => t[2] === p);
    /* the scan of the first chapter's title cannot be read, and the next page has it in small print at the top */
    heads.forEach(([d, text], k) => put(p, 50, 580 - k * 30, d ? 14 : 20, text.replace('1 Shapes on a Plane', 'hapes o a Pl')));
    if (p === 6) put(p, 50, 620, 8, '1 Shapes on a Plane');
    for (let k = 0; k < 18; k++) put(p, 50, 500 - k * 20, 11, `This is line ${k + 1} of the page, and it says nothing new.`);
  }
  const { context, catalog } = doc;
  const refs = JUNK.map(() => context.nextRef());
  const root = context.nextRef();
  JUNK.forEach(([title, p], i) =>
    context.assign(
      refs[i],
      context.obj({
        Title: PDFHexString.fromText(title),
        Parent: root,
        Dest: [pages[p - 1].ref, 'Fit'],
        ...(i ? { Prev: refs[i - 1] } : {}),
        ...(refs[i + 1] ? { Next: refs[i + 1] } : {}),
      }),
    ),
  );
  context.assign(root, context.obj({ Type: 'Outlines', First: refs[0], Last: refs.at(-1), Count: refs.length }));
  catalog.set(context.obj('Outlines'), root);
  await fs.writeFile(file, await doc.save());
}

test('tells a good contents list from one that scanning software made', async () => {
  const { usable } = await load();
  assert.equal(usable(TOC, COUNT), true);
  assert.equal(usable(TOC.slice(0, 2), COUNT), false);
  /* equations */
  const junk = JUNK.map(([t, p]) => [0, t, p]);
  assert.equal(usable(junk.slice(5), COUNT), false);
  /* links to the contents page */
  assert.equal(usable([...junk.slice(0, 4), ...TOC], COUNT), false);
  /* a few titles with equations, exercises after every section, and a link to the contents are fine */
  const book = Array.from({ length: 60 }, (_, i) => [i % 3 ? 1 : 0, i % 3 ? 'Exercises' : i % 10 ? `${i} More on Groups` : 'n = 2', i + 3]);
  assert.equal(usable([[0, 'Contents', 1], ...book], COUNT), true);
});

test('reads contents pages with titles and page numbers in one piece', async () => {
  const { build } = await load();
  const pages = {};
  for (let p = 1; p <= COUNT; p++)
    pages[p] = Array.from({ length: 20 }, (_, k) => [10, 20 + k * 3, 70, 1.6, `This is line ${k} of the page.`, 'text']);
  CONTENTS.forEach((lines, i) => {
    pages[i + 1] = [[10, 5, 20, i ? 1 : 4, i ? 'iv Contents' : 'Contents', 'text']];
    lines.forEach(([x, h, text], k) => pages[i + 1].push([x / 4, 12 + k * 4, 40, h / 6, text, 'text']));
  });
  for (const [d, text, p] of TOC) pages[p].unshift([10, d ? 14 : 10, 40, d ? 2 : 3, text, 'bold']);
  /* the 2 of R² is a piece of its own, over the end of the line, and only the heading in the book has it in place */
  pages[1].find((l) => l[4].startsWith('1.2'))[4] = '1.2 Maps of the Plane IR 6';
  pages[1].push([49, 24.4, 0.8, 1, '2', 'text']);
  pages[10][0][4] = '1.2 Maps of the Plane R2';
  const { how, toc } = build({ pages, count: COUNT });
  assert.equal(how, 'printed');
  assert.deepEqual(
    toc,
    TOC.map((t) => (t[1].startsWith('1.2') ? [1, '1.2 Maps of the Plane R2', 10] : t)),
  );
});

test('lists the contents of a scanned book from its contents pages', async () => {
  const dir = await tempDir();
  const data = path.join(dir, 'data');
  const books = path.join(dir, 'books');
  await fs.mkdir(data);
  await fs.mkdir(books);
  await fs.writeFile(path.join(data, 'textbooks.json'), JSON.stringify({ root: books }));
  await scanned(path.join(books, 'shapes.pdf'));
  const server = await fakeServer([]);
  const run = await launch({ data, url: server.url });
  try {
    await run.page.locator('.bk .bt', { hasText: 'Shapes and Flows' }).click();
    const listed = () => run.page.locator('#toc .go').evaluateAll((all) => all.map((b) => [...b.children].map((s) => s.textContent)));
    await run.page.waitForSelector('#toc .go >> text=2 Curved Surfaces and Their Areas');
    assert.deepEqual(
      await listed(),
      TOC.map(([, text, p]) => [text, String(p)]),
    );
    assert.deepEqual(run.errors, []);
  } finally {
    await run.app.close();
    server.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
