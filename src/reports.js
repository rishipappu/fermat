/* What Fermat tells its makers, and only if the reader lets it: how often each feature was used on a day, and feedback that the
   reader writes. There is no name, account or number that stays the same from one day to the next, so two days of one person
   cannot be put together. Nothing about books, notes, labs or questions is in it. Until the reader has answered the question
   that Fermat asks once, nothing is counted and nothing is sent. The other end is in the folder server. */
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const { writeSafely } = require('./store');

/* where reports go. If this is empty, Fermat collects nothing, asks nothing and has no feedback form */
const ADDRESS = 'https://br-dark-breeze-bo452o78-reports.compute.c-11.us-east-2.aws.neon.tech';

/* everything that can be counted. A name that is not here is ignored, by Fermat and by the server */
const FEATURES = [
  'add_book',
  'open_book',
  'ask_reader',
  'select_area',
  'save_note',
  'lab_from_passage',
  'open_lab',
  'ask_lab',
  'model_2d',
  'model_3d',
  'concept',
  'cases',
  'whiteboard',
  'proof',
  'check_proof',
  'hint',
  'find_in_books',
  'restore_version',
  'export',
  'backup',
  'tutorial_lesson',
  'answer_failed',
];
const ROLES = ['', 'school', 'undergraduate', 'graduate', 'faculty', 'researcher', 'professional', 'independent'];
const SUBJECTS = ['', 'math', 'statistics', 'physics', 'engineering', 'computing', 'economics', 'other'];
const KINDS = ['bug', 'idea', 'other'];

/* The EU, the EEA, the UK and Switzerland. There people have to say yes first, so the switch starts turned off */
const ASK_FIRST = 'AT BE BG CH CY CZ DE DK EE ES FI FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MT NL NO PL PT RO SE SI SK'.split(' ');
const ZONES =
  /^(Europe\/|Atlantic\/(Azores|Canary|Faroe|Madeira|Reykjavik)|Asia\/Nicosia|Asia\/Famagusta|Arctic\/|GB$|Eire$|Portugal$|Poland$)/;
/* when neither the country nor the time zone says where this is, it is treated as a place where people are asked first */
const asksFirst = (country, zone) =>
  ASK_FIRST.includes(country) || ZONES.test(zone) || (!country && (!zone || /^(Etc\/|UTC|GMT)/.test(zone)));

const MOST_DAYS = 14;
const SOON = 10 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const MOST_TEXT = 5000;
const MOST_ERRORS = 5;

const dayOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/* the Monday that a day belongs to */
function weekOf(day) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
const weeksBetween = (from, to) => Math.max(0, Math.round((Date.parse(weekOf(to)) - Date.parse(weekOf(from))) / (7 * 24 * HOUR)));
/* weeks since the first one, in steps, so an unusual number points at nobody */
const ageOf = (weeks) => [0, 1, 2, 4, 8, 13, 26, 52].findLast((step) => weeks >= step);

class Reports {
  /* send: (address, body) => Promise of the HTTP status */
  constructor(file, { address = ADDRESS, version, system, send, country = '', zone = '', isNew = false, now = () => new Date() }) {
    Object.assign(this, { file, address, version, system, send, now, soon: null, sending: null, errors: [] });
    this.asksFirst = asksFirst(country, zone);
    this.state = this.read() || {
      answered: false,
      on: false,
      role: '',
      subject: '',
      how: isNew ? 'new' : 'update',
      since: '',
      last: '',
      days: [],
    };
  }

