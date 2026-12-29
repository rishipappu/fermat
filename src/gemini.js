/* Answers from Gemini, through the reader's own Google account. */

function connect(key, baseUrl = 'https://generativelanguage.googleapis.com') {
  /* loaded on first use, because it is large and slows down opening the app */
  const { GoogleGenAI } = require('@google/genai');
  return new GoogleGenAI({ apiKey: key, vertexai: false, apiVersion: 'v1beta', httpOptions: { baseUrl } });
}

/* listing models does not use up any questions, so it is a safe way to check a key */
const check = (key, baseURL) => connect(key, baseURL).models.list({ config: { pageSize: 1 } });

async function converse({ key, baseURL, model, messages, images, tools, effort, rounds, onText, onBusy, onUsage, runTool, signal }) {
  const client = connect(key, baseURL);
  const steps = messages.map(({ role, content }) => ({
    type: role === 'user' ? 'user_input' : 'model_output',
    content: [{ type: 'text', text: content }],
  }));
  steps.at(-1).content.unshift(...images.map((i) => ({ type: 'image', mime_type: i.type, data: Buffer.from(i.data).toString('base64') })));

  let before = '';
  for (let round = 1; ; round++) {
    const stream = await client.interactions.create(
      {
        model,
        input: steps,
        stream: true,
        /* Google does not keep the conversation, so every request sends all of it */
        store: false,
        generation_config: {
          max_output_tokens: 16000,
          thinking_level: effort || 'medium',
          ...(tools.length ? { tool_choice: round < rounds ? 'auto' : 'none' } : {}),
        },
        ...(tools.length
          ? { tools: tools.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.input_schema })) }
          : {}),
      },
      {
        signal,
        /* a used-up limit is not retried, because each try can count against it */
        retries: { strategy: 'attempt-count-backoff', maxRetries: 2, retryConnectionErrors: false },
        retry_codes: ['500', '502', '503', '504'],
      },
    );
    const reply = await collect(stream, (text) => onText(before + text), onBusy);
    const { total_input_tokens: read = 0, total_tokens: all = 0 } = reply.usage;
    onUsage({ read, written: all - read });
    if (reply.text.trim()) before += `${reply.text.trim()}\n\n`;

    const calls = reply.steps.filter((step) => step.type === 'function_call');
    if (!calls.length || reply.status === 'incomplete' || round >= rounds) {
      if (!before) return { error: { code: 'empty' } };
      return { text: before.trim(), truncated: reply.status === 'incomplete' };
    }

    const results = await Promise.all(
      calls.map(async (call) => {
        const { content, isError } = await runTool(call.name, call.arguments);
        return {
          type: 'function_result',
          name: call.name,
          call_id: call.id,
          result: [{ type: 'text', text: content }],
          is_error: isError,
        };
      }),
    );
    /* thought steps go back exactly as they came, because Gemini checks their signatures */
    steps.push(...reply.steps, ...results);
  }
}

/* puts the streamed pieces back together as whole steps */
async function collect(stream, onText, onBusy) {
  const steps = [];
  const open = new Map();
  let text = '';
  let status = '';
  let usage = {};
  for await (const event of stream) {
    onBusy();
    if (event.event_type === 'error') throw Object.assign(new Error(event.error?.message || 'Stream error'), { error: event });
    if (event.event_type === 'interaction.completed') {
      status = event.interaction.status;
      usage = event.interaction.usage || {};
      if (status === 'failed') throw new Error('Fermat could not finish the answer');
    }
    if (event.event_type === 'step.start') {
      const step = structuredClone(event.step);
      steps.push(step);
      open.set(event.index, { step, json: '' });
      if (step.type === 'model_output') for (const part of step.content || []) if (part.type === 'text') text += part.text;
    }
    const now = open.get(event.index);
    if (event.event_type === 'step.delta' && now) {
      const { step } = now;
      const { delta } = event;
      if (delta.type === 'text') {
        step.content ??= [];
        if (step.content.at(-1)?.type !== 'text') step.content.push({ type: 'text', text: '' });
        step.content.at(-1).text += delta.text;
        text += delta.text;
      } else if (delta.type === 'thought_signature') step.signature = delta.signature;
      else if (delta.type === 'thought_summary') (step.summary ??= []).push(delta.content);
      else if (delta.type === 'arguments_delta') now.json += delta.arguments || '';
    }
    if (event.event_type === 'step.stop' && now?.json) now.step.arguments = parse(now.json);
    if (text.trim()) onText(text);
  }
  if (!status) throw Object.assign(new Error('The connection closed early'), { name: 'APIConnectionError' });
  return { steps, text, status, usage };
}

function parse(json) {
  try {
    return JSON.parse(json);
  } catch {
    return {};
  }
}

const BLOCKED = ['safety', 'recitation', 'language', 'prohibited_content', 'spii', 'blocklist', 'content_blocked'];

/* one short code for each kind of failure; the page turns it into words */
function explain(error) {
  /* where the details are depends on how the request failed: during an answer, before it, or while checking a key.
     Before an answer, Google sends them inside a list. */
  const sent = error?.error?.error ? error.error : parse(error?.cause?.body || error?.message || '');
  const body = (Array.isArray(sent) ? sent[0] : sent)?.error || {};
  const status = error?.status;
  const all = JSON.stringify(body);
  const is = (...names) => names.includes(body.code) || names.includes(String(body.status).toLowerCase());
  const code = () => {
    if (BLOCKED.includes(body.code)) return 'refused';
    if (status === 401 || is('authentication') || /API_KEY_INVALID|api key (not valid|was reported)/i.test(all)) return 'bad_key';
    if (status === 402 || is('payment_required', 'failed_precondition')) return 'billing';
    if (is('quota_exceeded') || (status === 429 && /PerDay/.test(all))) return 'daily_limit';
    if (status === 429 || is('rate_limit_exceeded', 'too_many_requests', 'resource_exhausted')) return 'rate_limited';
    if (status === 403 || status === 404 || is('permission_denied', 'model_not_found')) return 'no_model';
    if (status === 400 || is('invalid_request')) return 'bad_request';
    if (status >= 500 || is('service_unavailable', 'deadline_exceeded', 'api_error')) return 'busy';
    if (error?.name === 'APIConnectionError' || /fetch failed/.test(error?.message)) return 'network';
    return 'unknown';
  };
  return { code: code(), message: body.message || '' };
}

module.exports = {
  id: 'gemini',
  models: [
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash (best answers)' },
    { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite (faster)' },
  ],
  keyPage: 'https://aistudio.google.com/apikey',
  check,
  converse,
  explain,
};
