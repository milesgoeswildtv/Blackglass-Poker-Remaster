import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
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
  const router=join(root,workerConfig.main);
  const checkpointFaults=new Set();
  const recoveryFixture=process.env.BREAKPOINT_RECOVERY_FIXTURE==='1';
  const input=recoveryFixture?{stdin:{resolveDir:root,contents:`
    export * from ${JSON.stringify(router)};
    export {default} from ${JSON.stringify(router)};
    import {PokerTable as Table} from ${JSON.stringify(router)};
    export class PokerTable extends Table {
      async fetch(request) {
        if(new URL(request.url).pathname==='/mtt/recovery'){
          const probe=await request.clone().json();
          if(probe.operation!=='release'){
            const response=await this.env.BREAKPOINT_CHECKPOINTS.fetch('https://checkpoint.fixture/'+probe.code+'/'+probe.number);
            if(response.status===404)return Response.json({error:'Fixture checkpoint unavailable.'},{status:404});
          }
        }
        return super.fetch(request);
      }
    }`}}:{entryPoints:[router]};
  await build({ ...input, bundle: true, format: 'esm', platform: 'node', outfile: entry });

  const durableObjects = Object.fromEntries(workerConfig.durable_objects.bindings.map(binding =>
    [binding.name, { className: binding.class_name, useSQLite: true }]));
  const bindings = {
    AUTH_SECRET: services.authSecret,
    CRASHOUT_POKER_ADAPTER_KEY: services.key,
    CRASHOUT_COIN_GATEWAY: services.coinUrl,
    CRASHOUT_POKER_HOST_ACCESS_URL: services.accessUrl,
    CRASHOUT_TEST_BOTS: 'off',
    CRASHOUT_MTT_TIMINGS: '1',
    CRASHOUT_MTT_BATCH: process.env.BREAKPOINT_MTT_BATCH === 'off' ? 'off' : 'on',
    ACCESS_ADMIN_SECRET: randomUUID(),
    CRASHOUT_RECOVERY_ADMIN_SECRET: randomUUID(),
    FOLDED_OPERATIONS_SECRET: randomUUID(),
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
        durableObjects, serviceBindings: { ASSETS: assets,
          ...(recoveryFixture?{BREAKPOINT_CHECKPOINTS:request=>new Response(null,{
            status:checkpointFaults.has(new URL(request.url).pathname)?404:204,
          })}:{}) },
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
    faultCheckpoint(code,number) { assert.ok(recoveryFixture);checkpointFaults.add('/'+code+'/'+number); },
    operations(after, authenticated = true) {
      const query = after ? '?after=' + encodeURIComponent(after) : '';
      const headers = authenticated ? { authorization: 'Bearer ' + bindings.FOLDED_OPERATIONS_SECRET } : {};
      return fetch(origin + '/api/access/admin/games/operations' + query, { headers });
    },
    admin(code,body,{recoveryKey=body.action==='recovery-cancel'}={}) {
      return fetch(origin+'/api/access/admin/games/tournament/'+code+'/control',{
        method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+
          (recoveryKey?bindings.CRASHOUT_RECOVERY_ADMIN_SECRET:bindings.ACCESS_ADMIN_SECRET)},
        body:JSON.stringify(body),
      });
    },
    loseResponse(action, match = () => true) {
      if(!outFaults.has(action))outFaults.set(action,[]);
      outFaults.get(action).push(match);
    },
    async restart() { await runtime.dispose(); await start(); },
    async stop() { await runtime.dispose(); },
    async accountCookie(account, { expired = false } = {}) {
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
      const cookie = (await openNetworkSession(env, { sub: account.id, name: account.name })).split(';', 1)[0];
      if (!expired) return cookie;
      const encoded = cookie.slice(cookie.indexOf('=') + 1).split('.')[0];
      const claims = JSON.parse(Buffer.from(encoded, 'base64url'));
      claims.exp = Date.now() - 1_000;
      const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
      return 'ftp_account=' + body + '.' + createHmac('sha256', bindings.AUTH_SECRET).update(body).digest('base64url');
    },
  };
}
