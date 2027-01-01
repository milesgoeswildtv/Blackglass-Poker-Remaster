import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const literal = value => "'" + String(value).replaceAll("'", "''") + "'";
export const setting = (name, value) => `select set_config(${literal(name)},${literal(value)}, true)`;

export function database(path = process.env.BREAKPOINT_DATABASE) {
  const config = JSON.parse(readFileSync(join(path, 'database.json'), 'utf8'));
  const origin = new URL(config.restUrl);
  assert.equal(origin.hostname, '127.0.0.1');
  assert.equal(origin.protocol, 'http:');
  assert.match(config.dbContainer, /^folded-breakpoint-[a-f0-9]{8}-db$/);
  const labels = JSON.parse(execFileSync('docker', ['inspect', '--format', '{{json .Config.Labels}}', config.dbContainer],
    { encoding: 'utf8' }));
  assert.equal(labels['folded.breakpoint'], 'true');
  return {
    ...config,
    query(sql) {
      return execFileSync('docker', ['exec', '-i', config.dbContainer, 'psql', '-XAtq', '-U', 'postgres', '-d', 'postgres',
        '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();
    },
    jwt(role, additional = {}) {
      const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
      const body = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({
        role, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 90_000, ...additional,
      });
      return body + '.' + createHmac('sha256', config.jwtSecret).update(body).digest('base64url');
    },
  };
}

export function enableEconomy(db) {
  db.query(`begin;
    update network_economy.settings set enabled=true;
    update network_economy.sources set enabled=true where destination='poker';
    select network_economy.save_coin_version(null,
      jsonb_build_object('version',(network_economy.coin_config()).version,'folded_enabled',true,
        'd_buy_in',50,'a_buy_in',250,'o_buy_in',1500,'min_players',4),'Operation Breakpoint local fixture');
    commit;`);
}

export function seedAccounts(db, count, openingBalance, run = 'breakpoint') {
  const accounts = Array.from({ length: count }, (_, index) => {
    const id = randomUUID();
    return { id, name: 'QA ' + (index + 1), username: 'bp_' + id.replaceAll('-', '').slice(0, 18), balance: openingBalance };
  });
  db.query(`begin;
    insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values
      ${accounts.map(account => `(${literal(account.id)},${literal(account.username + '@example.invalid')},
          '{"provider":"discord"}',${literal(JSON.stringify({ username: account.username, display_name: account.name }))})`).join(',')};
    select network_economy.coin(id,${openingBalance},'test',id,${literal(run)}) from public.profiles
      where id in (${accounts.map(account => literal(account.id)).join(',')});
    commit;`);
  return accounts;
}

export class Stats {
  constructor() { this.latencies = new Map(); }
  add(key, elapsed) {
    if (!this.latencies.has(key)) this.latencies.set(key, []);
    this.latencies.get(key).push(elapsed);
  }
  summary() {
    const round = number => Math.round(number * 1000) / 1000;
    return Object.fromEntries(this.latencies.entries().map(([key, values]) => {
      const sorted = values.toSorted((a, b) => a - b);
      const quantile = p => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
      return [key, {
        samples: values.length, averageMs: round(values.reduce((sum, value) => sum + value, 0) / values.length),
        p95Ms: round(quantile(0.95)), p99Ms: round(quantile(0.99)), maxMs: round(quantile(1)),
      }];
    }));
  }
}
