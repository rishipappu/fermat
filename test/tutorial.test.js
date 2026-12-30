const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { fakeServer, launch, more, tempDir } = require('./helpers');

let data, server, run, learn;
const problems = [];
const shots = process.env.FERMAT_SHOTS;

before(async () => {
  data = await tempDir();
  server = await fakeServer([]);
  run = await launch({ data, url: server.url, place: 'lab' });
});
after(async () => {
  await run?.app.close();
  server?.close();
  await fs.rm(data, { recursive: true, force: true, maxRetries: 5 });
});

const start = async (press) => {
  const [window] = await Promise.all([run.app.waitForEvent('window'), press()]);
  learn = window;
  learn.on('pageerror', (error) => problems.push(error.stack));
  learn.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await learn.waitForSelector('dialog.learn[open]');
};
/* what the tutorial shows: a step, or the list of lessons */
const shown = () =>
  learn.evaluate(() => {
    if (document.querySelector('dialog.learn[open]')) return 'list';
    const card = document.querySelector('#tut:popover-open .card');
    return card ? `${card.querySelector('.count span').textContent}: ${card.querySelector('h2').textContent}` : '';
  });

test('every step of the tutorial works, over the page in the same window', async () => {
  await start(() => more(run.page, 'tutb'));
  assert.equal(await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
  const steps = await learn.evaluate(() =>
    Tutorial.LESSONS.flatMap((l) => l.steps.map((s, i) => `${l.title}, ${i + 1} of ${l.steps.length}: ${s.title}`)),
  );
  assert.ok(steps.length > 55);
  await learn.click('.learn .pri');
  const plain = (s) => s.replace(/<[^>]+>/g, '');
  for (const [n, step] of steps.entries()) {
    const end = Date.now() + 25000;
    let now;
    while ((now = await shown()) !== plain(step)) {
      if (Date.now() > end) {
        if (shots) await learn.screenshot({ path: path.join(shots, 'stuck.png') });
        assert.fail(`waited for "${step}" and saw "${now}"\n${problems.join('\n')}`);
      }
      await learn.waitForTimeout(80);
    }
    await learn.waitForTimeout(shots ? 500 : 60);
    if (shots) await learn.screenshot({ path: path.join(shots, `${String(n + 1).padStart(2, '0')}.png`) });
    /* the light is on something, and the card is inside the window and beside it */
    const box = await learn.evaluate(async () => {
      /* the card slides to its place, and can pass the edge of a small window on the way */
      await Promise.allSettled(
        document
          .querySelector('#tut .card')
          .getAnimations()
          .map((a) => a.finished),
      );
      const [ring, card] = ['.ring', '.card'].map((s) => document.querySelector(`#tut ${s}`).getBoundingClientRect());
      return { lit: ring.width > 0, inside: card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight };
    });
    assert.deepEqual(box, { lit: true, inside: true }, step);
    await learn.click('#tut [data-t=help], #tut [data-t=next]');
  }
  await learn.waitForSelector('dialog.learn[open] >> text=You finished every lesson');
  assert.deepEqual(problems, []);
});

test('the tutorial leaves the books, labs, notes and token use alone', async () => {
  assert.equal(server.calls.length, 0);
  await assert.rejects(fs.access(path.join(data, 'Fermat', 'Sample book')));
  assert.deepEqual(
    (await fs.readdir(path.join(data, 'Fermat Labs'), { recursive: true }))
      .filter((n) => n.endsWith('.flab'))
      .map((n) => path.basename(n))
      .sort(),
    ['Curves and a vector field.flab', 'Homework 3.flab', 'Surfaces.flab'],
  );
  assert.equal(await learn.evaluate(() => typeof Fermat.labs.load().labs), 'object');
  assert.deepEqual(run.errors, []);
});

test('remembers the finished lessons', async () => {
  await Promise.all([learn.waitForEvent('close'), learn.click('.learn [data-l=close]')]);
  await start(() => more(run.page, 'tutb'));
  await learn.waitForSelector('text=You finished every lesson');
  assert.equal(JSON.parse(await fs.readFile(path.join(data, 'tutorial.json'), 'utf8')).done.length, 11);
});

test('opens by itself the first time, and only then', async () => {
  const fresh = await tempDir();
  try {
    for (const first of [true, false]) {
      const once = await launch({ data: fresh, url: server.url, place: null, tutorial: true });
      const views = () => once.app.windows().length;
      if (first) {
        const end = Date.now() + 15000;
        while (views() < 2 && Date.now() < end) await once.page.waitForTimeout(50);
        const lesson = once.app.windows().find((w) => w !== once.page);
        await lesson.waitForSelector('text=Welcome to Fermat');
        await Promise.all([lesson.waitForEvent('close'), lesson.click('text=Skip for now')]);
      }
      /* what is under it asks what to open */
      await once.page.waitForSelector('#start:not([hidden])');
      await once.page.waitForTimeout(500);
      assert.equal(views(), 1);
      await once.app.close();
    }
  } finally {
    await fs.rm(fresh, { recursive: true, force: true, maxRetries: 5 });
  }
});
