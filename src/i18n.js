/* The words of the app in the chosen language, for the main process and, through the preload scripts, for the pages. */
const fs = require('node:fs');
const path = require('node:path');

/* every language Fermat can speak, by its own name */
const LANGUAGES = {
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  'pt-BR': 'Português (Brasil)',
  'zh-CN': '简体中文',
};

let now = { language: 'en', words: {} };

/* choice: what the settings hold, which can be anything. True when the language is another one than before */
function speak(choice) {
  const language = typeof choice === 'string' && Object.hasOwn(LANGUAGES, choice) ? choice : 'en';
  if (language === now.language) return false;
  let words = {};
  try {
    if (language !== 'en') words = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'lang', `${language}.json`), 'utf8'));
  } catch (error) {
    console.error(`Could not read the words for ${language}: ${error.message}`);
  }
  now = { language, words };
  return true;
}

/* the same as tr in app/i18n.js, without the forms for counts */
const tr = (text, values = {}) =>
  (Object.hasOwn(now.words, text) ? now.words[text] : text).replace(/\{(\w+)\}/g, (all, name) =>
    Object.hasOwn(values, name) ? values[name] : all,
  );

module.exports = { LANGUAGES, speak, tr, spoken: () => ({ ...now, languages: LANGUAGES }) };
