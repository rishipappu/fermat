const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { fakeServer, launch, more, reader, tempDir } = require('./helpers');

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

/* by its exact name, as a copy has almost the same one */
const MINE = /^My lab$/;
const openLab = async (title) => {
  await run.page.locator('.bk .bt', { hasText: title }).click();
  await run.page.waitForFunction(() => App.lab);
};
const settings = async (part) => {
  await more(run.page, 'set');
  await run.page.click(`[data-part=${part}]`);
};
const done = () => run.page.click('#settings [value=ok]');

test('asks what to open the first time, and moves between the Reader and the Lab', async () => {
  let { page } = run;
  await page.waitForSelector('#start:not([hidden])');
  await page.click('#toreader');
  const book = await reader(page);
  await book.waitForSelector('#hello[open]');
  await book.click('#heg');
  await page.click('#swap [data-m=labs]');
  await page.waitForSelector('.bk');
  assert.equal(await page.locator('.bk').count(), 3);
  const [one, two] = await page
    .locator('.bk')
    .filter({ hasNotText: 'Homework 3' })
    .evaluateAll((all) => all.map((x) => x.getBoundingClientRect().toJSON()));
  assert.ok(two.top - one.bottom >= 2.9, 'rows keep a gap');
  await restart(null);
  page = run.page;
  /* the Lab was used last */
  await page.waitForSelector('.bk');
  await settings('looks');
  await page.selectOption('#opens', 'reader');
  await done();
  await restart(null);
  await (await reader(run.page)).waitForSelector('#lib:not([hidden])');
  await settings('looks');
  await run.page.selectOption('#opens', 'last');
  await done();
  await run.page.click('#swap [data-m=labs]');
  await run.page.waitForSelector('.bk');
});

test('makes a lab, and keeps it when Fermat closes', async () => {
  let { page } = run;
  await page.click('#new');
  await page.fill('#lt0', 'My lab');
  await page.click('#dlg .pri');
  await page.click('[data-t=proof]');
  await page.click('#tsrc');
  await page.keyboard.type('Every $n^2$ is large.');
  await page.click('#pvb');
  await page.waitForSelector('#pv .katex');
  await restart('lab');
  page = run.page;
  await openLab(MINE);
  await page.waitForFunction(() => document.querySelector('#tsrc').value === 'Every $n^2$ is large.');
});

test('the keyboard can leave the proof editor', async () => {
  const { page } = run;
  /* in a small window the preview takes the place of the editor */
  await page.click('#pvb');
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
  await page.keyboard.press('ControlOrMeta+k');
  await say('Show me a wave');
  await page.waitForFunction(() => /Its height is/.test(document.querySelector('#log').textContent));
  assert.equal(await page.textContent('#say'), 'Fermat has answered.');
  assert.equal(await page.evaluate(() => Model.cur().vars.a.v), 2);
  await say('Taller');
  await page.waitForFunction(() => Model.cur().vars.a.v === 4);
  await page.keyboard.press('Escape');
});

test('never offers a full solution, and explains in the style that was chosen', async () => {
  const { page } = run;
  const ask = async () => {
    replies.push({ text: 'Try a small case.' });
    await page.evaluate(() => Chat.ask('Just give me the full solution.'));
    return JSON.stringify(server.calls.at(-1));
  };
  const short = await ask();
  assert.match(short, /never hand over a full solution/);
  assert.match(short, /at most 120 words/);
  await settings('answers');
  await page.selectOption('#s-help', 'detailed');
  await done();
  const long = await ask();
  assert.match(long, /never hand over a full solution/);
  assert.match(long, /up to 350 words/);
});

