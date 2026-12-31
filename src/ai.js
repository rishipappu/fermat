/* Questions to the model on this computer, or to Gemini or Claude with the reader's own key. API keys stay in this
   process and are stored encrypted by the system. */
const fs = require('node:fs');
const path = require('node:path');
const { safeStorage } = require('electron');
const { writeSafely } = require('./store');
const { Usage } = require('./usage');

const ONLINE = [require('./gemini'), require('./claude')];
const ROUNDS = 8;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

const readJSON = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

class Answers {
  /* local: the model on this computer, or null where Fermat does not offer it */
  constructor(folder, local, { baseURL, onFail } = {}) {
    this.onFail = onFail;
    this.local = local;
    this.services = [...(local?.supported ? [local] : []), ...ONLINE];
    this.file = path.join(folder, 'answers.json');
    this.oldFile = path.join(folder, 'claude.json');
    this.baseURL = baseURL;
    this.usage = new Usage(path.join(folder, 'usage.json'));
    /* what was sent with the last question, for the reader to look at. It is never written to disk */
    this.last = null;
    this.service = this.services[0].id;
    this.keys = {};
    this.models = Object.fromEntries(this.services.map((s) => [s.id, s.preferred || s.models[0].id]));
    this.calls = new Map();
    this.toolWaits = new Map();
    this.nextCall = 1;
    this.load();
  }

  load() {
    const saved = readJSON(this.file);
    /* version 0.1 only had Claude, and kept its key in a file of its own */
    const old = saved ? null : readJSON(this.oldFile);
    const { service, keys, models } =
      saved || (old?.key ? { service: 'claude', keys: { claude: old.key }, models: { claude: old.model } } : {});
    for (const s of this.services) {
      if (s.models.some((m) => m.id === models?.[s.id])) this.models[s.id] = models[s.id];
      if (!keys?.[s.id] || !safeStorage.isEncryptionAvailable()) continue;
      try {
        this.keys[s.id] = safeStorage.decryptString(Buffer.from(keys[s.id], 'base64'));
      } catch {
        console.error('A saved API key could not be read, so it has to be added again.');
      }
    }
    /* someone who never added a key does not have to choose the one that needs none */
    if (this.keys[service]) this.service = service;
    /* a service this version does not offer is replaced by one with a saved key */
    else if (service && !this.services.some((s) => s.id === service)) this.service = Object.keys(this.keys)[0] || this.service;
    if (old && this.keys.claude) this.save();
  }

  /* returns whether keys are kept for next time */
  save() {
    const canEncrypt = safeStorage.isEncryptionAvailable();
    const keys = {};
    if (canEncrypt) for (const [id, key] of Object.entries(this.keys)) keys[id] = safeStorage.encryptString(key).toString('base64');
    writeSafely(this.file, JSON.stringify({ service: this.service, models: this.models, keys }));
    fs.rmSync(this.oldFile, { force: true });
    return canEncrypt;
  }

  find(id) {
    const service = this.services.find((s) => s.id === id);
    if (!service) throw new Error('There is no service with that name');
    return service;
  }

  status() {
    return {
      service: this.service,
      services: this.services.map(({ id, models }) => ({
        id,
        ...(id === 'local' ? this.local.status(this.models.local) : { ready: !!this.keys[id], ending: this.keys[id]?.slice(-4) }),
        model: this.models[id],
        models,
        ...(id === 'local' ? {} : { usage: this.usage.of(id) }),
      })),
    };
  }

  setService(id) {
    this.service = this.find(id).id;
    this.save();
  }

  async setKey(id, key) {
    const service = this.find(id);
    if (service === this.local) return { error: 'bad_format' };
    if (typeof key !== 'string' || !/^[\x21-\x7e]{8,400}$/.test(key)) return { error: 'bad_format' };
    try {
      await service.check(key, this.baseURL);
    } catch (error) {
      return { error: service.explain(error).code };
    }
    this.keys[id] = key;
    return { remembered: this.save() };
  }

  clearKey(id) {
    delete this.keys[this.find(id).id];
    this.save();
  }

  setModel(id, model) {
    if (!this.find(id).models.some((m) => m.id === model)) return;
    this.models[id] = model;
    this.save();
  }

  setLimit(id, limit) {
    this.usage.setLimit(this.find(id).id, limit);
  }

  keyPage(id) {
    return this.find(id).keyPage;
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
  async ask(id, { messages, images, tools, effort }, emit) {
    const service = this.find(this.service);
    const key = this.keys[service.id];
    if (service === this.local ? !this.local.status(this.models.local).ready : !key) return { error: { code: 'not_ready' } };
    if (service !== this.local && this.usage.of(service.id).over) return { error: { code: 'own_limit' } };
    this.last = {
      service: service.id,
      model: this.models[service.id],
      at: Date.now(),
      messages: messages.map(({ role, content }) => ({ role, content })),
      images: images.length,
    };
    if (service !== this.local) this.usage.asked(service.id);
    const abort = new AbortController();
    const { signal } = abort;
    this.calls.set(id, abort);
    try {
      return await service.converse({
        key,
        baseURL: this.baseURL,
        model: this.models[service.id],
        messages,
        images: images.filter((i) => IMAGE_TYPES.includes(i.type)),
        tools,
        effort,
        rounds: ROUNDS,
        onText: (text) => emit({ type: 'text', text }),
        /* lets the page tell slow thinking from a lost connection */
        onBusy: (status) => emit({ type: 'busy', ...(typeof status === 'string' ? { status } : {}) }),
        onUsage: (tokens) => service !== this.local && this.usage.add(service.id, this.models[service.id], tokens),
        runTool: (name, input) => this.runTool(name, input, emit, signal),
        signal,
      });
    } catch (error) {
      if (signal.aborted) return { error: { code: 'cancelled' } };
      const why = service.explain(error);
      console.error(`Question failed (${why.code}): ${error.message}`);
      this.onFail?.();
      return { error: why };
    } finally {
      this.calls.delete(id);
    }
  }

  /* the page runs the tool and sends its result back */
  runTool(name, input, emit, signal) {
    const callId = this.nextCall++;
    return new Promise((resolve, reject) => {
      const stop = () => finish(() => reject(new Error('Cancelled')));
      const finish = (settle) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        this.toolWaits.delete(callId);
        settle();
      };
      const answer = ({ content, isError }) => finish(() => resolve({ content: String(content), isError: !!isError }));
      const timer = setTimeout(() => answer({ content: 'This took too long and was stopped.', isError: true }), 120_000);
      this.toolWaits.set(callId, answer);
      if (signal.aborted) return stop();
      signal.addEventListener('abort', stop, { once: true });
      emit({ type: 'tool', callId, name, input });
    });
  }
}

module.exports = { Answers };
