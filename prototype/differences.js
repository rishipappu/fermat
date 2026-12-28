/* The few places where the prototype has to say something different from the desktop app. */
{
  const explain = AI.explain;
  AI.explain = (error) => {
    if (error?.message) return [error.message, false];
    return explain(error);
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
    'This is the prototype. A web page can’t run the model, so the download here is only acted out and Claude writes the answers. The desktop app uses the real model.';
  document.querySelector('label[for=service]').before(note);
  const who = document.createElement('p');
  who.className = 'tip';
  who.style.padding = '0 16px';
  who.textContent = 'Prototype: Claude writes these answers online, in place of the model.';
  document.getElementById('ask').before(who);
  for (const id of ['service', 'model']) document.getElementById(id).disabled = true;
  document.querySelector('[data-part=about]').hidden = true;

  document.getElementById('tostart').remove();
  document.querySelector('label[for=opens]').remove();
  document.getElementById('opens').remove();
}
