/* Questions to Claude. The API key stays in this process and is stored encrypted by the system. */
const fs = require('node:fs');
const { safeStorage } = require('electron');
const Anthropic = require('@anthropic-ai/sdk');
const { writeSafely } = require('./store');

const MODELS = [
  { id: 'claude-opus-5-6', name: 'Claude Opus 5.6 (best answers)' },
  { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6 (lower cost)' },
];
const ROUNDS = 8;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

class Claude {
  constructor(file, { baseURL = 'https://api.anthropic.com' } = {}) {
    this.file = file;
    this.baseURL = baseURL;
    this.key = '';
    this.model = MODELS[0].id;
    this.calls = new Map();
    this.toolWaits = new Map();
    this.nextCall = 1;
    this.load();
  }

  load() {
    let saved;
    try {
      saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return;
    }
    if (MODELS.some((m) => m.id === saved.model)) this.model = saved.model;
    if (saved.key && safeStorage.isEncryptionAvailable()) {
      try {
        this.key = safeStorage.decryptString(Buffer.from(saved.key, 'base64'));
      } catch {
        console.error('The saved API key could not be read, so it has to be added again.');
      }
    }
  }

  save() {
    const canEncrypt = safeStorage.isEncryptionAvailable();
    const key = this.key && canEncrypt ? safeStorage.encryptString(this.key).toString('base64') : undefined;
    writeSafely(this.file, JSON.stringify({ model: this.model, key }));
    return !!key;
  }

  client(key = this.key) {
    return new Anthropic({ apiKey: key, authToken: null, baseURL: this.baseURL });
  }

  status() {
    return { ready: !!this.key, ending: this.key.slice(-4), model: this.model, models: MODELS };
  }

  /* listing models is free, so it is a safe way to check a key */
  async setKey(key) {
    if (typeof key !== 'string' || !/^[\x21-\x7e]{8,400}$/.test(key)) return { error: 'That does not look like an API key.' };
    try {
      await this.client(key).models.list({ limit: 1 });
    } catch (error) {
      const { code } = explain(error);
      if (code === 'bad_key') return { error: 'Anthropic did not accept this key. Check that you copied all of it.' };
      if (code === 'network') return { error: 'Fermat could not reach Anthropic to check the key. Check your connection, then try again.' };
      return { error: 'The key could not be checked right now. Try again in a minute.' };
    }
    this.key = key;
    return { remembered: this.save() };
  }

  clearKey() {
    this.key = '';
    this.save();
  }

  setModel(model) {
    if (!MODELS.some((m) => m.id === model)) return;
    this.model = model;
    this.save();
  }

  cancel(id) {
    this.calls.get(id)?.abort();
  }

  cancelAll() {
    for (const call of this.calls.values()) call.abort();
  }

  toolResult(callId, result) {
    this.toolWaits.get(callId)?.(result);
  }

  /* emit sends { type: 'text' | 'tool', ... } to the page as the answer is written */
  async ask(id, request, emit) {
    if (!this.key) return { error: { code: 'no_key' } };
    const abort = new AbortController();
    this.calls.set(id, abort);
    try {
      return await this.converse(request, emit, abort.signal);
    } catch (error) {
      if (abort.signal.aborted) return { error: { code: 'cancelled' } };
      const why = explain(error);
      console.error(`Question failed (${why.code}): ${error.message}`);
      return { error: why };
    } finally {
      this.calls.delete(id);
    }
  }

  async converse({ messages, images, tools, effort }, emit, signal) {
    const client = this.client();
    const turns = messages.map(({ role, content }) => ({ role, content }));
    if (images.length) {
      const last = turns.at(-1);
      last.content = [
        ...images
          .filter((i) => IMAGE_TYPES.includes(i.type))
          .map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: Buffer.from(i.data).toString('base64') } })),
        { type: 'text', text: last.content },
      ];
    }

    let before = '';
    for (let round = 1; ; round++) {
      const stream = client.beta.messages.stream(
        {
          model: this.model,
          max_tokens: 16000,
          output_config: { effort: effort || 'medium' },
          cache_control: { type: 'ephemeral' },
          /* if a safety check wrongly stops a question, another Claude model answers it */
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          messages: turns,
          ...(tools.length ? { tools, tool_choice: { type: round < ROUNDS ? 'auto' : 'none' } } : {}),
        },
        { signal },
      );
      let text = '';
      stream.on('text', (delta) => {
        text += delta;
        if (text.trim()) emit({ type: 'text', text: before + text });
      });
      const reply = await stream.finalMessage();
      if (text.trim()) before += `${text.trim()}\n\n`;

      if (reply.stop_reason === 'refusal') return { error: { code: 'refused' } };
      if (reply.stop_reason !== 'tool_use') {
        if (!before) return { error: { code: 'empty' } };
        return { text: before.trim(), truncated: reply.stop_reason === 'max_tokens' };
      }

      const calls = reply.content.filter((block) => block.type === 'tool_use');
      const results = await Promise.all(calls.map((call) => this.runTool(call, emit, signal)));
      turns.push({ role: 'assistant', content: reply.content }, { role: 'user', content: results });
    }
  }

  /* the page runs the tool and sends its result back */
  runTool(call, emit, signal) {
    const callId = this.nextCall++;
    return new Promise((resolve, reject) => {
      const stop = () => finish(() => reject(new Error('Cancelled')));
      const finish = (settle) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        this.toolWaits.delete(callId);
        settle();
      };
      const answer = ({ content, isError }) =>
        finish(() => resolve({ type: 'tool_result', tool_use_id: call.id, content: String(content), is_error: !!isError }));
      const timer = setTimeout(() => answer({ content: 'This took too long and was stopped.', isError: true }), 120_000);
      this.toolWaits.set(callId, answer);
      if (signal.aborted) return stop();
      signal.addEventListener('abort', stop, { once: true });
      emit({ type: 'tool', callId, name: call.name, input: call.input });
    });
  }
}

/* one short code for each kind of failure; the page turns it into words */
function explain(error) {
  const code = () => {
    if (error?.error?.error?.type === 'billing_error') return 'billing';
    if (error instanceof Anthropic.AuthenticationError) return 'bad_key';
    if (error instanceof Anthropic.PermissionDeniedError || error instanceof Anthropic.NotFoundError) return 'no_model';
    if (error instanceof Anthropic.RateLimitError) return 'rate_limited';
    if (error instanceof Anthropic.BadRequestError) return 'bad_request';
    if (error instanceof Anthropic.APIConnectionError) return 'network';
    if (error?.status === 529 || error?.status === 503) return 'busy';
    return 'unknown';
  };
  return { code: code(), message: error?.error?.error?.message || '' };
}

module.exports = { Claude };
