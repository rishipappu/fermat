const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const { fakeModel, fakeServer, launch, makeBook, more, tempDir } = require('./helpers');
const { TOC, scanned } = require('./scanned');
const { Library } = require('../src/library');

let dir, data, books, library, server, files, run;
const replies = [];

before(async () => {
  dir = await tempDir();
  data = path.join(dir, 'data');
  books = path.join(dir, 'Maths books');
  await fs.mkdir(path.join(books, 'more'), { recursive: true });
  await makeBook(path.join(books, 'groups.pdf'), { title: 'Groups for Beginners', author: 'Ada Example', topic: 'Groups' });
  await makeBook(path.join(books, 'more', 'rings.pdf'), { title: 'Rings in Depth', author: 'Ben Example', topic: 'Rings' });
  server = await fakeServer(replies);
  files = await fakeModel(dir, server);
  run = await launch({ data, url: server.url, files });
});

after(async () => {
  await run?.app.close();
  server?.close();
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

/* the button is on the page around the Reader */
const add = async () => {
  await run.page.outer.click('#addbook');
  await run.page.waitForSelector('#adding[open]');
};
const rows = () => run.page.locator('.bk');
/* chooses from the menu of a textbook or a folder */
const option = async (of, words) => {
  await of.click();
  await run.page.getByRole('menuitem', { name: words }).click();
};
const openGroups = async () => {
  await rows().filter({ hasText: 'Groups for Beginners' }).locator('.bt').click();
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
  /* the first start asks where to keep books */
  await page.waitForSelector('#hello[open]');
  assert.equal(await page.isVisible('#heo'), false);
  library = path.join(data, 'Fermat');
  await page.waitForFunction((place) => document.querySelector('#hep span').textContent === place, library);
  await page.click('#heg');
  await add();
  assert.equal(await page.isDisabled('#ado'), true);
  await page.click('#bf');
  await page.waitForSelector('#adl >> text=A new folder with 2 PDFs');
  await page.click('#ado');
  await page.waitForSelector('text=Ben Example');
  await page.waitForFunction(() => document.querySelector('#lm').dataset.done);
  assert.equal(await rows().count(), 2);
  /* textContent, because a row has no innerText until it is first drawn */
  assert.match(await rows().first().textContent(), /Groups for Beginners[\s\S]*12 pages[\s\S]*Ada Example/);
  assert.equal(await page.locator('.bk .cv img').count(), 2);
});

const names = () => run.page.locator('.fo h3').allInnerTexts();
const inFolder = (name, book) =>
  run.page
    .locator('.fo', { has: run.page.getByRole('heading', { name, exact: true }) })
    .locator('.bk')
    .filter({ hasText: book || '' });
const onDisk = async () => (await fs.readdir(library, { recursive: true })).map((f) => f.replaceAll('\\', '/')).sort();
const folderNamed = (name) => run.page.waitForFunction((n) => [...document.querySelectorAll('h3')].some((h) => h.textContent === n), name);

test('makes and renames folders, on the disk too', async () => {
  const { page, choose } = run;
  assert.deepEqual(await onDisk(), ['Maths books', 'Maths books/groups.pdf', 'Maths books/more', 'Maths books/more/rings.pdf']);
  /* moved and not copied, and the folder it emptied is gone */
  await assert.rejects(fs.access(books));
  const alone = path.join(dir, 'graphs.pdf');
  await makeBook(alone, { title: 'Graphs Alone', author: 'Di Example', topic: 'Graphs' });
  await choose(alone);
  await add();
  await page.click('#b1');
  await page.waitForSelector('#adl >> text=graphs.pdf');
  assert.deepEqual(await page.locator('#adf option').allInnerTexts(), ['New Folder', 'Maths books', 'No folder']);
  await page.selectOption('#adf', '/new');
  await page.click('#ado');
  assert.equal(await page.isVisible('#adding'), true);
  await page.fill('#adt', 'maths books');
  await page.press('#adt', 'Enter');
  await folderNamed('maths books (2)');
  await fs.access(path.join(library, 'maths books (2)', 'graphs.pdf'));

  await option(page.locator('.fo [data-f=menu]').last(), 'Rename');
  await page.fill('#fname', 'Math 184: Homework');
  await page.press('#fname', 'Enter');
  await folderNamed('Math 184 - Homework');
  await fs.access(path.join(library, 'Math 184 - Homework', 'graphs.pdf'));

  await add();
  assert.equal(await page.isDisabled('#ado'), true);
  await page.selectOption('#adf', '/new');
  await page.fill('#adt', 'Empty');
  await page.click('#ado');
  await folderNamed('Empty');
  assert.ok((await onDisk()).includes('Empty'));

  /* made outside Fermat */
  await fs.mkdir(path.join(library, 'By hand'));
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await folderNamed('By hand');

  await run.app.evaluate(({ shell }) => {
    shell.openPath = async (opened) => ((globalThis.opened = opened), '');
  });
  await option(page.locator('.fo [data-f=menu]').last(), 'Open in');
  await page.waitForTimeout(100);
  assert.equal(await run.app.evaluate(() => globalThis.opened), path.join(library, 'Maths books'));

  await run.app.evaluate(({ shell }) => {
    shell.showItemInFolder = (shown) => (globalThis.shown = shown);
  });
  await option(inFolder('Maths books', 'Groups').locator('.mo'), 'Show in');
  await page.waitForTimeout(100);
  assert.equal(await run.app.evaluate(() => globalThis.shown), path.join(library, 'Maths books', 'groups.pdf'));
  /* the menu works with the keyboard, and gives the focus back */
  await page.locator('.mo').first().press('Enter');
  await page.keyboard.press('ArrowUp');
  assert.match(await page.evaluate(() => document.activeElement.textContent), /^Move to the/);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.matches('.mo[aria-expanded=false]')), true);
  /* a menu opened right after scrolling stays open, and scrolling away from it closes it */
  const isOpen = () => page.evaluate(() => document.getElementById('opts').matches(':popover-open'));
  await page.evaluate(() => {
    const lib = document.getElementById('lib');
    lib.style.height = '300px';
    lib.scrollTop = 40;
    document.querySelector('.mo').click();
  });
  await page.waitForTimeout(100);
  assert.equal(await isOpen(), true);
  await page.evaluate(() => (document.getElementById('lib').scrollTop = 0));
  await page.waitForFunction(() => !document.getElementById('opts').matches(':popover-open'), null, { timeout: 5000 });
  await page.evaluate(() => (document.getElementById('lib').style.height = ''));
});

