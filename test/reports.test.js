const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Reports, FEATURES, ROLES, SUBJECTS, PLACES, REGIONS, SWITCHED_ON, asksFirst, whereabouts } = require('../src/reports');
const { tempDir } = require('./helpers');

const server = import('../server/index.mjs');

/* a copy of Fermat whose reports go straight to the server's own checks */
async function copy({ status = 204, ...options } = {}) {
  const { usage, feedback } = await server;
  const sent = [];
  const clock = { now: new Date('2026-12-30T12:00:00') };
  const file = path.join(await tempDir(), 'usage-data.json');
  const net = { status };
  const make = () =>
    new Reports(file, {
      address: 'https://reports.example',
      version: '0.7.0',
      system: 'windows',
      country: 'US',
      zone: 'America/Phoenix',
      isNew: true,
      now: () => clock.now,
      send: async (address, body) => {
        if (net.status === 'offline') throw new Error('No connection');
        const [, what] = /example\/(\w+)$/.exec(address);
        const value = JSON.parse(body);
        const row = what === 'usage' ? usage(value, clock.now.getTime()) : feedback(value);
        assert.ok(row, `the server takes ${body}`);
        sent.push({ what, ...value });
        return net.status;
      },
      ...options,
    });
  return { r: make(), make, sent, clock, net, file };
}
const settled = (r) => r.sending || Promise.resolve();

test('nothing is counted or sent before the question is answered, or after a no', async () => {
  const { r, sent, file } = await copy();
  r.count('proof');
  await r.flush();
  assert.equal(sent.length, 0);
  await assert.rejects(fs.access(file));
  r.answer({ on: false, role: 'faculty', subject: 'math' });
  r.count('proof');
  await r.flush();
  assert.equal(sent.length, 0);
  assert.deepEqual(r.state.days, []);
});

test('sends an install at once, and a day again when more was counted', async () => {
  const { r, sent } = await copy();
  r.answer({ on: true, role: 'graduate', subject: 'math' });
  await settled(r);
  assert.equal(sent.length, 1);
  assert.deepEqual(
    { ...sent[0], id: '' },
    {
      what: 'usage',
      id: '',
      day: '2026-12-30',
      version: '0.7.0',
      system: 'windows',
      role: 'graduate',
      subject: 'math',
      region: '',
      start: 'new',
      week: true,
      month: true,
      weeks: 0,
      counts: {},
    },
  );
  r.count('proof');
  r.count('proof');
  r.count('the title of a book');
  await r.flush();
  assert.deepEqual(sent[1].counts, { proof: 2 });
  assert.equal(sent[1].id, sent[0].id);
  await r.flush();
  assert.equal(sent.length, 2);
  clearTimeout(r.soon);
});

test('the number of a report is new each day, and each week and month is marked once', async () => {
  const { r, sent, clock } = await copy();
  r.answer({ on: true });
  await settled(r);
  for (const day of ['2026-12-31', '2027-01-01', '2027-01-04', '2027-01-25']) {
    clock.now = new Date(`${day}T09:00:00`);
    r.count('open_book');
    await r.flush();
  }
  clearTimeout(r.soon);
  assert.equal(new Set(sent.map((s) => s.id)).size, 5);
  assert.deepEqual(
    sent.map((s) => [s.start, s.week, s.month, s.weeks]),
    [
      ['new', true, true, 0],
      ['', false, false, 0],
      ['', false, true, 0],
      ['', true, false, 1],
      ['', true, false, 4],
    ],
  );
});

test('keeps what could not be sent, also when Fermat closes, and forgets it when sharing is turned off', async () => {
  const { r, make, sent, net, clock } = await copy({ status: 'offline' });
  r.answer({ on: true });
  await settled(r);
  r.count('whiteboard');
  await r.flush();
  clearTimeout(r.soon);
  net.status = 204;
  clock.now = new Date('2026-12-31T09:00:00');
  const next = make();
  assert.equal(next.on, true);
  await next.flush();
  assert.deepEqual(
    sent.map((s) => s.counts),
    [{ whiteboard: 1 }],
  );
  net.status = 'offline';
  next.count('proof');
  clearTimeout(next.soon);
  next.answer({ on: false });
  net.status = 204;
  await next.flush();
  assert.equal(sent.length, 1);
});

