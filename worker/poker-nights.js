import { authenticatedIdentity } from './auth.js';
import { accountRequest } from './account-links.js';
import { enqueueAccountNotification } from './account-notifications.js';
import { cloneHandReplay } from './hand-replay.js';
import { secureInt } from './fairness.js';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const WEEK = 7 * DAY;
const OPEN_EARLY = 15 * MINUTE;
const HOLD = 15 * MINUTE;
const OPEN_LATE = 60 * MINUTE;
const RETENTION = 30 * DAY;
const SEATS = 8;
const MAX_QUEUE = 40;
const PREFIX = 'night:';
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const CODES = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

function fail(error, status) {
  return json({ error }, status);
}

function roomBinding(env, code) {
  return env.TABLES.get(env.TABLES.idFromName(code));
}

function wireBody(body) {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

export async function handlePokerNights(req, env) {
  const url = new URL(req.url);
  const match = /^\/api\/poker-nights(?:\/([a-f0-9-]+)(?:\/(seat|open|cancel|recap))?)?$/.exec(url.pathname);
  if (!match) return null;
  const [, id = '', action = ''] = match;
  if (id && !UUID.test(id)) return fail('Poker night not found.', 404);
  const identity = await authenticatedIdentity(req, env);
  if (!identity) return fail('Log in through CrashØut NetwØrk.', 401);
  if (!env.GAME_REGISTRY || !env.ACCOUNTS) return fail('Poker nights are unavailable.', 503);
  try {
    const profile = await accountRequest(env, identity, '/profile');
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const actor = {
      id: profile.canonicalId,
      name: identity.displayName || identity.username || 'Player',
      avatarUrl: identity.avatarUrl || null
    };
    const stub = env.GAME_REGISTRY.get(env.GAME_REGISTRY.idFromName('poker-nights'));
    return await stub.fetch(new Request('https://games.internal/nights', wireBody({
      actor, id, action, method: req.method, data: body
    })));
  } catch (error) {
    console.warn('poker_night_request_failed', String(error?.message || error));
    return fail('Poker nights are temporarily unavailable.', 503);
  }
}

export function pokerNightJoinError(night, players, accountId, now = Date.now()) {
  if (!night) return null;
  if (players.length >= SEATS) return 'This PØker Night table is full.';
  if (now < night.holdUntil && !night.accounts.includes(accountId)) {
    return 'Seats are held for confirmed RSVPs. Open seats are released 15 minutes after start time.';
  }
  return null;
}

export function pokerNightStartError(night, players, now = Date.now()) {
  if (!night) return null;
  if (now < night.startAt) return 'The scheduled start time has not arrived.';
  if (now < night.holdUntil && night.accounts.some(id => !players.some(player => player.accountId === id))) {
    return 'Confirmed seats are held until everyone arrives or 15 minutes after start time.';
  }
  return null;
}

function statusAt(night, now) {
  if (night.cancelled) return 'cancelled';
  if (night.finished) return 'finished';
  if (night.opened) return 'open';
  if (now > night.startAt + OPEN_LATE) return 'missed';
  return 'upcoming';
}

function summary(night, id, now) {
  const mine = night.hostId === id;
  const position = night.queue.indexOf(id);
  const status = statusAt(night, now);
  const canEnter = status === 'open' && (mine || night.seats.includes(id) || now >= night.startAt + HOLD);
  return {
    id: night.id, title: night.title, host: night.host, startAt: night.startAt,
    weekly: night.weekly, listed: night.listed, nextId: night.nextId || null, status,
    seatCount: night.seats.length + 1, capacity: SEATS, waitCount: night.queue.length,
    reservation: mine ? 'host' : night.seats.includes(id) ? 'confirmed' : position >= 0 ? 'waitlist' : null,
    waitPosition: position >= 0 ? position + 1 : null,
    canOpen: mine && status === 'upcoming' && now >= night.startAt - OPEN_EARLY,
    canCancel: mine && status === 'upcoming' && !night.code,
    canRsvp: status === 'upcoming' && !mine && !night.code,
    code: canEnter ? night.code : undefined,
    startsSoon: (mine || night.seats.includes(id)) && (status === 'upcoming' || status === 'open') && now >= night.startAt - OPEN_EARLY && now < night.startAt + HOLD,
    recapSummary: status === 'finished' && night.attendees.includes(id) ? night.recap?.summary : undefined,
    canSeeRecap: status === 'finished' && !!night.recap && night.attendees.includes(id)
  };
}

function titleFor(input) {
  return typeof input === 'string' ? input.replace(/\s+/g, ' ').trim().slice(0, 72) : '';
}

function key(id) {
  return PREFIX + id;
}

// This registry instance owns its own alarm and serializes writes, including queue promotions.
export class PokerNights {
  constructor(storage, env) {
    this.storage = storage;
    this.env = env;
    this.tail = Promise.resolve();
  }

  serialize(operation) {
    const result = this.tail.then(operation);
    this.tail = result.catch(() => {});
    return result;
  }

  async save(night) {
    await this.storage.put(key(night.id), night);
  }

  async load() {
    return Array.from((await this.storage.list({ prefix: PREFIX })).values());
  }

  async schedule(nights, now) {
    const times = nights.flatMap(night => {
      const times = [night.startAt + RETENTION];
      if (!night.cancelled && night.weekly && !night.nextId) times.push(night.startAt + OPEN_LATE);
      if (!night.cancelled && !night.reminded && night.startAt > now - OPEN_LATE) times.push(night.reminderRetryAt || night.startAt - OPEN_EARLY);
      return times;
    });
    if (times.length) await this.storage.setAlarm(Math.max(now + 1000, Math.min(...times)));
    else await this.storage.deleteAlarm();
  }

  async createRecurrence(night, now) {
    const nextId = crypto.randomUUID();
    const startAt = night.startAt + WEEK * Math.max(1, Math.ceil((now - night.startAt + 1) / WEEK));
    const next = {
      id: nextId, title: night.title, hostId: night.hostId, host: night.host,
      startAt, weekly: true, listed: night.listed, seats: [], queue: [], attendees: []
    };
    night.nextId = nextId;
    await this.storage.put({ [key(night.id)]: night, [key(next.id)]: next });
    return next;
  }

  async tick(nights, now) {
    const current = [];
    for (const night of nights) {
      if (now >= night.startAt + RETENTION) {
        await this.storage.delete(key(night.id));
        continue;
      }
      if (!night.cancelled && night.weekly && !night.nextId && now >= night.startAt + OPEN_LATE) {
        current.push(await this.createRecurrence(night, now));
      }
      if (!night.cancelled && !night.reminded && now >= (night.reminderRetryAt || night.startAt - OPEN_EARLY)) {
        if (now >= night.startAt + HOLD) {
          night.reminded = true;
        } else {
          const delivered = await Promise.all([night.hostId, ...night.seats].map(accountId =>
            this.notify(night, accountId, 'poker-night-reminder')));
          night.reminded = delivered.every(Boolean);
          if (!night.reminded) night.reminderRetryAt = now + MINUTE;
        }
        await this.save(night);
      }
      current.push(night);
    }
    await this.schedule(current, now);
    return current;
  }

  async notify(night, accountId, kind) {
    return enqueueAccountNotification(this.env, accountId, {
      id: `${kind}:${night.id}:${accountId}`, kind, eventId: night.id,
      eventTitle: night.title, startAt: night.startAt, expiresAt: night.startAt + HOLD
    });
  }

  alarm() {
    return this.serialize(async () => this.tick(await this.load(), Date.now()));
  }

  fetch(request) {
    return this.serialize(async () => {
      const input = await request.json();
      const now = Date.now();
      if (input.complete) return this.complete(input, now);
      const { actor, id, action, method, data } = input;
      if (!actor?.id) return fail('Account unavailable.', 401);
      if (!id && method === 'POST') {
        const startAt = Number(data?.startAt);
        const title = titleFor(data?.title);
        if (!title || !Number.isSafeInteger(startAt) || startAt < now + 2 * MINUTE || startAt > now + 60 * DAY) {
          return fail('Add a name and choose a time from two minutes to 60 days from now.', 400);
        }
        const nights = await this.load();
        if (nights.filter(night => night.hostId === actor.id && statusAt(night, now) === 'upcoming').length >= 6) {
          return fail('You can schedule up to six upcoming poker nights.', 409);
        }
        const night = {
          id: crypto.randomUUID(), title, host: actor.name, hostId: actor.id, startAt,
          weekly: data?.weekly === true, listed: data?.listed === true, seats: [], queue: [], attendees: []
        };
        await this.save(night);
        await this.schedule([...nights, night], now);
        return json({ night: summary(night, actor.id, now) }, 201);
      }
      if (!id && method === 'GET') {
        const nights = await this.load();
        const visible = nights.filter(night => {
          const status = statusAt(night, now);
          const own = night.hostId === actor.id || night.seats.includes(actor.id) || night.queue.includes(actor.id);
          if (status === 'finished') return night.attendees.includes(actor.id);
          return (own || night.listed) && (status === 'upcoming' || status === 'open' && now < night.startAt + DAY);
        }).sort((a, b) => a.startAt - b.startAt);
        const upcoming = visible.filter(night => !night.finished).slice(0, 50);
        const completed = visible.filter(night => night.finished).slice(-10).reverse();
        return json({ nights: [...upcoming, ...completed].map(night => summary(night, actor.id, now)) });
      }
      const night = id && await this.storage.get(key(id));
      if (!night) return fail('Poker night not found.', 404);
      const view = summary(night, actor.id, now);
      if (method === 'GET' && action === 'recap') {
        return view.canSeeRecap ? json({ hand: night.recap }) : fail('This recap is available to players who attended.', 404);
      }
      if (method === 'GET' && !action) return json({ night: view });
      if (method !== 'POST') return fail('Method not allowed.', 405);
      if (action === 'seat') {
        if (!view.canRsvp) return fail('RSVPs are closed.', 409);
        if (data?.going === false) {
          const wasSeated = night.seats.includes(actor.id);
          night.seats = night.seats.filter(id => id !== actor.id);
          night.queue = night.queue.filter(id => id !== actor.id);
          const promoted = wasSeated && night.queue.shift();
          if (promoted) night.seats.push(promoted);
          await this.save(night);
          if (promoted) await this.notify(night, promoted, 'poker-night-seat');
        } else if (data?.going === true && !view.reservation) {
          if (night.seats.length < SEATS - 1) night.seats.push(actor.id);
          else if (night.queue.length < MAX_QUEUE) night.queue.push(actor.id);
          else return fail('The waitlist is full.', 409);
          await this.save(night);
          if (night.reminded && night.seats.includes(actor.id)) await this.notify(night, actor.id, 'poker-night-seat');
        }
        return json({ night: summary(night, actor.id, now) });
      }
      if (actor.id !== night.hostId || !['cancel', 'open'].includes(action)) return fail('Poker night host only.', 403);
      if (action === 'cancel') {
        if (!view.canCancel) return fail('This poker night can no longer be cancelled.', 409);
        night.cancelled = true;
        await this.save(night);
        await this.schedule(await this.load(), now);
        return json({ night: summary(night, actor.id, now) });
      }
      if (!view.canOpen && night.opened !== true) return fail('Open the room within 15 minutes before or one hour after start time.', 409);
      return this.open(night, actor);
    });
  }

  async open(night, actor) {
    if (night.opened) return json({ code: night.code });
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = night.code || Array.from({ length: 6 }, () => CODES[secureInt(CODES.length)]).join('');
      if (!night.code) {
        night.code = code;
        await this.save(night);
      }
      const room = roomBinding(this.env, code);
      const response = await room.fetch(new Request('https://table/init', wireBody({
        code, accountId: actor.id, hostName: actor.name, avatarUrl: actor.avatarUrl,
        pokerNight: { id: night.id, accounts: [actor.id, ...night.seats], startAt: night.startAt, holdUntil: night.startAt + HOLD }
      })));
      if (response.status === 409) {
        delete night.code;
        await this.save(night);
        continue;
      }
      if (!response.ok) return fail('The table could not be opened.', 503);
      night.opened = true;
      await this.save(night);
      return json({ code });
    }
    return fail('The table could not be opened.', 503);
  }

  async complete({ id, attendees, hand }, now) {
    const night = await this.storage.get(key(id));
    if (!night?.code) return fail('Poker night not found.', 404);
    if (night.finished) return json({ ok: true });
    night.finished = true;
    night.attendees = [...new Set(attendees.filter(Boolean))].slice(0, SEATS);
    if (hand?.replay?.steps?.length) {
      night.recap = {
        handNumber: hand.handNumber,
        summary: hand.summary,
        settledPot: hand.settledPot,
        replay: cloneHandReplay(hand.replay),
        revealed: (hand.revealed || []).map(({ playerId, cards }) => ({ playerId, cards: [...cards] }))
      };
    }
    if (night.weekly && !night.cancelled && !night.nextId) await this.createRecurrence(night, now);
    else await this.save(night);
    await this.schedule(await this.load(), now);
    return json({ ok: true });
  }
}

export async function recordCompletedPokerNight(env, game) {
  if (!game.pokerNight || !env.GAME_REGISTRY) return;
  const hands = (game.handHistory || []).filter(hand => hand.replay?.steps?.length);
  const hand = hands.reduce((best, item) => !best || item.settledPot > best.settledPot ? item : best, null);
  const stub = env.GAME_REGISTRY.get(env.GAME_REGISTRY.idFromName('poker-nights'));
  const response = await stub.fetch(new Request('https://games.internal/nights', wireBody({
    complete: true, id: game.pokerNight.id, attendees: game.players.map(player => player.accountId), hand
  })));
  if (!response.ok) throw new Error('The poker night recap could not be saved.');
}