test('counts what was used, and stops at the limit that was set', async () => {
  const { page } = run;
  await settings('usage');
  const used = await page.textContent('#used .use');
  assert.match(used, /[1-9]\d* questions?, [1-9][\d,]* tokens?/);
  await page.fill('#lim-gemini', '1');
  await page.press('#lim-gemini', 'Tab');
  await page.waitForSelector('#used .bad >> text=You have reached your limit');
  await done();
  const before = server.calls.length;
  await page.evaluate(() => Chat.ask('One more?'));
  assert.equal(server.calls.length, before);
  await page.keyboard.press('ControlOrMeta+k');
  await page.waitForSelector('#log >> text=the monthly limit you set');
  await page.locator('#log [data-fix=usage]').last().click();
  await page.fill('#lim-gemini', '');
  await page.press('#lim-gemini', 'Tab');
  await page.waitForFunction(() => !document.querySelector('#used .bad'));
  await done();
  await page.keyboard.press('ControlOrMeta+k');
});

test('opens, closes and brings back tabs with the keyboard, also with other keys', async () => {
  const { page } = run;
  const tabs = () => page.locator('#tl .tab').count();
  const before = await tabs();
  await page.keyboard.press('ControlOrMeta+t');
  assert.equal(await tabs(), before + 1);
  await page.keyboard.press('ControlOrMeta+w');
  assert.equal(await tabs(), before);
  await page.keyboard.press('ControlOrMeta+1');
  await page.keyboard.press('ControlOrMeta+w');
  assert.equal(await tabs(), Math.max(1, before - 1));
  await page.keyboard.press('ControlOrMeta+Shift+t');
  assert.equal(await tabs(), before);
  await settings('keys');
  await page.click('#kb-new-tab');
  /* taken by another command, then not a shortcut, then a free one */
  await page.keyboard.press('ControlOrMeta+w');
  await page.waitForSelector('#keyn >> text=Close the tab');
  await page.keyboard.press('j');
  await page.waitForSelector('#keyn >> text=together with another key');
  await page.keyboard.press('Alt+j');
  await page.waitForSelector(`#keyn >> text=New tab is now ${process.platform === 'darwin' ? '⌥J' : 'Alt+J'}`);
  await done();
  await page.keyboard.press('ControlOrMeta+t');
  assert.equal(await tabs(), before);
  await page.keyboard.press('Alt+j');
  assert.equal(await tabs(), before + 1);
  await page.keyboard.press('ControlOrMeta+w');
  const menuKey = () =>
    run.app.evaluate(({ Menu }) => {
      const all = (menu) => menu.items.flatMap((i) => [i, ...(i.submenu ? all(i.submenu) : [])]);
      return all(Menu.getApplicationMenu()).find((i) => i.label === 'New tab').accelerator;
    });
  assert.equal(await menuKey(), 'Alt+J');
  await settings('keys');
  await page.click('#keyr');
  await done();
  assert.equal(await menuKey(), 'CmdOrCtrl+T');
});

test('draws new graphs the way the settings say, in degrees too', async () => {
  const { page } = run;
  await settings('works');
  await page.selectOption('#s-tool', '2d');
  await page.selectOption('#s-deg', 'true');
  await page.uncheck('[data-pref=grid]');
  await done();
  await page.keyboard.press('ControlOrMeta+t');
  const now = await page.evaluate(() => {
    const m = Model.cur();
    Model.add('y=\\sin(x)');
    Model.fit();
    const { r } = Rows.of(m).at(-1);
    return { axes: m.axes, range: m.range.x, high: Formula.value(r.expr, { x: 90 }) };
  });
  assert.equal(now.axes.deg, true);
  assert.equal(now.axes.grid, false);
  assert.ok(Math.abs(now.high - 1) < 1e-9);
  assert.ok(now.range[1] >= 360);
  await settings('works');
  await page.selectOption('#s-tool', '');
  await page.selectOption('#s-deg', 'false');
  await page.check('[data-pref=grid]');
  await done();
});

test('text can be larger, and motion can be off', async () => {
  const { page } = run;
  await settings('looks');
  await page.selectOption('#s-text', '1.25');
  await page.check('[data-pref=calm]');
  await page.waitForFunction(() => document.documentElement.classList.contains('calm'));
  const zoom = () => run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor());
  assert.ok(Math.abs((await zoom()) - 1.25) < 0.01);
  await page.selectOption('#s-text', '1');
  await page.uncheck('[data-pref=calm]');
  await done();
});

