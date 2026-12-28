const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { fakeServer, launch, makeBook, tempDir } = require('./helpers');
const { Library } = require('../src/library');

let dir, data, books, server, run;
const replies = [];

before(async () => {
  dir = await tempDir();
  data = path.join(dir, 'data');
  books = path.join(dir, 'Maths books');
  await fs.mkdir(path.join(books, 'more'), { recursive: true });
  await makeBook(path.join(books, 'groups.pdf'), { title: 'Groups for Beginners', author: 'Ada Example', topic: 'Groups' });
  await makeBook(path.join(books, 'more', 'rings.pdf'), { title: 'Rings in Depth', author: 'Ben Example', topic: 'Rings' });
  server = await fakeServer(replies);
  run = await launch({ data, url: server.url });
});

after(async () => {
  await run?.app.close();
  server?.close();
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

const rows = () => run.page.locator('.bk');
const openGroups = async () => {
  await rows().filter({ hasText: 'Groups for Beginners' }).locator('.pri').click();
  await run.page.waitForSelector('.page.ready canvas');
};
const ask = async (text) => {
  await run.page.click('#t');
  await run.page.keyboard.type(text);
  await run.page.keyboard.press('Enter');
};

test('lists the textbooks in a folder, with their details', async () => {
  const { page, choose } = run;
  await page.waitForSelector('text=Your textbooks will be listed here.');
  await choose(books);
  await page.click('#add');
  await page.click('#bf');
  await page.waitForSelector('text=Ben Example');
  await page.waitForFunction(() => document.querySelector('#lm').dataset.done);
  assert.equal(await rows().count(), 2);
  assert.match(await rows().first().innerText(), /Groups for Beginners[\s\S]*12 pages[\s\S]*Ada Example/);
  assert.equal(await page.locator('.bk .cv img').count(), 2);
});

test('keeps textbooks in folders, which can be renamed, removed and brought back', async () => {
  const { page, choose } = run;
  const names = () => page.locator('.fo h3').allInnerTexts();
  const inFolder = (name) => page.locator('.fo', { hasText: name }).locator('.bk');
  const addBook = async () => {
    await page.click('#add');
    await page.click('#b1');
    await page.waitForSelector('#adding[open]');
  };
  assert.deepEqual(await names(), ['Maths books']);
  const alone = path.join(dir, 'graphs.pdf');
  await makeBook(alone, { title: 'Graphs Alone', author: 'Di Example', topic: 'Graphs' });
  await choose(alone);
  await addBook();
  assert.equal(await page.isVisible('#adt'), false);
  assert.deepEqual(await page.locator('#adf option').allInnerTexts(), ['Maths books', 'New folder']);
  await page.selectOption('#adf', '');
  await page.click('#adding .pri');
  assert.equal(await page.isVisible('#adding'), true);
  await page.fill('#adt', 'maths books');
  await page.press('#adt', 'Enter');
  await page.waitForSelector('.fo >> text=Di Example');
  assert.deepEqual(await names(), ['Maths books', 'maths books (2)']);

  await page.locator('[data-f=rename]').last().click();
  await page.fill('#fname', 'Homework');
  await page.press('#fname', 'Enter');
  await page.waitForSelector('h3 >> text=Homework');
  assert.equal(await inFolder('Homework').count(), 1);

  /* only a folder that is on this computer can be opened there */
  await run.app.evaluate(({ shell }) => {
    shell.openPath = async (opened) => ((globalThis.opened = opened), '');
  });
  assert.equal(await page.locator('[data-f=open]').count(), 1);
  await page.click('[data-f=open]');
  await page.waitForTimeout(100);
  assert.equal(await run.app.evaluate(() => globalThis.opened), books);
  await run.app.evaluate(({ shell }) => {
    shell.openPath = async () => 'Failed to open path';
  });
  await page.click('[data-f=open]');
  await page.waitForSelector('#lu >> text=could not open Maths books');
  assert.equal(await page.isVisible('#lub'), false);

  /* the same book can be in two folders */
  await addBook();
  await page.click('#adding .pri');
  await page.waitForFunction(() => document.querySelectorAll('.bk').length === 4);
  assert.equal(await inFolder('Maths books').count(), 3);

  await page.locator('[data-f=remove]').first().click();
  await page.waitForSelector('#lu >> text=Removed Maths books');
  assert.deepEqual(await names(), ['Homework']);
  await fs.access(path.join(books, 'groups.pdf'));
  await page.click('#lub');
  await page.waitForFunction(() => document.querySelectorAll('.bk').length === 4);
  assert.deepEqual(await names(), ['Maths books', 'Homework']);
  assert.equal(JSON.parse(await fs.readFile(path.join(data, 'textbooks.json'), 'utf8')).folders[1].name, 'Homework');

  /* a book moved out of a folder, or removed, stays out even though its file is still there */
  const inBook = (folder, title) => inFolder(folder).filter({ hasText: title });
  const look = () => page.evaluate(() => Fermat.library.list().then((l) => l.folders.map((f) => f.books.map((b) => b.name))));
  await inBook('Maths books', 'Groups for').locator('[data-a=move]').click();
  assert.deepEqual(await page.locator('#adf option').allInnerTexts(), ['Homework', 'New folder']);
  await page.click('#ado');
  await page.waitForSelector('#lu >> text=Moved Groups for Beginners to Homework');
  assert.deepEqual(await look(), [
    ['graphs.pdf', 'rings.pdf'],
    ['graphs.pdf', 'groups.pdf'],
  ]);
  await page.click('#lub');
  await page.waitForFunction(() => document.querySelectorAll('.fo:first-child .bk').length === 3);
  await inBook('Maths books', 'Rings in').locator('[data-a=remove]').click();
  await page.waitForSelector('#lu >> text=Removed Rings in Depth from Maths books');
  assert.deepEqual(await look(), [['graphs.pdf', 'groups.pdf'], ['graphs.pdf']]);
  await fs.access(path.join(books, 'more', 'rings.pdf'));
  /* choosing the same folder again brings it back */
  await choose(books);
  await page.click('#add');
  await page.click('#bf');
  await page.waitForFunction(() => document.querySelectorAll('.fo:first-child .bk').length === 3);
  assert.equal((await names()).length, 2);

  /* leave only the first two books for the tests below */
  await page.locator('[data-f=remove]').last().click();
  await page.waitForFunction(() => document.querySelectorAll('.fo').length === 1);
  await fs.rm(alone);
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await page.waitForFunction(() => document.querySelectorAll('.bk').length === 2);
});

test('opens a book, builds its contents and searches it', async () => {
  const { page } = run;
  await openGroups();
  await page.waitForSelector('#toc .go >> text=Chapter 2');
  await page.locator('#toc .go', { hasText: 'Chapter 3' }).click();
  assert.equal(await page.inputValue('#pno'), '7');
  await page.fill('#q', 'Theorem 11');
  await page.waitForSelector('.hit');
  await page.click('.hit');
  await page.waitForFunction(() => document.querySelector('#pno').value === '11');
  await page.fill('#q', '');
});

const addKey = async (key) => {
  await run.page.fill('#key', key);
  await run.page.click('#keysave');
};
const useService = async (name) => {
  const { page } = run;
  await page.click('#bar .set');
  await page.selectOption('#service', name);
  await page.waitForFunction((n) => AI.current().id === n, name);
};
const lastAnswer = () => run.page.locator('#mb [data-m]').last();

test('asks for a free Gemini key before the first question, and rejects a wrong one', async () => {
  const { page } = run;
  await page.waitForSelector('text=add your Gemini API key first');
  await page.waitForSelector('#care >> text=Fermat is AI and can make mistakes');
  await ask('What is a group?');
  await page.waitForSelector('#settings[open]');
  assert.equal(await page.inputValue('#service'), 'gemini');
  assert.equal(await page.isVisible('[data-for=claude]'), false);
  await addKey('wrong-google-key');
  await page.waitForSelector('#keynote.bad >> text=Google did not accept');
  await addKey('good-google-key');
  await page.waitForSelector('text=Your key works');
  await page.click('#settings [value=ok]');
  assert.equal((await fs.readFile(path.join(data, 'answers.json'), 'utf8')).includes('good-google-key'), false);
});

test('answers a question with Gemini, letting it search the book', async () => {
  const { page } = run;
  replies.push(
    { text: 'Let me look.', tool: { name: 'search_book', input: { query: 'Theorem 5' } } },
    { text: 'It is $x^2$, see page 5.' },
  );
  await page.click('#send');
  await page.waitForSelector('.ans .pl >> text=page 5');
  assert.equal(await page.locator('.ans .katex').count(), 1);
  const [first, second] = server.calls;
  assert.equal(first.model, 'gemini-3.8-flash');
  assert.equal(first.store, false);
  assert.deepEqual(
    first.input.at(-1).content.map((c) => c.type),
    ['image', 'text'],
  );
  const [question, thought, words, call, result] = second.input;
  assert.equal(question.type, 'user_input');
  assert.deepEqual(thought, { type: 'thought', signature: 'signed-thought' });
  assert.deepEqual(words, { type: 'model_output', content: [{ type: 'text', text: 'Let me look.' }] });
  assert.deepEqual(call.arguments, { query: 'Theorem 5' });
  assert.equal(result.call_id, call.id);
  assert.match(result.result[0].text, /Theorem 5\. Every groups on page 5/);
  await page.click('.ans .pl');
  assert.equal(await page.inputValue('#pno'), '5');
});

test('explains failed Gemini questions in plain words', async () => {
  const failures = [
    [{ status: 429, type: 'quota_exceeded' }, /used today’s Gemini questions/],
    [{ status: 429, type: 'rate_limit_exceeded' }, /reached its limit for now/],
    [{ text: 'Half an', error: { code: 'recitation', message: 'Blocked' } }, /could not answer that question/],
    [{ text: 'Half an', cut: true }, /could not reach Gemini/],
    [{ status: 400, type: 'invalid_request', message: 'Too long.' }, /could not take that question: Too long\./],
  ];
  for (const [reply, words] of failures) {
    replies.push(reply);
    const before = server.calls.length;
    await ask('Again?');
    await run.page.waitForFunction(() => document.querySelector('#mb .err'));
    assert.match(await lastAnswer().innerText(), words);
    assert.equal(server.calls.length, before + 1);
  }
});

test('switches to Claude with its own key', async () => {
  const { page } = run;
  await useService('claude');
  assert.equal(await page.isVisible('[data-for=gemini]'), false);
  await addKey('sk-ant-wrong-key');
  await page.waitForSelector('#keynote.bad >> text=Anthropic did not accept');
  await addKey('sk-ant-good-key');
  await page.waitForSelector('text=Your key works');
  await page.click('#settings [value=ok]');

  replies.push(
    { text: 'Let me look.', tool: { name: 'search_book', input: { query: 'Theorem 8' } } },
    { text: 'Claude says to see page 8.' },
  );
  await ask('And this?');
  await page.waitForSelector('.ans >> text=Claude says');
  const [first, second] = server.calls.slice(-2);
  assert.equal(first.model, 'claude-opus-5-6');
  assert.equal(first.stream, true);
  assert.equal(first.messages.at(-1).content.filter((b) => b.type === 'image').length, 1);
  const result = second.messages.at(-1).content[0];
  assert.equal(result.type, 'tool_result');
  assert.match(result.content, /Theorem 8\. Every groups on page 8/);

  replies.push({ status: 400, type: 'invalid_request_error', message: 'Your credit balance is too low.' });
  await ask('Again?');
  await page.waitForSelector('.err >> text=Your credit balance is too low.');

  await useService('gemini');
  assert.match(await page.getAttribute('#key', 'placeholder'), /ending in -key/);
  await page.click('#settings [value=ok]');
});

test('selects an area over two pages and sends both parts', async () => {
  const { page } = run;
  await page.fill('#pno', '4');
  await page.press('#pno', 'Enter');
  await page.waitForSelector('.page[data-p="4"].ready');
  await page.waitForTimeout(400);
  const box = await page.locator('#view').boundingBox();
  await page.click('#area');
  await page.mouse.move(box.x + 120, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, box.y + box.height - 8, { steps: 5 });
  await page.waitForFunction(() => document.querySelectorAll('.lasso').length === 2);
  await page.waitForTimeout(300);
  await page.mouse.up();
  await page.waitForSelector('text=Selected area across 2 pages');
  assert.equal(await page.isVisible('#care'), true);
  replies.push({ text: 'Both pages are about groups.' });
  await ask('What is this?');
  await page.waitForSelector('.ans >> text=Both pages');
  assert.equal(
    server.calls
      .at(-1)
      .input.at(-1)
      .content.filter((b) => b.type === 'image').length,
    2,
  );
});

test('keeps saved notes, the library and the place after a restart', async () => {
  let { page } = run;
  await page.click('#save');
  await page.fill('#nm', 'Two pages of groups');
  await page.press('#nm', 'Enter');
  await page.waitForSelector('#mt >> text=Two pages of groups');
  const place = await page.inputValue('#pno');
  assert.deepEqual(run.errors, []);
  await run.app.close();
  run = await launch({ data, url: server.url });
  ({ page } = run);
  await page.waitForSelector('.nb >> text=1 note');
  assert.equal(await rows().count(), 2);
  await openGroups();
  assert.equal(await page.inputValue('#pno'), place);
  await page.locator('.item', { hasText: 'Two pages of groups' }).click();
  await page.waitForSelector('.ans >> text=Both pages');
});

test('brings back a deleted note', async () => {
  const { page } = run;
  await page.click('#del');
  await page.waitForSelector('#undo >> text=Note deleted');
  assert.equal(await page.locator('.item').count(), 0);
  await page.click('#ub');
  await page.waitForSelector('#mt >> text=Two pages of groups');
});

test('selects an area with the keyboard', async () => {
  const { page } = run;
  await page.focus('#area');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.shot >> text=Selected area');
  await page.waitForSelector('.shot img[src]');
  await page.click('#del');
  await page.locator('.item', { hasText: 'Two pages of groups' }).click();
});

test('offline view keeps notes and hides questions', async () => {
  const { page } = run;
  await page.click('#bar .net');
  assert.equal(await page.isVisible('#ask'), false);
  assert.equal(await page.isVisible('.ans'), true);
  await page.click('#bar .net');
  assert.equal(await page.isVisible('#ask'), true);
});

test('remembers dark mode and the grid after a restart', async () => {
  let { page } = run;
  await page.click('#lbar');
  const paper = () => run.page.evaluate(() => getComputedStyle(document.querySelector('#lib')).backgroundColor);
  const start = await page.evaluate(() => document.documentElement.dataset.mode);
  const before = await paper();
  await page.click('#lt .th');
  assert.notEqual(await paper(), before);
  await page.click('[data-v=grid]');
  assert.deepEqual(run.errors, []);
  await run.app.close();
  run = await launch({ data, url: server.url });
  ({ page } = run);
  await page.waitForSelector('#ll.grid .bk');
  assert.notEqual(await page.evaluate(() => document.documentElement.dataset.mode), start);
  await page.click('#lt .set');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.hl), 'yellow');
  await page.selectOption('#hl', 'blue');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.hl), 'blue');
  await page.waitForTimeout(600);
  assert.equal(JSON.parse(await fs.readFile(path.join(data, 'library', 'highlight.json'), 'utf8')), 'blue');
  /* a colorblind-friendly color is used instead of the regular one, which comes back with None */
  const inUse = () => page.evaluate(() => document.documentElement.dataset.hl);
  await page.selectOption('#hlc', 'amber');
  assert.equal(await inUse(), 'amber');
  assert.equal(await page.inputValue('#hl'), 'blue');
  await page.selectOption('#hlc', '');
  assert.equal(await inUse(), 'blue');
  await page.selectOption('#hlc', 'inverted');
  await page.selectOption('#hl', 'pink');
  assert.equal(await inUse(), 'pink');
  assert.equal(await page.inputValue('#hlc'), '');
  /* the x and a click outside close the window, and a click inside does not */
  const isOpen = () => page.evaluate(() => document.getElementById('settings').open);
  await page.click('#settings .x');
  assert.equal(await isOpen(), false);
  await page.click('#lt .set');
  const box = await page.locator('#settings').boundingBox();
  await page.mouse.click(box.x + 5, box.y + 150);
  assert.equal(await isOpen(), true);
  await page.mouse.click(box.x - 20, box.y + 150);
  assert.equal(await isOpen(), false);
  await page.click('#lt .set');
  assert.equal(await page.innerText('#ver'), `Fermat ${await run.app.evaluate(({ app }) => app.getVersion())}`);
  await page.selectOption('#look', 'auto');
  assert.equal(await page.inputValue('#look'), 'auto');
  await page.waitForFunction((mode) => document.documentElement.dataset.mode === mode, start);
  await page.keyboard.press('Escape');
  await page.click('[data-v=list]');
  await openGroups();
});

