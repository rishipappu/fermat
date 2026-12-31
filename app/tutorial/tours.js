/* The tour: one short lesson for the first start. It borrows steps from the full lessons, which stay in the list for later, and
   which steps those are depends on what the person said they do and study. */
{
  const { LESSONS } = Tutorial;
  const { you = {}, tour } = Practice.start;
  /* a step of a lesson, by their English titles. The name of a lesson that no longer exists is a mistake, and not a shorter tour */
  function step(lesson, title, change = {}) {
    const from = LESSONS.find((l) => l.title === tr(lesson)),
      nth = from?.steps.findIndex((s) => s.title === tr(title)) ?? -1;
    if (nth < 0) throw new Error(`The tutorial has no step "${title}" in "${lesson}"`);
    return { ...from.steps[nth], ...change, from, nth };
  }
  const read = [
    step('Add your textbooks', 'Fermat has two parts', {
      text: [
        tr(
          'The <b>Reader</b> is for reading a textbook and asking about it. The <b>Lab</b> is for working on problems. Switch between them here.',
        ),
        tr('This tour uses a sample book, so nothing you do in it changes your own things.'),
      ],
    }),
    step('Add your textbooks', 'Open the sample book', {
      text: [tr('It is a real textbook, <b>Discrete Mathematics</b> by Oscar Levin. Your own PDFs will be listed here too.')],
    }),
    step('Ask about a passage', 'Highlight what you want explained'),
    step('Ask about a passage', 'Ask with one click'),
    step('Ask about a passage', 'Read the answer'),
  ];
  const homework = step('Work on homework', 'Open the sample homework', {
    text: [
      tr('This is the Lab. Add your homework as a PDF, Markdown, LaTeX or text file. This one has four problems from the sample book.'),
    ],
  });
  const graph = [step('Draw a graph', 'Type an equation'), step('Draw a graph', 'Letters become sliders')];
  const check = [
    step('Write a proof', 'Have it checked', {
      text: [
        tr('The editor holds a first attempt at problem 2. A hint helps with the next step only, and a check goes through all of it.'),
      ],
    }),
    step('Write a proof', 'Go to the gap'),
  ];
  const solid = [step('Draw a graph', 'Let Fermat build one in 3D'), step('Draw a graph', 'Turn it around')];
  const figure = step('Ask about a passage', 'Ask about a figure');
  const search = step('Find your way around', 'Search the whole book');
  const helps = [step('Ask in the Lab', 'Help is always at the top'), step('Ask in the Lab', 'It sees what you are working on')];
  const latex = step('Write a proof', 'Write in LaTeX');
  const hand = step('Write a proof', 'Hand it in');
  const end = [step('Make Fermat yours', 'Turn on answers for your books')];

  /* subjects where a graph says more than a proof */
  const draws = ['statistics', 'physics', 'engineering', 'economics'].includes(you.subject);
  const student = () => [homework, ...(draws ? graph : check), ...helps];
  const scholar = () => [search, ...(draws ? [homework, ...graph] : [homework, latex, ...check]), hand];
  const TOURS = {
    school: () => [homework, ...graph, ...helps],
    undergraduate: student,
    graduate: scholar,
    researcher: scholar,
    faculty: () => [figure, homework, ...solid, ...(draws ? graph : check)],
    professional: () => [search, homework, ...graph],
    independent: () => [figure, homework, ...graph, helps[0]],
  };
  const steps = [...read, ...(TOURS[you.role] || TOURS.independent)(), ...end];
  /* Steps that do not follow each other in their lesson first need what the lesson needs */
  steps.forEach((s, i) => {
    const was = steps[i - 1],
      before = s.before;
    if (was && was.from === s.from && was.nth === s.nth - 1) return;
    s.before = async () => {
      await s.from.ready?.(s.nth);
      await before?.();
    };
  });
  Tutorial.addTour({
    title: tr('Tour'),
    place: 'tour',
    steps,
    /* a step that follows another one in its lesson gets this when it is reached backwards */
    ready: async (i) => {
      const s = steps[i],
        was = steps[i - 1];
      if (was && was.from === s.from && was.nth === s.nth - 1) await s.from.ready?.(s.nth);
    },
  });
  Tutorial.first = !!tour;
}