test('makes a backup, clears the chats, and brings them back', async () => {
  const { page } = run;
  const file = path.join(data, 'all.fermat');
  await saveTo(file);
  await settings('backup');
  await page.click('#bkup');
  await page.waitForSelector('#bkn >> text=Saved as all.fermat');
  const raw = await fs.readFile(file, 'latin1');
  assert.ok(raw.includes('store/prefs.json') && raw.includes('My lab.flab'));
  assert.ok(!raw.includes('good-google-key') && !raw.includes('answers.json'));
  await page.click('[data-part=privacy]');
  await page.click('#sentb');
  await page.waitForSelector('#sent pre');
  await page.click('#wipe');
  await page.click('#wipey');
  await page.waitForSelector('#wiped >> text=Cleared the chats in 0 notes and 1 lab');
  assert.equal(await page.evaluate(() => App.lab.chat.length), 0);
  await page.click('[data-part=answers]');
  await page.selectOption('#s-help', 'short');
  await page.click('[data-part=backup]');
  await run.choose(file);
  await page.click('#bkin');
  await page.waitForSelector('#toast >> text=Your backup is restored');
  await page.waitForSelector('.bk');
  assert.equal(await page.evaluate(() => Prefs.get('help')), 'detailed');
  /* the lab without its chat stays, and the one from the backup is beside it */
  assert.deepEqual((await page.locator('.bk .bt', { hasText: 'My lab' }).allTextContents()).sort(), ['My lab', 'My lab (2)']);
  await fs.access(path.join(data, 'library-before-restore', 'prefs.json'));
  await run.choose(path.join(data, 'proof.pdf'));
  await settings('backup');
  await page.click('#bkin');
  await page.waitForSelector('#bkn.bad >> text=could not be restored');
  await done();
  await openLab('My lab (2)');
});

test('a .flab opened in the file manager opens in the window that is there already', async () => {
  const { page } = run;
  const [lab] = (await fs.readdir(path.join(data, 'Fermat Labs'))).filter((n) => n.startsWith('My lab (2)'));
  await page.evaluate(() => App.home('labs'));
  await page.waitForFunction(() => !App.lab);
  /* what Windows runs: the program and the file. It hands the file over and ends */
  const { spawn } = require('node:child_process');
  const [exe, root] = await run.app.evaluate(({ app }) => [process.execPath, app.getAppPath()]);
  const child = spawn(exe, ['--no-sandbox', root, path.join(data, 'Fermat Labs', lab)], {
    env: { ...process.env, FERMAT_DATA: data },
    stdio: 'ignore',
  });
  await new Promise((done) => child.on('exit', done));
  await page.waitForFunction(() => App.lab?.title === 'My lab (2)');
});

test('keeps books and labs in different folders', async () => {
  const { page } = run;
  await settings('folders');
  const labs = path.join(data, 'Fermat Labs');
  assert.equal(await page.textContent('#kept span'), labs);
  await run.choose(labs);
  await page.click('#bplc');
  await page.waitForSelector('#bkeptn >> text=Your labs are kept in that folder');
  const other = path.join(data, 'Shelf');
  await fs.mkdir(other);
  await run.choose(other);
  await page.click('#bplc');
  await page.waitForFunction((to) => document.querySelector('#bkept span').textContent === to, other);
  await run.choose(other);
  await page.click('#plc');
  await page.waitForSelector('#keptn >> text=Your textbooks are kept in that folder');
  await done();
});