test('says when a new version is ready, and offers to restart', async () => {
  const { app, page } = run;
  const tell = (state) =>
    app.evaluate(
      ({ BrowserWindow }, s) =>
        BrowserWindow.getAllWindows()[0].webContents.send('updates:status', { version: '1.0.0', next: '1.1.0', percent: 40, state: s }),
      state,
    );
  await page.click('#bar .set');
  await tell('downloading');
  await page.waitForSelector('#updn >> text=Downloading version 1.1.0… 40%');
  assert.equal(await page.isDisabled('#upd'), true);
  await tell('ready');
  await page.waitForSelector('#upd >> text=Restart to update');
  assert.match(await page.getAttribute('#bar .set', 'aria-label'), /1\.1\.0 is ready/);
  await page.keyboard.press('Escape');
  await page.click('#bar .set');
  await page.waitForFunction(() => document.activeElement.id === 'upd');
  await tell('current');
  await page.waitForSelector('#updn >> text=You have the latest version');
  assert.equal(await page.getAttribute('#bar .set', 'aria-label'), 'Settings');
  await page.keyboard.press('Escape');
});

test('notices a book added to the folder, and one that is gone', async () => {
  const { page } = run;
  await page.click('#lbar');
  await makeBook(path.join(books, 'fields.pdf'), { title: 'Fields at Last', author: 'Cy Example', topic: 'Fields' });
  await fs.rm(path.join(books, 'more', 'rings.pdf'));
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await page.waitForSelector('.bk >> text=Fields at Last');
  assert.equal(await rows().filter({ hasText: 'Rings in Depth' }).count(), 0);
});

