/* The few places where the prototype has to say something different from the desktop app. */
{
  const explain = AI.explain;
  AI.explain = (error) => {
    if (error?.message) return [error.message, false];
    return explain(error);
  };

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
  document.getElementById('about').hidden = true;
}
