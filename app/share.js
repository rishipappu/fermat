/* What Fermat tells its makers: the question that it asks once, the same choice in the settings, and the feedback form.
   src/reports.js says what is sent. Nothing of this shows in a copy that has nowhere to send it. */
const Share = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const ROLES = {
    '': 'I would rather not say',
    school: 'School student, before college',
    undergraduate: 'Undergraduate student',
    graduate: 'Graduate student',
    faculty: 'Teacher or faculty',
    researcher: 'Researcher',
    professional: 'Professional',
    independent: 'Learning on my own',
  };
  const SUBJECTS = {
    '': 'I would rather not say',
    math: 'Math',
    statistics: 'Statistics or data science',
    physics: 'Physics',
    engineering: 'Engineering',
    computing: 'Computer science',
    economics: 'Economics or finance',
    other: 'Something else',
  };
  const options = (list) =>
    Object.entries(list)
      .map(([id, name]) => `<option value="${id}">${name}</option>`)
      .join('');
  /* the same choice is in the question and in the settings. k: what its ids start with */
  const fields = (k) =>
    /* HTML */ `<label for="${k}-role">I am a… (optional)</label
      ><select id="${k}-role">
        ${options(ROLES)}</select
      ><label for="${k}-subject">I mostly study or work in… (optional)</label
      ><select id="${k}-subject">
        ${options(SUBJECTS)}</select
      ><label class="ck"><input type="checkbox" id="${k}-on" aria-describedby="${k}-note" /> Share usage data</label>
      <p class="tip" id="${k}-note"></p>`;
  const WHAT = /* HTML */ `<ul>
      <li>Which features you used on a day, and how often.</li>
      <li>Your two answers here, if you gave them.</li>
      <li>Your version of Fermat, whether you use Windows, Mac or Linux, and about how many weeks you have had Fermat.</li>
    </ul>
    <p>
      Your name, books, notes, labs and questions are never in it. Neither is a number that stays the same, so one day cannot be linked to
      the next. Reports are deleted after 14 months.
    </p>`;
  const NOTE = 'You can change this at any time in Settings, under Privacy.';
  const SCHOOL = 'Fermat does not collect usage data from school students, so this stays off.';

  document.body.insertAdjacentHTML(
    'beforeend',
    /* HTML */ `<dialog id="shareq" class="asks" aria-labelledby="shqh">
        <form method="dialog">
          <h2 id="shqh">Help improve Fermat</h2>
          <p>
            Fermat can tell the people who make it which features you use, so they know what to work on. It never says who you are or what
            you read, write or ask.
          </p>
          ${fields('shq')}
          <details>
            <summary>What is shared</summary>
            ${WHAT}
          </details>
          <div class="end"><button class="pri" value="ok">Continue</button></div>
        </form>
      </dialog>
      <dialog id="fb" class="asks" aria-labelledby="fbh">
        <form method="dialog">
          <h2 id="fbh">Send feedback</h2>
          <label for="fb-kind">What is it about?</label
          ><select id="fb-kind">
            <option value="bug">Something does not work</option>
            <option value="idea">An idea or a request</option>
            <option value="other">Something else</option>
          </select>
          <label for="fb-text" id="fb-ask"></label><textarea id="fb-text" rows="5" maxlength="5000"></textarea>
          <div id="fb-mail">
            <label for="fb-email">Your email address, if you would like an answer (optional)</label
            ><input id="fb-email" type="email" maxlength="200" autocomplete="email" />
          </div>
          <div id="fb-more">
            <label class="ck"><input type="checkbox" id="fb-with" checked /> Include technical details</label>
            <details>
              <summary>See the details</summary>
              <pre id="fb-what" tabindex="0"></pre>
            </details>
          </div>
          <p class="tip">
            Your feedback goes to the people who make Fermat and is deleted after two years. Please leave out anything private.
          </p>
          <p class="note" id="fb-note" role="status"></p>
          <div class="end">
            <button type="button" class="ghost" id="fb-no">Cancel</button><button type="submit" class="pri" id="fb-yes">Send</button>
          </div>
        </form>
      </dialog>`,
  );
  $('sharing').insertAdjacentHTML(
    'beforeend',
    `<h3 class="lab">Usage data</h3>${fields('shs')}<details><summary>What is shared</summary>${WHAT}<div id="shs-last"></div></details>`,
  );

  let now = { offered: false };
  /* fits the switch to the answer above it, and explains it */
  function fit(k, on) {
    const school = $(`${k}-role`).value === 'school';
    $(`${k}-on`).disabled = school;
    $(`${k}-on`).checked = on && !school;
    $(`${k}-note`).textContent = school ? SCHOOL : k === 'shq' ? NOTE : '';
  }
  function fill(k, on) {
    $(`${k}-role`).value = now.role;
    $(`${k}-subject`).value = now.subject;
    fit(k, on);
  }
  const answer = async (k) =>
    (now = await Fermat.share.answer({ on: $(`${k}-on`).checked, role: $(`${k}-role`).value, subject: $(`${k}-subject`).value }));

  /* ---- the question ---- */
  /* It waits for the tutorial. Escape leaves it for another day, and until it is answered nothing is collected */
  let wanted = true;
  async function ask() {
    now = await Fermat.share.status();
    if (!now.offered || now.answered || now.learning || $('shareq').open) return;
    wanted = !now.asksFirst;
    fill('shq', wanted);
    $('shareq').returnValue = '';
    $('shareq').showModal();
    $('shqh').scrollIntoView();
  }
  $('shq-role').addEventListener('change', () => fit('shq', wanted));
  $('shq-on').addEventListener('change', () => (wanted = $('shq-on').checked));
  $('shareq').addEventListener('close', () => $('shareq').returnValue === 'ok' && answer('shq'));
  Fermat.onLearned(ask);

  /* ---- the settings ---- */
  const last = () => {
    $('shs-last').innerHTML = now.last
      ? `<p>Today’s report, as it is sent:</p><pre tabindex="0">${esc(JSON.stringify(now.last, null, 2))}</pre>`
      : '';
  };
  async function draw() {
    now = await Fermat.share.status();
    for (const el of document.querySelectorAll('[data-share]')) el.hidden = (el.dataset.share === 'yes') !== now.offered;
    fill('shs', now.on);
    last();
  }
  for (const what of ['role', 'subject', 'on'])
    $(`shs-${what}`).addEventListener('change', async () => {
      fit('shs', $('shs-on').checked);
      await answer('shs');
      last();
    });

  /* ---- feedback ---- */
  const ASK = {
    bug: 'What happened, and what did you expect?',
    idea: 'What would you like Fermat to do?',
    other: 'What would you like to say?',
  };
  const kind = () => {
    $('fb-ask').textContent = ASK[$('fb-kind').value];
    $('fb-more').hidden = $('fb-kind').value !== 'bug';
  };
  const say = (text, bad = false) => {
    $('fb-note').textContent = text;
    $('fb-note').classList.toggle('bad', bad);
  };
  async function feedback() {
    now = await Fermat.share.status();
    if (!now.offered || $('fb').open) return;
    kind();
    say('');
    $('fb-mail').hidden = now.role === 'school';
    $('fb-what').textContent = JSON.stringify(await Fermat.share.details(), null, 2);
    $('fb').showModal();
    $('fb-text').focus();
  }
  $('fb-kind').addEventListener('change', kind);
  $('fb-text').addEventListener('input', () => say(''));
  $('fb-no').onclick = () => $('fb').close();
  $('fb')
    .querySelector('form')
    .addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!$('fb-text').value.trim()) return (say('Write something first.', true), $('fb-text').focus());
      $('fb-yes').disabled = true;
      say('Sending…');
      const bug = $('fb-kind').value === 'bug';
      const result = await Fermat.share.feedback({
        kind: $('fb-kind').value,
        text: $('fb-text').value,
        email: $('fb-mail').hidden ? '' : $('fb-email').value,
        details: bug && $('fb-with').checked,
      });
      $('fb-yes').disabled = false;
      if (result !== 'ok')
        return say(
          result === 'offline'
            ? 'This could not be sent. Check your connection, then try again. What you wrote stays here.'
            : 'This could not be sent right now. Try again later. What you wrote stays here until you close Fermat.',
          true,
        );
      $('fb-text').value = '';
      $('fb').close();
      toast('Thank you. Your feedback was sent.');
    });
  $('fbb').onclick = $('fbab').onclick = feedback;

  Settings.onshow.about = draw;
  const before = Settings.onshow.privacy;
  Settings.onshow.privacy = () => (before(), draw());
  draw();
  return { ask, feedback };
})();
