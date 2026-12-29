/* The lessons for the Lab, and for what connects it to the Reader. */
{
  const { LESSONS, $, q, seen, pause, until } = Tutorial;
  const keys = (id) =>
    Keys.show(Keys.now(id))
      .split('+')
      .map((k) => `<kbd>${k}</kbd>`)
      .join(' ');
  const squash = (s) => String(s || '').replace(/[\s{}]|\\left|\\right/g, '');
  /* true once something has stayed the same for a moment, so that a step does not end in the middle of a word or a drag */
  function settled(read, ms = 900) {
    let was,
      since = 0;
    return () => {
      const v = read();
      if (v !== was) [was, since] = [v, Date.now()];
      return !!v && Date.now() - since > ms;
    };
  }
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const shut = () => {
    document.querySelectorAll('dialog[open]:not(.learn)').forEach((d) => d.close());
    document.querySelectorAll('[popover]:popover-open:not(#tut)').forEach((p) => p.hidePopover());
  };

  /* ---- bringing the Lab into the state a step needs. Each of these leaves alone what is there already ---- */
  const fromReader = () => App.reading && (lab ? App.back() : App.home('labs'));
  async function menu() {
    shut();
    fromReader();
    if (lab) $('back').click();
    await until(() => !lab && !$('home').hidden);
  }
  const card = () => q('#hbl .bk[data-id=homework] .bt');
  async function open() {
    shut();
    fromReader();
    if (lab?.id !== 'homework') {
      await menu();
      card().click();
    }
    await until(() => Doc.list.length && App.item());
    for (const b of $('cols').children) if (b.getAttribute('aria-pressed') === 'false') b.click();
  }
  const work = () => open().then(() => Chat.close());
  function blank() {
    const i = App.item();
    if (i.start) q('#m-new [data-back]').click();
    else if (i.tool !== 'new') $('add').click();
  }
  function start(tool) {
    const i = App.item();
    if (i.start && i.tool === tool) return;
    blank();
    q(`#m-new [data-t="${tool}"]`).click();
  }
  const tab = (tool) => lab.items.findLast((i) => i.tool === tool && !i.start);
  const is = (tool) => App.item()?.tool === tool && !App.item().start;
  /* in the window that chooses a problem and a part of it */
  function pick(n, part) {
    const f = $('an0');
    f.value = n;
    fire(f, 'change');
    if (part) q(`#alist [data-q="${part}"]`)?.click();
  }
  function assign(n, part = '') {
    if (App.item().p?.n === n) return;
    $('asg').click();
    pick(n, part);
    q('#alist [data-ok]')?.click();
  }

  /* graphs */
  const graph = () => tab('2d')?.models?.[0];
  const typed = (re) => graph()?.exprs?.some((x) => re.test(squash(x.latex)));
  const CURVE = /^y=\\frac6x\(?4\+x\)?$/,
    LINE = /^y=c$/;
  function drawn(rows) {
    if (!is('2d')) App.bring('2d');
    if (!graph().exprs.length) Model.start();
    const was = graph().exprs.length;
    if (rows > 0 && !typed(CURVE)) Model.add('y=\\frac{6x}{4+x}');
    if (rows > 1 && !typed(LINE)) Model.add('y=c');
    if (rows > 1 && c() === undefined) q('#tool [data-add="c"]')?.click();
    if (graph().exprs.length !== was) (Model.refresh(), Model.fit());
  }
  /* the part of the graph that problem 3 is about. The curve crosses the line at x = 20 */
  function zoomed() {
    drawn(2);
    const m = graph();
    Object.assign(m.axes, { equal: false, auto: false, own: true });
    m.range = { x: [-1.5, 26], y: [-0.6, 8] };
    Model.refresh();
  }
  async function write(...steps) {
    if (App.item().models[0].exprs.at(-1)?.latex.trim()) Model.next();
    await until(() => q('#tool .x:not(.ghost):last-of-type math-field') || q('#tool math-field'), 2000);
    const f = [...document.querySelectorAll('#tool math-field')].at(-1);
    for (const latex of steps) {
      f.value = latex;
      fire(f, 'input');
      await pause(110);
    }
  }
  const c = () => graph()?.vars?.c?.v;

  /* the whiteboard */
  const els = () => tab('plan')?.board?.els || [];
  const checks = () =>
    els()
      .flatMap((e) => e.l || [])
      .filter((x) => x.k === 'ck' && x.s.trim().length > 4);
  function board() {
    App.bring('plan');
    assign('2');
  }

  /* the proof */
  const text = () => TexDoc.fromMd(HOMEWORK.problems[1].proof);
  function proof() {
    App.bring('proof');
    assign('2');
    if (!App.item().proof.includes('This is the claim for')) Proof.set(text(), '');
  }
  const preview = (yes) => ($('pvb').getAttribute('aria-checked') === 'true') !== yes && $('pvb').click();

  const problem3 = () => [...document.querySelectorAll('#pin [data-b]')].find((d) => d.textContent.trim().startsWith('(b) How many faces'));

  /* between the Lab and the Reader */
  const rd = (id) => $('rd').contentDocument.getElementById(id);
  const problem2 = () => [...document.querySelectorAll('#pin [data-b]')].find((d) => d.textContent.trim().startsWith('Prove by induction'));
  async function select(el) {
    const r = document.createRange();
    r.selectNodeContents(el);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    $('page').dispatchEvent(new KeyboardEvent('keyup', { shiftKey: true }));
    await until(() => !$('near').hidden, 2000);
  }
  async function passage() {
    const { book, middle, theorem } = Tutorial.reader;
    await book(277);
    await middle(theorem);
  }
  async function made() {
    if (!App.reading && lab?.doc?.from) return;
    const old = Keep.get('labs').find((l) => l.doc?.from);
    if (old) return App.openLab(old.id);
    await passage();
    await Tutorial.reader.highlight();
    await until(() => seen(rd('near')), 3000);
    rd('near').querySelector('[data-w=lab]').click();
    await until(() => !App.reading && lab?.doc?.from, 8000);
  }

  LESSONS.push(
    {
      title: 'Work on homework',
      place: 'lab',
      ready: (step) => (step < 3 ? menu() : work()),
      steps: [
        {
          at: () => $('hbl'),
          title: 'This is the Lab',
          text: [
            'A lab keeps everything for one piece of work together: the document, your graphs, your plan and your proofs.',
            'Labs are kept in folders, like your books. The Reader is one click away, at the top left.',
          ],
          side: 'below',
        },
        {
          at: () => [$('openf'), $('new')],
          title: 'Start a lab of your own',
          text: [
            'Add your homework as a PDF, Markdown, LaTeX or text file, or start with an empty lab. <b>Open a lab file</b> opens a lab that was saved as a .flab file.',
          ],
          side: 'below',
        },
        {
          at: card,
          title: 'Open the sample homework',
          text: ['It has four problems on topics from the sample book: graphs, sums and solids.'],
          turn: 'choose Homework 1.',
          side: 'right',
          wait: () => lab?.id === 'homework' && Doc.list.length > 0,
          help: () => card().click(),
          rest: 700,
        },
        {
          at: () => [q('#pp'), q('#nx')],
          title: 'Go from problem to problem',
          text: ['Fermat finds the problems in your document. Use the arrows, type a number, or click a problem in the text.'],
          turn: 'go to problem 3.',
          side: 'below',
          wait: () => lab?.sel?.n === '3',
          help: async () => {
            while (lab.sel.n !== '3') {
              $(+lab.sel.n < 3 ? 'nx' : 'pp').click();
              await pause(600);
            }
          },
          rest: 800,
        },
        {
          at: () => $('pq')?.closest('label'),
          title: 'Pick a part',
          text: ['A problem with parts starts at part a. When a problem has no parts, this menu goes away.'],
          turn: 'choose part b.',
          side: 'below',
          before: () => lab.sel?.n === '3' || Doc.select('3'),
          wait: () => lab?.sel?.part === 'b',
          help: () => {
            $('pq').value = 'b';
            fire($('pq'), 'change');
          },
          rest: 900,
        },
        {
          at: () => ($('near').hidden ? problem3() : [problem3(), $('near')]),
          title: 'Highlight what matters',
          text: ['Drag across the text, then choose a color. The same bar can explain the passage, draw it, or find it in a textbook.'],
          turn: 'highlight part b.',
          side: 'right',
          before: async () => {
            Doc.select('3', 'b');
            await pause(500);
          },
          wait: () => lab?.doc?.hl?.length > 0,
          help: async () => {
            await select(problem3());
            await pause(900);
            q('#near .dot').click();
          },
          rest: 1000,
        },
      ],
    },
    {
      title: 'Draw a graph',
      place: 'lab',
      ready: work,
      steps: [
        {
          at: () => $('m-new'),
          title: 'Choose a tool',
          text: [
            `Every tool opens in a tab. The + beside the tabs opens another one, and so does ${keys('new-tab')}. A tab only belongs to a problem if you say so.`,
          ],
          turn: 'choose Build a 2D model.',
          side: 'left',
          before: blank,
          wait: () => App.item()?.tool === '2d',
          help: () => q('#m-new [data-t="2d"]').click(),
        },
        {
          at: () => $('m-new'),
          title: 'Describe it, or draw it yourself',
          text: ['Say what you want to see and Fermat builds it. Or open a graph and type equations, the way you may know from Desmos.'],
          turn: 'choose Open a graph.',
          side: 'left',
          before: () => start('2d'),
          wait: () => is('2d'),
          help: () => q('#m-new [data-graph]').click(),
        },
        {
          at: () => [$('xp'), $('stage')],
          title: 'Type an equation',
          text: [
            'Each row holds one equation, and the graph follows as you type. Type <kbd>/</kbd> for a fraction, or <kbd>^</kbd> for a power.',
          ],
          turn: 'type <kbd>y=6x/(4+x)</kbd> in the first row.',
          side: 'left',
          before: () => is('2d') || drawn(0),
          wait: settled(() => typed(CURVE), 500),
          help: () => write('y', 'y=', 'y=6', 'y=6x', 'y=\\frac{6x}{4}', 'y=\\frac{6x}{4+x}'),
          rest: 900,
        },
        {
          at: () => [$('xp'), $('stage')],
          title: 'Letters become sliders',
          /* the person is still typing, so the next row is one key away */
          stay: true,
          text: ['Any other letter in an equation can get a slider.'],
          turn: 'press <kbd>Enter</kbd>, type <kbd>y=c</kbd>, then choose the button that adds a slider for c.',
          side: 'left',
          before: () => drawn(1),
          wait: () => typed(LINE) && c() !== undefined,
          help: async () => {
            if (!typed(LINE)) await write('y', 'y=', 'y=c');
            await until(() => q('#tool [data-add="c"]'), 2000);
            await pause(500);
            q('#tool [data-add="c"]')?.click();
          },
          rest: 900,
        },
        {
          at: () => [$('r-c')?.closest('.x'), $('stage')],
          title: 'Move the slider',
          text: [
            'Problem 3 asks how many faces a solid has when 5 triangles meet at each corner. That is where the line crosses the curve, so this shows <i>x</i> up to 26.',
          ],
          turn: 'move c to 5, and read off x where they cross.',
          side: 'left',
          before: zoomed,
          wait: settled(() => Math.abs(c() - 5) < 0.051, 700),
          help: async () => {
            while (Math.abs(c() - 5) > 0.05) {
              Model.put('c', Math.round((c() + (c() < 5 ? 0.1 : -0.1)) * 10) / 10);
              await pause(60);
            }
          },
          rest: 1200,
        },
        {
          at: () => [$('asg'), seen($('alist')) && $('alist')],
          title: 'Say which problem it is for',
          text: ['Then hints and explanations fit what you are working on. You can change it or take it off at any time.'],
          turn: 'choose Assign a problem, go to problem 3, choose (b), then Assign.',
          side: 'left',
          before: () => drawn(2),
          wait: () => tab('2d')?.p?.n === '3',
          help: async () => {
            $('asg').click();
            await pause(900);
            pick('3', 'b');
            await pause(900);
            q('#alist [data-ok]')?.click();
          },
          rest: 900,
        },
        {
          at: () => [q('#ds0'), seen($('alist')) && $('alist')],
          title: 'Let Fermat build one in 3D',
          text: ['Describe a model in your own words, or pick a problem. The tab is then assigned to that problem.'],
          turn: 'choose problem 4 under the description, then Build the model.',
          side: 'left',
          before: () => tab('3d') || start('3d'),
          wait: () => !!tab('3d'),
          help: async () => {
            $('dp0').click();
            await pause(700);
            pick('4', 'a');
            await pause(900);
            q('#alist [data-ok]').click();
            await pause(700);
            q('#ds0 .pri').click();
          },
          rest: 300,
        },
        {
          at: () => [$('xp'), $('stage')],
          title: 'Turn it around',
          text: [
            'Drag the solid to turn it, and scroll to zoom. The slider k moves the plane that cuts the octahedron.',
            'The wrench has the settings for the axes and the grid.',
          ],
          side: 'left',
          free: true,
          before: () => {
            if (!tab('3d')) (start('3d'), $('dp0').click(), pick('4', 'a'), q('#alist [data-ok]').click(), q('#ds0 .pri').click());
            else App.bring('3d');
          },
        },
      ],
    },
    {
      title: 'Plan a solution',
      place: 'lab',
      ready: async () => {
        await work();
        board();
      },
      steps: [
        {
          at: () => $('m-plan'),
          title: 'A whiteboard for your ideas',
          text: ['Draw, type, or add shapes, arrows and equations with the tools at the bottom. This board is assigned to problem 2.'],
          side: 'left',
        },
        {
          at: () => $('m-plan'),
          title: 'Lists format themselves',
          text: [
            'Start a line with <kbd>[]</kbd> for a checklist, <kbd>-</kbd> for bullets, or <kbd>1.</kbd> for numbers, and then a space.',
          ],
          turn: 'choose the text tool, click the board, and write “[] Check n = 0”.',
          side: 'left',
          wait: settled(
            () =>
              checks()
                .map((x) => x.s)
                .join('|'),
            1500,
          ),
          help: () => Board.put(['Check the case $n = 0$.']),
          rest: 900,
        },
        {
          at: () => $('m-plan'),
          title: 'Draw what you see',
          text: [
            'Use the pen for a sketch, or the shape menu for boxes, axes and a number line. An arrow stays attached when you move what it points to.',
          ],
          turn: 'draw something with the pen.',
          side: 'left',
          wait: settled(() => els().filter((e) => e.t === 'pen').length, 1000),
          help: () => {
            const l = els(),
              top = 60 + Math.max(0, ...l.map((e) => (e.y ?? 0) + (e.h ?? (e.l?.length || 1) * 30)));
            /* columns with 1, 2 and 4 squares */
            for (let i = 0; i < 3; i++)
              for (let j = 0; j < 2 ** i; j++) {
                const x = 60 + i * 34,
                  y = top + 130 - j * 34,
                  w = () => Math.random() * 3 - 1.5;
                l.push({
                  id: uid(),
                  t: 'pen',
                  c: 1 + (i % 2),
                  w: 0,
                  p: [
                    [0, 0],
                    [15, 0],
                    [30, 0],
                    [30, 15],
                    [30, 30],
                    [15, 30],
                    [0, 30],
                    [0, 15],
                    [0, 0],
                  ].map(([a, b]) => [x + a + w(), y + b + w()]),
                });
              }
            Board.show(App.item());
            touch();
          },
          rest: 900,
        },
        {
          at: () => q('#m-plan [data-a=ideas]'),
          title: 'Stuck? Ask for a next step',
          text: ['Suggestions never land in your plan by themselves. You choose what to add.'],
          turn: 'choose Suggest steps.',
          side: 'left',
          wait: () => !$('bsug').hidden && !!q('#bsug [data-i]'),
          help: () => q('#m-plan [data-a=ideas]').click(),
        },
        {
          at: () => $('bsug'),
          title: 'Add the ones you like',
          text: ['They suit the problem this board is assigned to, and they go to the end of your checklist.'],
          turn: 'add a step.',
          side: 'left',
          before: async () => {
            if (!checks().length) Board.put(['Check the case $n = 0$.']);
            if ($('bsug').hidden) q('#m-plan [data-a=ideas]').click();
            await until(() => q('#bsug [data-i]'), 3000);
          },
          wait: () => checks().length > 1,
          help: () => q('#bsug [data-i]').click(),
          rest: 1000,
        },
        {
          at: () => [q('#m-plan [data-a=more]'), seen($('menu')) && $('menu')],
          title: 'Turn the plan into a proof',
          text: ['Your lists become the outline of a proof, in a tab of its own. The board stays as it is.'],
          turn: 'choose the three dots, then Start a proof from the lists.',
          side: 'left',
          before: () => {
            if (!checks().length) Board.put(['Check the case $n = 0$.']);
            if (!$('bsug').hidden) q('#m-plan [data-a=ideas]').click();
          },
          wait: () => is('proof'),
          help: async () => {
            q('#m-plan [data-a=more]').click();
            await pause(900);
            [...document.querySelectorAll('#menu button')].find((b) => /^Start a proof/.test(b.textContent))?.click();
          },
          rest: 1400,
        },
      ],
    },
    {
      title: 'Write a proof',
      place: 'lab',
      ready: async () => {
        await work();
        proof();
      },
      steps: [
        {
          at: () => $('te'),
          title: 'Write in LaTeX',
          text: [
            'For this lesson, the editor holds a first attempt at problem 2, as you might have written it.',
            'Type <kbd>\\</kbd> and Fermat offers commands. Insert adds equations, tables, theorems and pictures of your graphs.',
          ],
          side: 'left',
          free: true,
          before: () => ($('te').scrollTop = 0),
        },
        {
          at: () => $('pvb'),
          title: 'See it as a page',
          text: ['The preview opens beside the editor when there is room, and in its place when there is not.'],
          turn: 'switch Preview on.',
          side: 'left',
          before: () => preview(false),
          wait: () => $('pvb').getAttribute('aria-checked') === 'true',
          help: () => $('pvb').click(),
          rest: 1800,
        },
        {
          at: () => $('pa'),
          title: 'Have it checked',
          text: ['A hint helps with the next step only. A check goes through what you have written.'],
          turn: 'choose Check my proof.',
          side: 'left',
          before: () => preview(false),
          wait: () => !!App.item()?.check?.steps?.length,
          help: () => $('pac').click(),
        },
        {
          at: () => [$('te'), $('pa')],
          title: 'Go to the gap',
          text: [
            'Choose a remark to jump to that place in your proof. This one left out the first case, and the check says what is missing without writing it for you.',
            'The assistant can be wrong too, so think about each remark.',
          ],
          side: 'left',
          free: true,
          before: async () => {
            preview(false);
            if (!App.item().check) $('pac').click();
            await until(() => q('#pab .chk'), 4000);
            q('#pab .chk [data-step]')?.click();
          },
        },
        {
          at: () => $('exb'),
          title: 'Hand it in',
          text: ['Export saves your proof as a PDF, or as LaTeX with its figures.'],
          side: 'left',
        },
      ],
    },
    {
      title: 'Ask in the Lab',
      place: 'lab',
      ready: async (step) => {
        await open();
        zoomed();
        assign('3', 'b');
        step === 1 || step === 2 ? Chat.open(false) : Chat.close();
      },
      steps: [
        {
          at: () => $('ask'),
          title: 'Help is always at the top',
          text: [`The assistant opens in a small window that you can move out of the way. ${keys('ask')} opens it too.`],
          turn: 'choose Ask.',
          side: 'below',
          wait: () => !$('talk').hidden,
          help: () => $('ask').click(),
        },
        {
          at: () => $('talk'),
          title: 'It sees what you are working on',
          text: [
            'It knows the open tab, the problem and your work, so you can ask in a few words. It gives hints, explanations and pictures. It never writes the full solution, because that part is yours.',
          ],
          turn: 'choose What does this picture show?',
          side: 'left',
          before: () => $('talk').hidden && Chat.open(false),
          wait: () => !Chat.busy && !!lab?.chat.some((m) => m.role === 'assistant' && !m.wait && m.text),
          help: () => Chat.ask('What does this picture show?'),
          rest: 300,
        },
        {
          at: () => [$('talk'), $('stage')],
          title: 'It can change things for you',
          text: ['Ask it to add an equation, move a slider or open a tool, and you see the change at once.'],
          turn: 'send “Set c to 3”.',
          side: 'left',
          before: () => {
            if ($('talk').hidden) Chat.open(false);
            if (!lab.chat.some((m) => m.did?.length)) Model.put('c', 5);
          },
          wait: () => c() === 3 && !Chat.busy,
          help: () => Chat.ask('Set c to 3'),
          rest: 1600,
        },
        {
          at: () => $('doc'),
          title: 'Ask about a passage',
          text: [
            'Select text in your document, then choose <b>Ask about this</b> or <b>Visualize this</b>, which draws it in a tab of its own.',
          ],
          side: 'right',
          before: () => Chat.close(),
        },
        {
          at: () => [$('det'), $('save'), $('bt')],
          title: 'Your work saves itself',
          text: ['Fermat saves a lab every few seconds while you work. The pencil changes its title and description.'],
          side: 'below',
        },
        {
          at: () => $('back'),
          title: 'Back to your labs',
          text: ['Everything is there when you open the lab again: tabs, highlights and your conversation.'],
          turn: 'choose Labs.',
          side: 'below',
          wait: () => !lab,
          help: () => $('back').click(),
          rest: 900,
        },
      ],
    },
    {
      title: 'Connect Reader and Lab',
      place: 'lab',
      ready: () => shut(),
      steps: [
        {
          at: () => [problem2(), !$('near').hidden && $('near')],
          title: 'Look it up in a textbook',
          text: ['Fermat works out which concept a passage is about, and looks for it in all of your textbooks.'],
          turn: 'select the start of problem 2, then choose Find in a textbook.',
          side: 'right',
          before: async () => {
            await work();
            Doc.select('2');
            await pause(500);
          },
          wait: () => App.reading && seen(rd('seek')),
          help: async () => {
            await select(problem2());
            await pause(900);
            q('#near [data-w=book]')?.click();
            await until(() => App.reading, 15000);
          },
          rest: 1200,
        },
        {
          at: () => rd('seek'),
          title: 'Go to the right page',
          text: ['The book opens where the concept is explained. When Fermat finds more than one place, arrows go from one to the next.'],
          turn: 'choose Back to the Lab.',
          side: 'above',
          before: async () => {
            if (App.reading && seen(rd('seek'))) return;
            await work();
            Doc.select('2');
            await select(problem2());
            q('#near [data-w=book]')?.click();
            await until(() => App.reading && seen(rd('seek')), 15000);
          },
          wait: () => !App.reading && !!lab,
          help: () => rd('seek').querySelector('[data-s=back]').click(),
        },
        {
          at: () => [...Tutorial.reader.theorem(), seen(rd('near')) && rd('near')],
          title: 'Start a lab from a passage',
          text: ['It also works the other way. A passage or a figure in your book can become the document of a new lab.'],
          turn: 'highlight Euler’s formula, then choose Open in a new Lab.',
          side: 'below',
          before: passage,
          wait: () => !App.reading && !!lab?.doc?.from,
          help: async () => {
            await Tutorial.reader.highlight();
            await pause(900);
            rd('near').querySelector('[data-w=lab]')?.click();
          },
          rest: 900,
        },
        {
          at: () => q('#pin .sheet'),
          title: 'It remembers where it came from',
          text: ['Work on it with the same tools as your homework. It also keeps the way back to your book.'],
          turn: 'choose the link above the passage.',
          side: 'right',
          before: made,
          wait: () => App.reading,
          help: () => q('#pin [data-src]').click(),
          rest: 1000,
        },
        {
          at: () => rd('nlabs'),
          title: 'Labs stay with your notes',
          text: [
            'The note on that passage links to the lab, and <b>Add a lab</b> links one that you already have. Save the note to keep both.',
            'With a lab open, <b>Reader</b> and <b>Lab</b> at the top take you back and forth.',
          ],
          turn: 'choose Planar Graphs in the note to open the lab.',
          wait: () => !App.reading && !!lab?.doc?.from,
          help: () => rd('nlabs').querySelector('button').click(),
          rest: 1200,
          side: 'left',
          before: async () => {
            if (App.reading && seen(rd('nlabs'))) return;
            await made();
            q('#pin [data-src]').click();
            await until(() => seen(rd('nlabs')), 6000);
          },
        },
      ],
    },
  );
}