test('without a graphics card, a slow model gets simpler only while it moves', async () => {
  const { page } = run;
  await page.keyboard.press('ControlOrMeta+2');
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
  /* what a picture depends on, for when they differ */
  const how = () =>
    run.page.evaluate(() => {
      const { c, win, view } = Model.scene;
      return JSON.stringify({ window: [innerWidth, innerHeight], canvas: [c.width, c.height], win, turned: [view.yaw, view.pitch] });
    });
  const size = () => run.page.evaluate(() => [innerWidth, innerHeight]);
  await model('3d', EXPRS);
  const without = await picture(),
    before = await how(),
    [width, height] = await size();
  await run.app.close();
  run = await launch({ data, url: server.url, place: 'lab', gpu: true });
  await openLab(MINE);
  await run.page.waitForTimeout(500);
  if (!(await run.page.evaluate(() => Gpu.ready.then(() => !!Painter.get()))))
    return t.skip('nothing here can stand in for a graphics card');
  /* a system can give the second window another size, or change it a moment later */
  for (let i = 0; i < 20 && String(await size()) !== String([width, height]); i++) {
    await run.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height]);
    await run.page.waitForTimeout(250);
  }
  await model('3d', EXPRS);
  const withCard = await picture();
  const apart = without.reduce((sum, v, i) => sum + Math.abs(v - withCard[i]), 0) / without.length;
  assert.ok(without.some((v) => v < 100));
  assert.ok(apart < 6, `the pictures differ by ${apart}: ${before} and ${await how()}`);
});

test('adds a matrix of any size to a 2D or 3D graph, and calculates with it', async () => {
  const { page } = run;
  const rows = (exprs) =>
    page.evaluate((exprs) => {
      const m = { view: '2d', vars: {}, exprs: exprs.map((latex) => ({ latex })) };
      return Rows.of(m).map((k) => k.bad || (k.type === 'matrix' ? k.M.at({}) : Number(Rows.value(k, m))));
    }, exprs);
  const [A, B] = ['A=\\begin{bmatrix}2&1\\\\1&3\\end{bmatrix}', 'B=\\begin{bmatrix}1&2&3\\\\4&5&6\\end{bmatrix}'];
  const got = await rows([A, B, 'AB', 'B^T', '\\det A', '2A-A', 'BA']);
  assert.deepEqual(got.slice(2, 6), [
    [
      [6, 9, 12],
      [13, 17, 21],
    ],
    [
      [1, 4],
      [2, 5],
      [3, 6],
    ],
    5,
    [
      [2, 1],
      [1, 3],
    ],
  ]);
  assert.match(got[6], /3|column/);
  for (const view of ['2d', '3d']) {
    await model(view, []);
    await page.click('[data-t=plus]');
    await page.locator('#menu button', { hasText: 'Matrix' }).click();
    await page.click('[data-at="2,3"]');
    const last = () => page.evaluate(() => Matrix.only(Model.cur().exprs.at(-1).latex));
    assert.deepEqual([(await last()).r, (await last()).c], [2, 3]);
    await page.click('[aria-label="Add a row"]');
    assert.deepEqual([(await last()).r, (await last()).c], [3, 3]);
  }
});

test('the proof buttons are together, and the whiteboard opens one menu at a time', async () => {
  const { page } = run;
  await page.click('#add');
  await page.click('.tiles [data-t=proof]');
  for (const id of ['pah', 'pac']) assert.ok(await page.locator(`#pbs #${id}`).isVisible());
  const tops = await page.evaluate(() => ['#pah', '#pac'].map((id) => document.querySelector(id).offsetTop));
  assert.equal(tops[0], tops[1]);
  await page.click('#add');
  await page.click('.tiles [data-t=plan]');
  const open = () =>
    page.evaluate(() => [!document.querySelector('#bsug').hidden, document.querySelector('#menu').matches(':popover-open')]);
  await page.click('[data-a=ideas]');
  assert.deepEqual(await open(), [true, false]);
  await page.click('[data-a=more]');
  assert.deepEqual(await open(), [false, true]);
  await page.click('[data-a=ideas]');
  assert.deepEqual(await open(), [true, false]);
});

test('the labs page names the kind of tab only when there is one', async () => {
  const { page } = run;
  const row = async () => {
    await page.click('#back');
    return page.locator('.bk', { has: page.locator('.bt', { hasText: 'Tabs here' }) }).innerText();
  };
  await page.click('#back');
  await page.click('#new');
  await page.fill('#lt0', 'Tabs here');
  await page.click('#dlg .pri');
  await page.click('.tiles [data-t="2d"]');
  await page.click('[data-graph]');
  const one = await row();
  assert.match(one, /2D/);
  assert.doesNotMatch(one, /\d tab/);
  await openLab('Tabs here');
  await page.click('#add');
  await page.click('.tiles [data-t=proof]');
  const two = await row();
  assert.match(two, /2 tabs/);
  assert.doesNotMatch(two, /2D|proof/i);
});

