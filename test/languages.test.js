/* global Prefs */
/* The words in app/lang, and choosing a language: in the first questions, in the settings, and in the tutorial. */
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { LANGUAGES } = require('../src/i18n');
const { enter, fakeServer, launch, makeBook, more, tempDir } = require('./helpers');

const words = (id) => require(`../app/lang/${id}.json`);
const others = Object.keys(LANGUAGES).filter((id) => id !== 'en');

test('every language has every text, with the same values, tags and formulas in it', async () => {
  const { everyWord } = await import('../scripts/words.mjs');
  const { words: once, counted } = everyWord();
  const all = [...once, ...counted.keys()].sort();
  assert.ok(all.length > 1000);
  /* what must not change: {values}, tags, and the number of lines */
  const marks = (text) => [...(text.match(/\{\w+\}|<\/?\w+>|\n/g) || [])].sort();
  for (const id of others) {
    const has = words(id);
    assert.deepEqual(Object.keys(has).sort(), all, id);
    const forms = new Intl.PluralRules(id).resolvedOptions().pluralCategories;
    for (const [key, value] of Object.entries(has)) {
      assert.equal(typeof value, counted.has(key) ? 'object' : 'string', `${id}: ${key}`);
      if (counted.has(key)) assert.ok(value.other && Object.keys(value).every((f) => forms.includes(f)), `${id}: ${key}`);
      for (const text of typeof value === 'string' ? [value] : Object.values(value)) {
        assert.ok(text.trim(), `${id}: ${key}`);
        assert.deepEqual(marks(text), marks(key), `${id}: ${key}`);
      }
    }
  }
});

let data, server, run;
before(async () => {
  data = await tempDir();
  await fs.mkdir(path.join(data, 'Fermat', 'Algebra'), { recursive: true });
  await makeBook(path.join(data, 'Fermat', 'Algebra', 'rings.pdf'), { title: 'Rings', author: 'Emmy Noether', topic: 'Rings', pages: 3 });
  server = await fakeServer([{ text: 'Eine Antwort.' }]);
});
after(async () => {
  await run?.app.close();
  server?.close();
  await fs.rm(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
});
const speaks = (page, id) => page.waitForFunction((l) => document.documentElement.lang === l, id);

test('the first question is the language, and what was filled in stays', async () => {
  run = await launch({ data, url: server.url, place: null, tutorial: true, questions: true });
  const { page } = run;
  await page.waitForSelector('#hi1:not([hidden])');
  assert.equal(await page.inputValue('#hi-lang'), 'en');
  assert.deepEqual(await page.locator('#hi-lang option').allTextContents(), Object.values(LANGUAGES));
  await page.fill('#hi-name', 'Ada');
  await page.selectOption('#hi-role', 'researcher');
  await page.selectOption('#hi-lang', 'de');
  await speaks(page, 'de');
  await page.waitForSelector('#hi1:not([hidden])');
  assert.equal(await page.textContent('#hih'), words('de')['Welcome to Fermat']);
  assert.equal(await page.inputValue('#hi-name'), 'Ada');
  assert.equal(await page.inputValue('#hi-role'), 'researcher');
  await page.click('#hi-next');
  await page.waitForSelector('#hi3:not([hidden])');
  const [tour] = await Promise.all([run.app.waitForEvent('window'), page.click('#hi-tour')]);
  /* the tutorial speaks it too, and finds its steps */
  await tour.waitForSelector('#tut .card h2');
  assert.equal(await tour.textContent('#tut .card h2'), words('de')['Fermat has two parts']);
  assert.equal(await tour.isDisabled('#s-lang'), true);
  await tour.click('#tut .x');
  await Promise.all([tour.waitForEvent('close'), tour.click('.learn [data-l=close]').catch(() => {})]);
  assert.equal(await page.textContent('#wh'), words('de')['What would you like to open, {name}?'].replace('{name}', 'Ada'));
  assert.deepEqual(run.errors, []);
});

test('answers come in the language of the app', async () => {
  const { page } = run;
  await enter(page, 'lab');
  await more(page, 'set');
  await page.click('[data-part=answers]');
  await page.selectOption('#service', 'claude');
  await page.fill('#key', 'sk-ant-good-key');
  await page.click('#keysave');
  await page
    .waitForFunction((t) => document.querySelector('#keynote').textContent === t, words('de')['Your key works and is saved.'])
    .catch(() => {});
  await page.click('#settings .x0');
  await page.locator('.bk .bt', { hasText: 'Homework' }).click();
  await page.click('#ask');
  await page.locator('#log .tips button').first().click();
  await page.waitForSelector('#log .an >> text=Eine Antwort.');
  const sent = JSON.stringify(server.calls.at(-1));
  assert.match(sent, /write everything the reader will see in German/);
  assert.ok(sent.includes(words('de')['What is this problem asking?']));
});

test('the settings change it at once, and stay open', async () => {
  const { page } = run;
  await page.click('#back');
  await more(page, 'set');
  await page.click('[data-part=looks]');
  await page.selectOption('#s-lang', 'fr');
  await speaks(page, 'fr');
  await page.waitForSelector('#settings[open]');
  assert.equal(await page.inputValue('#s-lang'), 'fr');
  assert.equal(await page.textContent('#settings [data-part=looks]'), words('fr').Appearance);
  assert.equal(await page.isVisible('#home'), true);
  const menu = await run.app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map((i) => i.label));
  assert.ok(
    menu.some((name) => name.includes('Fichier')),
    menu.join(),
  );
  /* the Reader's frame is in the same language, and the choice is there the next time */
  await run.app.close();
  run = await launch({ data, url: server.url, place: null });
  await speaks(run.page, 'fr');
  const reader = await (await run.page.waitForSelector('#rd', { state: 'attached' })).contentFrame();
  await speaks(reader, 'fr');
  await run.page.evaluate(() => Prefs.set('language', 'en'));
  await speaks(run.page, 'en');
  await run.page.waitForSelector('#swap >> text=Reader');
  assert.deepEqual(run.errors, []);
});
