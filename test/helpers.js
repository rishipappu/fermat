/* Starts Fermat with its own data folder, a made-up textbook, and stand-ins for the model and the Gemini and Claude APIs. */
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { PDFDocument, StandardFonts } = require('pdf-lib');

async function makeBook(file, { title, author, topic, pages = 12 }) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor(author);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const plain = await doc.embedFont(StandardFonts.TimesRoman);
  for (let p = 1; p <= pages; p++) {
    const page = doc.addPage([432, 648]);
    if (p % 3 === 1) page.drawText(`Chapter ${(p + 2) / 3}. ${topic} ${(p + 2) / 3}`, { x: 50, y: 580, size: 20, font: bold });
    /* the last page ends with an example and a figure */
    const last = p === pages;
    if (last) {
      page.drawText(`Example ${p}.`, { x: 50, y: 408, size: 11, font: bold });
      page.drawText(`Name three facts about ${topic.toLowerCase()} from the pages before this one,`, {
        x: 116,
        y: 408,
        size: 11,
        font: plain,
      });
      page.drawText('and say which of them you would like to prove first.', { x: 50, y: 388, size: 11, font: plain });
      page.drawText('Solution.', { x: 50, y: 358, size: 11, font: bold });
      page.drawText('Any three theorems will do, because all of them are finite.', { x: 102, y: 358, size: 11, font: plain });
      page.drawText('That was the last example, and here is a picture to end the book with.', { x: 50, y: 318, size: 11, font: plain });
      page.drawRectangle({ x: 120, y: 160, width: 190, height: 110, borderWidth: 1.5 });
      page.drawLine({ start: { x: 120, y: 160 }, end: { x: 310, y: 270 }, thickness: 1.5 });
      page.drawText(`Figure ${p}. A picture of ${topic.toLowerCase()}.`, { x: 140, y: 135, size: 10, font: plain });
    }
    for (let line = 0; line < (last ? 6 : 24); line++) {
      const text =
        line === 3
          ? `Theorem ${p}. Every ${topic.toLowerCase()} on page ${p} is finite.`
          : `This is line ${line + 1} of page ${p}, about ${topic.toLowerCase()}.`;
      page.drawText(text, { x: 50, y: 540 - line * 20, size: 11, font: plain });
    }
  }
  await fs.writeFile(file, await doc.save());
}

