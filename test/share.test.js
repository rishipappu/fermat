/* The question about usage data, its settings, and the feedback form, with a server that keeps what arrives. */
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { launch, more, settle, tempDir } = require('./helpers');

const shots = process.env.FERMAT_SHOTS;
const got = [];
const folders = [];
let server, url, status, run;

before(async () => {
  const { usage, feedback } = await import('../server/index.mjs');
  status = 204;
  server = http.createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    const what = req.url.slice(1);
    const value = JSON.parse(body);
    if (status < 300) {
      assert.ok(what === 'usage' ? usage(value) : feedback(value), body);
      got.push({ what, headers: req.headers, ...value });
    }
    res.writeHead(status).end();
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await run?.app.close().catch(() => {});
  server.close();
  for (const f of folders) await fs.rm(f, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
});
async function fresh(options = {}) {
  await run?.app.close();
  run = null;
  got.length = 0;
  const data = options.data || (await tempDir());
  folders.push(data);
  if (!options.data) {
    /* without the file that says that the tutorial was seen, as after an install */
    await settle(data, true);
    await fs.rm(path.join(data, 'usage-data.json'));
    /* settle() would write it again */
    await fs.writeFile(path.join(data, 'usage-data.json'), '{}');
  }
  run = await launch({ data, reports: url, place: null, tutorial: true, ...options });
  return { data, page: run.page };
}
const until = async (test, ms = 8000) => {
  const end = Date.now() + ms;
  while (!test() && Date.now() < end) await new Promise((next) => setTimeout(next, 50));
  assert.ok(test());
};
const shot = async (name) => shots && (await run.page.waitForTimeout(300), run.page.screenshot({ path: path.join(shots, `${name}.png`) }));

/* the first page of the questions, and on to the second */
async function first(page, { name = '', role = '', subject = '' } = {}) {
  await page.waitForSelector('#hi1:not([hidden])');
  await page.fill('#hi-name', name);
  await page.selectOption('#hi-role', role);
  await page.selectOption('#hi-subject', subject);
  await page.click('#hi-next');
  await page.waitForSelector('#hi2:not([hidden])');
}

test('asks once, and sends an install and what was used, but not the name', async () => {
  const { page, data } = await fresh();
  await page.waitForSelector('#hi[open]');
  await shot('question-1');
  await first(page, { name: ' Ada <b> ', role: 'faculty', subject: 'math' });
  assert.equal(await page.isChecked('#hi-on'), true);
  assert.equal(await page.inputValue('#hi-place'), 'us');
  await shot('question-2');
  await page.click('#hi-policy');
  await page.waitForSelector('#policy[open] >> text=Where you live: The United States');
  await shot('policy');
  await page.click('#policy .pri');
  assert.equal(got.length, 0);
  await page.click('#hi-go');
  await until(() => got.length === 1);
  assert.equal(got[0].role, 'faculty');
  assert.equal(got[0].subject, 'math');
  assert.equal(got[0].region, 'us');
  assert.deepEqual(got[0].counts, {});
  assert.equal(got[0].headers['user-agent'], 'Fermat');
  assert.equal(await page.textContent('#hih3'), 'You are all set, Ada <b>');
  await shot('question-3');
  await page.click('#hi-skip');
  assert.equal(await page.textContent('#wh'), 'What would you like to open, Ada <b>?');
  assert.doesNotMatch(JSON.stringify(got), /Ada/);
  assert.doesNotMatch(await fs.readFile(path.join(data, 'usage-data.json'), 'utf8'), /Ada/);
  await page.click('#tolab');
  await page.locator('.bk .bt', { hasText: 'Surfaces' }).click();
  await page.waitForSelector('#lab:not([hidden])');
  await page.click('#add');
  await page.locator('#page [data-t=proof], [data-t=proof]').first().click();
  await page.click('#back');
  await more(page, 'set');
  await page.click('[data-part=privacy]');
  await page.locator('#sharing summary').click();
  const report = JSON.parse(await page.textContent('#shs-last pre'));
  assert.deepEqual(report.counts, { open_lab: 1, proof: 1 });
  await shot('settings');
  await run.app.close();
  run = null;
  /* nothing is asked the second time */
  run = await launch({ data, reports: url, place: null });
  await run.page.waitForSelector('.bk');
  await run.page.waitForTimeout(500);
  assert.equal(await run.page.locator('#hi[open]').count(), 0);
  assert.deepEqual(run.errors, []);
});

test('turning it off in the settings stops it, and forgets what was not sent', async () => {
  const { page } = run;
  await more(page, 'set');
  await page.click('[data-part=privacy]');
  await page.uncheck('#shs-on');
  await page.waitForFunction(() => !document.querySelector('#shs-last pre'));
  const saved = JSON.parse(await fs.readFile(path.join(folders[0], 'usage-data.json'), 'utf8'));
  assert.equal(saved.on, false);
  assert.deepEqual(saved.days, []);
  await page.click('#settings .x0');
});

test('sends feedback, and keeps the text when that fails', async () => {
  const { page } = run;
  await more(page, 'fbb');
  await page.waitForSelector('#fb[open]');
  await page.click('#fb-yes');
  await page.waitForSelector('#fb-note >> text=Write something first');
  await page.fill('#fb-text', 'The graph is empty.');
  await page.fill('#fb-email', 'reader@example.com');
  await page.locator('#fb-more summary').click();
  assert.match(await page.textContent('#fb-what'), /"version"/);
  await shot('feedback');
  got.length = 0;
  status = 503;
  await page.click('#fb-yes');
  await page.waitForSelector('#fb-note >> text=could not be sent right now');
  assert.equal(await page.inputValue('#fb-text'), 'The graph is empty.');
  status = 204;
  await page.click('#fb-yes');
  await page.waitForSelector('#fb', { state: 'hidden' });
  assert.equal(got.length, 1);
  assert.equal(got[0].what, 'feedback');
  assert.equal(got[0].email, 'reader@example.com');
  assert.ok(got[0].details.version);
  /* from the Reader, and without the details */
  await page.click('#swap [data-m=books]');
  const reader = await (await page.waitForSelector('#rd')).contentFrame();
  await reader.waitForSelector('.more', { state: 'attached' });
  await page.evaluate(() => document.querySelector('#rd').contentWindow.document.querySelector('#fbb').click());
  await page.waitForSelector('#fb[open]');
  await page.selectOption('#fb-kind', 'idea');
  assert.equal(await page.isVisible('#fb-more'), false);
  await page.fill('#fb-text', 'More graphs.');
  await page.click('#fb-yes');
  await page.waitForSelector('#fb', { state: 'hidden' });
  assert.equal(got[1].details, null);
  /* the failed answer of the server is the only thing the page may complain about */
  assert.deepEqual(run.errors, []);
});

test('in Europe the switch starts turned off, and for school students it stays off', async () => {
  const { page } = await fresh({ country: 'DE' });
  await first(page);
  assert.equal(await page.inputValue('#hi-place'), 'eu');
  assert.equal(await page.isChecked('#hi-on'), false);
  await shot('europe');
  /* the switch follows the place, until it was used */
  await page.selectOption('#hi-place', 'us');
  assert.equal(await page.isChecked('#hi-on'), true);
  await page.uncheck('#hi-on');
  await page.selectOption('#hi-place', 'japan');
  assert.equal(await page.isChecked('#hi-on'), false);
  await page.selectOption('#hi-place', 'eu');
  await page.check('#hi-on');
  await page.click('#hi-back');
  await first(page, { role: 'school' });
  assert.equal(await page.isChecked('#hi-on'), false);
  assert.equal(await page.isDisabled('#hi-on'), true);
  await shot('school');
  await page.click('#hi-go');
  await page.click('#hi-skip');
  await page.click('#tolab');
  await page.waitForTimeout(500);
  assert.equal(got.length, 0);
  await more(page, 'fbb');
  await page.waitForSelector('#fb[open]');
  assert.equal(await page.isVisible('#fb-mail'), false);
});

test('Escape leaves the questions for the next time, and a copy with nowhere to send asks nothing about sharing', async () => {
  const { data, page } = await fresh();
  await page.waitForSelector('#hi[open]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#hi', { state: 'hidden' });
  await fresh({ data, reports: '' });
  await run.page.fill('#hi-name', 'Ada');
  await run.page.click('#hi-next');
  await run.page.waitForSelector('#hi3:not([hidden])');
  assert.equal(got.length, 0);
  await run.page.click('#hi-skip');
  await run.page.click('#tolab');
  await run.page.locator('.more:visible').first().click();
  assert.equal(await run.page.isVisible('#fbb'), false);
  /* the answers can be changed */
  await run.page.click('#set');
  await run.page.click('[data-part=you]');
  assert.equal(await run.page.inputValue('#s-called'), 'Ada');
  await run.page.selectOption('#shs-role', 'researcher');
  await shot('you');
  await fresh({ data, reports: '' });
  await run.page.waitForSelector('.bk');
  assert.equal((await run.page.evaluate(() => Fermat.share.status())).role, 'researcher');
  assert.equal(await run.page.locator('#hi[open]').count(), 0);
  assert.deepEqual(run.errors, []);
});