test('collects nothing from school students, and no email address', async () => {
  const { r, sent } = await copy();
  assert.equal(r.answer({ on: true, role: 'school', subject: 'math' }).on, false);
  r.count('proof');
  await r.flush();
  assert.equal(sent.length, 0);
  assert.equal(await r.feedback({ kind: 'idea', text: 'More graphs', email: 'kid@example.com' }), 'ok');
  assert.equal(sent[0].email, '');
});

test('a bug report has the details only when they were left in, without the name of the home folder', async () => {
  const { r, sent, net } = await copy();
  r.failed(`Could not open ${path.join(require('node:os').homedir(), 'Books', 'a.pdf')}`);
  await r.feedback({ kind: 'bug', text: ' It stops. ', email: 'not an address', details: true }, { gpu: true });
  await r.feedback({ kind: 'bug', text: 'Again', email: 'a@example.com', details: false });
  assert.equal(sent[0].text, 'It stops.');
  assert.equal(sent[0].email, '');
  assert.match(sent[0].details.errors[0], /^Could not open ~/);
  assert.equal(sent[1].details, null);
  assert.equal(sent[1].email, 'a@example.com');
  assert.equal(await r.feedback({ kind: 'bug', text: '  ' }), 'refused');
  net.status = 'offline';
  assert.equal(await r.feedback({ kind: 'bug', text: 'x' }), 'offline');
});

test('without an address there is nothing to answer, count or send', async () => {
  const { r, sent } = await copy({ address: '' });
  assert.equal(r.answer({ on: true }).offered, false);
  r.count('proof');
  assert.equal(await r.feedback({ kind: 'bug', text: 'x' }), 'refused');
  assert.equal(sent.length, 0);
});

test('people are asked first, but not where the switch may start turned on', () => {
  for (const [country, zone, first] of [
    ['US', 'America/New_York', false],
    ['IN', 'Asia/Kolkata', true],
    ['US', 'Asia/Kolkata', true],
    ['CA', 'America/Toronto', true],
    ['BR', 'America/Sao_Paulo', true],
    ['AU', 'Australia/Sydney', false],
    ['JP', 'Asia/Tokyo', false],
    ['DE', 'America/New_York', true],
    ['US', 'Europe/Paris', true],
    ['GB', 'Europe/London', true],
    ['', 'UTC', true],
    ['', 'America/Phoenix', false],
  ])
    assert.equal(asksFirst(country, zone), first, `${country} ${zone}`);
});

