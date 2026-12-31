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
  ['manrope', 'Manrope'],
  ['newsreader', 'Newsreader'],
]) {
  /* Manrope has no italics, so the browser slants its letters */
  for (const file of folder === 'manrope' ? ['wght.css'] : ['wght.css', 'wght-italic.css'])
    css += await readFile(from('@fontsource-variable', folder, file), 'utf8');
  css = css.replaceAll(`${family} Variable`, family);
  /* only the files that the styles above name */
  await cp(from('@fontsource-variable', folder, 'files'), to('fonts', 'files'), {
    recursive: true,
    filter: (file) => !file.endsWith('.woff2') || file.includes('-wght-'),
  });
  await cp(from('@fontsource-variable', folder, 'LICENSE'), to('fonts', `LICENSE-${folder}`));
}
/* The buttons, menus and panels can be shown in either font, and must not change size with it. Newsreader's letters are smaller
   and sit higher, so there it is a second family with the capitals, the average width and the line of Manrope. Books,
   homework and proofs keep Newsreader as it is. The numbers are for the size after size-adjust. */
css += (css.match(/@font-face\s*{[^}]*'Newsreader'[^}]*}/g) || [])
  .map((face) =>
    face
      .replace("'Newsreader'", "'Newsreader UI'")
      .replace('}', '  size-adjust: 106%;\n  ascent-override: 100.57%;\n  descent-override: 28.3%;\n  line-gap-override: 0%;\n}\n'),
  )
  .join('\n');
/* only the Lab uses these: the fonts of its LaTeX editor, and one with math symbols */
let code = '';
for (const [folder, sheets] of [
  ['fira-code', ['400.css', '600.css']],
  ['jetbrains-mono', ['400.css', '600.css']],
  ['source-code-pro', ['400.css', '600.css']],
  ['ibm-plex-mono', ['400.css', '600.css']],
  ['noto-sans-math', ['400.css']],
]) {
  for (const sheet of sheets) {
    const all = await readFile(from('@fontsource', folder, sheet), 'utf8');
    /* math uses Latin and Greek letters, not Cyrillic or Vietnamese ones */
    for (const face of all.match(/\/\*[^*]*\*\/\s*@font-face\s*{[^}]*}|@font-face\s*{[^}]*}/g)) {
      const file = /files\/([\w-]+\.woff2)/.exec(face)[1];
      if (/-(cyrillic|vietnamese)/.test(file)) continue;
      code += face.replace(/,\s*url\([^)]*\.woff\)\s*format\([^)]*\)/, '') + '\n';
      await cp(from('@fontsource', folder, 'files', file), to('fonts', 'files', file));
    }
  }
  await cp(from('@fontsource', folder, 'LICENSE'), to('fonts', `LICENSE-${folder}`));
}
await writeFile(to('fonts-code.css'), code.replaceAll('./files/', './fonts/files/'));
await writeFile(to('fonts.css'), css.replaceAll('./files/', './fonts/files/'));