  read() {
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (Array.isArray(saved.days)) return saved;
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Could not read the usage data: ${error.message}`);
    }
    return null;
  }
  save() {
    try {
      writeSafely(this.file, JSON.stringify(this.state));
    } catch (error) {
      console.error(`Could not save the usage data: ${error.message}`);
    }
  }

  get offered() {
    return !!this.address;
  }
  get on() {
    return this.offered && this.state.answered && this.state.on;
  }

  /* what the page shows. last: the report of the last day, as it is sent */
  status() {
    const { answered, on, role, subject } = this.state;
    return {
      offered: this.offered,
      asksFirst: this.asksFirst,
      answered,
      on,
      role,
      subject,
      last: this.on ? this.body(this.state.days.at(-1)) : null,
    };
  }

  /* School students can be children, so nothing is collected from them, whatever the switch says */
  answer({ on, role, subject }) {
    if (!this.offered) return this.status();
    const { state } = this;
    state.role = ROLES.includes(role) ? role : '';
    state.subject = SUBJECTS.includes(subject) ? subject : '';
    state.on = !!on && state.role !== 'school';
    state.answered = true;
    if (state.on) {
      this.today();
      this.save();
      this.flush();
    } else {
      /* what was counted and not sent is forgotten */
      state.days = [];
      this.save();
    }
    return this.status();
  }

  /* the report of this day, made when it is needed first */
  today() {
    const { state } = this;
    const day = dayOf(this.now());
    let today = state.days.find((d) => d.day === day);
    if (today) return today;
    const start = state.since ? '' : state.how;
    state.since ||= day;
    today = {
      id: randomUUID(),
      day,
      start,
      week: !state.last || weekOf(state.last) !== weekOf(day),
      month: !state.last || state.last.slice(0, 7) !== day.slice(0, 7),
      weeks: ageOf(weeksBetween(state.since, day)),
      counts: {},
      sent: false,
    };
    state.last = day;
    state.days = [...state.days, today].slice(-MOST_DAYS);
    return today;
  }

  /* exactly what is sent for a day */
  body(d) {
    if (!d) return null;
    const { role, subject } = this.state;
    const { id, day, start, week, month, weeks, counts } = d;
    return { id, day, version: this.version, system: this.system, role, subject, start, week, month, weeks, counts };
  }

  count(name) {
    if (!this.on || !FEATURES.includes(name)) return;
    const today = this.today();
    today.counts[name] = Math.min(9999, (today.counts[name] || 0) + 1);
    today.sent = false;
    this.save();
    this.soon ??= setTimeout(() => ((this.soon = null), this.flush()), SOON);
    this.soon.unref?.();
  }

  start() {
    if (!this.offered) return;
    /* remembers whether this was a new install, also when the question is answered another time */
    this.save();
    const look = () => {
      if (!this.on) return;
      this.today();
      this.save();
      this.flush();
    };
    setTimeout(look, 20_000).unref();
    setInterval(look, HOUR).unref();
  }

  /* A day is sent again when more was counted, and takes the place of what the server has under its number */
  async flush() {
    if (!this.on) return;
    if (this.sending) return this.sending;
    this.sending = (async () => {
      for (const d of [...this.state.days]) {
        if (!this.on || d.sent) continue;
        d.sent = true;
        const status = await this.post('usage', this.body(d));
        /* a report that the server will never take is not tried again */
        if (status !== 'ok' && status !== 'refused') d.sent = false;
      }
      const day = dayOf(this.now());
      this.state.days = this.state.days.filter((d) => !d.sent || d.day === day);
      this.save();
    })().finally(() => (this.sending = null));
    return this.sending;
  }

  /* 'ok', 'refused', 'busy' or 'offline' */
  async post(what, body) {
    try {
      const status = await this.send(`${this.address}/${what}`, JSON.stringify(body));
      return status < 300 ? 'ok' : status === 429 || status >= 500 ? 'busy' : 'refused';
    } catch (error) {
      console.warn(`Could not send ${what}: ${error.message}`);
      return 'offline';
    }
  }

  /* ---- feedback ---- */
  /* the last things that went wrong on the page, for a bug report. They stay here unless they are sent with one */
  failed(text) {
    const home = os.homedir();
    const plain = String(text).split(home).join('~').split(home.replaceAll('\\', '/')).join('~').slice(0, 400);
    this.errors = [...this.errors.filter((e) => e !== plain), plain].slice(-MOST_ERRORS);
  }
  details(more = {}) {
    return { version: this.version, system: `${this.system} ${os.release()} ${process.arch}`, ...more, errors: this.errors };
  }
  /* details are the ones the reader was shown, or nothing */
  async feedback({ kind, text, email, details }, more) {
    const words = String(text ?? '').trim();
    if (!this.offered || !words) return 'refused';
    /* no contact details of someone who may be a child */
    const mail = this.state.role === 'school' ? '' : String(email ?? '').trim();
    return this.post('feedback', {
      id: randomUUID(),
      kind: KINDS.includes(kind) ? kind : 'other',
      text: words.slice(0, MOST_TEXT),
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) && mail.length <= 200 ? mail : '',
      details: details ? this.details(more) : null,
    });
  }
}

const systemName = { win32: 'windows', darwin: 'mac' }[process.platform] || 'linux';

module.exports = { Reports, ADDRESS, FEATURES, ROLES, SUBJECTS, KINDS, asksFirst, systemName };
