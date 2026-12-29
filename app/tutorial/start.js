/* Starts the tutorial once the page around it is ready. */
document.title = 'Learn Fermat';
{
  const rd = document.getElementById('rd');
  rd.addEventListener('load', () => Tutorial.listen(rd.contentWindow));
  /* the answers are prepared, so Settings looks as it does before a key is added */
  const key = document.getElementById('key'),
    remove = document.getElementById('keydel');
  const clear = () => {
    if (key.placeholder !== 'Paste your key') key.placeholder = 'Paste your key';
    if (!remove.hidden) remove.hidden = true;
  };
  new MutationObserver(clear).observe(document.getElementById('settings'), {
    attributeFilter: ['open', 'placeholder', 'hidden'],
    subtree: true,
  });
  clear();
  App.home('books');
  if (Fermat.learned.length) Tutorial.learn();
  else Tutorial.welcome();
}
