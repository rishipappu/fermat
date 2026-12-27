/* Settings for building an older Fermat that gets its updates from this computer, for test/update.js.
   npx electron-builder --config test/old-version.js */
const { build } = require('../package.json');

module.exports = {
  ...build,
  extraMetadata: { version: '0.0.1' },
  directories: { ...build.directories, output: 'dist-old' },
  publish: { provider: 'generic', url: 'http://127.0.0.1:8123' },
};
