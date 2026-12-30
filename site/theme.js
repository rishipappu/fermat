/* Light or dark, as the visitor's device says until they choose. Runs before the page is drawn, so nothing flashes.
   Without this script the page is light. */
const page = document.documentElement;
const device = matchMedia('(prefers-color-scheme: dark)');
let chosen = null;
const kept = () => {
  try {
    return localStorage.getItem('look') || chosen;
  } catch {
    return chosen;
  }
};
const dark = () => page.dataset.mode === 'dark';

/* every screenshot has a dark version with the same name in the folder dark */
function show() {
  page.dataset.mode = (kept() || (device.matches ? 'dark' : 'light')) === 'dark' ? 'dark' : 'light';
  for (const image of document.querySelectorAll('img[src$=".webp"]')) {
    const light = image.getAttribute('src').replace(/dark\/(?=[^/]*$)/, '');
    const src = dark() ? light.replace(/(?=[^/]*$)/, 'dark/') : light;
    if (src !== image.getAttribute('src')) image.src = src;
  }
  document.querySelector('.look')?.setAttribute('aria-checked', dark());
}
show();
device.addEventListener('change', show);
/* chosen in another tab */
addEventListener('storage', show);

document.addEventListener('DOMContentLoaded', () => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'look';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-label', 'Dark mode');
  button.title = 'Dark mode';
  button.innerHTML =
    '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z"/></svg>' +
    '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.500 1.500M16.900 16.900l1.500 1.500M18.400 5.600l-1.500 1.500M7.100 16.900l-1.500 1.500"/></svg>';
  button.onclick = () => {
    chosen = dark() ? 'light' : 'dark';
    try {
      localStorage.setItem('look', chosen);
    } catch {
      /* it lasts until the page is left */
    }
    show();
  };
  document.querySelector('header nav > div').append(button);
  show();
});
