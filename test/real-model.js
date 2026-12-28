/* Downloads the real llama.cpp and the smaller real model, as Fermat does, and asks it a question. It needs about 2 GB.
   node test/real-model.js <folder to keep them in> */
const assert = require('node:assert/strict');
const path = require('node:path');
const files = require('../src/local-files');
const { Local } = require('../src/local');

async function main(folder) {
  const model = 'qwen3.5-2b';
  const local = new Local(path.resolve(folder), files);
  await local.download(model);
  assert.equal(local.status(model).state, 'ready', local.status(model).problem);
  const used = [];
  try {
    const reply = await local.converse({
      model,
      messages: [{ role: 'user', content: 'Use search_book to find what the book calls a "zorble", then say what it is in one sentence.' }],
      images: [],
      tools: [
        {
          name: 'search_book',
          description: 'Search the full text of the open textbook.',
          input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
        },
      ],
      onText: () => {},
      onBusy: () => {},
      runTool: async (name, input) => {
        used.push([name, input]);
        return { content: 'Page 12: ...A zorble is a triangle with two equal sides...' };
      },
      signal: new AbortController().signal,
    });
    console.log(used, reply, `${local.speed.toFixed(1)} tokens a second${local.engine.graphics ? '' : ', without the graphics card'}`);
    assert.equal(used[0]?.[0], 'search_book');
    assert.match(reply.text, /triangle/i);
  } finally {
    await local.stop();
  }
}

main(process.argv[2]).catch((error) => {
  console.error(error);
  process.exit(1);
});
