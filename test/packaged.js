/* Starts a finished build, as someone who installed it would, and opens a textbook in it.
   node test/packaged.js <path to the program> */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { enter, makeBook, settle, tempDir } = require('./helpers');

async function main(program) {
  const data = await tempDir();
  const books = await tempDir();
  await makeBook(path.join(books, 'groups.pdf'), { title: 'Groups First', author: 'Ada Example', topic: 'Groups' });
  await settle(data);
  const app = await _electron.launch({ executablePath: program, args: [`--user-data-dir=${data}`], timeout: 60000 });
  try {
    const { version, packaged } = await app.evaluate(({ app }) => ({ version: app.getVersion(), packaged: app.isPackaged }));
    assert.equal(version, require('../package.json').version);
    assert.ok(packaged);
    const outer = await app.firstWindow();
    outer.setDefaultTimeout(30000);
    const page = await enter(outer, 'reader');
    await page.waitForSelector('text=Your textbooks will');
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    }, books);
    await page.waitForSelector('#hello[open]');
    await page.click('#hec');
    await page.waitForFunction((folder) => document.querySelector('#hep').textContent.includes(folder), books);
    await page.click('#heg');
    await page.locator('.bt', { hasText: 'Groups First' }).click();
    await page.waitForSelector('.page.ready canvas');
    const offered = await page.evaluate(() => AI.refresh().then((s) => s.services.map((one) => one.id)));
    assert.deepEqual(offered, ['gemini', 'claude']);
    console.log(`Fermat ${version} starts and opens a textbook.`);
    /* back to the library, and over to the Lab with the switch at the top */
    await page.click('#lbar');
    await outer.click('#swap [data-m=labs]');
    await outer.locator('.bk .bt', { hasText: 'Surfaces' }).click();
    await outer.waitForFunction(() => App.lab && Model.scene.kept?.full.faces.length > 100);
    console.log(`The Lab draws a 3D model, ${(await outer.evaluate(() => Gpu.on)) ? 'with' : 'without'} a graphics card.`);
    await outer.click('#back');
    await outer.click('#swap [data-m=books]');
    if (process.platform === 'win32') {
      await page.locator('.bk', { hasText: 'Groups First' }).locator('.mo').click();
      await page.locator('#opts button', { hasText: 'Move to the Recycle Bin' }).click();
      await page.click('#suo');
      await page.waitForFunction(() => !document.querySelector('.bk'));
      assert.deepEqual(
        (await fs.readdir(books, { recursive: true })).filter((f) => f.endsWith('.pdf')),
        [],
      );
      const bin = path.join(path.parse(books).root, '$Recycle.Bin');
      const users = await fs.readdir(bin);
      const thrown = await Promise.all(users.map((user) => fs.readdir(path.join(bin, user)).catch(() => [])));
      assert.ok(thrown.flat().some((f) => /^\$R.*\.pdf$/.test(f)));
      console.log('It moves a textbook to the Recycle Bin.');
    }
  } finally {
    await app.close();
    await fs.rm(books, { recursive: true, force: true });
  }
}

main(process.argv[2]).catch((error) => {
  console.error(error);
  process.exit(1);
});