test('takes dropped folders and PDFs, and says what it cannot add', async () => {
  const { page } = run;
  const extra = path.join(dir, 'dropped.pdf');
  await makeBook(extra, { title: 'Dropped In', author: 'Ed Example', topic: 'Sets', pages: 1 });
  const text = path.join(dir, 'notes.txt');
  await fs.writeFile(text, 'hello');
  await page.evaluate(() => {
    const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'files' });
    document.body.append(i);
  });
  await page.setInputFiles('#files', [extra, text]);
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer();
    for (const f of document.getElementById('files').files) dataTransfer.items.add(f);
    document.getElementById('files').remove();
    for (const type of ['dragover', 'drop'])
      document.getElementById('lib').dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
  });
  await page.waitForSelector('#adl >> text=dropped.pdf');
  assert.match(await page.innerText('#ade'), /Only PDFs/);
  await page.selectOption('#adf', '');
  await page.click('#ado');
  await page.waitForSelector('text=Ed Example');
  assert.equal(await inFolder('Not in a folder').count(), 1);
  assert.ok((await onDisk()).includes('dropped.pdf'));
  await assert.rejects(fs.access(extra));
});

test('moves, renames and removes a textbook and its file', async () => {
  const { page } = run;
  const id = () => inFolder('Empty').getAttribute('data-id');
  await option(inFolder('Not in a folder').locator('.mo'), 'Move to another');
  await page.selectOption('#adf', 'Empty');
  await page.click('#ado');
  await page.waitForSelector('#lu >> text=Moved Dropped In to Empty');
  assert.ok((await onDisk()).includes('Empty/dropped.pdf'));
  await page.click('#lub');
  await page.waitForFunction(() => [...document.querySelectorAll('h3')].some((h) => h.textContent === 'Not in a folder'));
  assert.ok((await onDisk()).includes('dropped.pdf'));
  await option(inFolder('Not in a folder').locator('.mo'), 'Move to another');
  await page.selectOption('#adf', 'Empty');
  await page.click('#ado');
  await page.waitForSelector('#lu >> text=Moved Dropped In to Empty');

  await inFolder('Empty').locator('.bt').click();
  await page.waitForSelector('.page.ready canvas');
  await page.click('#lbar');
  const was = await id();
  await option(inFolder('Empty').locator('.mo'), 'Edit details');
  await page.fill('#e-title', 'Sets: A Start');
  await page.click('.bk.ed .pri');
  await page.waitForFunction((w) => ![...document.querySelectorAll('.bk')].some((b) => b.dataset.id === w), was);
  assert.match(await id(), /^Sets - A Start\.pdf\|/);
  assert.match(await inFolder('Empty').textContent(), /Sets: A Start[\s\S]*Ed Example/);
  assert.ok((await onDisk()).includes('Empty/Sets - A Start.pdf'));
  /* it still opens, though its file has another name */
  await inFolder('Empty').locator('.bt').click();
  await page.waitForSelector('.page.ready canvas');
  await page.click('#lbar');

  const trash = path.join(dir, 'trash');
  await fs.mkdir(trash);
  await run.app.evaluate(({ shell }, to) => {
    const { rename } = process.getBuiltinModule('node:fs/promises');
    shell.trashItem = (file) => rename(file, `${to}/${file.split(/[\\/]/).at(-1)}`);
  }, trash);
  await option(inFolder('Empty').locator('.mo'), 'Move to the');
  await page.click('#suc');
  assert.equal(await inFolder('Empty').count(), 1);
  await option(inFolder('Empty').locator('.mo'), 'Move to the');
  await page.click('#suo');
  await page.waitForFunction(() => ![...document.querySelectorAll('.bk')].some((b) => b.dataset.id.startsWith('Sets')));
  assert.deepEqual(await fs.readdir(trash), ['Sets - A Start.pdf']);

  /* leave only the first folder for the tests below */
  await fs.writeFile(path.join(library, 'Math 184 - Homework', 'answers.docx'), 'x');
  for (const [name, words] of [
    ['Math 184 - Homework', /1 PDF and 1 other file/],
    ['Empty', /The empty folder/],
    ['By hand', /The empty folder/],
  ]) {
    await option(page.getByRole('button', { name: `Options for ${name}`, exact: true }), 'Move to the');
    /* the folder is counted first */
    await page.waitForSelector('#sure[open]');
    assert.match(await page.innerText('#sub'), words);
    await page.click('#suo');
    await page.waitForFunction((n) => ![...document.querySelectorAll('h3')].some((h) => h.textContent === n), name);
  }
  assert.deepEqual(await names(), ['Maths books']);
  books = path.join(library, 'Maths books');
});

