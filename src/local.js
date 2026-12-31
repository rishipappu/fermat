/* Answers from a model on the reader's own computer. Nothing is sent anywhere, and no account or key is needed.
   The model is too big for the installer, so it is downloaded once, when the reader asks for it. */
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { arrived, download, problem } = require('./download');
const { Engine, CONTEXT } = require('./engine');
const { tr } = require('./i18n');

/* a little space to spare, so a full disk does not stop everything else on the computer */
const SPARE = 1e9;
/* The model reads slowly on a computer without a graphics card, so it gets less to read than an online service.
   Counted in characters, of which it reads about three at a time. */
const LOOKUP = 5000;
const TALK = CONTEXT * 1.5;
const ROUNDS = 4;
/* Thinking first helps with hard questions, but takes thousands of tokens, and an answer after thinking that was
   cut short is worse than one without any. So it is all or nothing: only a computer that writes at least this many
   tokens a second thinks. Others would need minutes. */
const FAST = 25;
const THINK = 4096;
const ANSWER = 2000;

class Local {
  constructor(folder, files, { get = fetch, onChange = () => {}, wait } = {}) {
    this.id = 'local';
    this.folder = folder;
    this.files = files;
    this.get = get;
    this.wait = wait;
    this.onChange = onChange;
    this.engine = new Engine();
    this.engineFile = files.engine.files[`${process.platform}-${process.arch}`];
    this.models = files.models.map(({ id, name }) => ({ id, name }));
    this.preferred = (files.models.find((m) => os.totalmem() >= m.memory) || files.models[0]).id;
    this.work = null;
    this.problem = null;
  }

  get supported() {
    return !!this.engineFile;
  }

  find(id) {
    return this.files.models.find((m) => m.id === id);
  }
  engineFolder() {
    return path.join(this.folder, `llama-${this.files.engine.version}`);
  }

  /* every file a model needs, with where it goes */
  needs(id) {
    const archive = path.join(this.folder, `llama-${this.files.engine.version}${/\.zip$/.test(this.engineFile.url) ? '.zip' : '.tar.gz'}`);
    return [
      ...this.find(id).files.map((file) => ({ file, target: path.join(this.folder, id, file.as) })),
      ...(this.program() ? [] : [{ file: this.engineFile, target: archive, unpack: true }]),
    ];
  }

  /* the archive's own folder is inside ours, except on Windows */
  program() {
    if (this.files.engine.command) return fs.existsSync(this.engineFolder()) && this.files.engine.command;
    const name = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
    const found = ['', `llama-${this.files.engine.version}`]
      .map((inner) => path.join(this.engineFolder(), inner, name))
      .find(fs.existsSync);
    return found && [found];
  }

  /* how many tokens a second this computer wrote last time; unknown before the first answer */
  speed(id) {
    try {
      return Number(fs.readFileSync(path.join(this.folder, id, 'speed'), 'utf8')) || 0;
    } catch {
      return 0;
    }
  }

  status(id) {
    if (!this.supported) return { ready: false, state: 'unsupported' };
    const needs = this.needs(id);
    const total = needs.reduce((sum, n) => sum + n.file.size, 0);
    const done = needs.reduce((sum, n) => sum + arrived(n.target, n.file), 0);
    const busy = this.work?.id === id && this.work.state;
    const ready = !busy && done === total && !needs.some((n) => n.unpack);
    const state = busy || (ready ? 'ready' : this.problem?.id === id ? 'failed' : done ? 'paused' : 'absent');
    return { ready, state, done, total, problem: this.problem?.id === id ? this.problem.code : undefined };
  }

  /* resolves when the model is ready, or the download has stopped; status() says which */
  async download(id) {
    if (!this.supported || !this.find(id)) return;
    if (this.work?.id === id) return this.work.finished;
    await this.pause();
    this.problem = null;
    const work = { id, state: 'downloading', abort: new AbortController() };
    this.work = work;
    const progress = setInterval(this.onChange, 500);
    work.finished = this.fetchAll(id, work)
      .catch((error) => {
        if (error.code === 'cancelled') return;
        console.error(`The model could not be downloaded (${error.code}): ${error.message}`);
        this.problem = { id, code: error.code || 'unknown' };
      })
      .finally(() => {
        clearInterval(progress);
        this.work = null;
        this.onChange();
      });
    this.onChange();
    return work.finished;
  }

