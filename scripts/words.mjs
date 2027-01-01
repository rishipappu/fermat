/* Lists every text of the app that can be translated, and what each language in app/lang still misses.
   `node scripts/words.mjs` prints the counts, and `node scripts/words.mjs de` prints the missing words of one language. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import * as acorn from 'acorn';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const scripts = (folder) =>
  fs
    .readdirSync(path.join(ROOT, folder))
    .filter((name) => name.endsWith('.js'))
    .map((name) => `${folder}/${name}`);
const tidy = (text) => text.replace(/\s+/g, ' ').trim();
const wordy = (text) => /[A-Za-z]{2,}/.test(text.replace(/<[^>]*>|&\w+;/g, ''));

/* the words in a piece of HTML that is written in the page, taken apart the way I18n.page does it */
const INLINE = /^(b|i|kbd|small|code|br)$/;
function inPage(html, add) {
  for (const [, , text] of html.matchAll(/\s(title|aria-label|placeholder|alt|data-t)="([^"]*)"/g))
    if (wordy(text)) add(text.replaceAll('&#10;', '\n').replaceAll('&amp;', '&'));
  const top = { name: '', html: '', kids: [] };
  let open = [top];
  const close = (el) => {
    const words = el.kids.some((k) => typeof k === 'string' && k.trim());
    if (words && el.kids.some((k) => k.name) && el.kids.every((k) => typeof k === 'string' || (INLINE.test(k.name) && !k.id)))
      return void (wordy(el.html) && add(tidy(el.html)));
    for (const k of el.kids)
      if (typeof k !== 'string') close(k);
      else if (wordy(k)) add(tidy(k));
  };
  for (const [part, end, name, rest] of html
    .replace(/<!--[\s\S]*?-->|<!doctype[^>]*>|<(script|style|svg|pre)\b[\s\S]*?<\/\1\s*>/gi, '')
    .matchAll(/<(\/?)([\w-]+)((?:\s[^>]*)?)>|[^<]+/g)) {
    if (!name) {
      open.at(-1).kids.push(part);
      for (const el of open) el.html += part;
    } else if (end) {
      const at = open.findLastIndex((el) => el.name === name);
      if (at < 1) continue;
      for (const el of open.slice(0, at)) el.html += `</${name}>`;
      open = open.slice(0, at);
    } else {
      const el = { name, id: /\sid=/.test(rest), html: '', kids: [] };
      open.at(-1).kids.push(el);
      for (const up of open) up.html += `<${name}${rest.trim() ? ` ${tidy(rest)}` : ''}>`;
      if (!/^(br|hr|img|input|meta|link)$/.test(name) && !rest.endsWith('/')) open.push(el);
    }
  }
  close(top);
}

/* lists that the code holds in English, because English is also what is saved or told to the model */
const LISTS = [
  ['src/keys.js', 'KEYS'],
  ['src/main.js', 'TYPE_NAMES'],
  ['src/claude.js', 'models'],
  ['src/gemini.js', 'models'],
  ['app/app.js', 'PRE'],
  ['app/lab/board.js', 'SHAPES'],
  ['app/lab/homework.js', 'IDEAS'],
];
/* what a selection is called, and the short name of a quick question */
const MORE = ['Selected area', 'Whole book', 'Simpler', 'Figure', 'Table'];

/* names, and the names of icons */
const SAME = ['Fermat', 'Fermat Lab', 'LaTeX', 'Aa', 'plus', 'undo', 'redo', 'edit', 'shut'];

/* { words: Set, counted: Map of 'many' to 'one' } */
export function everyWord() {
  const words = new Set(),
    counted = new Map(),
    add = (text) => words.add(text);
  const walk = (node, found) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, found));
    if (node.type) found(node);
    for (const key in node) if (key !== 'loc') walk(node[key], found);
  };
  /* 'a', and both of x ? 'a' : 'b' */
  const texts = (node) =>
    node?.type === 'Literal' && typeof node.value === 'string'
      ? [node.value]
      : node?.type === 'ConditionalExpression'
        ? [...texts(node.consequent), ...texts(node.alternate)]
        : [];
  for (const file of ['app', 'app/lab', 'app/tutorial', 'src'].flatMap(scripts))
    walk(acorn.parse(read(file), { ecmaVersion: 'latest' }), (node) => {
      if (node.type !== 'CallExpression') return;
      const { callee: f, arguments: a } = node;
      if (f.name === 'tr') texts(a[0]).forEach(add);
      if (f.object?.name === 'tr' && f.property.name === 'n') counted.set(a[1].value, a[0].value);
    });
  for (const page of ['app/index.html', 'app/lab/index.html']) inPage(read(page), add);
  inPage(/`([^`]*)`/.exec(read('app/settings-window.js'))[1], add);
  for (const [file, name] of LISTS)
    walk(acorn.parse(read(file), { ecmaVersion: 'latest' }), (node) => {
      if ((node.type === 'VariableDeclarator' && node.id.name === name) || (node.type === 'Property' && node.key.name === name))
        walk(node.init || node.value, (n) => {
          if (n.type === 'Literal' && typeof n.value === 'string' && /^[“A-Z].*[a-z]/.test(n.value) && !/^CmdOrCtrl|^Ctrl/.test(n.value))
            add(n.value);
        });
    });
  MORE.forEach(add);
  for (const place of Object.values(createRequire(import.meta.url)('../app/policy.js').PLACES)) add(place.name);
  for (const name of SAME) words.delete(name);
  for (const many of counted.keys()) words.delete(many);
  return { words, counted };
}

const LANG = 'app/lang';
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { words, counted } = everyWord();
  const all = [...words, ...counted.keys()];
  console.log(`${all.length} texts`);
  for (const name of fs.readdirSync(path.join(ROOT, LANG)).sort()) {
    const has = JSON.parse(read(`${LANG}/${name}`)),
      missing = all.filter((w) => !Object.hasOwn(has, w)),
      extra = Object.keys(has).filter((w) => !words.has(w) && !counted.has(w));
    console.log(`${name}: ${missing.length} missing, ${extra.length} no longer used`);
    if (process.argv[2] === name.replace('.json', '')) console.log(JSON.stringify({ missing, extra }, null, 1));
  }
}
