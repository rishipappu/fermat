/* The privacy policy, with a part for the place where the reader lives. The app shows it in the settings and with the first
   questions. scripts/policy.mjs makes site/privacy.html from it, with the parts for every place. It has to say what src/reports.js,
   src/ai.js and server/index.mjs really do, so change them together, and change DATE.
   It is in English only until someone who knows the law has read a translation. */
const Policy = (() => {
  const DATE = '30 December 2026';
  const ISSUES = 'github.com/rishipappu/fermat/issues';
  const YES =
    'Sharing usage data starts turned off, and nothing is collected unless you turn it on. You can turn it off again at any time.';
  const RIGHTS =
    'You can ask to see, correct or delete what Fermat’s makers have about you, take back your permission, and complain to the authority named here.';
  /* id: as in src/reports.js. on: whether the switch starts turned on */
  const PLACES = {
    us: {
      name: 'The United States',
      on: true,
      text: [
        'Sharing usage data starts turned on. Fermat shows you the switch before it sends anything, and you can turn it off then or at any time later.',
        'Fermat does not sell personal information, and does not share it for advertising. It does not follow you across other apps or websites, so it does nothing different when a browser sends a “Do Not Track” signal.',
        'Wherever in the United States you live, you can ask to see, correct or delete what Fermat’s makers have about you. Asking changes nothing about how Fermat works for you.',
      ],
    },
    canada: {
      name: 'Canada',
      text: [
        YES,
        `${RIGHTS} That is the Office of the Privacy Commissioner of Canada or, in Quebec, the Commission d’accès à l’information.`,
        'What you share is stored in the United States, where its laws apply.',
      ],
    },
    latin_america: {
      name: 'Latin America or the Caribbean',
      text: [
        YES,
        `${RIGHTS} In Brazil that is the Agência Nacional de Proteção de Dados (ANPD), and in other countries the national data protection authority.`,
        'What you share is stored in the United States.',
      ],
    },
    eu: {
      name: 'The EU, Iceland, Liechtenstein or Norway',
      text: [
        `${YES} The legal ground for usage data is your consent, under Article 6(1)(a) of the GDPR.`,
        'Feedback is used to answer you and to fix problems, which is a legitimate interest under Article 6(1)(f) of the GDPR.',
        'What you share is stored in the United States, whose laws may protect it less than yours do. By turning sharing on you agree to that.',
        'You have the right to see, correct, delete and receive your data, to limit or object to its use, and to take back your consent. That does not change what was done before. You can complain to the data protection authority of your country. No decisions about you are made by a computer.',
      ],
    },
    uk: {
      name: 'The United Kingdom',
      text: [
        `${YES} The legal ground for usage data is your consent, under the UK GDPR.`,
        'Feedback is used to answer you and to fix problems, which is a legitimate interest.',
        'What you share is stored in the United States, whose laws may protect it less than yours do. By turning sharing on you agree to that.',
        'You have the right to see, correct, delete and receive your data, to limit or object to its use, and to take back your consent. You can complain to the Information Commissioner’s Office (ICO).',
      ],
    },
    switzerland: {
      name: 'Switzerland',
      text: [
        YES,
        `${RIGHTS} That is the Federal Data Protection and Information Commissioner (FDPIC).`,
        'What you share is stored in the United States.',
      ],
    },
    europe: { name: 'Elsewhere in Europe' },
    africa: { name: 'Africa' },
    middle_east: { name: 'The Middle East or Turkey' },
    india: {
      name: 'India',
      text: [
        YES,
        `${RIGHTS} That is the Data Protection Board of India.`,
        'If you are under 18, please leave sharing off. What you share is stored in the United States.',
      ],
    },
    china: {
      name: 'China',
      text: [
        `${YES} Turning it on also gives permission to send the reports to the United States, where they are stored.`,
        `${RIGHTS} That is the Cyberspace Administration of China.`,
      ],
    },
    korea: {
      name: 'South Korea',
      text: [
        `${YES} Turning it on also gives permission to send the reports to the United States, where they are stored. Fermat works the same if you leave it off.`,
        `${RIGHTS} That is the Personal Information Protection Commission.`,
      ],
    },
    japan: {
      name: 'Japan',
      on: true,
      text: [
        'Sharing usage data starts turned on. Fermat shows you the switch before it sends anything, and you can turn it off then or at any time later.',
        `${RIGHTS} That is the Personal Information Protection Commission. What you share is stored in the United States.`,
      ],
    },
    australia: {
      name: 'Australia or New Zealand',
      on: true,
      text: [
        'Sharing usage data starts turned on. Fermat shows you the switch before it sends anything, and you can turn it off then or at any time later.',
        `${RIGHTS} That is the Office of the Australian Information Commissioner or, in New Zealand, the Privacy Commissioner. What you share is stored in the United States.`,
      ],
    },
    asia: { name: 'Elsewhere in Asia or the Pacific' },
  };
  const ELSEWHERE = [
    YES,
    'You can ask to see, correct or delete what Fermat’s makers have about you, and take back your permission. If your country has a data protection authority, you can complain to it.',
    'What you share is stored in the United States.',
  ];
  const PARTS = [
    [
      'In short',
      [
        'Your books, notes and labs stay on your computer. Fermat has no accounts and no advertising.',
        'Fermat’s makers only receive two things, and you decide about both: usage data, and feedback that you write.',
      ],
    ],
    [
      'Who is responsible',
      [
        `Rishi Pappu makes Fermat. For a question or a request about your data, choose Send feedback in Fermat and add your email address, so you can get an answer. Only the makers read it. You can also write at ${ISSUES}, but everyone can read what is there.`,
      ],
    ],
    [
      'Your name',
      [
        'You can tell Fermat what to call you. It is saved in the settings on your computer, and in the version history of labs you make or change. If you send someone a lab file, they can see your name in it. It is never sent to Fermat’s makers, or along with your questions. You can change or remove it in Settings, under You. Labs saved earlier keep the name they were saved with.',
      ],
    ],
    [
      'Usage data',
      [
        'If you share it, Fermat sends one report for each day you use it. A report has which features you used and how often, your version of Fermat, whether you use Windows, Mac or Linux, about how many weeks you have had Fermat, and whether this is your first day in that week or month.',
        'If you answered these questions, it also has what you do, your subject, and the part of the world you live in. Fermat suggests a place from the country and time zone set on your computer. It does not use your location or internet address for this. The countries of Europe are all sent as “Europe”.',
        'A report never has your name, or anything about your books, notes, labs or questions. Each report has a new random number, so reports from different days are not linked. That also means that nobody can tell which reports are yours, so a report that was sent cannot be shown to you or deleted when you ask.',
        'It is used to decide what to improve in Fermat, and for nothing else. Reports are deleted after 14 months. When you turn sharing off, Fermat forgets what it has counted and not sent.',
      ],
    ],
    [
      'Feedback',
      [
        'Fermat sends what you write, your email address if you add it, and for a problem the technical details that you can read first and leave out. A copy goes to Rishi Pappu by email.',
        'The feedback in Fermat’s database is deleted after two years. If you gave your email address, you can ask for it and the emailed copy to be deleted sooner.',
      ],
    ],
    [
      'Questions you ask Fermat',
      [
        'When you ask a question, Fermat sends it straight from your computer to the service you chose, with the passage, nearby pages or work that it needs. That is Google for Gemini, or Anthropic for Claude. You use your own key, so their terms and privacy policies apply. Fermat’s makers do not see your questions. Settings, under Privacy, shows your last question as it was sent.',
      ],
    ],
    [
      'Who else is involved',
      [
        'Usage data and feedback are stored with Neon, a database company, on Amazon’s servers in Ohio in the United States. Fermat looks for new versions on GitHub, which also has the downloads and the website. These companies see your internet address when your computer connects to them, as every website does. Fermat’s database does not keep it.',
        'The emailed copy of feedback is sent by Resend, a company in the United States that keeps it for 30 days, and then stays in the inbox it was sent to. Usage data is not emailed.',
        'Nobody else gets the data, unless a law requires it.',
      ],
    ],
    [
      'Children',
      [
        'Fermat collects no usage data from people who say they are school students, wherever they live, and does not ask them for an email address.',
      ],
    ],
    ['Changes', ['If Fermat wants to collect something new, it asks you first. This policy has a new date whenever it changes.']],
  ];
  const paragraphs = (list) => list.map((text) => `<p>${text}</p>`).join('');
  const rules = (id) => PLACES[id]?.text || ELSEWHERE;
  const common = () => PARTS.map(([title, text]) => `<h3>${title}</h3>${paragraphs(text)}`).join('');
  return {
    DATE,
    PLACES,
    asksFirst: (place) => !PLACES[place]?.on,
    rules,
    paragraphs,
    PARTS,
    ELSEWHERE,
    /* for one place, which comes first because it is what is different */
    html: (place) =>
      `<section><h3>${PLACES[place] ? `Where you live: ${PLACES[place].name}` : 'Where you live'}</h3>${paragraphs(rules(place))}</section>${common()}<p class="tip">Last changed on ${DATE}.</p>`,
  };
})();
if (typeof module !== 'undefined') module.exports = Policy;