/* replies is a list of replies, used in order; every request is kept in calls */
async function fakeServer(replies) {
  const calls = [];
  /* what can be downloaded: name -> contents. Once stopAt bytes of a file are sent, the connection is cut. */
  const files = new Map();
  const downloads = { stopAt: Infinity, asked: [] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      const answer = [
        ['/files/', file],
        ['/local', local],
        ['/v1beta/', gemini],
        ['/', claude],
      ].find(([start]) => req.url.startsWith(start))[1];
      answer(req, res, body);
    });
  });
  function file(req, res) {
    const name = req.url.slice('/files/'.length);
    const all = files.get(name);
    if (!all) return send(res, 404, {});
    const from = Number(req.headers.range?.match(/bytes=(\d+)-/)[1] || 0);
    downloads.asked.push([name, from]);
    res.writeHead(from ? 206 : 200, { 'content-length': all.length - from });
    if (all.length <= downloads.stopAt) return res.end(all.subarray(from));
    res.write(all.subarray(from, Math.max(from, downloads.stopAt)), () => setTimeout(() => res.destroy(), 100));
  }
  function local(req, res, body) {
    const reply = next(body);
    if (reply.status) return send(res, reply.status, { error: { code: reply.status, type: reply.type, message: reply.message || '' } });
    streamLocal(res, reply);
  }

  function next(body) {
    calls.push(JSON.parse(body));
    return replies.shift() || { text: 'No more replies.' };
  }
  function claude(req, res, body) {
    if (req.headers.authorization !== 'Bearer sk-ant-good-key')
      return send(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    if (req.url.startsWith('/v1/models')) return send(res, 200, { data: [], has_more: false, first_id: null, last_id: null });
    const reply = next(body);
    if (reply.status) return send(res, reply.status, { type: 'error', error: { type: reply.type, message: reply.message || '' } });
    streamClaude(res, reply);
  }
  function gemini(req, res, body) {
    if (req.headers['x-goog-api-key'] !== 'good-google-key')
      return send(res, 400, {
        error: { code: 400, status: 'INVALID_ARGUMENT', message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] },
      });
    if (req.url.startsWith('/v1beta/models')) return send(res, 200, { models: [{ name: 'models/gemini-3.8-flash' }] });
    const reply = next(body);
    if (reply.status) return send(res, reply.status, [{ error: { code: reply.type, message: reply.message || '' } }]);
    streamGemini(res, reply);
  }

  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { calls, replies, files, downloads, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

function send(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
}

function streamClaude(res, { text, tool, stop, hang }) {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const event = (type, value) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...value })}\n\n`);
  const usage = { input_tokens: 10, output_tokens: 1 };
  event('message_start', {
    message: {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-6',
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage,
    },
  });
  let index = 0;
  if (text) {
    event('content_block_start', { index, content_block: { type: 'text', text: '' } });
    for (const part of text.match(/.{1,12}/gs)) event('content_block_delta', { index, delta: { type: 'text_delta', text: part } });
    if (hang) return;
    event('content_block_stop', { index });
    index++;
  }
  if (tool) {
    event('content_block_start', { index, content_block: { type: 'tool_use', id: 'toolu_1', name: tool.name, input: {} } });
    event('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(tool.input) } });
    event('content_block_stop', { index });
  }
  event('message_delta', { delta: { stop_reason: stop || (tool ? 'tool_use' : 'end_turn'), stop_sequence: null }, usage });
  event('message_stop', {});
  res.end();
}

function streamLocal(res, { text, tool, stop, cut, speed = 5 }) {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const event = (value) => res.write(`data: ${JSON.stringify(value)}\n\n`);
  const delta = (delta, finish_reason = null) => event({ choices: [{ index: 0, delta, finish_reason }] });
  event({ choices: [], prompt_progress: { total: 100, cache: 0, processed: 40, time_ms: 5 } });
  delta({ role: 'assistant', content: null });
  delta({ reasoning_content: 'Let me think.' });
  for (const part of text?.match(/.{1,12}/gs) || []) delta({ content: part });
  if (cut) return res.destroy();
  if (tool) {
    const json = JSON.stringify(tool.input);
    delta({ tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: tool.name, arguments: json.slice(0, 8) } }] });
    delta({ tool_calls: [{ index: 0, function: { arguments: json.slice(8) } }] });
  }
  event({
    choices: [{ index: 0, delta: {}, finish_reason: stop || (tool ? 'tool_calls' : 'stop') }],
    timings: { predicted_n: 50, predicted_per_second: speed },
  });
  res.write('data: [DONE]\n\n');
  res.end();
}

/* a small model to download, run by test/model.js instead of llama.cpp. Returns the list of files for FERMAT_LOCAL_FILES. */
async function fakeModel(dir, server) {
  const add = (name, contents, as) => {
    server.files.set(name, contents);
    return { url: `${server.url}/files/${name}`, as, size: contents.length, sha256: createHash('sha256').update(contents).digest('hex') };
  };
  await fs.writeFile(path.join(dir, 'llama-server'), 'a program');
  execFileSync('tar', ['-czf', 'engine.tar.gz', 'llama-server'], { cwd: dir });
  const engine = add('engine.tar.gz', await fs.readFile(path.join(dir, 'engine.tar.gz')));
  const model = (id) => ({
    id,
    name: `Test model ${id}`,
    memory: 0,
    files: [
      add(`${id}.gguf`, Buffer.alloc(300_000, id), 'model.gguf'),
      add(`${id}-pictures.gguf`, Buffer.alloc(2000, id), 'pictures.gguf'),
    ],
  });
  const list = path.join(dir, 'local-files.json');
  await fs.writeFile(
    list,
    JSON.stringify({
      engine: {
        version: 'test',
        command: [process.execPath, path.join(__dirname, 'model.js')],
        files: { [`${process.platform}-${process.arch}`]: engine },
      },
      models: [model('big'), model('small')],
    }),
  );
  return list;
}

/* error ends the stream with an error; cut closes it before the answer is complete */
function streamGemini(res, { text, tool, status, error, cut }) {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const event = (type, value) => res.write(`event: ${type}\ndata: ${JSON.stringify({ event_type: type, ...value })}\n\n`);
  let index = 0;
  const step = (start, deltas) => {
    event('step.start', { index, step: start });
    for (const delta of deltas) event('step.delta', { index, delta });
    event('step.stop', { index });
    index++;
  };
  event('interaction.created', { interaction: { id: '', status: 'in_progress' } });
  step({ type: 'thought' }, [{ type: 'thought_signature', signature: 'signed-thought' }]);
  if (text)
    step(
      { type: 'model_output' },
      text.match(/.{1,12}/gs).map((part) => ({ type: 'text', text: part })),
    );
  if (tool) {
    const json = JSON.stringify(tool.input);
    step({ type: 'function_call', id: 'call_1', name: tool.name, arguments: {} }, [
      { type: 'arguments_delta', arguments: json.slice(0, 8) },
      { type: 'arguments_delta', arguments: json.slice(8) },
    ]);
  }
  if (error) event('error', { error });
  else if (!cut)
    event('interaction.completed', {
      interaction: {
        id: '',
        status: status || (tool ? 'requires_action' : 'completed'),
        usage: { total_input_tokens: 100, total_tokens: 120 },
      },
    });
  res.end();
}

/* the tests start in a window of the usual size, and without the tutorial, which otherwise opens the first time */
async function settle(data, tutorial, questions) {
  const add = (name, value) => fs.writeFile(path.join(data, name), JSON.stringify(value), { flag: 'wx' }).catch(() => {});
  await fs.mkdir(data, { recursive: true });
  await add('window.json', { width: 1360, height: 880, maximized: false });
  if (!tutorial) await add('tutorial.json', { done: [] });
  /* the first questions, which are answered with no. The tests of them go without this file */
  if (!questions)
    await add('usage-data.json', { answered: true, on: false, role: '', subject: '', how: 'new', since: '', last: '', days: [] });
}

/* the first window asks what to open, the first time. place is what the test wants from it: 'reader', 'lab', or null to stay there */
async function launch({ data, url, files, place = 'reader', gpu, tutorial = false, questions = false, reports = '', country = 'US' }) {
  await settle(data, tutorial, questions);
  const app = await _electron.launch({
    args: [path.join(__dirname, '..'), ...(process.platform === 'linux' ? ['--no-sandbox', '--password-store=basic'] : [])],
    env: {
      ...process.env,
      FERMAT_DATA: data,
      FERMAT_API_URL: url,
      FERMAT_REPORTS: reports,
      FERMAT_COUNTRY: country,
      ...(files ? { FERMAT_LOCAL_FILES: files } : {}),
      ...(gpu === undefined ? {} : { FERMAT_GPU: gpu ? '1' : '0' }),
    },
  });
  let page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (place) page = await enter(page, place);
  /* file dialogs cannot be clicked in a test, so they answer with this path */
  const choose = (chosen) =>
    app.evaluate(({ dialog }, filePath) => {
      dialog.showOpenDialog = async () => (filePath ? { canceled: false, filePaths: [filePath] } : { canceled: true, filePaths: [] });
    }, chosen);
  return { app, page, errors, choose };
}

async function enter(page, place) {
  await page.waitForSelector('#start:not([hidden]), #app:not([hidden])');
  if (await page.locator('#start').isVisible()) await page.click(`#to${place}`);
  if (place === 'reader') return reader(page);
  await page.waitForSelector('.bk');
  return page;
}