test('shows one folder, folds folders away, and searches folders and textbooks', async () => {
  const { page } = run;
  await fs.mkdir(path.join(library, 'Zeta'));
  await makeBook(path.join(library, 'Zeta', 'primes.pdf'), { title: 'Prime Numbers', author: 'Fay Example', topic: 'Primes', pages: 1 });
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await page.waitForSelector('text=Fay Example');
  assert.deepEqual(await page.locator('#fl button').allInnerTexts(), ['All textbooks\n3', 'Maths books\n2', 'Zeta\n1']);
  await page.locator('#fl button', { hasText: 'Zeta' }).click();
  assert.deepEqual(await names(), ['Zeta']);
  /* a search looks in all of them */
  await page.fill('#lq', 'MATHS');
  assert.deepEqual(await names(), ['Maths books']);
  assert.equal(await rows().count(), 2);
  await page.fill('#lq', 'maths ben');
  assert.equal(await rows().count(), 1);
  await page.fill('#lq', 'nothing like it');
  await page.waitForSelector('text=No textbooks or folders match.');
  await page.fill('#lq', '');
  assert.deepEqual(await names(), ['Zeta']);
  await page.click('#fl button');
  await page.click('.fo [data-f=fold]');
  assert.equal(await rows().count(), 1);
  await page.reload();
  await page.waitForSelector('.bk');
  assert.equal(await rows().count(), 1);
  await page.click('#fold');
  assert.equal(await rows().count(), 0);
  await page.click('#fold');
  assert.equal(await rows().count(), 3);
  assert.equal(await page.locator('.cv img[src^="data:"]').count(), 3);
  await fs.rm(path.join(library, 'Zeta'), { recursive: true });
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await page.waitForFunction(() => document.querySelectorAll('.fo').length === 1);
});

test('changes the theme', async () => {
  const { page } = run;
  await more(page.outer, 'set');
  await page.outer.click('[data-part=folders]');
  assert.equal(await page.outer.innerText('#bkept span'), library);
  await page.outer.click('[data-part=looks]');
  assert.equal(await page.outer.locator('.theme').count(), 8);
  await page.outer.check('.theme [value=blue]', { force: true });
  await page.waitForFunction(() => document.documentElement.dataset.colors === 'blue');
  await page.outer.click('#settings .x0');
});

test('opens a book, builds its contents and searches it', async () => {
  const { page } = run;
  await openGroups();
  await page.waitForSelector('#toc .go >> text=Chapter 2');
  /* a row under the pointer never touches the chosen one */
  const gaps = await page.locator('#toc .row').evaluateAll((all) => {
    const box = all.map((x) => x.getBoundingClientRect());
    return box.slice(1).map((b, i) => b.top - box[i].bottom);
  });
  assert.ok(gaps.length && gaps.every((g) => g >= 2.9), gaps.join());
  await page.locator('#toc .go', { hasText: 'Chapter 3' }).click();
  assert.equal(await page.inputValue('#pno'), '7');
  await page.fill('#q', 'Theorem 11');
  await page.waitForSelector('.hit');
  await page.click('.hit');
  await page.waitForFunction(() => document.querySelector('#pno').value === '11');
  await page.fill('#q', '');
});

const addKey = async (key) => {
  await run.page.outer.fill('#key', key);
  await run.page.outer.click('#keysave');
};
const useService = async (name) => {
  const { page } = run;
  await more(page, 'set');
  await page.outer.click('[data-part=answers]');
  await page.outer.selectOption('#service', name);
  await page.waitForFunction((n) => AI.current().id === n, name);
};
const lastAnswer = () => run.page.locator('#mb [data-m]').last();

test('offers the model on this computer, without a key', async () => {
  const { page } = run;
  await page.waitForSelector('#care >> text=Fermat is AI and can make mistakes');
  await page.waitForSelector('#mb [data-local] >> text=It is free and private, and needs no account.');
  await ask('What is a group?');
  await page.outer.waitForSelector('#settings[open]');
  assert.equal(await page.outer.inputValue('#service'), 'local');
  assert.equal(await page.outer.isVisible('#key'), false);
  assert.equal(await page.outer.isVisible('#keylabel'), false);
  assert.equal(await page.outer.isVisible('#keydel'), false);
  assert.equal(server.downloads.asked.length, 0);
  await page.outer.click('#settings [value=ok]');
});

const chat = (selector) => run.page.locator(`#mb [data-local] ${selector}`);
const state = (name) => run.page.waitForFunction((s) => AI.current().state === s, name);

test('downloads the model, and carries on after a pause', async () => {
  const { page } = run;
  server.downloads.stopAt = 100_000;
  await chat('button').click();
  await state('downloading');
  await page.waitForFunction(() => AI.current().done === 100_000);
  assert.equal(await chat('progress').isVisible(), true);
  await chat('button').click();
  await state('paused');
  assert.equal(await chat('button').innerText(), 'Continue');

  server.downloads.stopAt = Infinity;
  /* a file that is not what it should be is thrown away */
  const good = server.files.get('big.gguf');
  server.files.set('big.gguf', Buffer.alloc(good.length, 'bad'));
  await chat('button').click();
  await state('failed');
  assert.match(await chat('p').innerText(), /arrived damaged/);
  assert.equal(await page.evaluate(() => AI.current().done), 0);

  server.files.set('big.gguf', good);
  server.downloads.stopAt = 200_000;
  server.downloads.asked.length = 0;
  await chat('button').click();
  await page.waitForFunction(() => AI.current().done === 200_000);
  server.downloads.stopAt = Infinity;
  await state('ready');
  assert.deepEqual(
    server.downloads.asked
      .filter(([name]) => name === 'big.gguf')
      .map(([, from]) => from)
      .filter((from, i, all) => from !== all[i - 1]),
    [0, 200_000],
  );
  assert.equal(await chat('p').count(), 0);
  assert.deepEqual((await fs.readdir(path.join(data, 'model'))).sort(), ['big', 'llama-test']);
});

