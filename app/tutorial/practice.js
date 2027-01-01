/* Stands in for the main process while someone takes the tutorial. The window of the tutorial has no way to the real one, so
   nothing here reaches the reader's own books, labs, notes, settings or keys, and nothing is sent. Everything is in memory
   and gone when the window closes. The answers are written in advance. The Reader and the Lab each load this file. */
{
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const inReader = parent !== window;
  /* what the main process gave this window, and the two things that it can ask for */
  const { look, keys, saved, gpu } = Practice.start;

  /* ---- one book ---- */
  const SAMPLE = tr('Sample book');
  const PLACE = 'Documents/Fermat';
  const book = { path: `${SAMPLE}/Discrete Mathematics.pdf`, name: 'Discrete Mathematics.pdf', size: Practice.start.size };
  let file;
  const pdf = () =>
    (file ??= fetch('/tutorial/discrete-mathematics.pdf').then((r) => {
      if (!r.ok) throw new Error('The sample book did not load');
      return r.arrayBuffer();
    }));
  const folders = { [SAMPLE]: [book] };
  const library = () => ({
    root: PLACE,
    problem: '',
    changed: false,
    folders: Object.entries(folders).map(([id, books]) => ({ id, name: id, books })),
  });
  const same = async () => library();
  const none = async () => ({ items: [], skipped: 0 });
  const unmoved = async (from) => ({ now: `${book.name}|${book.size}`, folder: from, library: library() });

  /* ---- labs ---- */
  const now = Date.now();
  const lab = (o) => ({ saved: true, savedAt: now, created: now, updated: now, doc: null, sel: null, items: [], cur: -1, chat: [], ...o });
  const slide = (v, min, max, step) => ({ v, min, max, step });
  let labs = [
    lab({
      id: 'homework',
      folder: SAMPLE,
      title: 'Homework 1',
      desc: tr('Four problems about graphs, sums and solids, based on the sample book.'),
      doc: { kind: 'text', name: 'Homework 1', text: '', sample: true },
    }),
    lab({
      id: 'curves',
      folder: tr('Examples'),
      title: tr('Curves and a vector field'),
      desc: tr('A rose, a circle and the field that turns around the origin.'),
      updated: now - 1,
      cur: 0,
      items: [
        {
          id: 'c1',
          tool: '2d',
          at: 0,
          models: [
            {
              name: tr('Rose'),
              view: '2d',
              vars: { a: slide(4, 0, 6, 0.1), k: slide(3, 1, 9, 1) },
              axes: { equal: true },
              readout: [],
              exprs: [
                { id: 'e1', latex: 'r=a\\cos(k\\theta)', color: 0 },
                { id: 'e2', latex: 'x^2+y^2=9', color: 1 },
                { id: 'e3', latex: '\\langle-y,x\\rangle', color: 3 },
              ],
            },
          ],
        },
      ],
    }),
  ];
  const labFolders = new Set([SAMPLE, tr('Examples')]);
  const parts = new Map();
  const at = (id) => labs.find((l) => l.id === id);

  /* ---- the prepared answers ---- */
  const NO_KEY = tr(
    'This is a prepared answer, because the tutorial runs without a key and sends nothing. Once you add a key in Settings, questions like this one get a real hint or explanation that fits your problem and your work.',
  );
  const CHAT = [
    [
      [tr('What does this picture show?')],
      tr(
        'It shows the curve $y = \\frac{6x}{4 + x}$ from problem 3 and the level line $y = c$. The slider $c$ moves the line up and down.\n\nWhere they cross, $x$ is the number of faces of a solid with $c$ triangles at each corner. Try $c = 3$, $4$ and $5$. What happens when $c$ gets close to $6$?',
      ),
    ],
    [
      [tr('What is this problem asking?')],
      tr(
        'You know how the number of triangles at a corner, $y$, depends on the number of faces, $x$. The problem gives you one of the two and asks for the other, so try putting the number that you know into the formula.',
      ),
    ],
    [
      [tr('Which concepts do I need?')],
      tr("You need two ideas: Euler's formula for solids, $v - e + f = 2$, and how to solve an equation with a fraction for $x$."),
    ],
    [
      [tr('Give me a hint for this step'), 'hint for the next step'],
      tr('Before the step from $n$ to $n + 1$, induction needs a place to start. What does the formula say for the smallest $n$?'),
    ],
    [
      [tr('What should I try first?'), tr('Is this plan complete?')],
      tr('The plan can work. Say which case comes first, and where you use the formula for $n$ to get the one for $n + 1$.'),
    ],
  ];
  const PLAN = [tr('Say clearly where you use the formula for $n$.'), tr('Check your formula for $n = 1$ and $n = 2$.')];
  const CHECK = {
    steps: [
      {
        verdict: 'gap',
        quote: 'Suppose the claim holds for some $n$.',
        note: tr('The first case is missing. Induction needs one case that is shown directly, here $n = 0$.'),
      },
      {
        verdict: 'ok',
        quote: '2^{n+1} - 1 + 2^{n+1} = 2^{n+2} - 1',
        note: tr('This step is right. Two copies of $2^{n+1}$ make $2^{n+2}$.'),
      },
    ],
  };
  const FORMULA = tr(
    'Draw a connected graph on paper so that no edges cross. Count three things: the vertices $v$, the edges $e$ and the faces $f$. The formula says that $v-e+f$ is always $2$.\n\n- **Connected** means you can get from any vertex to any other along the edges.\n- **Planar** means that it can be drawn without crossings.\n- The **faces** are the regions that the drawing cuts the paper into. The outside counts as one too.\n\nA triangle has $v=3$, $e=3$ and $f=2$, the inside and the outside, and $3-3+2=2$.',
  );
  const EXAMPLE = tr(
    'Take a square with one diagonal. It has $v=4$ vertices, $e=5$ edges and $f=3$ faces: two triangles and the outside.\n\n$$v-e+f=4-5+3=2.$$\n\nYou can also use it backwards. A connected planar graph with $8$ vertices and $12$ edges must have $f=2-8+12=6$ faces. A cube is one example.',
  );
  const FIGURE = tr(
    "This is $K_4$: four vertices, with an edge between every two of them. In this drawing the two diagonals cross, so you can't count its faces yet.\n\nThe drawing beside it shows the same graph with one diagonal moved to the outside. Nothing crosses there, so now you can count: $v=4$, $e=6$ and $f=4$. That fits Euler's formula, since $4-6+4=2$.",
  );
  const SIMPLE = tr(
    'Start with one dot. That is $1$ vertex, no edges and $1$ face, the whole paper: $1-0+1=2$.\n\nNow draw. Each new edge either leads to a new dot, or joins two old dots and cuts a face in two. Either way you add one edge and one other thing, so $v-e+f$ stays $2$.',
  );
  /* in the Reader, by the question and the passage it is about */
  function aboutBook(messages) {
    const words = (m) => (typeof m === 'string' ? m : m.map((p) => p.text || '').join(' '));
    /* without the rule about the language, which AI.ask puts first */
    const q = words(messages.at(-1).content).replace(/^Language: .*\n\n/, '');
    if (/Name this study note/.test(q)) return tr('Euler’s formula for planar graphs');
    const asked = q.slice(-400);
    if (asked.includes(tr('Explain that more simply'))) return SIMPLE;
    if ([tr('Provide an example'), tr('Give an example')].some((a) => asked.includes(a))) return EXAMPLE;
    if (asked.includes(tr('Explain this'))) return /planar graph with/i.test(q.slice(0, 900) + asked) ? FORMULA : FIGURE;
    return NO_KEY;
  }
  /* in the Lab. Some of its questions ask for data */
  async function aboutLab(id, prompt, tools) {
    const said = prompt.slice(prompt.lastIndexOf('Student: '));
    if (/Write a title and a description/.test(prompt))
      return JSON.stringify({ title: tr('My lab'), desc: tr('A lab from the tutorial.') });
    if (/planning how to solve/.test(prompt)) return JSON.stringify(PLAN);
    if (/Check the student's written proof/.test(prompt)) return JSON.stringify(CHECK);
    if (/Give the student a hint for the next step/.test(prompt)) return CHAT[3][1];
    if (/show_model/.test(said) && tools.some((t) => t.name === 'show_model')) {
      await use(id, 'show_model', { model: HOMEWORK.problems[0].models[0] });
      return tr('This picture was prepared for the tutorial. Move the slider to add people. With a key, the Lab draws what you describe.');
    }
    return CHAT.find(([asked]) => asked.some((a) => said.includes(a)))?.[1] || NO_KEY;
  }
  let tell = () => {};
  const stopped = new Set();
  const calls = new Map();
  let call = 0;
  const use = (id, name, input) =>
    new Promise((ok) => {
      calls.set(++call, ok);
      tell({ id, type: 'tool', callId: call, name, input });
    });
  async function ask(id, { messages, tools }) {
    await wait(500);
    const text = inReader ? aboutBook(messages) : await aboutLab(id, messages.at(-1).content, tools);
    for (let i = 0; i < text.length && !stopped.has(id); i += 9) {
      tell({ id, type: 'text', text: text.slice(0, i + 9) });
      await wait(14);
    }
    return stopped.has(id) ? { error: { code: 'cancelled' } } : { text, truncated: false };
  }

  const SERVICES = [
    { id: 'gemini', ready: true, ending: '', model: 'g', models: [{ id: 'g', name: 'Gemini Flash' }] },
    { id: 'claude', ready: false, ending: '', model: 'c', models: [{ id: 'c', name: 'Claude' }] },
  ].map((s) => ({ ...s, usage: { questions: 0, tokens: 0, dollars: 0, limit: null } }));
  const nothing = () => {};
  const closed = async () => null;

  window.Fermat = {
    store: { load: () => ({ ...look, opens: inReader ? undefined : 'reader' }), set: nothing },
    onStored: nothing,
    keys,
    library: {
      list: same,
      start: same,
      setup: async () => ({ place: PLACE, old: 0 }),
      pickRoot: closed,
      pickFolder: none,
      pickBooks: none,
      drop: none,
      add: async () => ({ folder: SAMPLE, book: null, library: library() }),
      createFolder: async (name) => {
        folders[name] ??= [];
        return { folder: name, book: null, library: library() };
      },
      renameFolder: async (id) => ({ folder: id, library: library() }),
      contents: async (id) => ({ books: folders[id]?.length || 0, others: 0 }),
      removeFolder: async (id) => {
        if (id !== SAMPLE) delete folders[id];
        return library();
      },
      openFolder: async () => 'practice',
      showBook: async () => 'practice',
      moveBook: unmoved,
      renameBook: unmoved,
      removeBook: same,
    },
    read: async (_path, from, to) => new Uint8Array((await pdf()).slice(from, to)),
    labs: {
      load: () => {
        at('homework').doc.text ||= HOMEWORK.source;
        return structuredClone({ labs, folders: [...labFolders], root: 'Documents/Fermat Labs', problem: '', bad: [], first: false });
      },
      save: (id, json) => {
        const l = JSON.parse(json);
        labs = [{ ...l, folder: at(id)?.folder ?? l.folder ?? '' }, ...labs.filter((x) => x.id !== id)];
        return true;
      },
      remove: async (id) => void (labs = labs.filter((l) => l.id !== id)),
      move: async (id, folder) => void (at(id).folder = folder),
      show: closed,
      saveCopy: closed,
      versions: none,
      version: closed,
      clearChats: async () => ({ labs: 0, bad: 0 }),
      createFolder: async (name) => (labFolders.add(name), name),
      renameFolder: async (from, name) => {
        labFolders.delete(from);
        labFolders.add(name);
        for (const l of labs) if (l.folder === from) l.folder = name;
        return name;
      },
      contents: async (name) => ({ labs: labs.filter((l) => l.folder === name).length, others: 0 }),
      removeFolder: async (name) => {
        labFolders.delete(name);
        labs = labs.filter((l) => l.folder !== name);
      },
      pickRoot: closed,
      openRoot: async () => 'practice',
      pick: async () => [],
      drop: async () => [],
      waiting: async () => [],
      onOpened: nothing,
      readFile: async (key) => parts.get(key) ?? null,
      writeFile: async (key, bytes) => (parts.set(key, bytes), true),
      removeFile: (key) => void parts.delete(key),
    },
    ai: {
      status: async () => ({ service: 'gemini', services: SERVICES }),
      setService: closed,
      setKey: async () => ({ error: 'bad_format' }),
      setLimit: closed,
      last: closed,
      clearKey: closed,
      setModel: closed,
      ask,
      cancel: (id) => stopped.add(id),
      toolResult: (id, result) => {
        calls.get(id)?.(result);
        calls.delete(id);
      },
      onEvent: (handler) => (tell = handler),
      download: nothing,
      pause: nothing,
      remove: closed,
      onStatus: nothing,
    },
    updates: { status: async () => ({ version: '', state: 'unsupported' }), check: nothing, install: nothing, onStatus: nothing },
    backup: closed,
    restore: closed,
    saveFile: async () => '',
    savePDF: async () => '',
    openKeyPage: nothing,
    gpu: async () => gpu,
    resume: async () => null,
    place: Practice.place,
    onCommand: Practice.onCommand,
    /* Learn Fermat, in the menu at the top right */
    learn: () => (globalThis.Tutorial ?? parent.Tutorial).learn(),
    /* nothing in the tutorial is counted */
    share: {
      status: async () => ({ offered: false, answered: true, role: '', subject: '', place: '' }),
      answer: closed,
      count: nothing,
      details: closed,
      feedback: closed,
    },
    quit: () => (globalThis.Practice ?? parent.Practice).quit(),
    window: { act: (what) => (globalThis.Practice ?? parent.Practice).act(what), onState: Practice.onState },
    learned: saved,
  };
}