  async fetchAll(id, work) {
    fs.mkdirSync(this.folder, { recursive: true });
    const { done, total } = this.status(id);
    const { bavail, bsize } = await fs.promises.statfs(this.folder);
    if (bavail * bsize < total - done + SPARE) throw problem('disk');
    const state = (now) => {
      work.state = now;
      this.onChange();
    };
    for (const { file, target, unpack } of this.needs(id)) {
      state('downloading');
      await download(file, target, {
        get: this.get,
        wait: this.wait,
        signal: work.abort.signal,
        onCheck: () => state('checking'),
      });
      if (unpack) await this.unpack(target);
    }
    this.tidy();
  }

  /* tar comes with Windows, macOS and Linux, and the Windows one also opens .zip files */
  async unpack(archive) {
    const folder = this.engineFolder();
    const fresh = `${folder}.new`;
    fs.rmSync(fresh, { recursive: true, force: true });
    fs.mkdirSync(fresh);
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    await promisify(execFile)(tar, ['-xf', archive, '-C', fresh], { windowsHide: true });
    fs.rmSync(folder, { recursive: true, force: true });
    fs.renameSync(fresh, folder);
    fs.rmSync(archive);
  }

  /* what an earlier version of Fermat used and this one does not */
  tidy() {
    const keep = new Set([path.basename(this.engineFolder()), ...this.files.models.map((m) => m.id)]);
    for (const name of fs.readdirSync(this.folder))
      if (!keep.has(name)) {
        try {
          fs.rmSync(path.join(this.folder, name), { recursive: true, force: true });
        } catch (error) {
          console.error(`Could not remove ${name}: ${error.message}`);
        }
      }
  }

  async pause() {
    this.work?.abort.abort();
    await this.work?.finished;
  }