/* chooses something in the menu at the top right of a page: 'aa', 'th', 'net', 'tutb' or 'set' */
async function more(page, id) {
  await page.locator('.more:visible').first().click();
  await page.click(`#${id}`);
  /* it stays open after a switch */
  if (await page.locator('#more').isVisible()) await page.keyboard.press('Escape');
}

/* The Reader is a frame in the page of the Lab. What this returns finds and clicks things in the frame, and has the keyboard,
   the mouse and the window of the page (outer). */
async function reader(outer) {
  const wait = async () => {
    const frame = await (await outer.waitForSelector('#rd')).contentFrame();
    await frame.waitForSelector('#lib', { state: 'attached' });
    await frame.waitForFunction(() => window.pdfjsLib);
    return frame;
  };
  let frame = await wait();
  const own = { outer, reload: async () => (await outer.reload(), (frame = await wait())) };
  return new Proxy(outer, {
    get(_, name) {
      if (Object.hasOwn(own, name)) return own[name];
      const from = name in frame && !['on', 'once', 'off'].includes(name) ? frame : outer;
      return typeof from[name] === 'function' ? from[name].bind(from) : from[name];
    },
  });
}

const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'fermat-test-'));

module.exports = { enter, settle, fakeModel, fakeServer, launch, makeBook, more, reader, tempDir };