test('answers on this computer without the internet, letting the model search the book', async () => {
  const { page } = run;
  const net = (offline) => page.context().setOffline(offline);
  await net(true);
  await page.waitForFunction(() => !navigator.onLine);
  await page.waitForSelector('#bar .more[aria-label*="No internet"]');
  replies.push(
    { text: 'Let me look.', tool: { name: 'search_book', input: { query: 'Theorem 5' } } },
    { text: 'It is $x^2$, see page 5.' },
  );
  await page.click('#send');
  await page.waitForSelector('.ans .pl >> text=page 5');
  await net(false);
  await page.waitForFunction(() => navigator.onLine);
  const [first, second] = server.calls;
  assert.match(first.file, /big.model\.gguf$/);
  assert.deepEqual(
    first.messages.at(-1).content.map((c) => c.type),
    ['image_url', 'text'],
  );
  assert.equal(first.chat_template_kwargs.enable_thinking, false);
  assert.deepEqual(
    first.tools.map((t) => t.function.name),
    ['search_book', 'read_pages'],
  );
  const [call, result] = second.messages.slice(-2);
  assert.equal(call.tool_calls[0].function.arguments, '{"query":"Theorem 5"}');
  assert.equal(result.tool_call_id, 'call_1');
  assert.match(result.content, /Theorem 5\. Every groups on page 5/);
});

test('explains what went wrong with the model, and starts it again', async () => {
  const { page } = run;
  replies.push({ status: 400, type: 'exceed_context_size_error', message: 'Too long' });
  await ask('Again?');
  await page.waitForSelector('.err >> text=too long for the model');
  await ask('Crash now');
  await page.waitForSelector('.err >> text=The model stopped before it finished');
  run.errors.length = 0;
  /* a fast computer thinks first */
  replies.push({ text: 'Back again.', speed: 40 });
  await ask('Are you there?');
  await page.waitForSelector('.ans >> text=Back again.');
  replies.push({ text: 'Thought it through.' });
  await ask('One more?');
  await page.waitForSelector('.ans >> text=Thought it through.');
  assert.deepEqual(
    server.calls.slice(-2).map((c) => c.chat_template_kwargs.enable_thinking),
    [false, true],
  );
});

const openSettings = async () => {
  await more(run.page, 'set');
  await run.page.outer.click('[data-part=answers]');
};

test('keeps a second model beside the first, and deletes what is not wanted', async () => {
  const { page } = run;
  await openSettings();
  await page.outer.selectOption('#model', 'small');
  await state('absent');
  await page.outer.click('#localbox button');
  await state('ready');
  await page.outer.click('#keydel');
  await page.outer.waitForSelector('text=The download was deleted');
  assert.deepEqual((await fs.readdir(path.join(data, 'model'))).sort(), ['big', 'llama-test']);
  await page.outer.selectOption('#model', 'big');
  await state('ready');
  await page.outer.click('#keydel');
  await state('absent');
  await assert.rejects(fs.access(path.join(data, 'model')));
  await page.outer.click('#settings [value=ok]');
});

test('can use a Gemini key instead, and rejects a wrong one', async () => {
  const { page } = run;
  await page.click('#del');
  await page.click('#mb >> text=Use a Gemini or Claude key instead');
  await page.outer.selectOption('#service', 'gemini');
  await page.outer.click('#settings [value=ok]');
  await page.waitForSelector('text=add your Gemini API key first');
  await ask('What is a group?');
  await page.outer.waitForSelector('#settings[open]');
  assert.equal(await page.outer.inputValue('#service'), 'gemini');
  assert.equal(await page.outer.isVisible('[data-for=claude]'), false);
  await addKey('wrong-google-key');
  await page.outer.waitForSelector('#keynote.bad >> text=Google did not accept');
  await addKey('good-google-key');
  await page.outer.waitForSelector('text=Your key works');
  await page.outer.click('#settings [value=ok]');
  assert.equal((await fs.readFile(path.join(data, 'answers.json'), 'utf8')).includes('good-google-key'), false);
});

test('answers a question with Gemini, letting it search the book', async () => {
  const { page } = run;
  replies.push(
    { text: 'Let me look.', tool: { name: 'search_book', input: { query: 'Theorem 5' } } },
    { text: 'It is $x^2$, see page 5.' },
  );
  server.calls.length = 0;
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
    [{ status: 429, type: 'quota_exceeded' }, /used today’s questions/],
    [{ status: 429, type: 'rate_limit_exceeded' }, /reached its limit for now/],
    [{ text: 'Half an', error: { code: 'recitation', message: 'Blocked' } }, /could not answer that question/],
    [{ text: 'Half an', cut: true }, /could not connect/],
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
  assert.equal(await page.outer.isVisible('[data-for=gemini]'), false);
  await addKey('sk-ant-wrong-key');
  await page.outer.waitForSelector('#keynote.bad >> text=Anthropic did not accept');
  await addKey('sk-ant-good-key');
  await page.outer.waitForSelector('text=Your key works');
  await page.outer.click('#settings [value=ok]');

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
  await page.waitForSelector('.err >> text=Your credit balance is too low');

  await useService('gemini');
  assert.match(await page.outer.getAttribute('#key', 'placeholder'), /ending in -key/);
  await page.outer.click('#settings [value=ok]');
});

const goTo = async (n) => {
  const { page } = run;
  await page.fill('#pno', String(n));
  await page.press('#pno', 'Enter');
  await page.waitForSelector(`.page[data-p="${n}"].ready`);
  await page.waitForTimeout(400);
};