test('one font button changes the Reader and the Lab, and the top bar has the same tooltips', async () => {
  const { page } = run;
  await page.click('#swap [data-m=books]');
  const book = await reader(page);
  const fonts = async () => [
    await page.evaluate(() => getComputedStyle(document.body).fontFamily.split(',')[0]),
    await book.evaluate(() => getComputedStyle(document.body).fontFamily.split(',')[0]),
  ];
  const before = await fonts();
  assert.equal(before[0], before[1]);
  await more(page, 'aa');
  /* the Reader is a page of its own, and hears of it a moment later */
  await book.waitForFunction((old) => getComputedStyle(document.body).fontFamily.split(',')[0] !== old, before[1], { timeout: 3000 });
  const after = await fonts();
  assert.equal(after[0], after[1]);
  assert.notEqual(after[0], before[0]);
  assert.ok([before[0], after[0]].some((f) => /Manrope/.test(f)));
  await more(page, 'aa');
  const x = page.locator('.quit:visible');
  /* the computer's own pointer can be over the window too, and take the hover away before the tooltip shows. So try again */
  const tip = page.locator('#tip:popover-open', { hasText: 'Close Fermat' });
  for (let n = 0; n < 5 && !(await tip.isVisible()); n++) {
    await page.mouse.move(500, 400);
    await x.hover();
    await tip.waitFor({ timeout: 3000 }).catch(() => {});
  }
  assert.ok(await tip.isVisible());
  assert.equal(await x.getAttribute('title'), null);
});

test('nothing changes its height or place when the font does', async () => {
  const { page } = run;
  const measure = (font) =>
    page.evaluate(async (font) => {
      document.documentElement.dataset.font = font;
      await document.fonts.ready;
      await new Promise((next) => setTimeout(next, 300));
      return [...document.querySelectorAll('#settings *, #bar *, #home *')]
        .filter((e) => !e.closest('svg, option') && e.checkVisibility({ visibilityProperty: true }) && e.offsetHeight)
        .map((e) => {
          const { top, height, width } = e.getBoundingClientRect();
          return { name: `${e.localName}#${e.id}.${e.className}`, top, height, button: e.localName === 'button' ? width : 0 };
        });
    }, font);
  for (const part of ['looks', 'privacy', 'about']) {
    await page.evaluate((part) => Settings.open(part), part);
    const [sans, serif] = [await measure('sans'), await measure('serif')];
    assert.ok(sans.length > 25, `${part}: ${sans.length}`);
    assert.equal(sans.length, serif.length);
    const moved = sans.filter(
      (a, i) =>
        Math.abs(a.height - serif[i].height) > 1.1 || Math.abs(a.top - serif[i].top) > 1.1 || Math.abs(a.button - serif[i].button) > 10,
    );
    assert.deepEqual(moved, []);
  }
  await page.evaluate(() => (document.documentElement.dataset.font = 'sans'));
  await page.click('#settings .x0');
});

test('the window buttons work, and are only there without a title bar', async () => {
  const { page } = run;
  /* a test machine may have nothing that can maximize a window, so the window only notes what it was asked */
  await run.app.evaluate(({ BrowserWindow }) => {
    const [win] = BrowserWindow.getAllWindows();
    let full = false;
    globalThis.asked = [];
    win.isMaximized = () => full;
    win.minimize = () => globalThis.asked.push('minimize');
    win.maximize = () => (globalThis.asked.push('maximize'), (full = true), win.emit('maximize'));
    win.unmaximize = () => (globalThis.asked.push('restore'), (full = false), win.emit('unmaximize'));
  });
  await page.locator('.wb.min:visible').click();
  await page.locator('.wb.max:visible').click();
  await page.waitForSelector('.wb.max[aria-label="Restore"]:visible');
  await page.locator('.wb.max:visible').click();
  await page.waitForSelector('.wb.max[aria-label="Maximize"]:visible');
  assert.deepEqual(await run.app.evaluate(() => globalThis.asked), ['minimize', 'maximize', 'restore']);
});

