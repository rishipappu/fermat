/* Downloads one large file. A stopped download carries on where it left off, and the file only gets
   its real name once its contents are what they should be. */
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

/* give up on a try when nothing has arrived for this long */
const QUIET = 60_000;
const TRIES = 5;

const problem = (code, message = code) => Object.assign(new Error(message), { code });
const sizeOf = (file) => fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;

/* how much of a file is here already */
const arrived = (target, { size }) => (sizeOf(target) === size ? size : Math.min(sizeOf(`${target}.part`), size));

async function download({ url, size, sha256 }, target, { get, signal, onCheck, wait = 2000 }) {
  if (sizeOf(target) === size) return;
  const part = `${target}.part`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (sizeOf(part) > size) fs.rmSync(part);
  for (let tries = 1; sizeOf(part) < size; tries++) {
    const before = sizeOf(part);
    try {
      await more(url, part, size, { get, signal });
    } catch (error) {
      if (signal.aborted) throw problem('cancelled');
      if (['disk', 'missing'].includes(error.code)) throw error;
      if (sizeOf(part) > before) tries = 1;
      if (tries >= TRIES) throw problem('network', error.message);
      await new Promise((ok) => setTimeout(ok, wait * tries));
      if (signal.aborted) throw problem('cancelled');
    }
  }
  onCheck();
  if ((await hash(part, signal)) !== sha256) {
    fs.rmSync(part);
    throw problem('damaged', `${url} is not the file it should be`);
  }
  fs.renameSync(part, target);
}

/* adds what is missing to the end of the file */
async function more(url, part, size, { get, signal }) {
  const quiet = new AbortController();
  let timer;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => quiet.abort(), QUIET);
  };
  alive();
  let out;
  try {
    const from = sizeOf(part);
    const reply = await get(url, {
      headers: from ? { range: `bytes=${from}-` } : {},
      signal: AbortSignal.any([signal, quiet.signal]),
    });
    if (reply.status === 404 || reply.status === 410) throw problem('missing', `${url} is not there any more`);
    if (!reply.ok) throw new Error(`The server answered ${reply.status}`);
    /* a server that ignores the range sends the whole file again */
    const add = from && reply.status === 206;
    let done = add ? from : 0;
    out = fs.openSync(part, add ? 'a' : 'w');
    for await (const bytes of reply.body) {
      alive();
      if (done + bytes.length > size) throw new Error('The file is longer than it should be');
      write(out, bytes);
      done += bytes.length;
    }
    if (done < size) throw new Error('The connection closed early');
  } finally {
    clearTimeout(timer);
    if (out !== undefined) fs.closeSync(out);
  }
}

function write(out, bytes) {
  try {
    for (let at = 0; at < bytes.length;) at += fs.writeSync(out, bytes, at);
  } catch (error) {
    throw problem(error.code === 'ENOSPC' ? 'disk' : 'unknown', error.message);
  }
}

async function hash(file, signal) {
  const sum = createHash('sha256');
  for await (const bytes of fs.createReadStream(file, { highWaterMark: 1 << 20 })) {
    if (signal.aborted) throw problem('cancelled');
    sum.update(bytes);
  }
  return sum.digest('hex');
}

module.exports = { arrived, download, problem };