test('highlights only the lines dragged over, also past their ends', async () => {
  const { page } = run;
  await goTo(5);
  const span = (n) => page.locator('.page[data-p="5"] .tl span').nth(n).boundingBox();
  const [a, b] = [await span(4), await span(5)];
  const drag = async (from, to) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] + 60, from[1], { steps: 3 });
    await page.mouse.move(...to, { steps: 4 });
    const text = await page.evaluate(() => getSelection().toString());
    await page.mouse.up();
    await page.waitForSelector('.hl.dr, .hl.on');
    return text;
  };
  const middle = a.y + a.height / 2;
  /* beside the line, and in the space between it and the next */
  assert.equal(await drag([a.x + 1, middle], [a.x + a.width + 30, middle]), 'This is line 5 of page 5, about groups.');
  assert.equal(await page.locator('.hl').count(), 1);
  assert.equal(await drag([a.x + 1, middle], [a.x + a.width + 30, a.y + a.height + 1]), 'This is line 5 of page 5, about groups.');
  /* from the margin, to the middle of the next line */
  assert.match(
    await drag([a.x - 20, middle], [b.x + b.width / 2, b.y + b.height / 2]),
    /^This is line 5 of page 5, about groups\.\s*This is line 6/,
  );
  await page.waitForFunction(() => document.querySelectorAll('.hl').length === 2);
});

test('selects a figure without covering it', async () => {
  const { page } = run;
  await goTo(12);
  await page.click('.fig[title="Figure 12"]');
  await page.waitForSelector('.shot >> text=Figure 12');
  const [r, g, b, alpha] = await page.evaluate(() => {
    const { backgroundColor } = getComputedStyle(document.querySelector('.hl'));
    return backgroundColor.match(/[\d.]+/g).map(Number);
  });
  assert.ok(alpha < 0.3, `the figure is behind rgba(${[r, g, b, alpha]})`);
});

test('takes nothing on a cover for a figure, but keeps a drawing on the first page of a worksheet', async () => {
  const names = await run.page.evaluate(() => {
    const pic = document.createElement('canvas');
    pic.width = 800;
    pic.height = 1200;
    const x = pic.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, 800, 1200);
    x.fillStyle = '#246';
    x.fillRect(100, 400, 600, 500);
    const title = [10, 10, 50, 5, 'Linear Algebra', 'a'],
      author = [10, 85, 20, 2, 'Ada Example', 'b'],
      question = [10, 25, 60, 2, '1. Find the area of this shape.', 'b'];
    for (const [left, top, width, height] of [title, author, question])
      for (let i = 0; i < width; i += 2) x.fillRect((left + i) * 8, top * 12, 9, height * 9);
    const find = (lines, page) => Figures.find(pic, lines, 1.5, { page, count: 300, title: 'Linear Algebra' }).map((f) => f.name);
    return {
      cover: find([title, author], 1),
      again: find([title, author], 3),
      worksheet: find([title, question], 1),
      inside: find([title, author], 40),
    };
  });
  assert.deepEqual(names, { cover: [], again: [], worksheet: ['Figure'], inside: ['Figure'] });
});

