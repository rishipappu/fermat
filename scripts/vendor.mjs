/* Copies the libraries and fonts the page uses from node_modules into app/vendor, so the app works offline. */
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const from = (...p) => path.join(root, 'node_modules', ...p);
const to = (...p) => path.join(root, 'app', 'vendor', ...p);

await rm(to(), { recursive: true, force: true });
await mkdir(to('fonts'), { recursive: true });

for (const name of ['pdf.min.mjs', 'pdf.worker.min.mjs']) await cp(from('pdfjs-dist', 'build', name), to('pdfjs', name));
for (const name of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) await cp(from('pdfjs-dist', name), to('pdfjs', name), { recursive: true });
await cp(from('pdfjs-dist', 'LICENSE'), to('pdfjs', 'LICENSE'));

for (const name of ['katex.min.js', 'katex.min.css']) await cp(from('katex', 'dist', name), to('katex', name));
await cp(from('katex', 'dist', 'fonts'), to('katex', 'fonts'), { recursive: true, filter: (file) => !/\.(ttf|woff)$/.test(file) });
await cp(from('mathlive', 'mathlive.min.js'), to('mathlive.min.js'));

let css = '';
for (const [folder, family] of [
  ['instrument-sans', 'Instrument Sans'],
  ['stix-two-text', 'STIX Two Text'],
]) {
  for (const file of ['wght.css', 'wght-italic.css']) css += await readFile(from('@fontsource-variable', folder, file), 'utf8');
  css = css.replaceAll(`${family} Variable`, family);
  await cp(from('@fontsource-variable', folder, 'files'), to('fonts', 'files'), { recursive: true });
  await cp(from('@fontsource-variable', folder, 'LICENSE'), to('fonts', `LICENSE-${folder}`));
}
await writeFile(to('fonts.css'), css.replaceAll('./files/', './fonts/files/'));
