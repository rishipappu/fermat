/* The words of the app in the language that was chosen in the settings. The code holds the English ones, and app/lang has a
   file for every other language, with the English words as keys. The main process gives this window the file it needs, and
   opens the page again when the choice changes, so words may be looked up while a script loads. */
const { language: LANGUAGE, words: WORDS_NOW } = globalThis.Words || { language: 'en', words: {} };
const I18n = (() => {
  const own = (key) => (Object.hasOwn(WORDS_NOW, key) ? WORDS_NOW[key] : undefined);
  const fill = (text, values) =>
    values ? text.replace(/\{(\w+)\}/g, (all, name) => (Object.hasOwn(values, name) ? values[name] : all)) : text;
  const rules = new Intl.PluralRules(LANGUAGE);
  /* 'Save' or 'Moved {title} to {name}.' with { title, name }. The values are not escaped */
  const tr = (text, values) => fill(own(text) ?? text, values);
  /* '{n} lab' or '{n} labs', whichever suits n. A language can have more forms than two, or one */
  tr.n = (one, many, n, values) => {
    const forms = own(many),
      count = typeof n === 'number' ? n : 0;
    return fill(forms ? (forms[rules.select(count)] ?? forms.other) : count === 1 ? one : many, { n, ...values });
  };

  /* the words that are written in the page itself. A sentence can have <b> or <kbd> in it, and stays whole */
  const INLINE = 'B,I,KBD,SMALL,CODE,BR';
  const SPOKEN = ['title', 'aria-label', 'placeholder', 'alt', 'data-t'];
  const tidy = (s) => s.replace(/\s+/g, ' ').trim();
  function page(root) {
    if (LANGUAGE === 'en') return;
    for (const name of SPOKEN)
      for (const el of root.querySelectorAll(`[${name}]`)) {
        const now = own(el.getAttribute(name));
        if (now) el.setAttribute(name, now);
      }
    const walk = (el) => {
      if (['SCRIPT', 'STYLE', 'svg', 'PRE'].includes(el.nodeName)) return;
      const words = [...el.childNodes].some((c) => c.nodeType === 3 && c.data.trim());
      if (words && el.firstElementChild && [...el.children].every((c) => INLINE.includes(c.nodeName) && !c.id)) {
        const now = own(tidy(el.innerHTML));
        if (now) return void (el.innerHTML = now);
      }
      for (const c of [...el.childNodes]) {
        if (c.nodeType === 1) walk(c);
        else if (c.nodeType === 3 && c.data.trim()) {
          const text = tidy(c.data),
            now = own(text.replace(/&/g, '&amp;')) ?? own(text);
          if (now) c.data = LANGUAGE === 'zh-CN' ? now : (/^\s/.test(c.data) ? ' ' : '') + now + (/\s$/.test(c.data) ? ' ' : '');
        }
      }
    };
    walk(root);
  }
  document.documentElement.lang = LANGUAGE;

  return { tr, page };
})();
const tr = I18n.tr;
