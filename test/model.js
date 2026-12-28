/* Stands in for llama.cpp's server in the tests: it takes the same arguments, and passes questions on to the test's own server. */
const http = require('node:http');
const { parseArgs } = require('node:util');

const { values } = parseArgs({ strict: false, options: { port: { type: 'string' }, model: { type: 'string' } } });
http
  .createServer(async (req, res) => {
    if (req.url === '/health') return res.end('{"status":"ok"}');
    if (req.headers.authorization !== `Bearer ${process.env.LLAMA_API_KEY}`) return res.writeHead(401).end('{}');
    let body = '';
    for await (const part of req) body += part;
    if (JSON.stringify(JSON.parse(body).messages.at(-1)).includes('Crash now')) process.exit(1);
    const reply = await fetch(`${process.env.FERMAT_API_URL}/local${req.url}`, {
      method: 'POST',
      body: JSON.stringify({ ...JSON.parse(body), file: values.model }),
    });
    res.writeHead(reply.status);
    try {
      for await (const part of reply.body) res.write(part);
      res.end();
    } catch {
      res.destroy();
    }
  })
  .listen(Number(values.port), '127.0.0.1');
