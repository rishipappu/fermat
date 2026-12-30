const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { CONTENTS, COUNT, JUNK, TOC } = require('./scanned');

const load = async () => new Function(`${await fs.readFile(path.join(__dirname, '../app/outline.js'), 'utf8')}; return Outline;`)();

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
