const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { fakeServer, launch, tempDir } = require('./helpers');
const { Labs } = require('../src/labs');

let data, server, run;
const replies = [];

before(async () => {
  data = await tempDir();
  server = await fakeServer(replies);
  run = await launch({ data, url: server.url, place: null });
});

after(async () => {
  await run?.app.close();
  server?.close();
  await fs.rm(data, { recursive: true, force: true, maxRetries: 5 });
});

const restart = async (place) => {
  await run.app.close();
  run = await launch({ data, url: server.url, place });
};
/* Fermat asks where to save, and gets this file */
const saveTo = (file) =>
  run.app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, file);
const model = (view, exprs) =>
  run.page.evaluate(
    async ([view, exprs]) => {
      Model.push({
        ...Model.blank(view),
        name: 'Test',
        mine: true,
        exprs: exprs.map((latex, color) => ({ id: uid(), latex, color })),
      });
      Model.fit?.();
      await new Promise((done) => setTimeout(done, 500));
      Model.scene.now();
    },
    [view, exprs],
  );

test('asks what to open, and moves between the Reader and the Lab', async () => {
  const { page } = run;
  await page.waitForSelector('text=What would you like to open?');
  await page.click('#toreader');
  await page.waitForSelector('#hello[open]');
  await page.click('#heg');
  await page.click('#tostart');
  await page.click('#tolab');
  await page.waitForSelector('.card');
  assert.equal(await page.locator('.card').count(), 3);
});

test('can remember what to open, and ask again', async () => {
  let { page } = run;
  await page.click('#back');
  await page.check('#always');
  await page.click('#tolab');
  await page.waitForSelector('.card');
  await restart(null);
  page = run.page;
  await page.waitForSelector('.card');
  await page.click('#set');
  await page.click('[data-part=looks]');
  assert.equal(await page.inputValue('#opens'), 'lab');
  await page.selectOption('#opens', 'ask');
  await page.click('#settings [value=ok]');
  await restart('lab');
});

test('makes a lab, and keeps it when Fermat closes', async () => {
  let { page } = run;
  await page.click('#new');
  await page.fill('#lt0', 'My lab');
  await page.click('#dlg .pri');
  await page.click('[data-t=proof]');
  await page.click('#tsrc');
  await page.keyboard.type('Every $n^2$ is large.');
  await page.waitForSelector('#pv .katex');
  await restart('lab');
  page = run.page;
  await page.locator('.card', { hasText: 'My lab' }).locator('.go').click();
  await page.waitForFunction(() => document.querySelector('#tsrc').value === 'Every $n^2$ is large.');
});

test('the keyboard can leave the proof editor', async () => {
  const { page } = run;
  await page.click('#tsrc');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'tsrc');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'tsrc');
});

test('exports a proof as a PDF and as LaTeX', async () => {
  const { page } = run;
  for (const [button, name, start] of [
    ['PDF', 'proof.pdf', '%PDF-'],
    ['LaTeX file', 'proof.tex', '\\documentclass'],
  ]) {
    const file = path.join(data, name);
    await saveTo(file);
    await page.click('#exb');
    await page.locator('#menu button', { hasText: button }).click();
    await page.waitForFunction((name) => document.querySelector('#toast').textContent.includes(name), name);
    assert.ok((await fs.readFile(file, 'latin1')).startsWith(start));
  }
});

test('the assistant draws a model and changes it', async () => {
  const { page } = run;
  await page.evaluate(() => Fermat.ai.setKey('gemini', 'good-google-key').then(() => AI.refresh()));
  const vars = [{ name: 'a', v: 2, min: 0, max: 5, step: 0.1 }];
  replies.push(
    { text: 'Here. ', tool: { name: 'show_model', input: { name: 'Waves', view: '2d', expressions: ['y=a\\sin(x)'], vars } } },
    { text: 'Its height is $a$.' },
    { tool: { name: 'set_variables', input: { values: [{ name: 'a', value: 4 }] } } },
    { text: '' },
  );
  const say = async (text) => {
    await page.click('#at');
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
  };
  await page.keyboard.press('Control+k');
  await say('Show me a wave');
  await page.waitForFunction(() => /Its height is/.test(document.querySelector('#log').textContent));
  assert.equal(await page.textContent('#say'), 'The assistant has answered.');
  assert.equal(await page.evaluate(() => Model.cur().vars.a.v), 2);
  await say('Taller');
  await page.waitForFunction(() => Model.cur().vars.a.v === 4);
  await page.keyboard.press('Escape');
});

