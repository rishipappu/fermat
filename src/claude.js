/* Answers from Claude, through the reader's own Anthropic account. */
const Anthropic = require('@anthropic-ai/sdk');

const connect = (key, baseURL = 'https://api.anthropic.com') => new Anthropic({ apiKey: key, authToken: null, baseURL });

/* listing models is free, so it is a safe way to check a key */
const check = (key, baseURL) => connect(key, baseURL).models.list({ limit: 1 });

async function converse({ key, baseURL, model, messages, images, tools, effort, rounds, onText, onBusy, onUsage, runTool, signal }) {
  const client = connect(key, baseURL);
  const turns = messages.map(({ role, content }) => ({ role, content }));
  if (images.length) {
    const last = turns.at(-1);
    last.content = [
      ...images.map((i) => ({
        type: 'image',
        source: { type: 'base64', media_type: i.type, data: Buffer.from(i.data).toString('base64') },
      })),
      { type: 'text', text: last.content },
    ];
  }

  let before = '';
  for (let round = 1; ; round++) {
    const stream = client.beta.messages.stream(
      {
        model,
        max_tokens: 16000,
        output_config: { effort: effort || 'medium' },
        cache_control: { type: 'ephemeral' },
        /* if a safety check wrongly stops a question, another Claude model answers it */
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        messages: turns,
        ...(tools.length ? { tools, tool_choice: { type: round < rounds ? 'auto' : 'none' } } : {}),
      },
      { signal },
    );
    let text = '';
    stream.on('streamEvent', onBusy);
    stream.on('text', (delta) => {
      text += delta;
      if (text.trim()) onText(before + text);
    });
    const reply = await stream.finalMessage();
    onUsage({
      read: reply.usage.input_tokens,
      cached: reply.usage.cache_read_input_tokens,
      stored: reply.usage.cache_creation_input_tokens,
      written: reply.usage.output_tokens,
    });
    if (text.trim()) before += `${text.trim()}\n\n`;

    if (reply.stop_reason === 'refusal') return { error: { code: 'refused' } };
    if (reply.stop_reason !== 'tool_use') {
      if (!before) return { error: { code: 'empty' } };
      return { text: before.trim(), truncated: reply.stop_reason === 'max_tokens' };
    }

    const calls = reply.content.filter((block) => block.type === 'tool_use');
    const results = await Promise.all(
      calls.map(async (call) => {
        const { content, isError } = await runTool(call.name, call.input);
        return { type: 'tool_result', tool_use_id: call.id, content, is_error: isError };
      }),
    );
    turns.push({ role: 'assistant', content: reply.content }, { role: 'user', content: results });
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

module.exports = {
  id: 'claude',
  models: [
    { id: 'claude-opus-5-6', name: 'Claude Opus 5.6 (best answers)' },
    { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6 (lower cost)' },
  ],
  keyPage: 'https://platform.claude.com/settings/keys',
  check,
  converse,
  explain,
};
