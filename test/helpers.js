/* Starts Fermat with its own data folder, a made-up textbook, and stand-ins for the Gemini and Claude APIs. */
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
    for (let line = 0; line < 24; line++) {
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
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => (req.url.startsWith('/v1beta/') ? gemini : claude)(req, res, body));
  });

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
  return { calls, replies, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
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
  else if (!cut) event('interaction.completed', { interaction: { id: '', status: status || (tool ? 'requires_action' : 'completed') } });
  res.end();
}

async function launch({ data, url }) {
  const app = await _electron.launch({
    args: [path.join(__dirname, '..'), ...(process.platform === 'linux' ? ['--no-sandbox', '--password-store=basic'] : [])],
    env: { ...process.env, FERMAT_DATA: data, FERMAT_API_URL: url },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  /* file dialogs cannot be clicked in a test, so they answer with this path */
  const choose = (chosen) =>
    app.evaluate(({ dialog }, filePath) => {
      dialog.showOpenDialog = async () => (filePath ? { canceled: false, filePaths: [filePath] } : { canceled: true, filePaths: [] });
    }, chosen);
  return { app, page, errors, choose };
}

const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'fermat-test-'));

module.exports = { fakeServer, launch, makeBook, tempDir };
