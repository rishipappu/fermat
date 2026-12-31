/* The other end of src/reports.js: takes daily usage reports and feedback, and writes down how often each release was downloaded.
   It runs as a function on Neon, next to the database in schema.sql. It keeps no internet addresses and no headers, and
   answers nobody with what it has. README.md in this folder says how it is put in place. */

const ROLES = ['', 'school', 'undergraduate', 'graduate', 'faculty', 'researcher', 'professional', 'independent'];
const SUBJECTS = ['', 'math', 'statistics', 'physics', 'engineering', 'computing', 'economics', 'other'];
const REGIONS = [
  '',
  'us',
  'canada',
  'latin_america',
  'europe',
  'africa',
  'middle_east',
  'india',
  'china',
  'korea',
  'japan',
  'australia',
  'asia',
];
const SYSTEMS = ['windows', 'mac', 'linux'];
const KINDS = ['bug', 'idea', 'other'];
const STARTS = ['', 'new', 'update'];
const WEEKS = [0, 1, 2, 4, 8, 13, 26, 52];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}(-[a-z0-9.]{1,20})?$/;
const DAY = 24 * 60 * 60 * 1000;
const MOST_BYTES = 16 * 1024;
/* a stranger who finds the address can only fill a day, and not the database */
const MOST_REPORTS = 50000;
const MOST_FEEDBACK = 500;
const RELEASES = 'https://api.github.com/repos/rishipappu/fermat/releases?per_page=100';

/* Copies of feedback go out by mail when MAIL_KEY (of resend.com) and MAIL_TO are set as secrets of the function. The address is
   in no file, answer or log, and what is sent asks nobody to reply to it */
const MAIL = 'https://api.resend.com/emails';
const MAIL_FROM = 'Fermat <onboarding@resend.dev>';
/* the free plan takes 100 mails a day. Whatever is over this waits for the one mail of the daily run */
const MOST_MAILS = 60;

const text = (value, most) => typeof value === 'string' && value.length <= most;
const flag = (value) => typeof value === 'boolean';

/* a report in the form that is stored, or null when it is not one that Fermat makes */
export function usage(r, now = Date.now()) {
  const day = /^\d{4}-\d\d-\d\d$/.test(r?.day) ? Date.parse(r.day) : NaN;
  const counts = r?.counts && typeof r.counts === 'object' && !Array.isArray(r.counts) ? Object.entries(r.counts) : null;
  const good =
    UUID.test(r?.id) &&
    day > now - 60 * DAY &&
    day < now + 2 * DAY &&
    VERSION.test(r.version) &&
    SYSTEMS.includes(r.system) &&
    ROLES.includes(r.role) &&
    r.role !== 'school' &&
    SUBJECTS.includes(r.subject) &&
    /* Fermat 0.7 does not send one */
    REGIONS.includes(r.region ?? '') &&
    STARTS.includes(r.start) &&
    flag(r.week) &&
    flag(r.month) &&
    WEEKS.includes(r.weeks) &&
    counts &&
    counts.length <= 60 &&
    counts.every(([name, n]) => /^[a-z][a-z0-9_]{1,30}$/.test(name) && Number.isInteger(n) && n > 0 && n <= 9999);
  if (!good) return null;
  return [
    r.id,
    r.day,
    r.version,
    r.system,
    r.role,
    r.subject,
    r.start,
    r.week,
    r.month,
    r.weeks,
    JSON.stringify(Object.fromEntries(counts)),
    r.region ?? '',
  ];
}

export function feedback(f) {
  const details = f?.details ?? null;
  const good =
    UUID.test(f?.id) &&
    KINDS.includes(f.kind) &&
    text(f.text, 5000) &&
    f.text.trim() &&
    text(f.email, 200) &&
    (details === null || (typeof details === 'object' && JSON.stringify(details).length <= 6000));
  return good ? [f.id, f.kind, f.text, f.email, details && JSON.stringify(details)] : null;
}

/* one question to the database over HTTP, the way Neon's own driver asks it */
async function neon(query, params = []) {
  const url = process.env.DATABASE_URL;
  const host = new URL(url).hostname.replace(/^[^.]+/, 'api');
  const answer = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: { 'Neon-Connection-String': url, 'Neon-Raw-Text-Output': 'true', 'Neon-Array-Mode': 'true' },
    body: JSON.stringify({ query, params }),
  });
  if (!answer.ok) throw new Error(`The database answered ${answer.status}: ${(await answer.text()).slice(0, 300)}`);
  return (await answer.json()).rows;
}

const ADD_USAGE = `
  insert into usage_days (id, day, version, system, role, subject, start, first_this_week, first_this_month, weeks_since_start, counts, region)
  select $1::uuid, $2::date, $3::text, $4::text, $5::text, $6::text, $7::text, $8::boolean, $9::boolean, $10::int, $11::jsonb, $12::text
  where (select count(*) from usage_days where received_on = current_date) < ${MOST_REPORTS}
     or exists (select 1 from usage_days where id = $1::uuid)
  on conflict (id) do update set counts = excluded.counts, version = excluded.version, role = excluded.role, subject = excluded.subject, region = excluded.region
    where usage_days.day = excluded.day
  returning 1`;
