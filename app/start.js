/* Opens the Reader or the Lab, and can remember which. */
{
  const $ = (id) => document.getElementById(id);
  const open = (place) => {
    if ($('always').checked) store.set('opens', place);
    Fermat.go(place);
  };
  $('toreader').onclick = () => open('reader');
  $('tolab').onclick = () => open('lab');
  $('always').checked = ['reader', 'lab'].includes(store.get('opens'));
  $('always').onchange = () => $('always').checked || store.set('opens', 'ask');
  const wave = new Scene($('wave'), { still: true });
  wave.set({
    view: '3d',
    range: { x: [-3, 3], y: [-3, 3], z: [-1.4, 1.4] },
    exprs: [{ id: 'w', latex: 'z=\\sin(x)\\cos(y)', color: 0 }],
    layers: [],
  });
}
