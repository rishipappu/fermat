/* Draws the pictures the Windows installer uses, one set for each screen scale.
   Run with: npx electron scripts/installer-art.js */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const BUILD = path.join(__dirname, '..', 'build');
const OUT = path.join(BUILD, 'installer');
const SCALES = { 96: 1, 120: 1.25, 144: 1.5, 192: 2 };

const icon = `data:image/png;base64,${fs.readFileSync(path.join(BUILD, 'icon.png'), 'base64')}`;
const font = `data:font/ttf;base64,${fs.readFileSync(path.join(OUT, 'fonts', 'title.ttf'), 'base64')}`;
const PICTURES = {
  rail: {
    width: 208,
    height: 400,
    html: `<style>
        @font-face { font-family: Title; src: url(${font}) }
        body { background: #641329; color: #fff; display: grid; place-content: center; justify-items: center; gap: 14px }
        img { width: 84px }
        b { font: 34px Title }
      </style><img src="${icon}"><b>Fermat</b>`,
  },
  button: {
    width: 148,
    height: 42,
    html: '<style>body { background: #fff } i { display: block; height: 100%; background: #8c1a3a; border-radius: 9px }</style><i></i>',
  },
};

/* a 24-bit bitmap, which is the only kind every Windows version draws the same way */
function bmp(pixels, width, height) {
  const row = Math.ceil((width * 3) / 4) * 4;
  const file = Buffer.alloc(54 + row * height);
  file.write('BM');
  file.writeUInt32LE(file.length, 2);
  file.writeUInt32LE(54, 10);
  file.writeUInt32LE(40, 14);
  file.writeInt32LE(width, 18);
  file.writeInt32LE(height, 22);
  file.writeUInt16LE(1, 26);
  file.writeUInt16LE(24, 28);
  file.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) pixels.copy(file, 54 + (height - 1 - y) * row + x * 3, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return file;
}

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.whenReady().then(async () => {
  for (const [name, { width, height, html }] of Object.entries(PICTURES))
    for (const [dpi, scale] of Object.entries(SCALES)) {
      const size = { width: Math.round(width * scale), height: Math.round(height * scale) };
      const win = new BrowserWindow({ ...size, useContentSize: true, show: false, webPreferences: { offscreen: true } });
      const page = `<!doctype html><style>html { zoom: ${scale} } body { margin: 0; height: ${height}px; overflow: hidden }</style>${html}`;
      await win.loadURL(`data:text/html;base64,${Buffer.from(page).toString('base64')}`);
      await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise((ok) => setTimeout(ok, 300)))');
      const picture = await win.webContents.capturePage({ x: 0, y: 0, ...size });
      const got = picture.getSize();
      if (got.width !== size.width || got.height !== size.height) throw new Error(`${name} came out as ${got.width} by ${got.height}`);
      fs.writeFileSync(path.join(OUT, `${name}-${dpi}.bmp`), bmp(picture.toBitmap(), size.width, size.height));
      win.destroy();
    }
  app.quit();
});
app.on('window-all-closed', () => {});
