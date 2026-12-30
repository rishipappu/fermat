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
/* the click may still be going on when it has closed the page, which is no failure */
const leave = (page, button) => Promise.all([page.waitForEvent('close'), page.click(button).catch(() => {})]);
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
  await leave(learn, '.learn [data-l=close]');
  await start(() => more(run.page, 'tutb'));
  await learn.waitForSelector('text=You finished every lesson');
  assert.equal(JSON.parse(await fs.readFile(path.join(data, 'tutorial.json'), 'utf8')).done.length, 11);
});

test('opens by itself the first time, and only then', async () => {
  const fresh = await tempDir();
  let once;
  try {
    for (const first of [true, false]) {
      once = await launch({ data: fresh, url: server.url, place: null, tutorial: true });
      const views = () => once.app.windows().length;
      let main = once.page;
      if (first) {
        /* either of the two can be the first to report, so they are told apart by what is in them */
        const teaches = (w) => w.evaluate(() => !!document.querySelector('dialog.learn[open] h2')?.checkVisibility()).catch(() => false);
        const end = Date.now() + 30000;
        let lesson;
        while (!lesson && Date.now() < end) {
          for (const w of once.app.windows()) if (await teaches(w)) lesson = w;
          await new Promise((next) => setTimeout(next, 50));
        }
        assert.ok(lesson, 'the tutorial opens');
        assert.equal(await lesson.textContent('.learn h2'), 'Welcome to Fermat');
        main = once.app.windows().find((w) => w !== lesson);
        await leave(lesson, 'text=Skip for now');
      }
      /* what is under it asks what to open */
      await main.waitForSelector('#start:not([hidden])');
      await main.waitForTimeout(500);
      assert.equal(views(), 1);
      await once.app.close();
      once = null;
    }
  } finally {
    /* after a failure too, or the files stay in use and the run never ends */
    await once?.app.close().catch(() => {});
    await fs.rm(fresh, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
  }
});
