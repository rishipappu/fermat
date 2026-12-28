/* Builds the prototype from the app's own page, so the two always match: the same files, with a browser
   version of the bridge to the main process. Writes dist/prototype. Run "npm run vendor" first. */
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'dist', 'prototype');
const edit = async (name, ...changes) => {
  let text = await readFile(path.join(out, name), 'utf8');
  for (const [from, to] of changes) {
    if (text.search(from) < 0) throw new Error(`${name} no longer contains ${from}`);
    text = text.replaceAll(from, to);
  }
  await writeFile(path.join(out, name), text);
};

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
/* the character maps are only for PDFs in Chinese, Japanese and Korean, and are most of the files */
await cp(path.join(root, 'app'), out, { recursive: true, filter: (file) => !/pdfjs.(cmaps|iccs)|app.(lab|start\.\w+)$/.test(file) });
for (const name of await readdir(path.join(root, 'prototype'))) await cp(path.join(root, 'prototype', name), path.join(out, name));

/* some hosts do not serve .mjs files as scripts */
for (const [from, to] of [
  ['boot.mjs', 'boot.js'],
  ['vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.min.js'],
  ['vendor/pdfjs/pdf.worker.min.mjs', 'vendor/pdfjs/pdf.worker.min.js'],
]) {
  await cp(path.join(out, from), path.join(out, to));
  await rm(path.join(out, from));
}
await edit(
  'index.html',
  ['boot.mjs', 'boot.js'],
  /* claude.ai sets its own policy */
  [/<meta\s+http-equiv="Content-Security-Policy"[^>]*>/g, ''],
  [
    '<title>Fermat</title>',
    `<title>Fermat</title>
    <meta name="claude:search" content="Prototype of Fermat, a math textbook reader. Choose a folder of PDF textbooks, browse them as a list or a grid, read with a table of contents beside the page, highlight a passage and ask questions about it, and save the conversation as a note. Burgundy, with light and dark modes." />`,
  ],
  ['<script src="early.js">', '<script src="bridge.js"></script>\n    <script src="early.js">'],
);
await edit('boot.js', ['pdf.min.mjs', 'pdf.min.js'], ["'app.js'", "'differences.js', 'app.js'"]);
await edit('local.js', [
  'Ready. It answers without the internet, and nothing you ask leaves this computer.',
  'Ready. In the desktop app it answers without the internet, and nothing you ask leaves your computer.',
]);
await edit('library.js', ['pdf.worker.min.mjs', 'pdf.worker.min.js']);