test('without a graphics card, a slow model gets simpler only while it moves', async () => {
  const { page } = run;
  await model('3d', ['x^2+y^2+z^2=9']);
  assert.match(await page.evaluate(() => Settings.open('about').then(() => document.querySelector('#gpu').textContent)), /did not find/);
  await page.click('#settings [value=ok]');
  const [full, moving, corners] = await page.evaluate(() => {
    const s = Model.scene,
      full = s.shape();
    s.slow = true;
    s.view.yaw += 0.1;
    s.touch();
    s.now();
    const rough = s.shape();
    return [full.faces.length, rough.faces.length, JSON.stringify(full.win) === JSON.stringify(rough.win)];
  });
  assert.ok(moving < full / 2 && moving > 100);
  assert.ok(corners, 'the axes stay where they are');
  await page.waitForFunction((full) => Model.scene.shape().faces.length === full, full);
});

test('turning a model does not work its shape out again', async () => {
  const { page } = run;
  const same = await page.evaluate(() => {
    const s = Model.scene,
      before = s.shape();
    s.view.yaw += 0.4;
    s.now();
    return s.shape() === before;
  });
  assert.ok(same);
});

test('draws the same model with a graphics card', async (t) => {
  /* here a program stands in for the card */
  const EXPRS = ['z=\\sin(x)\\cos(y)', 'x^2+y^2+z^2=4', '(1,2,3)', '\\langle 3,-2,4\\rangle', '(3\\cos t,3\\sin t,t/2)'];
  const picture = () =>
    run.page.evaluate(() => {
      const c = document.querySelector('#cv'),
        small = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }),
        g = small.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, 60, 60);
      g.drawImage(c, 0, 0, 60, 60);
      return [...g.getImageData(0, 0, 60, 60).data];
    });
  await model('3d', EXPRS);
  const without = await picture();
  await run.app.close();
  run = await launch({ data, url: server.url, place: 'lab', gpu: true });
  await run.page.locator('.card', { hasText: 'My lab' }).locator('.go').click();
  await run.page.waitForTimeout(500);
  if (!(await run.page.evaluate(() => Gpu.ready.then(() => !!Painter.get()))))
    return t.skip('nothing here can stand in for a graphics card');
  await model('3d', EXPRS);
  const withCard = await picture();
  const apart = without.reduce((sum, v, i) => sum + Math.abs(v - withCard[i]), 0) / without.length;
  assert.ok(without.some((v) => v < 100));
  assert.ok(apart < 6, `the pictures differ by ${apart}`);
});

test('nothing went wrong on the pages', () => assert.deepEqual(run.errors, []));

test('a damaged lab is set aside, and its last good copy opens', async () => {
  const folder = path.join(data, 'other');
  const labs = new Labs(folder);
  assert.equal(labs.load(), null);
  const lab = { id: 'abc', name: 'One', items: [], chat: [] };
  assert.ok(labs.save('abc', JSON.stringify(lab)));
  assert.ok(labs.save('abc', JSON.stringify({ ...lab, name: 'Two' })));
  await fs.writeFile(path.join(folder, 'abc.json'), '{"id":');
  assert.deepEqual(
    labs.load().map((l) => l.name),
    ['One'],
  );
  assert.ok((await fs.readdir(folder)).includes('abc.json.damaged'));
  assert.equal(labs.save('../abc', JSON.stringify(lab)), false);
  assert.throws(() => labs.read('../store'));
});