  /* removes one model, and the program that runs it when no other model is left */
  async remove(id) {
    if (!this.find(id)) return;
    await this.pause();
    await this.engine.stop();
    this.problem = null;
    const gone = (folder) => fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 5 });
    await gone(path.join(this.folder, id));
    if (!this.files.models.some((m) => fs.existsSync(path.join(this.folder, m.id)))) await gone(this.folder);
    this.onChange();
  }

  stop() {
    this.work?.abort.abort();
    return this.engine.stop();
  }

  async converse({ model, messages, images, tools, effort, onText, onBusy, runTool, signal }) {
    const beat = setInterval(onBusy, 15_000);
    try {
      onBusy(tr('Getting ready…'));
      const { url, key } = await this.engine.start({
        command: this.program(),
        model: path.join(this.folder, model, 'model.gguf'),
        pictures: path.join(this.folder, model, 'pictures.gguf'),
      });
      signal.throwIfAborted();
      const send = (body) =>
        fetch(`${url}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify(body),
          signal,
        });
      return await this.talk({ send, model, turns: shorten(messages), images, tools, effort, onText, onBusy, runTool });
    } finally {
      clearInterval(beat);
    }
  }

  async talk({ send, model, turns, images, tools, effort, onText, onBusy, runTool }) {
    if (images.length) {
      const last = turns.at(-1);
      last.content = [...images.map(picture), { type: 'text', text: last.content }];
    }
    const thinking = effort !== 'low' && this.speed(model) >= FAST;
    let before = '';
    for (let round = 1; ; round++) {
      const reply = await collect(
        await send({
          messages: turns,
          stream: true,
          return_progress: true,
          max_tokens: ANSWER + (thinking ? THINK : 0),
          /* what the makers of the model recommend */
          temperature: thinking ? 1 : 0.7,
          top_p: thinking ? 0.95 : 0.8,
          top_k: 20,
          chat_template_kwargs: { enable_thinking: thinking },
          ...(thinking
            ? {
                reasoning_budget_tokens: THINK,
                reasoning_budget_message: '\n\nI have thought enough, so I will answer now.\n',
              }
            : {}),
          ...(tools.length && round < ROUNDS
            ? {
                tools: tools.map((t) => ({
                  type: 'function',
                  function: { name: t.name, description: t.description, parameters: t.input_schema },
                })),
              }
            : {}),
        }),
        (text) => onText(before + text),
        onBusy,
      );
      if (reply.speed) fs.writeFileSync(path.join(this.folder, model, 'speed'), reply.speed.toFixed(1));
      if (reply.text.trim()) before += `${reply.text.trim()}\n\n`;

      if (!reply.calls.length) {
        if (!before) return { error: { code: 'empty' } };
        return { text: before.trim(), truncated: reply.reason === 'length' };
      }
      turns.push({
        role: 'assistant',
        content: reply.text,
        tool_calls: reply.calls.map(({ id, name, json }) => ({ id, type: 'function', function: { name, arguments: json } })),
      });
      for (const { id, name, json } of reply.calls) {
        const { content } = await runTool(name, parse(json) ?? {});
        turns.push({ role: 'tool', tool_call_id: id, content: content.length > LOOKUP ? `${content.slice(0, LOOKUP)}…` : content });
      }
    }
  }

  explain(error) {
    const code = () => {
      if (['no_start', 'no_runtime'].includes(error?.code)) return error.code;
      if (error?.type === 'exceed_context_size_error') return 'too_long';
      /* the program ended while it was answering */
      if (error?.message === 'fetch failed' || error?.message === 'terminated') return 'stopped';
      return 'unknown';
    };
    return { code: code(), message: '' };
  }
}

const picture = ({ type, data }) => ({
  type: 'image_url',
  image_url: { url: `data:${type};base64,${Buffer.from(data).toString('base64')}` },
});

/* The first question carries the page, so it always stays. After it, the oldest turns go first. */
function shorten(messages) {
  const [first, ...rest] = messages.map(({ role, content }) => ({ role, content }));
  const length = () => rest.reduce((sum, m) => sum + m.content.length, first.content.length);
  while (rest.length > 2 && length() > TALK) rest.splice(0, 2);
  return [first, ...rest];
}

/* puts the streamed pieces back together */
async function collect(reply, onText, onBusy) {
  if (!reply.ok) throw failure(await reply.text());
  const calls = [];
  let text = '';
  let reason = '';
  let speed = 0;
  let rest = '';
  const decoder = new TextDecoder();
  for await (const bytes of reply.body) {
    const lines = (rest + decoder.decode(bytes, { stream: true })).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      const event = line.startsWith('data: ') && parse(line.slice(6));
      if (!event) continue;
      if (event.error) throw failure(line.slice(6));
      if (event.timings?.predicted_per_second && event.timings.predicted_n > 20) speed = event.timings.predicted_per_second;
      const read = event.prompt_progress;
      const choice = event.choices?.[0];
      if (read && !text) onBusy(tr('Reading… {n}%', { n: Math.floor((100 * read.processed) / read.total) }));
      if (!choice) continue;
      const { delta = {} } = choice;
      reason = choice.finish_reason || reason;
      if (delta.reasoning_content && !text) onBusy(tr('Thinking…'));
      for (const part of delta.tool_calls || []) {
        const call = (calls[part.index] ??= { id: '', name: '', json: '' });
        call.id ||= part.id || '';
        call.name ||= part.function?.name || '';
        call.json += part.function?.arguments || '';
      }
      if (delta.content) {
        text += delta.content;
        if (text.trim()) onText(text);
      }
    }
  }
  if (!reason) throw new Error('terminated');
  return { text, calls: calls.filter(Boolean), reason, speed };
}

const failure = (json) => {
  const { type, message } = parse(json)?.error || {};
  return Object.assign(new Error(message || json.slice(0, 200)), { type });
};

function parse(json) {
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

module.exports = { Local };
