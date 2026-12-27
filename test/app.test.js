const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { fakeClaude, launch, makeBook, tempDir } = require('./helpers');

let dir, data, books, claude, run;
const replies = [];

before(async () => {
  dir = await tempDir();
  data = path.join(dir, 'data');
  books = path.join(dir, 'Maths books');
  await fs.mkdir(path.join(books, 'more'), { recursive: true });
  await makeBook(path.join(books, 'groups.pdf'), { title: 'Groups for Beginners', author: 'Ada Example', topic: 'Groups' });
  await makeBook(path.join(books, 'more', 'rings.pdf'), { title: 'Rings in Depth', author: 'Ben Example', topic: 'Rings' });
  claude = await fakeClaude(replies);
  run = await launch({ data, url: claude.url });
});

after(async () => {
  await run?.app.close();
  claude?.close();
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
  await page.click('#bf');
  await page.waitForSelector('text=Ben Example');
  await page.waitForFunction(() => document.querySelector('#lm').dataset.done);
  assert.equal(await rows().count(), 2);
  assert.match(await rows().first().innerText(), /Groups for Beginners[\s\S]*12 pages[\s\S]*Ada Example/);
  assert.equal(await page.locator('.bk .cv img').count(), 2);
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

test('asks for an API key before the first question, and rejects a wrong one', async () => {
  const { page } = run;
  await ask('What is a group?');
  await page.waitForSelector('#settings[open]');
  await page.fill('#key', 'sk-ant-wrong-key');
  await page.click('#keysave');
  await page.waitForSelector('#keynote.bad >> text=did not accept');
  await page.fill('#key', 'sk-ant-good-key');
  await page.click('#keysave');
  await page.waitForSelector('text=Your key works');
  await page.click('#settings [value=ok]');
  assert.equal((await fs.readFile(path.join(data, 'claude.json'), 'utf8')).includes('sk-ant-good-key'), false);
});

test('answers a question, letting Claude search the book', async () => {
  const { page } = run;
  replies.push(
    { text: 'Let me look.', tool: { name: 'search_book', input: { query: 'Theorem 5' } } },
    { text: 'It is $x^2$, see page 5.' },
  );
  await page.click('#send');
  await page.waitForSelector('.ans .pl >> text=page 5');
  assert.equal(await page.locator('.ans .katex').count(), 1);
  const [first, second] = claude.calls;
  assert.equal(first.model, 'claude-opus-5-6');
  assert.equal(first.stream, true);
  assert.equal(first.messages.at(-1).content.filter((b) => b.type === 'image').length, 1);
  const result = second.messages.at(-1).content[0];
  assert.equal(result.type, 'tool_result');
  assert.match(result.content, /Theorem 5\. Every groups on page 5/);
  await page.click('.ans .pl');
  assert.equal(await page.inputValue('#pno'), '5');
});

test('explains a failed question in plain words', async () => {
  const { page } = run;
  replies.push({ status: 400, type: 'invalid_request_error', message: 'Your credit balance is too low.' });
  await ask('Again?');
  await page.waitForSelector('.err >> text=Your credit balance is too low.');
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
  replies.push({ text: 'Both pages are about groups.' });
  await ask('What is this?');
  await page.waitForSelector('.ans >> text=Both pages');
  assert.equal(
    claude.calls
      .at(-1)
      .messages.at(-1)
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
  run = await launch({ data, url: claude.url });
  ({ page } = run);
  await page.waitForSelector('.nb >> text=1 note');
  assert.equal(await rows().count(), 2);
  await openGroups();
  assert.equal(await page.inputValue('#pno'), place);
  await page.locator('.item', { hasText: 'Two pages of groups' }).click();
  await page.waitForSelector('.ans >> text=Both pages');
});

test('offline view keeps notes and hides questions', async () => {
  const { page } = run;
  await page.click('#bar .net');
  assert.equal(await page.isVisible('#ask'), false);
  assert.equal(await page.isVisible('.ans'), true);
  await page.click('#bar .net');
  assert.equal(await page.isVisible('#ask'), true);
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
    path.join(data, 'claude.json'),
  );
  assert.match(message, /not in the library/);
  assert.equal(await page.evaluate(() => fetch('fermat://app/../src/main.js').then((r) => r.status)), 404);
  assert.deepEqual(
    errors.filter((e) => !/404/.test(e)),
    [],
  );
});
