/* PDF.js is a module; the rest of the page is plain scripts that use it, loaded in order. */
import * as pdfjsLib from './vendor/pdfjs/pdf.min.mjs';

globalThis.pdfjsLib = pdfjsLib;
for (const src of [
  'link.js',
  'gpu.js',
  'tips.js',
  'topbar.js',
  'window.js',
  'figures.js',
  'prompt.js',
  'outline.js',
  'equations.js',
  'ai.js',
  'local.js',
  'library.js',
  'app.js',
]) {
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`${src} did not load`));
    document.body.append(script);
  });
}
globalThis.readerReady = true;
LabLink.ready();
