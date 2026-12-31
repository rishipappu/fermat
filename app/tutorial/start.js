/* Starts the tutorial once the page around it is ready. */
document.title = tr('Learn Fermat');
{
  const rd = document.getElementById('rd');
  rd.addEventListener('load', () => Tutorial.listen(rd.contentWindow));
  /* the answers are prepared, so Settings looks as it does before a key is added */
  const key = document.getElementById('key'),
    remove = document.getElementById('keydel'),
    empty = tr('Paste your key');
  const clear = () => {
    if (key.placeholder !== empty) key.placeholder = empty;
    if (!remove.hidden) remove.hidden = true;
  };
  new MutationObserver(clear).observe(document.getElementById('settings'), {
    attributeFilter: ['open', 'placeholder', 'hidden'],
    subtree: true,
  });
  clear();
  /* the tutorial speaks the language of the real settings, which it cannot change */
  document.getElementById('s-lang').disabled = true;
  App.home('books');
  if (Tutorial.first) Tutorial.startTour();
  else Tutorial.learn();
}
