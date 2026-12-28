/* Starts a finished build, as someone who installed it would, and opens a textbook in it.
   node test/packaged.js <path to the program> */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { makeBook, tempDir } = require('./helpers');

async function main(program) {
  const data = await tempDir();
  const books = await tempDir();
  await makeBook(path.join(books, 'groups.pdf'), { title: 'Groups First', author: 'Ada Example', topic: 'Groups' });
  const app = await _electron.launch({ executablePath: program, args: [`--user-data-dir=${data}`], timeout: 60000 });
  try {
    const { version, packaged } = await app.evaluate(({ app }) => ({ version: app.getVersion(), packaged: app.isPackaged }));
    assert.equal(version, require('../package.json').version);
    assert.ok(packaged);
    const page = await app.firstWindow();
    page.setDefaultTimeout(30000);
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
    console.log(`Fermat ${version} starts and opens a textbook.`);
  } finally {
    await app.close();
    await fs.rm(books, { recursive: true, force: true });
  }
}

main(process.argv[2]).catch((error) => {
  console.error(error);
  process.exit(1);
});