test('the page cannot read files outside the library', async () => {
  const { page, errors } = run;
  const message = await page.evaluate(
    (file) =>
      Fermat.read(file, 0, 10).then(
        () => 'read',
        (e) => e.message,
      ),
    path.join(data, 'answers.json'),
  );
  assert.match(message, /not in the library/);
  assert.equal(await page.evaluate(() => fetch('fermat://app/../src/main.js').then((r) => r.status)), 404);
  assert.deepEqual(
    errors.filter((e) => !/404/.test(e)),
    [],
  );
});

test('keeps the Claude key and model that version 0.1 saved', async (t) => {
  if (!(await run.app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable()))) return t.skip('no key store here');
  await run.app.close();
  const saved = path.join(data, 'answers.json');
  const { keys } = JSON.parse(await fs.readFile(saved, 'utf8'));
  await fs.rm(saved);
  await fs.writeFile(path.join(data, 'claude.json'), JSON.stringify({ model: 'claude-sonnet-5-6', key: keys.claude }));
  run = await launch({ data, url: server.url });
  await run.page.waitForSelector('.bk');
  const now = await run.page.evaluate(() => AI.refresh().then(AI.current));
  assert.equal(now.id, 'claude');
  assert.equal(now.ending, '-key');
  assert.equal(now.model, 'claude-sonnet-5-6');
  await assert.rejects(fs.access(path.join(data, 'claude.json')));
});

test('puts the one folder and single books of version 0.4.1 into folders', async () => {
  const old = await tempDir();
  const folder = path.join(old, 'Algebra');
  await fs.mkdir(folder);
  for (const file of [path.join(folder, 'a.pdf'), path.join(old, 'b.pdf')])
    await makeBook(file, { title: 'T', author: 'A', topic: 'Sets', pages: 1 });
  const file = path.join(old, 'textbooks.json');
  await fs.writeFile(file, JSON.stringify({ folder, books: [path.join(old, 'b.pdf'), path.join(folder, 'a.pdf')] }));
  const library = new Library(file);
  await library.load();
  const { folders } = await library.list();
  assert.deepEqual(
    folders.map((f) => [f.name, f.books.map((b) => b.name)]),
    [
      ['Algebra', ['a.pdf']],
      ['My textbooks', ['b.pdf']],
    ],
  );
  await fs.rm(old, { recursive: true, force: true });
});
