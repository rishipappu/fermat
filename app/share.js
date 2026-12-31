/* What Fermat tells its makers: the choices about it in the settings, and the feedback form. hello.js asks for them the first time.
   src/reports.js says what is sent. Nothing of this shows in a copy that has nowhere to send it. */
const Share = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const ROLES = {
    '': tr('I would rather not say'),
    school: tr('School student, before college'),
    undergraduate: tr('Undergraduate student'),
    graduate: tr('Graduate student'),
    faculty: tr('Teacher or faculty'),
    researcher: tr('Researcher'),
    professional: tr('Professional'),
    independent: tr('Hobbyist, learning on my own'),
  };
  const SUBJECTS = {
    '': tr('I would rather not say'),
    math: tr('Math'),
    statistics: tr('Statistics or data science'),
    physics: tr('Physics'),
    engineering: tr('Engineering'),
    computing: tr('Computer science'),
    economics: tr('Economics or finance'),
    other: tr('Something else'),
  };
  const options = (list) =>
    Object.entries(list)
      .map(([id, name]) => `<option value="${id}">${name}</option>`)
      .join('');
  const places = () =>
    Object.fromEntries(['', ...Object.keys(Policy.PLACES)].map((id) => [id, id ? tr(Policy.PLACES[id].name) : ROLES['']]));
  const field = (id, label, list) => `<label for="${id}">${label}</label><select id="${id}">${options(list)}</select>`;
  /* The same choices are in the first questions and in the settings. k: what their ids start with */
  const about = (k) =>
    field(`${k}-role`, tr('I am a… (optional)'), ROLES) + field(`${k}-subject`, tr('I mostly study or work in… (optional)'), SUBJECTS);
  const sharing = (k) =>
    /* HTML */ `${field(`${k}-place`, tr('I live in… (optional)'), places())}<label class="ck"
        ><input type="checkbox" id="${k}-on" aria-describedby="${k}-note" /> ${tr('Share usage data')}</label
      >
      <p class="tip" id="${k}-note"></p>`;
  const WHAT = /* HTML */ `<ul>
      <li>${tr('Which features you used on a day, and how often.')}</li>
      <li>
        ${tr('What you do, your subject and the part of the world you live in, if you said so. Countries in Europe are sent as “Europe”.')}
      </li>
      <li>${tr('Your version of Fermat, whether you use Windows, Mac or Linux, and about how many weeks you have had Fermat.')}</li>
    </ul>
    <p>
      ${tr('What Fermat calls you, your books, notes, labs and questions are never in it. Neither is a number that stays the same, so one day cannot be linked to the next. Reports are deleted after 14 months.')}
    </p>`;
  const NOTE = tr('You can change this at any time in Settings, under Privacy.');
  const ASK = tr('Fermat only shares this if you turn it on. You can change it at any time in Settings, under Privacy.');
  const SCHOOL = tr('Fermat does not collect usage data from school students, so this stays off.');

  document.body.insertAdjacentHTML(
    'beforeend',
    /* HTML */ `<dialog id="fb" class="asks" aria-labelledby="fbh">
      <form method="dialog">
        <h2 id="fbh">${tr('Send feedback')}</h2>
        <label for="fb-kind">${tr('What is it about?')}</label
        ><select id="fb-kind">
          <option value="bug">${tr('Something does not work')}</option>
          <option value="idea">${tr('An idea or a request')}</option>
          <option value="other">${tr('Something else')}</option>
        </select>
        <label for="fb-text" id="fb-ask"></label><textarea id="fb-text" rows="5" maxlength="5000"></textarea>
        <div id="fb-mail">
          <label for="fb-email">${tr('Your email address, if you would like an answer (optional)')}</label
          ><input id="fb-email" type="email" maxlength="200" autocomplete="email" />
        </div>
        <div id="fb-more">
          <label class="ck"><input type="checkbox" id="fb-with" checked /> ${tr('Include technical details')}</label>
          <details>
            <summary>${tr('See the details')}</summary>
            <pre id="fb-what" tabindex="0"></pre>
          </details>
        </div>
        <p class="tip">
          ${tr('Your feedback goes to the people who make Fermat and is deleted after two years. Please leave out anything private.')}
        </p>
        <p class="note" id="fb-note" role="status"></p>
        <div class="end">
          <button type="button" class="ghost" id="fb-no">${tr('Cancel')}</button
          ><button type="submit" class="pri" id="fb-yes">${tr('Send')}</button>
        </div>
      </form>
    </dialog>`,
  );
  $('sharing').insertAdjacentHTML(
    'beforeend',
    `<h3 class="lab">${tr('Usage data')}</h3>${sharing('shs')}<details><summary>${tr('What is shared')}</summary>${WHAT}<div id="shs-last"></div></details>`,
  );
  $('aboutyou').innerHTML = about('shs');

  let now = { offered: false };
  /* fits the switch to the answers beside it, and explains it */
  function fit(k, on) {
    const school = $(`${k}-role`).value === 'school';
    $(`${k}-on`).disabled = school;
    $(`${k}-on`).checked = on && !school;
    $(`${k}-note`).textContent = school ? SCHOOL : k === 'shs' ? '' : on ? NOTE : ASK;
  }
  function fill(k, on) {
    for (const what of ['role', 'subject', 'place']) $(`${k}-${what}`).value = now[what];
    fit(k, on);
  }
  const status = async () => (now = await Fermat.share.status());
  const answer = async (k) =>
    (now = await Fermat.share.answer({
      on: $(`${k}-on`).checked,
      role: $(`${k}-role`).value,
      subject: $(`${k}-subject`).value,
      place: $(`${k}-place`).value,
    }));

  /* ---- the settings ---- */
  const last = () => {
    $('shs-last').innerHTML = now.last
      ? `<p>${tr('Today’s report, as it is sent:')}</p><pre tabindex="0">${esc(JSON.stringify(now.last, null, 2))}</pre>`
      : '';
  };
  async function draw() {
    now = await Fermat.share.status();
    for (const el of document.querySelectorAll('[data-share]')) el.hidden = (el.dataset.share === 'yes') !== now.offered;
    fill('shs', now.on);
    last();
  }
  for (const what of ['role', 'subject', 'place', 'on'])
    $(`shs-${what}`).addEventListener('change', async () => {
      fit('shs', $('shs-on').checked);
      await answer('shs');
      last();
    });

  /* ---- feedback ---- */
  const QUESTIONS = {
    bug: tr('What happened, and what did you expect?'),
    idea: tr('What would you like Fermat to do?'),
    other: tr('What would you like to say?'),
  };
  const kind = () => {
    $('fb-ask').textContent = QUESTIONS[$('fb-kind').value];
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
      if (!$('fb-text').value.trim()) return (say(tr('Write something first.'), true), $('fb-text').focus());
      $('fb-yes').disabled = true;
      say(tr('Sending…'));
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
            ? tr('This could not be sent. Check your connection, then try again. What you wrote stays here.')
            : tr('This could not be sent right now. Try again later. What you wrote stays here until you close Fermat.'),
          true,
        );
      $('fb-text').value = '';
      $('fb').close();
      toast(tr('Thank you. Your feedback was sent.'));
    });
  $('fbb').onclick = $('fbab').onclick = feedback;

  Settings.onshow.about = Settings.onshow.you = draw;
  const before = Settings.onshow.privacy;
  Settings.onshow.privacy = () => (before(), draw());
  draw();
  return { WHAT, about, sharing, fit, fill, status, answer, feedback };
})();
