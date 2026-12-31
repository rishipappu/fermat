/* The first questions: what to call the reader, what they do, where they live, and whether they share usage data. The answers
   choose the tour of the tutorial and the rules on usage data. The name is also saved in the labs of the reader (src/labs.js), but
   src/reports.js never sees it. Someone who updates from a version that did not ask gets the same questions, without the tour. */
const Hello = (() => {
  const $ = (id) => document.getElementById(id);
  document.body.insertAdjacentHTML(
    'beforeend',
    /* HTML */ `<dialog id="hi" class="asks" aria-labelledby="hih">
        <form method="dialog" id="hi1">
          <h2 id="hih" tabindex="-1">${tr('Welcome to Fermat')}</h2>
          <p>${tr('Tell Fermat a little about yourself, so it can show you what you will use most. You can skip any question.')}</p>
          <label for="hi-lang">${tr('Language')}</label
          ><select id="hi-lang"></select>
          <label for="hi-name">${tr('What should Fermat call you? (optional)')}</label
          ><input id="hi-name" maxlength="40" autocomplete="off" aria-describedby="hi-namen" />
          <p class="tip" id="hi-namen">
            ${tr(
              'Fermat greets you with it, and saves it in the version history of labs you make or change. Anyone you send a lab to can see it there. It is never part of usage data.',
            )}
          </p>
          ${Share.about('hi')}
          <div class="end"><button class="pri" id="hi-next">${tr('Continue')}</button></div>
        </form>
        <form method="dialog" id="hi2" hidden>
          <h2 id="hih2" tabindex="-1">${tr('Help improve Fermat')}</h2>
          <p>
            ${tr(
              'Fermat can tell the people who make it which features you use, so they know what to work on. It never says who you are or what you read, write or ask.',
            )}
          </p>
          ${Share.sharing('hi')}
          <details>
            <summary>${tr('What is shared')}</summary>
            ${Share.WHAT}
          </details>
          <p><button type="button" class="link" id="hi-policy">${tr('Read the privacy policy')}</button></p>
          <div class="end">
            <button type="button" class="ghost" id="hi-back">${tr('Back')}</button><button class="pri" id="hi-go">${tr('Continue')}</button>
          </div>
        </form>
        <form method="dialog" id="hi3" hidden>
          <h2 id="hih3" tabindex="-1"></h2>
          <p>
            ${tr(
              'A short tour shows you around, with a real textbook to try things on. It takes a few minutes. Nothing you do in it changes your own books, labs or settings.',
            )}
          </p>
          <div class="end">
            <button type="button" class="ghost" id="hi-skip">${tr('Skip for now')}</button
            ><button class="pri" id="hi-tour">${tr('Start the tour')}</button>
          </div>
        </form>
      </dialog>
      <dialog id="policy" class="asks" aria-labelledby="poh">
        <form method="dialog">
          <h2 id="poh" tabindex="-1">${tr('Privacy policy')}</h2>
          <label for="po-place">${tr('Show the rules for')}</label
          ><select id="po-place"></select>
          ${LANGUAGE === 'en' ? '' : `<p class="tip">${tr('The privacy policy is only in English for now.')}</p>`}
          <div id="pob" lang="en"></div>
          <div class="end"><button class="pri" value="ok">${tr('Close')}</button></div>
        </form>
      </dialog>`,
  );

  /* ---- the privacy policy ---- */
  $('po-place').innerHTML = $('hi-place').innerHTML;
  $('po-place').options[0].textContent = tr('Another place');
  const drawPolicy = () => ($('pob').innerHTML = Policy.html($('po-place').value));
  $('po-place').addEventListener('change', drawPolicy);
  function policy(place) {
    $('po-place').value = place;
    drawPolicy();
    $('policy').showModal();
    $('policy').scrollTop = 0;
    $('poh').focus();
  }
  $('policyb').onclick = () => policy($('shs-place').value);
  $('hi-policy').onclick = () => policy($('hi-place').value);

  /* ---- the name ---- */
  const called = () => Prefs.get('name').trim();
  const greet = () =>
    ($('wh').textContent = called() ? tr('What would you like to open, {name}?', { name: called() }) : tr('What would you like to open?'));
  Prefs.onChange(greet);
  greet();

  /* ---- the questions ---- */
  let now = {};
  /* what the reader chose on the switch, or null while it still follows the place */
  let wanted = null;
  const usual = () => ($('hi-place').value === now.place ? !now.asksFirst : !Policy.asksFirst($('hi-place').value));
  const fit = () => Share.fit('hi', wanted ?? usual());
  function page(n) {
    for (const k of [1, 2, 3]) $(`hi${k}`).hidden = k !== n;
    const h = $('hi').querySelector(`#hi${n} h2`);
    $('hi').setAttribute('aria-labelledby', h.id);
    $('hi').scrollTop = 0;
    h.focus();
  }
  /* Escape leaves the questions for another day, and until they are answered nothing is collected */
  async function ask() {
    now = await Share.status();
    if (now.answered || $('hi').open) return;
    wanted = null;
    $('hi-name').value = called();
    Share.fill('hi', usual());
    /* another language opens the page again, and what was filled in before that comes back */
    const kept = JSON.parse(sessionStorage.getItem('hello') || '{}');
    sessionStorage.removeItem('hello');
    for (const [id, value] of Object.entries(kept)) $(id).value = value;
    $('hi').showModal();
    page(1);
    if (kept['hi-lang']) $('hi-lang').focus();
  }
  async function done() {
    const name = $('hi-name').value.trim();
    if (name !== called()) Prefs.set('name', name);
    await Share.answer('hi');
    if (!now.isNew) return $('hi').close();
    $('hih3').textContent = name ? tr('You are all set, {name}', { name }) : tr('You are all set');
    page(3);
  }
  const on = (id, run) => $(id).addEventListener('submit', (e) => (e.preventDefault(), run()));
  on('hi1', () => (now.offered ? (fit(), page(2)) : done()));
  on('hi2', done);
  on('hi3', () => {
    $('hi').close();
    Fermat.learn('tour');
  });
  for (const [id, name] of Object.entries(globalThis.Words.languages)) $('hi-lang').add(new Option(name, id, false, id === LANGUAGE));
  $('hi-lang').addEventListener('change', () => {
    const filled = ['hi-lang', 'hi-name', 'hi-role', 'hi-subject'].map((id) => [id, $(id).value]);
    sessionStorage.setItem('hello', JSON.stringify(Object.fromEntries(filled)));
    Prefs.set('language', $('hi-lang').value);
  });
  $('hi-back').onclick = () => page(1);
  $('hi-skip').onclick = () => $('hi').close();
  $('hi-place').addEventListener('change', fit);
  $('hi-on').addEventListener('change', () => ((wanted = $('hi-on').checked), fit()));
  return { ask, policy };
})();
