/* Prompt field: plain text with equations that format as you type (MathLive).
   Its value is a string in which each equation is LaTeX between dollar signs. */
const Prompt = (() => {
  let box,
    onInput = () => {},
    onSubmit = () => {};
  function init() {
    MathfieldElement.fontsDirectory = null;
    MathfieldElement.soundsDirectory = null;
    MathfieldElement.plonkSound = null;
    MathfieldElement.keypressSound = null;
  }
  const Z = '\u200b';
  function caret(node, off) {
    const r = document.createRange();
    r.setStart(node, off);
    r.collapse(true);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }
  /* leave an equation and put the cursor in the text beside it */
  function leave(chip, before, text = '') {
    box.focus();
    if (before) {
      let p = chip.previousSibling;
      if (!p || p.nodeType !== 3) {
        p = document.createTextNode(Z);
        chip.before(p);
      }
      caret(p, p.length);
    } else {
      let n = chip.nextSibling;
      if (!n || n.nodeType !== 3) {
        n = document.createTextNode(Z);
        chip.after(n);
      }
      if (text && !/^\u200b?\s/.test(n.data)) {
        n.insertData(n.data[0] === Z ? 1 : 0, text);
      }
      caret(n, Math.min(n.length, (n.data[0] === Z ? 1 : 0) + text.length));
    }
  }
  /* Focus an equation at once. MathLive's own focus() waits 60 ms, then takes focus even from someone who has already typed past the equation. */
  function into(m) {
    const k = m.shadowRoot?.querySelector('.ML__keyboard-sink');
    box.blur();
    k ? k.focus() : m.focus();
  }
  function drop(chip) {
    const n = document.createTextNode(Z);
    chip.replaceWith(n);
    box.focus();
    caret(n, 1);
    onInput();
  }
  function chip(latex = '') {
    const w = document.createElement('span'),
      m = new MathfieldElement();
    w.className = 'eq';
    w.contentEditable = 'false';
    m.setAttribute('aria-label', 'Equation');
    w.append(m);
    m.value = latex;
    m.smartFence = true;
    m.smartSuperscript = true;
    m.mathVirtualKeyboardPolicy = 'manual';
    m.addEventListener(
      'mount',
      () => {
        try {
          m.menuItems = [];
          m.inlineShortcuts = {
            ...m.inlineShortcuts,
            sum: '\\sum',
            prod: '\\prod',
            int: '\\int',
            choose: '\\binom{#@}{#?}',
            binom: '\\binom{#?}{#?}',
          };
        } catch {}
      },
      { once: true },
    );
    m.addEventListener('input', (e) => {
      e.stopPropagation();
      onInput();
    });
    m.addEventListener('move-out', (e) => {
      e.preventDefault();
      leave(w, e.detail.direction === 'backward' || e.detail.direction === 'upward');
    });
    m.addEventListener(
      'keydown',
      (e) => {
        if (e.isComposing || m.mode === 'latex') return;
        if (e.key === '$' || e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          m.value.trim() ? leave(w) : drop(w);
        } else if (e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          if (m.position >= m.lastOffset) m.value.trim() ? leave(w, false, ' ') : drop(w);
          else m.executeCommand('moveAfterParent');
        } else if ((e.key === 'Backspace' || e.key === 'Escape') && !m.value.trim()) {
          e.preventDefault();
          e.stopPropagation();
          drop(w);
        }
      },
      { capture: true },
    );
    return w;
  }
  /* put an equation at the cursor; back = characters before the cursor that it replaces */
  function insert(latex = '', { back = 0, keys = '', enter = true } = {}) {
    if (!box.contains(document.activeElement)) box.focus();
    const s = getSelection();
    if (!s.rangeCount || !box.contains(s.anchorNode) || s.anchorNode.parentElement?.closest('.eq')) {
      box.focus();
      const r = document.createRange();
      r.selectNodeContents(box);
      r.collapse(false);
      s.removeAllRanges();
      s.addRange(r);
    }
    const r = s.getRangeAt(0);
    r.deleteContents();
    if (back && r.startContainer.nodeType === 3) (r.setStart(r.startContainer, Math.max(0, r.startOffset - back)), r.deleteContents());
    const w = chip(latex);
    r.insertNode(w);
    if (!w.nextSibling) w.after(document.createTextNode(Z));
    if (enter) {
      const m = w.firstChild;
      into(m);
      m.executeCommand('moveToMathfieldEnd');
      if (keys === '\\') m.executeCommand(['typedText', keys, { focus: true, simulateKeystroke: true }]);
      else if (keys) m.insert((latex ? '' : '#?') + keys + '{#?}', { focus: true, selectionMode: 'placeholder' });
    } else leave(w);
    onInput();
    return w;
  }
  const PART = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^\s$](?:[^$\n]*[^\s$])?)\$(?!\d)/g;
  function build(str) {
    const f = document.createDocumentFragment();
    let k = 0;
    const text = (s) =>
      s.split('\n').forEach((l, i) => {
        if (i) f.append(document.createElement('br'));
        if (l) f.append(l);
      });
    for (const m of str.matchAll(PART)) {
      text(str.slice(k, m.index));
      f.append(chip((m[1] || m[2] || m[3] || m[4]).trim()));
      k = m.index + m[0].length;
    }
    text(str.slice(k));
    if (f.lastChild?.className === 'eq') f.append(Z);
    return f;
  }
  function get() {
    let s = '';
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) s += c.data;
        else if (c.className === 'eq') {
          const v = c.firstChild.value.trim();
          if (v) s += (/[\w)]$/.test(s) ? ' ' : '') + '$' + v.replace(/\$/g, '') + '$';
        } else if (c.nodeName === 'BR') s += '\n';
        else {
          if (/^(DIV|P)$/.test(c.nodeName) && s && !s.endsWith('\n')) s += '\n';
          walk(c);
        }
      }
    };
    walk(box);
    return s.replaceAll(Z, '').replace(/\u00a0/g, ' ');
  }
  const clean = () => {
    box.classList.toggle('empty', !get().trim() && !box.querySelector('.eq'));
  };
  function set(v) {
    if (get() === v) {
      clean();
      return;
    }
    box.replaceChildren(build(v));
    clean();
  }
  function start(el, o) {
    box = el;
    onInput = () => {
      clean();
      o.input();
    };
    onSubmit = o.submit;
    box.addEventListener('input', () => onInput());
    box.addEventListener('beforeinput', (e) => {
      if (e.target !== box || e.inputType !== 'insertText' || !e.data || e.isComposing) return;
      const s = getSelection(),
        n = s.anchorNode,
        before = n?.nodeType === 3 ? n.data.slice(0, s.anchorOffset) : '';
      if (e.data === '$') {
        e.preventDefault();
        insert();
      } else if (e.data === '\\') {
        e.preventDefault();
        insert('', { keys: '\\' });
      } else if (e.data === '^' || e.data === '_') {
        const m = before.match(/(?:[A-Za-z]|\d+(?:\.\d+)?|\([^()\s]*\))$/);
        e.preventDefault();
        insert(m ? m[0] : '', { back: m ? m[0].length : 0, keys: e.data });
      }
    });
    box.addEventListener('keydown', (e) => {
      if (e.target !== box || e.isComposing) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) document.execCommand('insertLineBreak');
        else onSubmit();
        return;
      }
      const s = getSelection();
      if (!s.isCollapsed || !['ArrowLeft', 'ArrowRight', 'Backspace'].includes(e.key)) return;
      const n = s.anchorNode,
        o = s.anchorOffset,
        left = e.key !== 'ArrowRight';
      let near = null;
      if (n === box) near = box.childNodes[left ? o - 1 : o];
      else if (n.nodeType === 3 && !(left ? n.data.slice(0, o) : n.data.slice(o)).replaceAll(Z, ''))
        near = left ? n.previousSibling : n.nextSibling;
      if (near?.className !== 'eq') return;
      e.preventDefault();
      const m = near.firstChild;
      into(m);
      m.executeCommand(left ? 'moveToMathfieldEnd' : 'moveToMathfieldStart');
    });
    box.addEventListener('paste', (e) => {
      if (e.target.closest?.('math-field')) return;
      e.preventDefault();
      const t = e.clipboardData.getData('text/plain').replace(/\r/g, '');
      const has = t.match(PART),
        raw =
          !has && /\\[A-Za-z]+/.test(t) && t.length < 600 && !/\b[a-z]{3,}\s+[a-z]{3,}\s+[a-z]{3,}\b/i.test(t.replace(/\\[A-Za-z]+/g, ''));
      if (raw) {
        insert(t.trim().replace(/\n/g, ' '), { enter: false });
        return;
      }
      const s = getSelection(),
        r = s.getRangeAt(0);
      r.deleteContents();
      const f = build(t),
        last = f.lastChild;
      if (last) {
        r.insertNode(f);
        const q = document.createRange();
        q.setStartAfter(last);
        q.collapse(true);
        s.removeAllRanges();
        s.addRange(q);
      }
      onInput();
    });
    clean();
  }
  return { init, start, get, set, insert, focus: () => box.focus() };
})();
