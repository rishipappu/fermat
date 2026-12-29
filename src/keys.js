/* The keyboard shortcuts, written the way Electron's menus write them. The reader can change each one in the settings. */
const KEYS = [
  { id: 'new-tab', name: 'New tab', key: 'CmdOrCtrl+T', where: 'Lab' },
  { id: 'close-tab', name: 'Close the tab', key: 'CmdOrCtrl+W', where: 'Lab' },
  { id: 'reopen-tab', name: 'Open a closed tab again', key: 'CmdOrCtrl+Shift+T', where: 'Lab' },
  { id: 'next-tab', name: 'Next tab', key: 'Ctrl+Tab', where: 'Lab' },
  { id: 'previous-tab', name: 'Previous tab', key: 'Ctrl+Shift+Tab', where: 'Lab' },
  { id: 'ask', name: 'Ask Fermat', key: 'CmdOrCtrl+K', where: 'Lab' },
  { id: 'save', name: 'Save the lab', key: 'CmdOrCtrl+S', where: 'Lab' },
  { id: 'new-lab', name: 'New lab', key: 'CmdOrCtrl+N', where: 'Lab' },
  { id: 'open-lab', name: 'Open a .flab file', key: 'CmdOrCtrl+O', where: 'Lab' },
  { id: 'add', name: 'Add a folder or textbook', key: 'CmdOrCtrl+O', where: 'Reader' },
  { id: 'find', name: 'Find in the book or document', key: 'CmdOrCtrl+F', where: 'Both' },
  { id: 'zoom-in', name: 'Zoom in', key: 'CmdOrCtrl+=', where: 'Both' },
  { id: 'zoom-out', name: 'Zoom out', key: 'CmdOrCtrl+-', where: 'Both' },
  { id: 'zoom-reset', name: 'Actual size', key: 'CmdOrCtrl+0', where: 'Both' },
  { id: 'library', name: 'Back to your books or labs', key: 'CmdOrCtrl+L', where: 'Both' },
  { id: 'swap', name: 'Switch between Reader and Lab', key: 'CmdOrCtrl+E', where: 'Both' },
  { id: 'settings', name: 'Settings', key: 'CmdOrCtrl+,', where: 'Both' },
];

/* a modifier or a function key, and one more key. Anything else would be typed instead */
const VALID = /^(?=.*(?:CmdOrCtrl|Ctrl|Alt)\+|F\d)(?:(?:CmdOrCtrl|Ctrl|Alt|Shift)\+){0,3}(?:[A-Z0-9]|F\d{1,2}|Tab|[-=,./;'[\]\\`])$/;

/* the key for each command: the reader's own, or the usual one */
function keysNow(own) {
  return Object.fromEntries(KEYS.map(({ id, key }) => [id, typeof own?.[id] === 'string' && VALID.test(own[id]) ? own[id] : key]));
}

module.exports = { KEYS, keysNow };