test('selects an example by its heading, and leaves its text free to highlight', async () => {
  const { page } = run;
  await goTo(12);
  const box = await page.locator('.fig[title="Example 12"]').boundingBox();
  const line = (words) => page.locator('.page[data-p="12"] .tl span', { hasText: words }).boundingBox();
  const [first, answer, after] = [await line('Example 12'), await line('Any three theorems'), await line('That was the last')];
  assert.ok(box.y <= first.y + 1 && box.y + box.height >= answer.y + answer.height - 1, 'the example is cut off');
  assert.ok(box.y + box.height <= after.y + 1, 'the example runs into the next paragraph');
  await page.click('.fig[title="Example 12"] i');
  await page.waitForSelector('.shot >> text=Example 12');
  /* a drag that starts on the heading highlights the line */
  const y = first.y + first.height / 2;
  await page.click('#del');
  await page.mouse.move(first.x + 4, y);
  await page.mouse.down();
  await page.mouse.move(first.x + first.width + 20, y, { steps: 5 });
  assert.match(await page.evaluate(() => getSelection().toString()), /xample 12\. ?Name three facts/);
  await page.mouse.up();
  await page.waitForSelector('.hl:not(.unit)');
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

test('a note opens a new lab, the lab finds the concept in a textbook, and each leads back to the other', async () => {
  const { page } = run;
  const { outer } = page;
  await page.click('[data-addlab]');
  await page.getByRole('menuitem', { name: 'New lab with this passage' }).click();
  await page.waitForSelector('[data-lab]', { state: 'attached' });
  assert.equal(await page.locator('[data-lab]').count(), 1);
  /* whether the new lab opens at once or from the note, the note leads to it */
  if (await outer.evaluate(() => App.reading)) await page.click('[data-lab]');
  await outer.waitForFunction(() => App.lab?.doc && !App.reading);
  /* back to the Reader, where the lab stays one press away */
  await outer.click('#torb');
  await page.waitForSelector('#tolab:not([hidden])');
  await page.click('#tolab');
  await outer.waitForFunction(() => App.lab && !App.reading);
  replies.push({ text: '["about rings", "rings"]' });
  await outer.evaluate(() => Link.find('Which of these are rings?', [[0, 0, 5]]));
  await page.waitForSelector('#seek:not([hidden]) >> text=Rings in Depth');
  await page.click('#seek [data-s=back]');
  await outer.waitForFunction(() => App.lab && !App.reading);
  await outer.click('#torb');
  await page.click('#lbar');
});

test('a book opens at the zoom that was chosen, and again when Fermat starts', async () => {
  let { page } = run;
  await more(page.outer, 'set');
  await page.outer.click('[data-part=reads]');
  await page.outer.selectOption('#s-zoom', '1.5');
  await page.outer.check('[data-pref=reopen]');
  await page.outer.check('[data-pref=dim]');
  await page.outer.click('#settings [value=ok]');
  await page.waitForFunction(() => document.documentElement.classList.contains('dim'));
  await openGroups();
  await page.waitForFunction(() => document.querySelector('#zl').textContent.includes('150'));
  await run.app.close();
  run = await launch({ data, url: server.url });
  ({ page } = run);
  await page.waitForSelector('.page.ready canvas');
  await more(page, 'set');
  await page.outer.click('[data-part=reads]');
  await page.outer.selectOption('#s-zoom', { index: 0 });
  await page.outer.uncheck('[data-pref=reopen]');
  await page.outer.uncheck('[data-pref=dim]');
  await page.outer.click('#settings [value=ok]');
  await page.locator('.item', { hasText: 'Two pages of groups' }).click();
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
  await more(page, 'net');
  assert.equal(await page.isVisible('#ask'), false);
  assert.equal(await page.isVisible('.ans'), true);
  await more(page, 'net');
  assert.equal(await page.isVisible('#ask'), true);
});

test('remembers dark mode and the grid after a restart', async () => {
  let { page } = run;
  await page.click('#lbar');
  const before = await run.page.evaluate(() => getComputedStyle(document.querySelector('#lib')).backgroundColor);
  const start = await page.evaluate(() => document.documentElement.dataset.mode);
  await more(page.outer, 'th');
  await page.waitForFunction((was) => getComputedStyle(document.querySelector('#lib')).backgroundColor !== was, before);
  await page.click('[data-v=grid]');
  assert.deepEqual(run.errors, []);
  await run.app.close();
  run = await launch({ data, url: server.url });
  ({ page } = run);
  await page.waitForSelector('#ll.grid .bk');
  assert.notEqual(await page.evaluate(() => document.documentElement.dataset.mode), start);
  await more(page.outer, 'set');
  /* the Reader hears of it a moment later */
  const inUse = (color) => page.waitForFunction((c) => document.documentElement.dataset.hl === c, color);
  await inUse('yellow');
  await page.outer.click('[data-part=looks]');
  await page.outer.selectOption('#hl', 'blue');
  await inUse('blue');
  await page.waitForTimeout(600);
  assert.equal(JSON.parse(await fs.readFile(path.join(data, 'library', 'highlight.json'), 'utf8')), 'blue');
  /* a colorblind-friendly color is used instead of the regular one, which comes back with None */
  await page.outer.selectOption('#hlc', 'amber');
  await inUse('amber');
  assert.equal(await page.outer.inputValue('#hl'), 'blue');
  await page.outer.selectOption('#hlc', '');
  await inUse('blue');
  await page.outer.selectOption('#hlc', 'inverted');
  await page.outer.selectOption('#hl', 'pink');
  await inUse('pink');
  assert.equal(await page.outer.inputValue('#hlc'), '');
  /* the x and a click outside close the window, and a click inside does not */
  const isOpen = () => page.outer.evaluate(() => document.getElementById('settings').open);
  await page.outer.click('#settings .x0');
  assert.equal(await isOpen(), false);
  await more(page.outer, 'set');
  const box = await page.outer.locator('#settings').boundingBox();
  await page.mouse.click(box.x + 5, box.y + 150);
  assert.equal(await isOpen(), true);
  await page.mouse.click(box.x - 20, box.y + 150);
  assert.equal(await isOpen(), false);
  await more(page.outer, 'set');
  await page.outer.click('[data-part=about]');
  assert.equal(await page.outer.innerText('#ver'), `Fermat ${await run.app.evaluate(({ app }) => app.getVersion())}`);
  await page.outer.click('[data-part=looks]');
  await page.outer.selectOption('#look', 'auto');
  assert.equal(await page.outer.inputValue('#look'), 'auto');
  await page.waitForFunction((mode) => document.documentElement.dataset.mode === mode, start);
  await page.keyboard.press('Escape');
  await page.click('[data-v=list]');
  await openGroups();
});

test('keeps the notes of a book whose title changes', async () => {
  const { page } = run;
  await page.click('#lbar');
  for (const [was, title] of [
    ['Groups for Beginners', 'Groups, Again'],
    ['Groups, Again', 'Groups for Beginners'],
  ]) {
    await option(rows().filter({ hasText: was }).locator('.mo'), 'Edit details');
    await page.fill('#e-title', title);
    await page.click('.bk.ed .pri');
    await page.waitForFunction((t) => [...document.querySelectorAll('.bk')].some((b) => b.dataset.id.startsWith(t + '.pdf|')), title);
    assert.match(await rows().filter({ hasText: title }).textContent(), /1 note/);
  }
  await openGroups();
  await page.locator('.item', { hasText: 'Two pages of groups' }).waitFor();
});

test('says when a new version is ready, and offers to restart', async () => {
  const { app, page } = run;
  const tell = (state) =>
    app.evaluate(({ BrowserWindow }, s) => {
      for (const frame of BrowserWindow.getAllWindows()[0].webContents.mainFrame.framesInSubtree)
        frame.send('updates:status', { version: '1.0.0', next: '1.1.0', percent: 40, state: s });
    }, state);
  await more(page, 'set');
  await page.outer.click('[data-part=about]');
  await tell('downloading');
  await page.outer.waitForSelector('#updn >> text=Downloading version 1.1.0… 40%');
  assert.equal(await page.outer.isDisabled('#upd'), true);
  await tell('ready');
  await page.outer.waitForSelector('#upd >> text=Restart to update');
  await page.waitForSelector('#bar .more.new[aria-label*="1.1.0 is ready"]');
  await page.keyboard.press('Escape');
  await more(page, 'set');
  await page.outer.waitForFunction(() => document.activeElement.id === 'upd');
  await tell('current');
  await page.outer.waitForSelector('#updn >> text=You have the latest version');
  await page.waitForSelector('#bar .more:not(.new)');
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

test('quick changes of the colors settle, in the Reader and around it', async () => {
  const { app, page } = await launch({ data: await tempDir() });
  try {
    const look = () => [document.documentElement.dataset.mode, document.documentElement.dataset.colors].join();
    await page.outer.evaluate(() => {
      for (const c of ['teal', 'olive', 'teal', 'blue']) (Colors.set(c), Theme.set(c === 'teal' ? 'dark' : 'light'));
    });
    await page.evaluate(async () => {
      for (const c of ['teal', 'olive', 'teal', 'blue']) {
        Colors.set(c);
        Theme.set(c === 'teal' ? 'dark' : 'light');
        await new Promise((ok) => setTimeout(ok));
      }
    });
    await page.outer.waitForTimeout(500);
    /* nothing is still going back and forth */
    const count = () => {
      window.told = 0;
      new MutationObserver(() => window.told++).observe(document.documentElement, { attributes: true });
    };
    await page.evaluate(count);
    await page.outer.evaluate(count);
    await page.outer.waitForTimeout(500);
    assert.equal((await page.evaluate(() => window.told)) + (await page.outer.evaluate(() => window.told)), 0);
    assert.equal(await page.evaluate(look), 'light,blue');
    assert.equal(await page.outer.evaluate(look), 'light,blue');
  } finally {
    await app.close();
  }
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

test('offers Gemini and Claude, and no model on this computer', async (t) => {
  const fresh = await tempDir();
  const shelf = path.join(fresh, 'Fermat');
  await fs.mkdir(shelf);
  await makeBook(path.join(shelf, 'sets.pdf'), { title: 'Sets', author: 'Ed Example', topic: 'Sets', pages: 1 });
  await fs.writeFile(path.join(fresh, 'textbooks.json'), JSON.stringify({ root: shelf }));
  /* left by a test version that answered on the computer, with what it downloaded */
  const answers = path.join(fresh, 'answers.json');
  await fs.writeFile(answers, JSON.stringify({ service: 'local', models: { local: 'qwen3.5-4b' }, keys: {} }));
  await fs.mkdir(path.join(fresh, 'model'));
  let other = await launch({ data: fresh, url: server.url });
  try {
    const { page } = other;
    await page.locator('.bt').click();
    await page.waitForSelector('#mb .setup >> text=add your Gemini API key first. It is free with a Google account.');
    assert.equal(await page.locator('#mb [data-local]').count(), 0);
    await page.click('#mb .setup button');
    await page.outer.waitForSelector('#settings[open]');
    assert.equal(await page.outer.inputValue('#service'), 'gemini');
    assert.deepEqual(await page.outer.locator('#service option').evaluateAll((all) => all.map((o) => o.value)), ['gemini', 'claude']);
    assert.equal(await page.outer.isVisible('#localbox'), false);
    assert.equal(await page.outer.isVisible('#key'), true);
    assert.doesNotMatch(await page.outer.innerText('#answers'), /on this computer|download/i);
    await assert.rejects(page.evaluate(() => Fermat.ai.setService('local')));
    await fs.access(path.join(fresh, 'model'));

    if (!(await other.app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable()))) return t.diagnostic('no key store here');
    await page.outer.selectOption('#service', 'claude');
    await page.waitForFunction(() => AI.current().id === 'claude');
    await page.outer.fill('#key', 'sk-ant-good-key');
    await page.outer.click('#keysave');
    await page.outer.waitForSelector('text=Your key works');
    await other.app.close();
    const { keys, models } = JSON.parse(await fs.readFile(answers, 'utf8'));
    await fs.writeFile(answers, JSON.stringify({ service: 'local', models, keys }));
    other = await launch({ data: fresh, url: server.url });
    await other.page.waitForSelector('.bk', { state: 'attached' });
    const now = await other.page.evaluate(() => AI.refresh().then(AI.current));
    assert.equal(now.id, 'claude');
    assert.equal(now.ready, true);
  } finally {
    await other.app.close();
    await fs.rm(fresh, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('brings the books of version 0.4.1 into the books folder', async () => {
  const old = await tempDir();
  const folder = path.join(old, 'Algebra');
  await fs.mkdir(path.join(folder, 'more'), { recursive: true });
  for (const file of [path.join(folder, 'a.pdf'), path.join(folder, 'more', 'c.pdf'), path.join(old, 'b.pdf')])
    await makeBook(file, { title: 'T', author: 'A', topic: 'Sets', pages: 1 });
  const file = path.join(old, 'textbooks.json');
  await fs.writeFile(file, JSON.stringify({ folder, books: [path.join(old, 'b.pdf'), path.join(folder, 'a.pdf')] }));
  const open = async () => {
    const one = new Library(file, { suggested: path.join(old, 'Fermat'), crowded: [old], program: path.join(old, 'App'), trash: () => {} });
    await one.load();
    return one;
  };
  const listing = ({ folders }) => folders.map((f) => [f.id, f.books.map((b) => b.name).sort()]);
  let one = await open();
  assert.deepEqual(await one.setup(), { place: path.join(old, 'Fermat'), old: 3 });
  assert.equal((await one.list()).root, null);
  const wanted = [
    ['Algebra', ['a.pdf', 'c.pdf']],
    ['My textbooks', ['b.pdf']],
  ];
  assert.deepEqual(listing(await one.start({ bring: true })), wanted);
  await assert.rejects(fs.access(folder));
  await assert.rejects(fs.access(path.join(old, 'b.pdf')));
  one = await open();
  assert.deepEqual(listing(await one.list()), wanted);
  /* from another drive, where a file cannot simply be renamed. Other files, and a book that fails, stay where they are */
  await fs.mkdir(folder);
  await fs.writeFile(path.join(folder, 'answers.txt'), 'x');
  await makeBook(path.join(folder, 'd.pdf'), { title: 'T', author: 'A', topic: 'Sets', pages: 1 });
  const { rename, copyFile } = fs;
  fs.rename = (from, to) =>
    from.endsWith('.part') ? rename(from, to) : Promise.reject(Object.assign(new Error('far'), { code: 'EXDEV' }));
  fs.copyFile = () => Promise.reject(new Error('full'));
  const bring = async () => one.add({ keys: (await one.offer([path.join(folder, 'd.pdf')])).items.map((i) => i.key), folder: 'Algebra' });
  try {
    await assert.rejects(bring(), /full/);
    assert.deepEqual((await fs.readdir(folder)).sort(), ['answers.txt', 'd.pdf']);
    fs.copyFile = copyFile;
    await bring();
  } finally {
    Object.assign(fs, { rename, copyFile });
  }
  assert.deepEqual(await fs.readdir(folder), ['answers.txt']);
  assert.deepEqual((await fs.readdir(path.join(old, 'Fermat', 'Algebra'))).sort(), ['a.pdf', 'd.pdf', 'more']);
  /* the program's own folder is emptied by updates, so books cannot go there */
  assert.equal((await one.choose(path.join(old, 'App', 'books'))).unsafe, true);
  assert.equal(one.chosen, null);
  /* a crowded place gets a folder for books */
  assert.equal((await one.choose(old)).place, path.join(old, 'Fermat'));
  assert.equal((await one.choose(folder)).place, folder);
  /* the folder chosen in the Windows installer: used at once by a new reader, and only filled in for one with older books */
  const answer = path.join(old, 'books-folder.txt');
  const chosen = path.join(old, 'Bücher ∑');
  await fs.writeFile(answer, chosen, 'utf16le');
  await one.installed(answer);
  assert.equal(one.root, path.join(old, 'Fermat'));
  await fs.rm(file);
  one = await open();
  await one.installed(answer);
  assert.equal((await open()).root, chosen);
  await fs.writeFile(file, JSON.stringify({ folder: path.join(old, 'Fermat', 'Algebra'), books: [] }));
  one = await open();
  await one.installed(answer);
  assert.equal(one.root, null);
  assert.deepEqual(await one.setup(), { place: chosen, old: 3 });
  /* the page cannot reach outside the library */
  await assert.rejects(one.renameFolder('../Algebra', 'x'));
  await assert.rejects(async () => one.removeFolder('..'));
  await fs.rm(old, { recursive: true, force: true });
});

test('shows the equations of a highlighted passage, and the place label only when asked', async () => {
  const fresh = await tempDir();
  const shelf = path.join(fresh, 'Fermat');
  await fs.mkdir(shelf);
  const doc = await PDFDocument.create();
  const words = await doc.embedFont(StandardFonts.TimesRoman);
  const letters = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const signs = await doc.embedFont(StandardFonts.Symbol);
  for (let p = 0; p < 6; p++) {
    const page = doc.addPage([432, 648]);
    page.drawText('Suppose that', { x: 50, y: 500, size: 12, font: words });
    page.drawText('x', { x: 122, y: 500, size: 12, font: letters });
    page.drawText('2', { x: 128, y: 504.5, size: 8, font: words });
    page.drawText('≤', { x: 136, y: 500, size: 12, font: signs });
    page.drawText('π', { x: 147, y: 500, size: 12, font: signs });
    page.drawText('holds here.', { x: 158, y: 500, size: 12, font: words });
  }
  await fs.writeFile(path.join(shelf, 'a.pdf'), await doc.save());
  await fs.writeFile(path.join(fresh, 'textbooks.json'), JSON.stringify({ root: shelf }));
  const one = await launch({ data: fresh, url: server.url });
  try {
    const { page } = one;
    await page.locator('.bt').click();
    await page.waitForSelector('.page[data-p="1"].ready .tl span');
    await page.evaluate(() => {
      const all = document.querySelectorAll('.page[data-p="1"] .tl span');
      getSelection().setBaseAndExtent(all[0].firstChild, 0, all[all.length - 1].firstChild, all[all.length - 1].textContent.length);
    });
    await page.waitForSelector('.quote .katex');
    const latex = await page.locator('.quote annotation').first().textContent();
    assert.match(latex, /x\^\{?2\}?\s*\\le\s*\\pi/);
    assert.match(await page.textContent('.quote'), /Suppose that[\s\S]*holds here/);

    const shown = () => page.evaluate(() => +getComputedStyle(document.querySelector('#here')).opacity > 0.5);
    /* at the edge, away from the menu beside the passage */
    await page.locator('#view').hover({ position: { x: 8, y: 8 } });
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(250);
    assert.equal(await shown(), false);
    const lane = await page.locator('#here').evaluate((el) => el.parentElement.getBoundingClientRect().toJSON());
    /* a slow computer can take longer, and its own pointer can take the hover away. So move again for a while */
    for (let n = 0; n < 10 && !(await shown()); n++) {
      await page.mouse.move(lane.x + lane.width / 2, lane.y + lane.height * 0.7 + (n % 2));
      await page.waitForTimeout(400);
    }
    assert.equal(await shown(), true);
  } finally {
    await one.app.close();
    await fs.rm(fresh, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('lists the contents of a scanned book from its contents pages', async () => {
  const fresh = await tempDir();
  const shelf = path.join(fresh, 'books');
  await fs.mkdir(shelf);
  await fs.writeFile(path.join(fresh, 'textbooks.json'), JSON.stringify({ root: shelf }));
  await scanned(path.join(shelf, 'shapes.pdf'));
  const one = await launch({ data: fresh, url: server.url });
  try {
    await one.page.locator('.bk .bt', { hasText: 'Shapes and Flows' }).click();
    const listed = () => one.page.locator('#toc .go').evaluateAll((all) => all.map((b) => [...b.children].map((s) => s.textContent)));
    await one.page.waitForSelector('#toc .go >> text=2 Curved Surfaces and Their Areas');
    assert.deepEqual(
      await listed(),
      TOC.map(([, text, p]) => [text, String(p)]),
    );
    assert.deepEqual(one.errors, []);
  } finally {
    await one.app.close();
    await fs.rm(fresh, { recursive: true, force: true, maxRetries: 5 });
  }
});
