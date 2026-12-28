/* The settings window, which the Reader and the Lab share. What is marked data-in belongs to only one of them. */
document.body.insertAdjacentHTML(
  'beforeend',
  /* HTML */ ` <dialog id="settings" aria-labelledby="sth">
    <form method="dialog" id="setf">
      <div class="top">
        <h2 id="sth">Settings</h2>
        <button class="x x0" value="close" aria-label="Close settings" title="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <nav aria-label="Settings">
        <button type="button" data-part="looks">Appearance</button
        ><button type="button" data-part="books" data-in="reader">Books folder</button
        ><button type="button" data-part="editor" data-in="lab">LaTeX editor</button
        ><button type="button" data-part="answers">Answers</button><button type="button" data-part="about">About</button>
      </nav>
      <div id="parts">
        <section id="looks" aria-label="Appearance">
          <label for="look">Appearance</label
          ><select id="look">
            <option value="auto">Match this device</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
          <label for="opens">When Fermat opens</label
          ><select id="opens">
            <option value="ask">Ask whether to open the Reader or the Lab</option>
            <option value="reader">Open the Reader</option>
            <option value="lab">Open the Lab</option>
          </select>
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
        <section id="books" data-in="reader" aria-label="Books folder">
          <h3 class="lab">Your books are kept in</h3>
          <div id="kept">
            <span></span><button type="button" class="ghost" id="plo">Open</button
            ><button type="button" class="ghost" id="plc">Change</button>
          </div>
          <p id="keptn" role="status"></p>
          <p class="tip">Each folder in Fermat is a folder in here. Your books stay on this computer if Fermat is updated or removed.</p>
          <p class="tip">Change makes Fermat use another folder. It does not move the books that are in this one.</p>
        </section>
        <section id="editor" data-in="lab" aria-label="LaTeX editor">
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
        <section id="answers" aria-label="Answers">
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
          <p class="tip" data-for="local" data-in="reader">
            The model reads the page and searches the book on this computer. It is slower on a computer without a graphics card, and Gemini
            and Claude are better at hard problems. Fermat downloads it from GitHub and Hugging Face, and otherwise only goes online to look
            for a new version.
          </p>
          <p class="tip" data-for="gemini claude">
            <span data-in="reader">
              When you ask a question, Fermat sends it with the selected passage, nearby page text and page images to the service you chose.
            </span>
            <span data-in="lab">
              When you ask a question, Fermat sends it with the selected problem and your open work to the service you chose. It also asks
              that service for titles, and for steps when you open a plan.
            </span>
            Your key is stored encrypted. The only other thing Fermat does online is look for a new version on GitHub.
          </p>
          <button type="button" class="ghost" id="keydel">Remove key</button>
        </section>
        <section id="about" aria-label="About">
          <div id="version">
            <h3 id="ver">Fermat</h3>
            <button type="button" class="ghost" id="upd">Check for updates</button>
            <p id="updn" role="status"></p>
          </div>
          <h3 class="lab">Drawing</h3>
          <p id="gpu"></p>
        </section>
      </div>
      <div class="end"><button class="pri" value="ok">Done</button></div>
    </form>
  </dialog>`,
);
for (const part of document.querySelectorAll('#settings [data-in]'))
  if ((part.dataset.in === 'lab') !== location.pathname.startsWith('/lab/')) part.remove();
