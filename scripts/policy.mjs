/* Makes site/privacy.html from app/policy.js, so the website and the app say the same. A test compares them. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Policy from '../app/policy.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = path.join(root, 'site', 'privacy.html');

export function page() {
  const p = (list) => list.map((text) => `          <p>${text}</p>`).join('\n');
  const parts = Policy.PARTS.map(([title, text]) => `          <h2>${title}</h2>\n${p(text)}`).join('\n');
  const own = Object.entries(Policy.PLACES).filter(([, place]) => place.text);
  const places = [
    ...own.map(([id, place]) => `          <h3 id="${id.replace('_', '-')}">${place.name}</h3>\n${p(place.text)}`),
    `          <h3 id="elsewhere">Everywhere else</h3>\n${p(Policy.ELSEWHERE)}`,
  ].join('\n');
  return `<!doctype html>
<!-- Made by scripts/policy.mjs from app/policy.js. Change it there, then run npm run policy. -->
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Fermat privacy policy</title>
    <meta name="description" content="What Fermat collects, only if you agree, and the rules for the place where you live." />
    <link rel="canonical" href="https://rishipappu.github.io/fermat/privacy.html" />
    <meta name="theme-color" content="#641329" />
    <link rel="icon" href="icon.svg" type="image/svg+xml" />
    <script src="theme.js"></script>
    <link rel="stylesheet" href="style.css" />
    <link rel="stylesheet" href="docs/docs.css" />
  </head>
  <body>
    <a class="skip" href="#main">Skip to the page</a>
    <header>
      <div class="wrap">
        <nav aria-label="Main">
          <a class="brand" href="index.html"><img src="icon.svg" alt="" width="36" height="36" />Fermat</a>
          <div>
            <a href="index.html#features">Reader</a><a href="index.html#lab">Lab</a>
            <a href="docs/index.html">Docs</a>
            <a href="index.html#download">Download</a>
          </div>
        </nav>
      </div>
    </header>
    <div class="cols" style="display: block">
      <main id="main">
          <h1>Privacy policy</h1>
          <p class="lead">Last changed on ${Policy.DATE}. Fermat shows the same text in Settings, under Privacy.</p>
${parts}
          <h2 id="places">The rules where you live</h2>
${places}
      </main>
    </div>
  </body>
</html>
`;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) fs.writeFileSync(FILE, page());
