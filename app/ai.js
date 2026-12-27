/* Asks Claude through the main process, which holds the API key and makes the request.
   Tools run here, because the book's text is here. */
const AI = (() => {
  const open = new Map();
  let nextId = 1;
  let status = { ready: false };

  Fermat.ai.onEvent(async (event) => {
    const call = open.get(event.id);
    if (!call) return;
    if (event.type === 'text') return call.onText?.(event.text);
    if (event.type !== 'tool') return;
    const tool = call.tools.find((t) => t.name === event.name);
    let result;
    try {
      if (!tool) throw new Error('There is no tool with that name.');
      result = { content: String(await tool.run(event.input)) };
    } catch (error) {
      result = { content: String(error?.message || error), isError: true };
    }
    Fermat.ai.toolResult(event.callId, result);
  });

  /* messages: a prompt, or turns ending with the reader's. Resolves { text, truncated } or throws { code, message }. */
  async function ask(messages, { signal, images = [], tools = [], onText, effort } = {}) {
    if (signal?.aborted) throw { code: 'cancelled' };
    const id = nextId++;
    open.set(id, { onText, tools });
    const stop = () => Fermat.ai.cancel(id);
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const reply = await Fermat.ai.ask(id, {
        messages: typeof messages === 'string' ? [{ role: 'user', content: messages }] : messages,
        images: await Promise.all(images.map(async (blob) => ({ type: blob.type, data: new Uint8Array(await blob.arrayBuffer()) }))),
        tools: tools.map(({ name, description, input_schema }) => ({ name, description, input_schema })),
        effort,
      });
      if (reply.error) throw reply.error;
      return reply;
    } finally {
      open.delete(id);
      signal?.removeEventListener('abort', stop);
    }
  }

  /* what to tell the reader when an answer fails, and whether settings can fix it */
  function explain(error) {
    switch (error?.code) {
      case 'no_key':
        return ['Add your Claude API key to ask questions.', true];
      case 'bad_key':
        return ['Anthropic did not accept your API key. Check it in settings.', true];
      case 'billing':
        return ['Your Anthropic account needs credit before Fermat can answer.', false];
      case 'no_model':
        return ['Your API key cannot use this model. Choose another one in settings.', true];
      case 'rate_limited':
        return ['Your Anthropic account has reached its rate limit. Wait a little, then ask again.', false];
      case 'busy':
        return ['Claude is very busy right now. Try again in a minute.', false];
      case 'network':
        return ['Fermat could not reach Claude. Check your connection, then ask again.', false];
      case 'refused':
        return ['Fermat could not answer that question. Try asking it another way.', false];
      case 'bad_request':
        return ['Claude could not take that question: ' + error.message, false];
      default:
        return ['Fermat could not answer that. Try again.', false];
    }
  }

  return {
    ask,
    explain,
    ready: () => status.ready,
    status: () => status,
    refresh: async () => (status = await Fermat.ai.status()),
  };
})();
