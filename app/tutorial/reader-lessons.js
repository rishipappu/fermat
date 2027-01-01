/* The lessons for the Reader, which runs in a frame of its own. */
{
  const { LESSONS, $, seen, pause, until } = Tutorial;
  const win = () => $('rd').contentWindow;
  const doc = () => $('rd').contentDocument;
  const r = (id) => doc().getElementById(id);
  const find = (s, from = doc()) => from.querySelector(s);
  const KEY = /Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl';
  const page = (n) => find(`.page[data-p="${n}"]`);
  /* the page of the sample book with Euler's formula, which is numbered 261 */
  const EULER = 277;
  const chapter = () => [...doc().querySelectorAll('#toc .go')].find((b) => b.textContent.startsWith('Planar Graphs'));
  const row = () => find('.bk');
  const lines = (n, from, to) => {
    const all = [...(page(n)?.querySelectorAll('.tl span') || [])];
    const a = all.findIndex((s) => s.textContent.includes(from)),
      b = all.findIndex((s) => s.textContent.includes(to));
    return a < 0 || b < 0 ? [] : all.slice(a, b);
  };
  const theorem = () => lines(EULER, 'Formula for Planar Graphs', 'formula true? One way');

  /* the left of the two drawings above the formula */
  const drawing = () =>
    [...(page(EULER)?.querySelectorAll('.fig') || [])]
      .filter((f) => parseFloat(f.style.top) < 30)
      .sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left))[0];

  async function reading() {
    document.querySelectorAll('dialog[open]:not(.learn)').forEach((d) => d.close());
    if (!App.reading) App.read();
    await until(() => win()?.readerReady && doc().querySelector('.bk .bt'), 15000);
  }
  async function library() {
    await reading();
    doc()
      .querySelectorAll('dialog[open]:not(.learn)')
      .forEach((d) => d.close());
    if (!r('np').hidden) r('nbk').click();
    if (!r('app').hidden) r('lbar').click();
    await until(() => seen(row()) && find('.bk .bt[href]'));
  }
  async function book(n) {
    await reading();
    doc()
      .querySelectorAll('dialog[open]:not(.learn)')
      .forEach((d) => d.close());
    if (r('app').hidden) {
      await library();
      find('.bk .bt').click();
    }
    await until(() => page(EULER) && r('bn').textContent && find('#view .tl span') && find('#toc .go'));
    for (const c of ['toc', 'book', 'ask']) {
      const b = find(`#cols [data-c=${c}]`);
      if (b && b.getAttribute('aria-pressed') === 'false') b.click();
    }
    r('seek').querySelector('[data-s=x]')?.click();
    if (n) await turnTo(n);
  }
  async function turnTo(n) {
    /* the book may still be settling into the window, which moves it back */
    const there = () => {
      const at = page(n).getBoundingClientRect(),
        v = r('view').getBoundingClientRect();
      return v.height > 0 && at.top < v.bottom - 40 && at.bottom > v.top + 40;
    };
    for (let tries = 0; tries < 12; tries++) {
      page(n).scrollIntoView();
      await until(() => page(n).querySelector('.tl span'));
      await pause(200);
      if (there()) break;
    }
  }
  /* scroll the book so that these are in the middle of it */
  async function middle(which) {
    await until(() => [].concat(which()).filter(Boolean).length);
    const [el] = [].concat(which());
    if (!el) return;
    const v = r('view'),
      at = el.getBoundingClientRect(),
      f = v.getBoundingClientRect();
    v.scrollTop += at.top - f.top - f.height * 0.3;
    await pause(200);
  }
  async function highlight() {
    const all = theorem();
    if (!all.length) return;
    const range = doc().createRange();
    range.setStart(all[0].firstChild, 0);
    range.setEnd(all.at(-1).firstChild, all.at(-1).textContent.length);
    win().getSelection().removeAllRanges();
    win().getSelection().addRange(range);
    await until(() => find('#acts'), 3000);
  }
  const press = (name) => async () => {
    [...doc().querySelectorAll('#acts button')].find((b) => b.textContent === tr(name))?.click();
  };
  const answered = () => find('.ans') && !find('#mb .spin') && find('#acts');
  async function conversation() {
    if (r('save').hidden || r('save').getAttribute('aria-disabled') === 'true') {
      await turnTo(EULER);
      await middle(theorem);
      if (!find('#acts')) await highlight();
      await press(tr('Explain this'))();
      await until(answered);
    }
  }
  const type = async (el, text) => {
    el.focus();
    el.value = '';
    for (const c of text) {
      el.value += c;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await pause(45);
    }
  };

  LESSONS.push(
    {
      title: tr('Add your textbooks'),
      place: 'reader',
      ready: library,
      steps: [
        {
          at: () => $('swap'),
          title: tr('Fermat has two parts'),
          text: [
            tr('The <b>Reader</b> is for reading a textbook and asking about it. The <b>Lab</b> is for working on problems.'),
            tr('Switch between them here.'),
          ],
        },
        {
          at: () => $('addbook'),
          title: tr('Bring in your own books'),
          text: [tr('Fermat reads PDFs that you already have. Add one book, or a whole folder.')],
          turn: tr('choose Add a folder or textbook.'),
          wait: () => r('adding').open,
          help: () => $('addbook').click(),
        },
        {
          at: () => r('adz'),
          title: tr('Drop a folder or a PDF here'),
          text: [
            tr('You can also click the box to choose a folder, or choose single books with the button below it.'),
            tr(
              'Fermat <b>moves</b> what you add into its own books folder on your computer. Each folder you see in Fermat is a real folder there.',
            ),
          ],
          before: async () => {
            if (!r('adding').open) $('addbook').click();
            await until(() => seen(r('adz')));
          },
          after: () => r('adding').close(),
        },
        {
          at: row,
          title: tr('Your books, with their details'),
          text: [
            tr('Fermat finds the cover, title and author in each PDF.'),
            tr('The three dots at the end of the row let you correct the details, move the book or remove it.'),
          ],
          side: 'below',
        },
        {
          at: () => find('.bk .tt'),
          title: tr('Open the sample book'),
          text: [
            tr(
              'It is a real textbook, <b>Discrete Mathematics</b> by Oscar Levin. Everyone may share it under the licence CC BY-SA 4.0. The rest of the tutorial uses it.',
            ),
          ],
          turn: tr('choose Discrete Mathematics.'),
          side: 'below',
          wait: () => !r('app').hidden,
          help: () => find('.bk .bt').click(),
        },
      ],
    },
    {
      title: tr('Find your way around'),
      place: 'reader',
      ready: () => book(1),
      steps: [
        {
          at: () => r('toc'),
          title: tr('Jump to a section'),
          text: [tr('These are the book’s contents. If a book has none, Fermat makes a list from its headings.')],
          turn: tr('choose Planar Graphs.'),
          before: async () => {
            await book();
            await until(chapter);
            chapter().scrollIntoView({ block: 'center' });
          },
          wait: () => r('pno').value === '260',
          help: () => chapter().click(),
          rest: 900,
        },
        {
          at: () => [r('find'), r('toc')],
          title: tr('Search the whole book'),
          text: [tr('Type a section name or any phrase, then choose a result to go there.')],
          turn: tr('search for “handshake”.'),
          wait: () => /handsh/i.test(r('q').value),
          help: () => type(r('q'), 'handshake'),
          rest: 1600,
          after: () => {
            r('q').value = '';
            r('q').dispatchEvent(new Event('input', { bubbles: true }));
          },
        },
        {
          at: () => r('nav'),
          title: tr('Turn pages and zoom'),
          text: [
            tr('The arrows go to the previous or next section. Type a page number to go straight to it, and use − and + to zoom.'),
            `${tr('<kbd>{KEY}</kbd> with <kbd>=</kbd>, <kbd>−</kbd> or <kbd>0</kbd> also changes the zoom.', { KEY })}`,
          ],
          side: 'below',
        },
        {
          at: () => r('cols'),
          title: tr('Make room for the page'),
          text: [
            tr('Show or hide the contents, the book and the Ask column. You can also drag the edges between them to change their width.'),
          ],
          side: 'below',
          free: true,
          after: () => book(),
        },
      ],
    },
    {
      title: tr('Ask about a passage'),
      place: 'reader',
      ready: async (step) => {
        await book(EULER);
        if (step > 1) await conversation();
      },
      steps: [
        {
          at: theorem,
          title: tr('Highlight what you want explained'),
          text: [tr('Drag across the text, as you would in any document. Equations can be part of it.')],
          turn: tr('highlight Euler’s formula.'),
          before: async () => {
            await turnTo(EULER);
            await middle(theorem);
          },
          wait: () => !!find('#acts') && !!find('.quote') && !doc().querySelector('#view.busy'),
          help: highlight,
          rest: 700,
        },
        {
          at: () => r('margin'),
          title: tr('Ask with one click'),
          text: [tr('Your passage appears here, with its equations written out. Two common questions are ready to use.')],
          turn: tr('choose Explain this.'),
          before: async () => {
            if (find('#acts')) return;
            await middle(theorem);
            await highlight();
          },
          side: 'left',
          wait: () => !!find('.ans'),
          help: press(tr('Explain this')),
          rest: 200,
        },
        {
          at: () => r('margin'),
          title: tr('Read the answer'),
          before: async () => find('.ans') || conversation(),
          text: [
            tr('Page numbers in an answer are links to that page. Choose <b>Simpler</b> if it is still too hard.'),
            tr('Fermat is AI and can make mistakes, so check anything you rely on. This answer was written for the tutorial.'),
          ],
          side: 'left',
          free: true,
        },
        {
          at: () => r('ask'),
          title: tr('Ask in your own words'),
          text: [
            tr('Ask a follow-up, or ask about the whole book when nothing is highlighted.'),
            tr('To write an equation, type <kbd>$</kbd> or choose √x. LaTeX turns into math as you type.'),
          ],
          side: 'left',
          free: true,
        },
        {
          at: () => drawing(),
          title: tr('Ask about a figure'),
          text: [tr('Fermat finds the figures and tables on a page. Click one, so you don’t have to describe it.')],
          turn: tr('click the square with two crossing lines.'),
          before: async () => {
            r('near').hidden = true;
            await turnTo(EULER);
            await middle(() => drawing());
          },
          wait: () => !!find('#mb .shot'),
          help: () => drawing().click(),
          rest: 1000,
        },
        {
          at: () => r('area'),
          title: tr('Or draw a box around anything'),
          text: [tr('Choose this, then drag a box over the page. It can run across two pages, and it also works from the keyboard.')],
          side: 'below',
        },
      ],
    },
    {
      title: tr('Keep useful answers'),
      place: 'reader',
      ready: async (step) => {
        await book(EULER);
        if (step > 1 && find('#mb .item, #ren:not([hidden])')) return;
        await conversation();
        if (step < 2) return;
        r('save').click();
        find('#sv .pri').click();
        await until(() => r('save').hidden);
      },
      steps: [
        {
          at: () => r('save'),
          title: tr('Save a conversation'),
          text: [tr('A conversation is not kept until you save it. The bookmark turns it into a note.')],
          turn: tr('choose the bookmark.'),
          side: 'left',
          before: conversation,
          wait: () => !r('sv').hidden,
          help: () => r('save').click(),
        },
        {
          at: () => r('sv'),
          title: tr('Give it a name'),
          text: [tr('Type a name, or leave it blank and Fermat names it for you.')],
          turn: tr('choose Save.'),
          side: 'left',
          before: () => r('sv').hidden && r('save').click(),
          wait: () => r('sv').hidden && r('save').hidden,
          help: () => find('#sv .pri').click(),
          rest: 1300,
        },
        {
          at: () => r('margin'),
          title: tr('Notes stay with the book'),
          text: [
            tr('The passage is marked on the page, and its note is always one click away. Back to Notes lists every note in this book.'),
          ],
          turn: tr('choose Back to Notes.'),
          side: 'left',
          before: () => until(() => !r('all').hidden, 1500),
          wait: () => r('all').hidden,
          help: () => r('all').click(),
        },
        {
          at: () => find('#mb .item'),
          title: tr('Open it again'),
          before: () => r('all').hidden || r('all').click(),
          text: [
            tr('Choosing a note takes you to its page and continues the conversation where you stopped.'),
            tr('If you moved on without saving something, <b>Go back</b> returns to it.'),
          ],
          side: 'left',
        },
        {
          at: () => r('lbar'),
          title: tr('Back to your books'),
          text: [tr('The library shows how many notes each book has, and lets you search them.')],
          turn: tr('choose Library.'),
          side: 'below',
          wait: () => r('app').hidden,
          help: () => r('lbar').click(),
          after: () => until(() => seen(row())),
        },
        {
          at: row,
          title: tr('Notes from the library'),
          before: library,
          text: [tr('Choose <b>1 note</b> in the row to see the notes without opening the book. Saved notes work without the internet.')],
          side: 'below',
        },
      ],
    },
    {
      title: tr('Make Fermat yours'),
      place: 'reader',
      ready: library,
      steps: [
        {
          /* first the button, then the menu that it opens */
          at: () => ($('more').matches(':popover-open') ? $('more') : document.querySelector('#bar .more')),
          title: tr('Open Settings'),
          text: [
            tr(
              'This button has the font, dark mode and your connection. Colors, your folders and where answers come from are in Settings.',
            ),
          ],
          turn: tr('open this menu and choose Settings.'),
          side: 'below',
          wait: () => $('settings').open,
          help: () => $('set').click(),
        },
        {
          at: () => $('settings'),
          title: tr('Choose how it looks'),
          text: [tr('Pick a theme, light or dark, and a highlight color. Some highlight colors are made for color blindness.')],
          free: true,
          side: 'right',
          before: async () => {
            if (!$('settings').open) $('set').click();
            await until(() => seen($('look')));
          },
        },
        {
          at: () => $('settings'),
          title: tr('Turn on answers for your books'),
          text: [
            tr(
              'To ask about your own books, paste a key from one of these services. <b>Gemini</b> has a free daily limit. <b>Claude</b> is billed to your Anthropic account.',
            ),
            tr('Reading, and the notes you saved, work without a key.'),
          ],
          side: 'right',
          before: async () => {
            if (!$('settings').open) $('set').click();
            await until(() => $('settings').open);
            await pause(120);
            document.querySelector('#settings [data-part=answers]').click();
            await until(() => seen($('service')));
          },
          after: () => $('settings').close(),
        },
        {
          at: () => document.querySelector('#bar .more'),
          title: tr('Come back whenever you like'),
          text: [tr('Every lesson stays in this menu, under <b>Learn Fermat</b>. You can take them in any order.')],
          side: 'below',
        },
      ],
    },
  );
  /* the Lab lessons use the Reader too */
  Tutorial.reader = { book, middle, turnTo, theorem, highlight, r, find };
}
