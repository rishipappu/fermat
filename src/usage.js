/* How much the reader's own API keys were used this month. The services only tell what each answer used, so Fermat adds
   it up here. A limit stops Fermat from asking more. Nothing about the questions themselves is kept. */
const fs = require('node:fs');
const { writeSafely } = require('./store');

/* US dollars for a million tokens, as Anthropic listed them in December 2026. Gemini has a free plan, so its cost is not known. */
const PRICES = {
  'claude-opus-5-6': { read: 4, cached: 0.2, stored: 5, written: 20 },
  'claude-sonnet-5-6': { read: 2, cached: 0.1, stored: 2.5, written: 10 },
};
const PARTS = ['read', 'cached', 'stored', 'written'];
const monthOf = (now) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

class Usage {
  constructor(file, now = () => new Date()) {
    this.file = file;
    this.now = now;
    this.month = '';
    this.used = {};
    this.limits = {};
    try {
      const { month, used, limits } = JSON.parse(fs.readFileSync(file, 'utf8'));
      Object.assign(this, { month, used: used || {}, limits: limits || {} });
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Could not read what was used this month: ${error.message}`);
    }
    this.turn();
  }

  /* a new month starts from nothing */
  turn() {
    const month = monthOf(this.now());
    if (month !== this.month) Object.assign(this, { month, used: {} });
  }

  save() {
    try {
      writeSafely(this.file, JSON.stringify({ month: this.month, used: this.used, limits: this.limits }));
    } catch (error) {
      console.error(`Could not save what was used this month: ${error.message}`);
    }
  }

  /* one request that a service answered. tokens: { read, cached, stored, written } */
  add(service, model, tokens) {
    this.turn();
    const all = (this.used[service] ??= { questions: 0, tokens: 0, dollars: 0 });
    const count = (part) => (tokens[part] > 0 ? tokens[part] : 0);
    for (const part of PARTS) all.tokens += count(part);
    if (PRICES[model]) for (const part of PARTS) all.dollars += (count(part) * PRICES[model][part]) / 1e6;
    this.save();
  }
  asked(service) {
    this.turn();
    (this.used[service] ??= { questions: 0, tokens: 0, dollars: 0 }).questions++;
    this.save();
  }

  /* the limit is in dollars where the price is known, and in tokens elsewhere. null takes it away */
  setLimit(service, limit) {
    if (Number.isFinite(limit) && limit > 0) this.limits[service] = limit;
    else delete this.limits[service];
    this.save();
  }

  of(service) {
    this.turn();
    const used = { questions: 0, tokens: 0, dollars: 0, ...this.used[service] };
    const unit = service === 'claude' ? 'dollars' : 'tokens';
    const limit = this.limits[service] ?? null;
    return { ...used, unit, limit, over: limit !== null && used[unit] >= limit };
  }
}

module.exports = { Usage };
