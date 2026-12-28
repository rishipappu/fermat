/* Prints the size and hash of each llama.cpp download in src/local-files.js, to copy there after its version changes. */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const { engine } = createRequire(import.meta.url)('../src/local-files.js');
for (const [system, { url }] of Object.entries(engine.files)) {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error(`${url} answered ${reply.status}`);
  const bytes = Buffer.from(await reply.arrayBuffer());
  console.log(`${system}: ${bytes.length}, '${createHash('sha256').update(bytes).digest('hex')}'`);
}
