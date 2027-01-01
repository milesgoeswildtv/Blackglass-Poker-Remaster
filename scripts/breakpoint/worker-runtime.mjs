import assert from 'node:assert/strict';
import { convertV4MiniflareOptions, Miniflare, Response } from 'miniflare';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openNetworkSession } from '../../worker/auth.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2',
};
const workerConfig = JSON.parse(await readFile(join(root, 'wrangler.jsonc'), 'utf8'));
const assetsRoot = join(root, 'dist');

async function assets(request) {
  let path = resolve(assetsRoot, '.' + decodeURIComponent(new URL(request.url).pathname));
  if (path === assetsRoot || !extname(path)) path = join(assetsRoot, 'index.html');
  if (!path.startsWith(assetsRoot + sep)) return new Response(null, { status: 404 });
  try {
    return new Response(await readFile(path), { headers: { 'content-type': contentTypes[extname(path)] ?? 'application/octet-stream' } });
  } catch {
    return new Response(null, { status: 404 });
  }
}

export async function startWorker(services, output, telemetry) {
  for (const origin of [services.coinUrl, services.accessUrl]) {
    assert.equal(new URL(origin).hostname, '127.0.0.1');
  }
  const entry = join(output, 'breakpoint-worker.mjs');
  await build({ entryPoints: [join(root, workerConfig.main)], bundle: true, format: 'esm', platform: 'node', outfile: entry });

  const durableObjects = Object.fromEntries(workerConfig.durable_objects.bindings.map(binding =>
    [binding.name, { className: binding.class_name, useSQLite: true }]));
  const bindings = {
    AUTH_SECRET: services.authSecret,
    CRASHOUT_POKER_ADAPTER_KEY: services.key,
    CRASHOUT_COIN_GATEWAY: services.coinUrl,
    CRASHOUT_POKER_HOST_ACCESS_URL: services.accessUrl,
    CRASHOUT_TEST_BOTS: 'off',
    CRASHOUT_MTT_TIMINGS: '1',
  };
  const outFaults = new Map();
  const origins = new Set([services.coinUrl, services.accessUrl]);
  let runtime;
  let origin;
  async function start() {
    runtime = new Miniflare(convertV4MiniflareOptions({
      host: '127.0.0.1', port: 0, resourcePersistencePath: join(output, 'durable-objects'),
      workers: [{
        name: 'breakpoint-folded', modules: true, scriptPath: entry, modulesRoot: output, bindings,
        compatibilityDate: workerConfig.compatibility_date, compatibilityFlags: ['nodejs_compat'],
        durableObjects, serviceBindings: { ASSETS: assets },
        outboundService: async request => {
        const target = new URL(request.url);
        if (!origins.has(target.origin)) return new Response(null, { status: 451 });
        const start = performance.now();
        const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text();
        const operation = body ? JSON.parse(body) : null;
        const command = operation?.command;
        try {
          const response = await fetch(target, { method: request.method, headers: request.headers, body });
          const content = await response.text();
          const faults = command && outFaults.get(command.action);
          const fault = response.ok && faults ? faults.findIndex(match=>match(command)) : -1;
          if (fault>=0) {
            faults.splice(fault,1);
            telemetry.injectedLostResponses++;
            return new Response(JSON.stringify({ error: 'Breakpoint dropped a successful adapter response' }), {
              status: 503, headers: { 'content-type': 'application/json' },
            });
          }
          return new Response(content, { status: response.status, headers: { 'content-type': 'application/json' } });
        } finally {
          telemetry.gateway.add(command?.action ?? 'wallet-or-profile', performance.now() - start);
          if(command)telemetry.gateway.add(`${operation.operation} ${command.action}`,performance.now()-start);
        }
        },
      }],
    }));
    origin = (await runtime.ready).origin;
  }
  await start();
  return {
    get origin() { return origin; },
    loseResponse(action, match = () => true) {
      if(!outFaults.has(action))outFaults.set(action,[]);
      outFaults.get(action).push(match);
    },
    async restart() { await runtime.dispose(); await start(); },
    async stop() { await runtime.dispose(); },
    async accountCookie(account) {
      const accounts = await runtime.getDurableObjectNamespace('ACCOUNTS');
      const env = {
        ...bindings,
        ACCOUNTS: {
          idFromName: name => accounts.idFromName(name),
          get: id => ({
            fetch: async (input, init) => {
              const request = new globalThis.Request(input, init);
              const response = await accounts.get(id).fetch(request.url, {
                method: request.method, headers: request.headers,
                body: request.body ? await request.text() : undefined,
              });
              return new globalThis.Response(await response.text(), { status: response.status, headers: response.headers });
            },
          }),
        },
      };
      return (await openNetworkSession(env, { sub: account.id, name: account.name })).split(';', 1)[0];
    },
  };
}
