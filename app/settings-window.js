/* The settings window, for the Reader and the Lab together. data-pref: the choice in Prefs that a field holds */
document.body.insertAdjacentHTML(
  'beforeend',
  /* HTML */ ` <dialog id="settings" aria-labelledby="sth">
    <form method="dialog" id="setf">
      <div class="top">
        <h2 id="sth">Settings</h2>
        <button class="x0" value="close" aria-label="Close settings" title="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <nav aria-label="Settings">
        <button type="button" data-part="you">You</button>
        <button type="button" data-part="looks">Appearance</button>
        <button type="button" data-part="answers">Answers</button>
        <button type="button" data-part="usage">Usage</button>
        <button type="button" data-part="reads">Reader</button>
        <button type="button" data-part="works">Lab</button>
        <button type="button" data-part="editor">LaTeX editor</button>
        <button type="button" data-part="folders">Folders</button>
        <button type="button" data-part="keys">Shortcuts</button>
        <button type="button" data-part="privacy">Privacy</button>
        <button type="button" data-part="backup">Backup</button>
        <button type="button" data-part="about">About</button>
      </nav>
      <div id="parts">
        <section id="you" aria-label="You">
          <label for="s-called">What Fermat calls you (optional)</label
          ><input id="s-called" data-pref="called" maxlength="40" autocomplete="off" aria-describedby="s-calledn" />
          <p class="tip" id="s-calledn">This stays on this computer. It is not sent with questions, usage data or feedback.</p>
          <div id="aboutyou"></div>
          <p class="tip" id="aboutyoun">
            These choose the tour of Fermat that fits you. They are only sent if you share usage data, which is under Privacy.
          </p>
        </section>
        <section id="looks" aria-label="Appearance">
          <label for="s-lang">Language</label
          ><select id="s-lang" data-pref="language" aria-describedby="s-langn"></select>
          <p class="tip" id="s-langn">
            For the app and for Fermat’s answers. Your books and documents stay in the language they are written in.
          </p>
          <label for="look">Appearance</label
          ><select id="look">
            <option value="auto">Match this device</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
          <label for="opens">When Fermat opens</label
          ><select id="opens">
            <option value="last">Open what I used last</option>
            <option value="reader">Open the Reader</option>
            <option value="lab">Open the Lab</option>
          </select>
          <label for="s-display">Display</label
          ><select id="s-display" data-pref="display" aria-describedby="s-displayn">
            <option value="borderless">Borderless windowed</option>
            <option value="windowed">Windowed</option>
            <option value="fullscreen">Fullscreen</option>
          </select>
          <p class="tip" id="s-displayn">
            Borderless has no title bar, so drag the top bar to move the window and its edges to resize it. Fullscreen also covers the
            taskbar.
          </p>
          <label for="s-text">Size of text and buttons</label
          ><select id="s-text" data-pref="text" aria-describedby="s-textn">
            <option value="0.9">Small</option>
            <option value="1">Regular</option>
            <option value="1.1">Large</option>
            <option value="1.25">Larger</option>
            <option value="1.5">Largest</option>
          </select>
          <p class="tip" id="s-textn">For menus, chats and the rest of the app. The pages of a book have their own zoom.</p>
          <label class="ck"><input type="checkbox" data-pref="calm" aria-describedby="s-calmn" /> Reduce motion</label>
          <p class="tip" id="s-calmn">
            Turns off animations, such as the fade between the Reader and the Lab. They are also off if your device asks for that.
          </p>
          <fieldset id="themes">
            <legend>Themes</legend>
            <p class="tip">Each preview shows the light version, then the dark one.</p>
            <div></div>
          </fieldset>
          <div class="pair">
            <div>
              <label for="hl">Highlight color</label
              ><select id="hl">
                <button><selectedcontent></selectedcontent></button>
                <option value="yellow"><i data-hl="yellow" aria-hidden="true"></i><span>Yellow</span></option>
                <option value="green"><i data-hl="green" aria-hidden="true"></i><span>Green</span></option>
                <option value="blue"><i data-hl="blue" aria-hidden="true"></i><span>Blue</span></option>
                <option value="pink"><i data-hl="pink" aria-hidden="true"></i><span>Pink</span></option>
              </select>
            </div>
            <div>
              <label for="hlc">Colorblind-friendly highlight color</label
              ><select id="hlc" aria-describedby="hlcn">
                <button><selectedcontent></selectedcontent></button>
                <option value=""><span>None</span></option>
                <option value="sky">
                  <i data-hl="sky" aria-hidden="true"></i><span>Blue, underlined <small>Protanopia, deuteranopia, tritanopia</small></span>
                </option>
                <option value="amber">
                  <i data-hl="amber" aria-hidden="true"></i
                  ><span>Orange, underlined <small>Protanopia, deuteranopia, tritanopia</small></span>
                </option>
                <option value="bold">
                  <i data-hl="bold" aria-hidden="true"></i
                  ><span>High-contrast yellow <small>Protanopia, deuteranopia, tritanopia</small></span>
                </option>
                <option value="inverted">
                  <i data-hl="inverted" aria-hidden="true"></i
                  ><span>White on black <small>Protanopia, deuteranopia, tritanopia, achromatopsia</small></span>
                </option>
              </select>
            </div>
          </div>
          <p class="tip" id="hlcn">This is used instead of the highlight color. Choose None to go back to it.</p>
        </section>
        <section id="answers" aria-label="Answers">
          <label for="s-help">Style of help</label
          ><select id="s-help" data-pref="help" aria-describedby="s-helpn">
            <option value="short">Short: a hint or a few sentences</option>
            <option value="detailed">Detailed: the reasons, and an example</option>
          </select>
          <p class="tip" id="s-helpn">Fermat gives hints, explanations and pictures. It does not write out full solutions.</p>
          <label for="service">Answers come from</label
          ><select id="service">
            <option value="local">Fermat on this computer (free, no account)</option>
            <option value="gemini">Gemini (free, with a Google account)</option>
            <option value="claude">Claude (paid, with an Anthropic account)</option>
          </select>
          <label for="key" id="keylabel">API key</label>
          <div id="keyrow">
            <input id="key" type="password" autocomplete="off" spellcheck="false" /><button type="button" class="pri" id="keysave">
              Save key
            </button>
          </div>
          <div id="localbox" class="setup" data-local></div>
          <p id="keynote" role="status"></p>
          <p class="tip" data-for="gemini">
            <button type="button" class="pl keyget">Get a free key from Google</button>. Google sets a daily limit on free questions. On its
            free plan, Google can use what Fermat sends to improve its products, and people at Google may read it, so leave out anything
            private. Google requires you to be 18 or older.
          </p>
          <p class="tip" data-for="claude">
            <button type="button" class="pl keyget">Get a key from Anthropic</button>. Anthropic bills your account for what you use.
          </p>
          <label for="model">Model</label
          ><select id="model"></select>
          <p class="tip" data-for="local">
            The model reads the page and searches the book on this computer. It is slower on a computer without a graphics card, and Gemini
            and Claude are better at hard problems. Fermat downloads it from GitHub and Hugging Face, and otherwise only goes online to look
            for a new version.
          </p>
          <p class="tip" data-for="gemini claude">
            Your key is stored encrypted.
            <button type="button" class="pl" data-go="privacy">See what Fermat sends with a question</button>.
          </p>
          <button type="button" class="ghost" id="keydel">Remove key</button>
        </section>
        <section id="usage" aria-label="Usage">
          <h3 class="lab">Used this month</h3>
          <div id="used"></div>
          <p class="tip">
            Fermat adds this up from what each service reports, so it only counts what Fermat used. Costs are estimates from Anthropic’s
            listed prices in US dollars. Your account with the service shows what you are really charged.
          </p>
        </section>
        <section id="reads" aria-label="Reader">
          <label for="s-zoom">Zoom of a book you open</label
          ><select id="s-zoom" data-pref="zoom">
            <option value="0">The zoom I used last</option>
            <option value="0.8">80%</option>
            <option value="1">100%</option>
            <option value="1.2">120%</option>
            <option value="1.5">150%</option>
            <option value="2">200%</option>
          </select>
          <label class="ck"><input type="checkbox" data-pref="reopen" /> Open the last book where I left off</label>
          <label class="ck"><input type="checkbox" data-pref="dim" aria-describedby="s-dimn" /> Dim pages in dark mode</label>
          <p class="tip" id="s-dimn">Makes the white pages of books and documents easier on your eyes in the dark.</p>
        </section>
        <section id="works" aria-label="Lab">
          <label for="s-tool">A new tab opens</label
          ><select id="s-tool" data-pref="tool"></select>
          <label for="s-save">Save changes by itself</label
          ><select id="s-save" data-pref="autosave">
            <option value="5">After 5 seconds</option>
            <option value="15">After 15 seconds</option>
            <option value="60">After 1 minute</option>
            <option value="300">After 5 minutes</option>
          </select>
          <p class="tip">Fermat also saves when you leave a lab or close the window.</p>
          <label for="s-name">Your name in labs (optional)</label
          ><input id="s-name" data-pref="name" maxlength="80" autocomplete="off" aria-describedby="s-namen" />
          <p class="tip" id="s-namen">
            Fermat writes it in the files of labs you make or change. It is not shown in the app, but anyone you send a lab to can find it
            in the file.
          </p>
          <fieldset>
            <legend>New graphs</legend>
            <label class="ck"><input type="checkbox" data-pref="grid" /> Show the grid</label>
            <label class="ck"><input type="checkbox" data-pref="labels" /> Show labels on the graph</label>
            <label for="s-deg">Angles</label
            ><select id="s-deg" data-pref="deg">
              <option value="false">Radians</option>
              <option value="true">Degrees</option>
            </select>
          </fieldset>
          <p class="tip">You can change these for each graph with the wrench beside its equations.</p>
        </section>
        <section id="editor" aria-label="LaTeX editor">
          <label for="mf">Font</label
          ><select id="mf"></select>
          <button type="button" class="ghost" id="fup">Upload a font</button>
          <p id="fnote" class="tip" role="status">TTF, OTF, WOFF or WOFF2.</p>
          <label for="ms">Font size</label><input type="number" id="ms" min="10" max="28" />
          <label class="ck"><input type="checkbox" id="ln0" /> Show line numbers</label>
          <pre id="mfs">
\\begin{proof}
  Let $n \\ge 2$. Then $n^2 &gt; n$.  % line 2
\\end{proof}</pre>
        </section>
        <section id="folders" aria-label="Folders">
          <h3 class="lab">Your books are kept in</h3>
          <div class="kept" id="bkept">
            <span></span><button type="button" class="ghost" id="bplo" aria-label="Open the books folder">Open</button
            ><button type="button" class="ghost" id="bplc" aria-label="Change the books folder">Change</button>
          </div>
          <p class="note" id="bkeptn" role="status"></p>
          <h3 class="lab">Your labs are kept in</h3>
          <div class="kept" id="kept">
            <span></span><button type="button" class="ghost" id="plo" aria-label="Open the labs folder">Open</button
            ><button type="button" class="ghost" id="plc" aria-label="Change the labs folder">Change</button>
          </div>
          <p class="note" id="keptn" role="status"></p>
          <p class="tip">Each lab is a .flab file, with its document inside. You can copy it, or send it to someone.</p>
          <p class="tip">
            Change makes Fermat use another folder. It does not move what is in this one. Your books and labs stay on this computer if
            Fermat is updated or removed.
          </p>
        </section>
        <section id="keys" aria-label="Shortcuts">
          <p class="tip">Press a shortcut to change it, then press the new keys. Escape keeps the old ones.</p>
          <div id="keyl"></div>
          <p class="note" id="keyn" role="status"></p>
          <button type="button" class="ghost" id="keyr">Use the usual shortcuts</button>
        </section>
        <section id="privacy" aria-label="Privacy">
          <h3 class="lab">What Fermat sends</h3>
          <p>
            Your books, notes and labs stay on this computer. When you ask a question, Fermat sends it to the service that you chose under
            Answers, with what it needs to help you.
          </p>
          <ul class="tip">
            <li>In the Reader: the selected passage, the text and pictures of nearby pages, and pages it looks up in the book.</li>
            <li>In the Lab: the selected problem, the work in the open tab, and the chat so far.</li>
            <li>It also asks that service for titles, search words, and steps when you open the suggestions for a plan.</li>
          </ul>
          <p class="tip" data-share="no">The only other things Fermat does online are looking for a new version and downloading one.</p>
          <p class="tip" data-share="yes" hidden>
            Fermat also looks for new versions and downloads them, and it sends usage data and feedback if you choose to share them.
          </p>
          <button type="button" class="ghost" id="sentb" aria-expanded="false" aria-controls="sent">
            Show my last question as it was sent
          </button>
          <div id="sent" hidden></div>
          <div id="sharing" data-share="yes" hidden></div>
          <p><button type="button" class="ghost" id="policyb">Read the privacy policy</button></p>
          <h3 class="lab">Saved chats</h3>
          <p class="tip">Removes every question and answer from your notes and your labs. Highlights, notes, labs and your work stay.</p>
          <button type="button" class="ghost" id="wipe">Clear saved chats</button>
          <span id="sure0" hidden
            ><span>This cannot be undone.</span> <button type="button" class="ghost bad" id="wipey">Clear them</button
            ><button type="button" class="ghost" id="wipen">Keep them</button></span
          >
          <p class="note" id="wiped" role="status"></p>
        </section>
        <section id="backup" aria-label="Backup">
          <h3 class="lab">Make a backup</h3>
          <p class="tip">Saves your notes, labs and settings as one file. Your books and API keys are not in it.</p>
          <button type="button" class="ghost" id="bkup">Save a backup</button>
          <h3 class="lab">Restore a backup</h3>
          <p class="tip">
            The notes and settings in the backup take the place of the ones you have now. Its labs are added next to your labs. Notes belong
            to books by file name, so add the same books too.
          </p>
          <button type="button" class="ghost" id="bkin">Restore from a file</button>
          <p class="note" id="bkn" role="status"></p>
        </section>
        <section id="about" aria-label="About">
          <div id="version">
            <h3 id="ver">Fermat</h3>
            <button type="button" class="ghost" id="upd">Check for updates</button>
            <p id="updn" role="status"></p>
          </div>
          <div data-share="yes" hidden>
            <h3 class="lab">Feedback</h3>
            <p>Tell the people who make Fermat what does not work, or what you would like.</p>
            <button type="button" class="ghost" id="fbab">Send feedback</button>
          </div>
          <h3 class="lab">Drawing</h3>
          <p id="gpu"></p>
          <h3 class="lab">Sample textbook in the tutorial</h3>
          <p>
            Discrete Mathematics: An Open Introduction, 3rd edition, by Oscar Levin. Copyright 2013-2019 Oscar Levin. Licensed under CC
            BY-SA 4.0, creativecommons.org/licenses/by-sa/4.0. The book’s website is discrete.openmathbooks.org. The sample homework is
            adapted from it, was changed for the tutorial, and has the same licence.
          </p>
          <button type="button" class="ghost" id="learnb">Open the tutorial</button>
        </section>
      </div>
      <div class="end"><button class="pri" value="ok">Done</button></div>
    </form>
  </dialog>`,
);
I18n.page(document.getElementById('settings'));
for (const [id, name] of Object.entries(globalThis.Words?.languages || { en: 'English' }))
  document.getElementById('s-lang').add(new Option(name, id));
