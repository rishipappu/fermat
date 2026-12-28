/* Runs llama.cpp's server, which holds the model and answers over a connection only this computer can reach. */
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const net = require('node:net');
const { problem } = require('./download');

/* loading gigabytes from a slow disk can take a while */
const START = 240_000;
/* after this many quiet seconds the server gives the model's memory back, and loads it again for the next question */
const IDLE = 600;
/* room for the page, its pictures, the contents list and a few searches */
const CONTEXT = 16384;

/* how Windows ends a program when a library it needs is missing, here Microsoft's Visual C++ runtime */
const NO_LIBRARY = 0xc0000135;

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

class Engine {
  constructor() {
    this.running = null;
    this.graphics = true;
  }

  /* command: the program and the arguments before ours. Resolves { url, key }. */
  async start({ command, model, pictures }) {
    if (this.running && this.running.model !== model) await this.stop();
    this.running ??= this.launch({ command, model, pictures });
    this.running.model = model;
    return this.running;
  }

  launch(files) {
    const running = this.open(files, this.graphics).catch((error) => {
      if (!this.graphics || error.code === 'cancelled' || error.code === 'no_runtime') throw error;
      /* some graphics drivers fail with models, and the processor always works */
      console.error(`Trying again without the graphics card: ${error.message}`);
      this.graphics = false;
      return this.open(files, false);
    });
    running.catch(() => {
      if (this.running === running) this.running = null;
    });
    return running;
  }

  async open({ command: [program, ...first], model, pictures }, graphics) {
    const port = await freePort();
    const key = randomBytes(24).toString('hex');
    const args = [
      ...first,
      ...['--model', model, '--mmproj', pictures],
      ...['--host', '127.0.0.1', '--port', String(port), '--no-ui'],
      ...['--ctx-size', String(CONTEXT), '--parallel', '1', '--cache-ram', '512', '--image-max-tokens', '1024'],
      ...['--sleep-idle-seconds', String(IDLE)],
      ...(graphics ? [] : ['--device', 'none', '--no-mmproj-offload']),
    ];
    const child = spawn(program, args, {
      env: { ...process.env, LLAMA_API_KEY: key },
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
    this.child = child;
    let said = '';
    child.stderr.on('data', (text) => (said = (said + text).slice(-2000)));
    const ended = new Promise((resolve) => {
      child.once('error', (error) => resolve(error.message));
      child.once('exit', (code, signal) => resolve(`it ended with ${signal || code}: ${said}`));
    });
    ended.then((why) => {
      if (this.child === child) this.child = null;
      if (!child.answering || child.stopping) return;
      this.running = null;
      console.error(`The model stopped, because ${why}`);
      this.graphics = false;
    });

    const url = `http://127.0.0.1:${port}`;
    const until = Date.now() + START;
    for (;;) {
      const why = await Promise.race([ended, new Promise((ok) => setTimeout(ok, 200))]);
      if (child.stopping) throw problem('cancelled');
      if (why) throw problem(child.exitCode === NO_LIBRARY ? 'no_runtime' : 'no_start', why);
      if (
        await fetch(`${url}/health`).then(
          (r) => r.ok,
          () => false,
        )
      ) {
        child.answering = true;
        return { url, key };
      }
      if (Date.now() > until) {
        child.kill();
        throw problem('no_start', 'it took too long to load');
      }
    }
  }

  /* resolves once the program is gone, because Windows keeps its files locked until then */
  async stop() {
    const { child } = this;
    this.running = null;
    if (!child || child.exitCode !== null) return;
    child.stopping = true;
    const gone = new Promise((ok) => child.once('exit', ok));
    child.kill('SIGKILL');
    await gone;
  }
}

module.exports = { Engine, CONTEXT };