test('the menu at the top right works with the keyboard', async () => {
  const { page } = run;
  const at = () => page.evaluate(() => document.activeElement.id || document.activeElement.className);
  await page.locator('#bar .more').press('Enter');
  assert.equal(await at(), 'aa');
  await page.keyboard.press('ArrowUp');
  assert.equal(await at(), 'set');
  await page.keyboard.press('Escape');
  assert.equal(await at(), 'more');
  assert.equal(await page.getAttribute('#bar .more', 'aria-expanded'), 'false');
});

test('changes how Fermat is displayed, and stays where it was', async () => {
  const shown = () =>
    run.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((w) => ({ bar: w.getBounds().height > w.getContentBounds().height, full: w.isFullScreen() })),
    );
  assert.equal(await run.page.evaluate(() => Prefs.get('display')), 'borderless');
  assert.deepEqual(await shown(), [{ bar: false, full: false }]);
  for (const kind of ['windowed', 'borderless']) {
    await settings('looks');
    const next = run.app.waitForEvent('window');
    await run.page.selectOption('#s-display', kind);
    run.page = await next;
    await run.page.waitForSelector('#settings[open]');
    assert.equal(await run.page.inputValue('#s-display'), kind);
    assert.equal(await run.page.locator('#bar .wb.quit').isVisible(), kind !== 'windowed');
    assert.equal((await shown()).length, 1);
    await done();
  }
});

test('Escape closes what is open first, then Fermat', async () => {
  const { page } = run;
  if (await page.locator('#back').isVisible()) await page.click('#back');
  await page.locator('#swap [data-m=labs]').click();
  await page.waitForSelector('.bk');
  let closed = false;
  run.app.on('close', () => (closed = true));
  await page.click('#new');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg', { state: 'hidden' });
  await page.waitForTimeout(1000);
  assert.equal(closed, false);
  const end = run.app.waitForEvent('close');
  await page.keyboard.press('Escape').catch(() => {});
  await end;
  await restart(null);
  /* and so does the X */
  const over = run.app.waitForEvent('close');
  await run.page
    .locator('.quit:visible')
    .first()
    .click()
    .catch(() => {});
  await over;
  await restart(null);
});

test('goes back to an earlier version of a lab, and forward again', async () => {
  await restart('lab');
  const { page } = run;
  await settings('you');
  await page.fill('#s-name', 'A. Student');
  await done();
  await page.click('#new');
  await page.fill('#lt0', 'With versions');
  await page.click('#dlg [value=ok]');
  await page.click('[data-t=proof]');
  await page.fill('#tsrc', 'The first idea.');
  await page.click('#save');
  await page.click('#hist');
  await page.waitForSelector('#dlg >> text=There are no earlier versions yet');
  await page.keyboard.press('Escape');
  await page.fill('#tsrc', 'A better idea.');
  await page.click('#hist');
  assert.equal(await page.locator('#vers li').count(), 2);
  await page.waitForSelector('#vers >> text=Changed: Proof');
  assert.deepEqual(await page.locator('#vers .who').allTextContents(), ['By A. Student', 'By A. Student']);
  if (process.env.FERMAT_SHOTS) await page.screenshot({ path: path.join(process.env.FERMAT_SHOTS, 'versions.png') });
  await page.click('#vers button');
  await page.waitForSelector('#toast >> text=Restored the earlier version.');
  assert.equal(await page.inputValue('#tsrc'), 'The first idea.');
  await page.click('#tu');
  await page.waitForFunction(() => document.getElementById('tsrc').value === 'A better idea.');
  const id = await page.evaluate(() => App.lab.id);
  assert.equal(await page.evaluate((id) => Fermat.labs.load().labs.find((l) => l.id === id).items[0].proof, id), 'A better idea.');
  const name = await page.evaluate(() => Fermat.labs.load().root);
  const { meta } = require('../src/flab').read(path.join(name, 'With versions.flab'));
  assert.equal(meta.createdBy.name, 'A. Student');
});

test('nothing went wrong on the pages', () => assert.deepEqual(run.errors, []));
