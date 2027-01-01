import { createHash, randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createServer as httpServer, request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createWriteStream } from 'node:fs';
import assert from 'node:assert/strict';

async function localPort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

export async function startEdge(db, network, output, { webhookSecret } = {}) {
  assert.equal(new URL(db.restUrl).hostname, '127.0.0.1');
  const proxy = httpServer((request, response) => {
    if (!request.url.startsWith('/rest/v1/')) {
      response.writeHead(404).end();
      return;
    }
    const upstream = httpRequest(db.restUrl + request.url.slice('/rest/v1'.length), {
      method: request.method, headers: request.headers,
    }, result => {
      response.writeHead(result.statusCode, result.headers);
      result.pipe(response);
    });
    upstream.on('error', () => response.writeHead(502).end());
    request.pipe(upstream);
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const key = randomBytes(48).toString('hex');
  const authSecret = randomBytes(48).toString('hex');
  const env = {
    ...process.env, SUPABASE_URL: 'http://127.0.0.1:' + proxy.address().port, SUPABASE_SERVICE_ROLE_KEY: db.jwt('service_role'),
    CRASHOUT_POKER_ADAPTER_KEY_SHA256: createHash('sha256').update(key).digest('hex'),
    NO_PROXY: '127.0.0.1,localhost',
    ...(webhookSecret ? { NETWORK_STRIPE_MODE: 'test', NETWORK_STRIPE_POKER_WEBHOOK_SECRET: webhookSecret } : {}),
  };
  const procs = [];
  const urls = {};
  const stop = () => {
    proxy.closeAllConnections();
    proxy.close();
    for (const proc of procs) {
      try { process.kill(-proc.pid, 'SIGTERM'); } catch { /* The local child may have exited. */ }
    }
  };
  try {
    const deno = process.env.BREAKPOINT_DENO ?? execFileSync('npm', ['exec', '--yes', '--package=deno', '--', 'which', 'deno'],
      { encoding: 'utf8' }).trim();
    const functions = ['network-game-events', 'poker-host-access'];
    if (webhookSecret) functions.push('poker-host-webhook');
    for (const name of functions) {
      const port = await localPort();
      const bootstrap = fileURLToPath(new URL('./edge-bootstrap.mjs', import.meta.url));
      const source = pathToFileURL(join(network, 'supabase/functions', name, 'index.ts')).href;
      const lifeline = spawn(deno, ['run', '--no-lock', '--node-modules-dir=none',
        '--allow-import=esm.sh', '--allow-net=127.0.0.1', '--allow-read=' + join(network, 'supabase/functions'),
        '--allow-env=SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,CRASHOUT_POKER_ADAPTER_KEY_SHA256,NETWORK_STRIPE_MODE,NETWORK_STRIPE_POKER_WEBHOOK_SECRET',
        bootstrap, source, String(port)], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
      procs.push(lifeline);
      const log = createWriteStream(join(output, name + '.log'));
      lifeline.stdout.pipe(log, { end: false });
      lifeline.stderr.pipe(log, { end: false });
      lifeline.once('close', () => log.end());
      urls[name] = 'http://127.0.0.1:' + port;
    }
    for (const [index, [name, url]] of Object.entries(urls).entries()) {
      for (let count = 0; ; count++) {
        if (await fetch(url).then(response => response.status === 405, () => false)) break;
        if (count === 119 || procs[index].exitCode !== null) throw new Error(`Could not start local ${name}. See its output log.`);
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
  } catch (error) {
    stop();
    throw error;
  }
  return { key, authSecret, coinUrl: urls['network-game-events'], accessUrl: urls['poker-host-access'],
    webhookUrl: urls['poker-host-webhook'], stop };
}
