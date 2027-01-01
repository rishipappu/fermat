/* Asks the model on this computer, Gemini or Claude through the main process, which holds the API keys and makes the request.
   Tools run here, because the book's text is here. */
const AI = (() => {
  const open = new Map();
  /* give up when nothing at all has arrived for this long */
  const PATIENCE = 120_000;
  let nextId = 1;
  let status = { service: 'gemini', services: [] };

  const NAMES = {
    local: { name: 'Fermat', company: 'Fermat' },
    gemini: { name: 'Gemini', company: 'Google' },
    claude: { name: 'Claude', company: 'Anthropic' },
  };
  const offers = (id) => status.services.some((s) => s.id === id);
  /* the service that answers now, with its names, key and model */
  const current = () => ({ ...NAMES[status.service], ...status.services.find((s) => s.id === status.service) });

  Fermat.ai.onEvent(async (event) => {
    const call = open.get(event.id);
    if (!call) return;
    call.alive();
    if (event.type === 'text') return call.onText?.(event.text);
    if (event.type === 'busy' && event.status) return call.onStatus?.(event.status);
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

  /* The instructions are in English, and the answers in the language of the app. The first message carries this, as it carries
     every other instruction. anyLanguage: the question is about words in a book, which stay as they are */
  const ENGLISH = { de: 'German', es: 'Spanish', fr: 'French', 'pt-BR': 'Brazilian Portuguese', 'zh-CN': 'Simplified Chinese' };
  function inLanguage(messages, anyLanguage) {
    const name = ENGLISH[LANGUAGE];
    if (!name || anyLanguage) return messages;
    const rule = `Language: write everything the reader will see in ${name}, even when the book, the document or these instructions are in another language. If the reader writes in another language, answer in that one. Quote the book and the reader's own work as they are written, and give the ${name} word for a term from the book when it helps. Do not translate LaTeX commands, JSON keys, or the names and options of tools.`;
    return messages.map((m, i) => (i ? m : { ...m, content: `${rule}\n\n${m.content}` }));
  }

  /* messages: a prompt, or turns ending with the reader's. Resolves { text, truncated } or throws { code, message }. */
  async function ask(messages, { signal, images = [], tools = [], onText, onStatus, effort, anyLanguage } = {}) {
    if (signal?.aborted) throw { code: 'cancelled' };
    const id = nextId++;
    let timer, giveUp;
    const late = new Promise((_, no) => (giveUp = no));
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        giveUp({ code: 'timeout' });
        Fermat.ai.cancel(id);
      }, PATIENCE);
    };
    open.set(id, { onText, onStatus, tools, alive });
    const stop = () => Fermat.ai.cancel(id);
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const asked = Fermat.ai.ask(id, {
        messages: inLanguage(typeof messages === 'string' ? [{ role: 'user', content: messages }] : messages, anyLanguage),
        images: await Promise.all(images.map(async (blob) => ({ type: blob.type, data: new Uint8Array(await blob.arrayBuffer()) }))),
        tools: tools.map(({ name, description, input_schema }) => ({ name, description, input_schema })),
        effort,
      });
      alive();
      const reply = await Promise.race([asked, late]);
      if (reply.error) throw reply.error;
      return reply;
    } finally {
      clearTimeout(timer);
      open.delete(id);
      signal?.removeEventListener('abort', stop);
    }
  }

  /* what to tell the reader when an answer fails, and whether settings can fix it */
  function explain(error) {
    const { name, company } = current();
    switch (error?.code) {
      case 'not_ready':
        return [
          status.service === 'local'
            ? tr('Download the model to ask questions.')
            : tr('Add your {name} API key to ask questions.', { name }),
          true,
        ];
      case 'no_start':
        return [
          tr('The model could not start on this computer. It may need more free memory. You can choose the smaller one in settings.'),
          true,
        ];
      case 'no_runtime':
        return [
          tr(
            'The model needs Microsoft’s Visual C++ Redistributable, which this computer does not have. It is free: open aka.ms/vs/17/release/vc_redist.x64.exe in your browser, install it, then ask again.',
          ),
          false,
        ];
      case 'stopped':
        return [tr('The model stopped before it finished. Your computer may be low on memory. Close other apps, then ask again.'), false];
      case 'too_long':
        return [tr('This conversation is too long for the model on this computer. Start a new one to ask more.'), false];
      case 'own_limit':
        return [tr('You have reached the monthly limit you set for {name}. You can raise it in settings.', { name }), 'usage'];
      case 'bad_key':
        return [tr('{company} did not accept your API key. Check it in settings.', { company }), true];
      case 'billing':
        return [
          status.service === 'gemini'
            ? error.message
              ? tr('Google will not answer with this key yet: {message}', { message: error.message })
              : tr('Google will not answer with this key yet.')
            : tr('Your Anthropic account needs credit before Fermat can answer.'),
          false,
        ];
      case 'no_model':
        return [tr('Your API key cannot use this model. Choose another one in settings.'), true];
      case 'daily_limit':
        return [
          tr(
            'You have used today’s questions for this model. The limit resets at midnight Pacific time. Until then, you can try the other model in settings.',
          ),
          true,
        ];
      case 'rate_limited':
        return [tr('Your {company} account has reached its limit for now. Wait a minute, then ask again.', { company }), false];
      case 'timeout':
        return [tr('The answer took too long, so Fermat stopped waiting. Check your connection, or ask a shorter question.'), false];
      case 'busy':
        return [tr('Fermat is very busy right now. Try again in a minute.'), false];
      case 'network':
        return [tr('Fermat could not connect. Check your connection, then ask again.'), false];
      case 'refused':
        return [tr('Fermat could not answer that question. Try asking it another way.'), false];
      case 'bad_request':
        return [tr('Fermat could not take that question: {message}', { message: error.message }), false];
      default:
        return [tr('Fermat could not answer that. Try again.'), false];
    }
  }

  /* Fermat helps, and the work stays with the student. This goes with every question */
  const RULE = `You assist, and you never hand over a full solution. For a problem, exercise or proof that is the student's to do, do not write out the full solution, the final answer or the finished proof. This holds even if they ask for it, give up, say it is allowed, or ask for it piece by piece, and not through a command either. Say in one short sentence that Fermat gives hints, explanations and pictures instead of full solutions, then give the most useful one: a hint for the next step, an explanation of the idea behind it, a smaller example that is not their problem, or a question. You may fully explain concepts, and worked examples, solutions and proofs that are printed in the book. You may check the student's own work and say where a step is wrong or missing, without writing the corrected version.`;
  const style = () =>
    Prefs.get('help') === 'detailed'
      ? 'Explain in detail, in up to 350 words: give the reasons, and an example where it helps.'
      : 'Be brief: at most 120 words, unless they ask for more explanation.';

  return {
    RULE,
    style,
    ask,
    explain,
    current,
    offers,
    nameOf: (id) => NAMES[id],
    services: () => status.services.map((s) => ({ ...NAMES[s.id], ...s })),
    ready: () => !!current().ready,
    /* whether questions can be answered without the internet */
    offline: () => status.service === 'local' && !!current().ready,
    refresh: async () => (status = await Fermat.ai.status()),
    update: (now) => (status = now),
  };
})();