test('the server refuses what Fermat would not send, and says nothing about what it has', async () => {
  const { handler, usage } = await server;
  const asked = [];
  let room = true;
  const answer = handler(
    async (query, params) => (asked.push({ query, params }), room ? [[1]] : []),
    async () =>
      Response.json([
        {
          tag_name: 'v0.7.0',
          assets: [
            { name: 'Fermat-Setup.exe', download_count: 7 },
            { name: 'latest.yml', download_count: 90 },
          ],
        },
      ]),
  );
  const call = async (where, body, headers) =>
    (
      await answer(
        new Request(`https://x.example${where}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers }),
      )
    ).status;
  const good = {
    id: '3f2b8a52-6d0e-4a63-9d4e-0b5b7a1c2d3e',
    day: new Date().toISOString().slice(0, 10),
    version: '0.7.0',
    system: 'mac',
    role: '',
    subject: '',
    start: '',
    week: false,
    month: false,
    weeks: 0,
    counts: { proof: 1 },
  };
  assert.equal(await call('/usage', good), 204);
  for (const bad of [
    { day: '2020-01-01' },
    { id: 'me' },
    { role: 'school' },
    { role: 'king' },
    { region: 'Paris' },
    { counts: { proof: -1 } },
    { counts: { 'My book': 1 } },
    { weeks: 3 },
    { version: '<b>' },
  ])
    assert.equal(await call('/usage', { ...good, ...bad }), 400, JSON.stringify(bad));
  assert.equal(await call('/usage', 'no JSON'), 400);
  assert.equal(await call('/feedback', { ...good, kind: 'bug', text: 'x'.repeat(20000) }), 413);
  assert.equal(await call('/other', good), 404);
  assert.equal(await call('/daily', {}), 401);
  assert.equal(asked.length, 1);
  assert.equal(await call('/daily', {}, { 'x-neon-trigger-invocation-id': 'a' }), 204);
  assert.deepEqual(JSON.parse(asked[1].params[0]), [{ version: '0.7.0', file: 'Fermat-Setup.exe', total: 7 }]);
  room = false;
  assert.equal(await call('/usage', good), 429);
  assert.equal((await answer(new Request('https://x.example/usage'))).status, 404);
  /* both ends know the same names */
  for (const role of ROLES.filter((x) => x !== 'school'))
    for (const subject of SUBJECTS)
      for (const region of REGIONS)
        assert.ok(usage({ ...good, role, subject, region, counts: Object.fromEntries(FEATURES.map((f) => [f, 1])) }));
});

test('finds the part of the world, and sends no more than that', async () => {
  for (const [country, zone, place] of [
    ['US', 'Asia/Kolkata', 'india'],
    ['US', 'Europe/London', 'uk'],
    ['US', 'Europe/Kyiv', 'europe'],
    ['DE', '', 'eu'],
    ['', 'America/Phoenix', 'us'],
    ['', 'UTC', ''],
    ['', 'Not/AZone', ''],
  ])
    assert.equal(whereabouts(country, zone).place, place, `${country} ${zone}`);
  const { r, sent } = await copy({ country: 'CH', zone: 'Europe/Zurich' });
  assert.equal(r.status().place, 'switzerland');
  assert.equal(r.status().asksFirst, true);
  r.answer({ on: true, place: 'switzerland' });
  await settled(r);
  assert.equal(sent[0].region, 'europe');
  r.answer({ on: true, place: '' });
  assert.equal(r.status().place, '');
  assert.equal(r.status().last.region, '');
});

test('someone who agreed before the place was asked for does not send it', async () => {
  const { r, make, file } = await copy();
  r.answer({ on: true, place: 'us' });
  await settled(r);
  const old = JSON.parse(await fs.readFile(file, 'utf8'));
  delete old.place;
  await fs.writeFile(file, JSON.stringify(old));
  const next = make();
  assert.equal(next.on, true);
  assert.equal(next.status().place, '');
  assert.equal(next.status().last.region, '');
});

test('the privacy policy knows the same places, and the website has the same one', async () => {
  const Policy = require('../app/policy');
  assert.deepEqual(Object.keys(Policy.PLACES).sort(), PLACES.filter(Boolean).sort());
  assert.deepEqual(PLACES.filter((p) => !Policy.asksFirst(p)).sort(), [...SWITCHED_ON].sort());
  const { page, FILE } = await import('../scripts/policy.mjs');
  const { format, resolveConfig } = await import('prettier');
  assert.equal(
    await fs.readFile(FILE, 'utf8'),
    await format(page(), { ...(await resolveConfig(FILE)), parser: 'html' }),
    'run npm run policy',
  );
});

test('mails a copy of feedback once, and keeps the address to itself', async () => {
  const { handler } = await server;
  const env = { MAIL_KEY: 'key', MAIL_TO: 'maker@example.org' };
  const id = '3f0e8a52-5b0c-4c39-9f0e-0a4b8f6f1d11';
  const waiting = [id, 'bug', 'It stops.', 'reader@example.org', '', '2027-01-01 10:00'];
  const mails = [];
  let taken = false;
  let status = 200;
  const sql = async (query) => {
    if (/set mailed_at = null/.test(query)) taken = false;
    else if (/set mailed_at = now/.test(query)) return taken ? [] : ((taken = true), [waiting]);
    return [[1]];
  };
  const get = async (address, options) => (mails.push({ address, ...options }), new Response('maker@example.org', { status }));
  const said = [];
  const { error } = console;
  console.error = (line) => said.push(line);
  try {
    const post = (settings) =>
      handler(
        sql,
        get,
        settings,
      )(
        new Request('https://reports.example/feedback', {
          method: 'POST',
          body: JSON.stringify({ id, kind: 'bug', text: 'It stops.', email: 'reader@example.org', details: null }),
        }),
      );
    assert.equal((await post({})).status, 204);
    assert.equal(mails.length, 0);
    /* a mail that fails is no problem of the reader, and is tried again */
    status = 403;
    assert.equal((await post(env)).status, 204);
    assert.equal(taken, false);
    status = 200;
    const answer = await post(env);
    assert.equal(answer.status, 204);
    assert.equal(await answer.text(), '');
    await post(env);
    assert.equal(mails.length, 2);
    const sent = JSON.parse(mails[1].body);
    assert.deepEqual(sent.to, ['maker@example.org']);
    assert.match(sent.text, /It stops\.[^]*reader@example\.org/);
    assert.ok(!('reply_to' in sent) && !('cc' in sent) && !('bcc' in sent));
    assert.doesNotMatch(said.join(), /example\.org/);
  } finally {
    console.error = error;
  }
});