const ADD_FEEDBACK = `
  insert into feedback (id, kind, text, email, details)
  select $1::uuid, $2::text, $3::text, nullif($4::text, ''), $5::jsonb
  where (select count(*) from feedback where received_at > now() - interval '1 day') < ${MOST_FEEDBACK}
     or exists (select 1 from feedback where id = $1::uuid)
  on conflict (id) do update set id = excluded.id
  returning 1`;
const ADD_DOWNLOADS = `
  insert into downloads (day, version, file, total)
  select current_date, version, file, total from jsonb_to_recordset($1::jsonb) as x(version text, file text, total int)
  on conflict (day, version, file) do update set total = excluded.total`;

/* takes feedback that was not mailed yet, so that nothing goes out twice. $1: one id, or null for all that is waiting */
const TAKE_MAIL = `
  update feedback set mailed_at = now()
  where id in (select id from feedback where mailed_at is null and ($1::uuid is null or id = $1::uuid) order by received_at limit 50)
    and ($1::uuid is null or (select count(*) from feedback where mailed_at > now() - interval '1 day') < ${MOST_MAILS})
  returning id, kind, text, coalesce(email, ''), coalesce(jsonb_pretty(details), ''), to_char(received_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI')`;
const UNTAKE_MAIL = `update feedback set mailed_at = null where id in (select jsonb_array_elements_text($1::jsonb)::uuid)`;
const TITLES = { bug: 'Bug report', idea: 'Idea', other: 'Feedback' };

/* Never fails: the message is safe in the database, and the daily run tries again */
async function mail(sql, get, env, id) {
  if (!env.MAIL_KEY || !env.MAIL_TO) return;
  let rows = [];
  try {
    rows = await sql(TAKE_MAIL, [id]);
    if (!rows.length) return;
    const one = rows.length === 1;
    const answer = await get(MAIL, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.MAIL_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: MAIL_FROM,
        to: [env.MAIL_TO],
        subject: one ? `Fermat: ${TITLES[rows[0][1]]}` : `Fermat: ${rows.length} messages`,
        text: rows
          .map(([, kind, words, email, details, at]) =>
            [
              `${TITLES[kind]}, ${at} UTC`,
              words,
              email
                ? `They left this address: ${email}\nIf you write to them, they see the address you write from.`
                : 'They left no address.',
              details,
            ]
              .filter(Boolean)
              .join('\n\n'),
          )
          .join('\n\n----------\n\n'),
      }),
      signal: AbortSignal.timeout(8000),
    });
    /* only the number: what the service says can have the address in it */
    if (!answer.ok) throw new Error(`The mail service answered ${answer.status}`);
  } catch (error) {
    console.error(`Could not mail feedback: ${error.message}`);
    if (rows.length) await sql(UNTAKE_MAIL, [JSON.stringify(rows.map(([one]) => one))]).catch((e) => console.error(e.message));
  }
}

/* once a day: the downloads that GitHub counted so far, and away with what is too old to keep */
async function daily(sql, get) {
  const answer = await get(RELEASES, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'fermat-reports' } });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  const rows = (await answer.json()).flatMap((release) =>
    release.assets
      .filter((a) => /\.(exe|dmg|zip|deb|AppImage)$/.test(a.name))
      .map((a) => ({ version: release.tag_name.replace(/^v/, ''), file: a.name, total: a.download_count })),
  );
  await sql(ADD_DOWNLOADS, [JSON.stringify(rows)]);
  await sql(`delete from usage_days where day < current_date - interval '14 months'`);
  await sql(`delete from feedback where received_at < now() - interval '2 years'`);
}

export const handler =
  (sql, get = fetch, env = process.env) =>
  async (request) => {
    const done = (status) => new Response(null, { status });
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return new Response('Fermat takes usage reports and feedback here.');
    if (request.method !== 'POST') return done(404);
    try {
      if (pathname === '/daily') {
        /* Neon takes this header off everything that does not come from its own clock */
        if (!request.headers.get('x-neon-trigger-invocation-id')) return done(401);
        await mail(sql, get, env, null);
        await daily(sql, get);
        return done(204);
      }
      const [read, add] = { '/usage': [usage, ADD_USAGE], '/feedback': [feedback, ADD_FEEDBACK] }[pathname] || [];
      if (!read) return done(404);
      const body = await request.text();
      if (body.length > MOST_BYTES) return done(413);
      let row = null;
      try {
        row = read(JSON.parse(body));
      } catch {}
      if (!row) return done(400);
      if (!(await sql(add, row)).length) return done(429);
      if (pathname === '/feedback') await mail(sql, get, env, row[0]);
      return done(204);
    } catch (error) {
      console.error(error.message);
      return done(503);
    }
  };

export default { fetch: handler(neon) };
