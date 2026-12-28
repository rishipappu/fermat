/* The few places where the prototype has to say something different from the desktop app. */
{
  const explain = AI.explain;
  AI.explain = (error) => {
    if (error?.message) return [error.message, false];
    const [text, settings] = explain(error);
    return [text.replaceAll('Gemini', 'Claude'), settings];
  };

  Lib.cannotOpen = (name, files) => `A web page can’t open folders on your computer. The desktop app shows ${name} in ${files}.`;

  const pretend = document.createElement('p');
  pretend.className = 'tip';
  pretend.textContent = 'Prototype: this folder is only acted out. Nothing on your computer is moved, renamed or deleted.';
  document.getElementById('hee').before(pretend);
  document.getElementById('kept').after(pretend.cloneNode(true));
  document.getElementById('adk').after(pretend.cloneNode(true));
  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'pl';
  again.textContent = 'See the first start again';
  again.onclick = () => {
    Fermat.library.forget();
    location.reload();
  };
  document.getElementById('kept').nextSibling.append(' ', again);

  const note = document.createElement('p');
  note.className = 'setup';
  note.textContent =
    'This is the prototype. Claude answers your questions here, so you don’t need a key. The settings below work in the desktop app.';
  document.querySelector('label[for=service]').before(note);
  for (const id of ['service', 'key', 'keysave', 'model']) document.getElementById(id).disabled = true;
  document.querySelector('[data-part=about]').hidden = true;
  const open = Settings.open;
  Settings.open = async () => {
    await open();
    document.getElementById('key').placeholder = 'Paste your key';
    document.getElementById('keydel').hidden = true;
    document.querySelector('[data-part=looks]').click();
    document.getElementById('look').focus();
  };
}
