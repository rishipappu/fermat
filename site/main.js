/* The page works without this script: every download and its steps are then listed one after another. */
const $ = (id) => document.getElementById(id);
const NAMES = { windows: 'Windows', mac: 'Mac', linux: 'Linux' };

function choose(system) {
  for (const button of $('systems').children) button.setAttribute('aria-pressed', button.dataset.system === system);
  for (const id of Object.keys(NAMES)) $(id).hidden = id !== system;
}
$('systems').hidden = false;
$('systems').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button) choose(button.dataset.system);
});

/* start with the visitor's own system. Fermat does not run on phones and tablets, so they see the general wording */
const agent = navigator.userAgent;
const handheld = /iPhone|iPad|Android/.test(agent) || (/Mac/.test(agent) && navigator.maxTouchPoints > 1);
const mine = handheld ? '' : /Mac/.test(agent) ? 'mac' : /Linux|X11/.test(agent) ? 'linux' : 'windows';
choose(mine || 'windows');
if (mine) {
  const others = Object.keys(NAMES).filter((id) => id !== mine);
  $('mine').textContent = `Download for ${NAMES[mine]}`;
  $('others').textContent = `Also for ${others.map((id) => NAMES[id]).join(' and ')}`;
}

$('modes').hidden = false;
const SAID = { lab: 'The lab is a sample from the getting started example.', light: $('said').textContent, dark: $('said').textContent };
$('modes').addEventListener('click', (event) => {
  const mode = event.target.dataset.mode;
  if (!mode) return;
  for (const button of $('modes').children) button.setAttribute('aria-pressed', button.dataset.mode === mode);
  for (const [id, own] of [
    ['light', 'light'],
    ['dark', 'dark'],
    ['labshot', 'lab'],
  ])
    $(id).hidden = own !== mode;
  $('said').textContent = SAID[mode];
});
