import { preview } from 'vite';
import { WebSocketServer } from 'ws';
import { createReadStream, statSync } from 'node:fs';
import { join } from 'node:path';
import { code, token, reviewAccount, reviewGames, reviewNights, reviewState } from './poker-review-fixtures.mjs';

const port = Number(process.env.POKER_REVIEW_PORT || 3000);
const attachments = process.env.POKER_REVIEW_ATTACHMENTS_DIR;
const attachedFiles = new Set([
  'poker-default-concept.png', 'poker-orange-neon-lobby.png',
  'poker-coral-lobby-desktop.png', 'poker-coral-lobby-mobile.png',
  'poker-coral-table-desktop.png', 'poker-coral-table-mobile.png'
]);
const modes = new Set(['lobby', 'room', 'hand', 'showdown', 'profile', 'reconnecting']);
const designIndex = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PØker design review</title><link rel="icon" href="/poker-mark.svg"><style>
*{box-sizing:border-box}body{margin:0;background:#09151e;color:#f7f2e6;font:16px system-ui}main{max-width:660px;margin:9vh auto;padding:24px}
h1{font-size:3rem;letter-spacing:-.07em;margin:0}p{line-height:1.5;color:#b3c7ca}nav{display:grid;gap:8px}
a{color:#ffb177;background:#122630;border:1px solid #32505b;border-radius:12px;padding:13px;text-decoration:none}a:focus-visible{outline:2px solid #ff9b52}
</style><main><h1>PØker design review</h1><p>The signed-in links use an isolated display fixture. They never connect to production or submit wagers or purchases. Open Appearance to try all six skins on the same hand.</p><nav>
<a href="/">Default homepage</a><a href="/?review=lobby">Default signed-in lobby</a>
<a href="/?review=room#/table/${code}">Room entry</a>
<a href="/?review=hand#/table/${code}?token=${token}">Default eight-seat river</a>
<a href="/?review=showdown#/table/${code}?token=${token}">Split-pot showdown</a>
</nav></main>`;

function requestMode(req) {
  try {
    const mode = new URL(req.headers.referer).searchParams.get('review');
    return modes.has(mode) ? mode : '';
  } catch {
    return '';
  }
}

const websocket = new WebSocketServer({ noServer: true });
let firstSnapshotAt = Date.now();
const server = await preview({
  configFile: false,
  preview: { host: '0.0.0.0', port, strictPort: true },
  plugins: [{
    name: 'poker-review-fixtures',
    configurePreviewServer({ middlewares }) {
      middlewares.use((req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        const mode = requestMode(req);
        if (attachments && attachedFiles.has(url.pathname.slice(1)) && ['GET', 'HEAD'].includes(req.method)) {
          const file = join(attachments, url.pathname.slice(1));
          try {
            const stat = statSync(file);
            if (stat.isFile()) {
              res.writeHead(200, { 'content-type': 'image/png', 'content-length': stat.size });
              if (req.method === 'HEAD') return res.end();
              return createReadStream(file).pipe(res);
            }
          } catch { /* Fall through when archived review files are unavailable. */ }
        }
        const json = (status, body) => {
          res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
          res.end(JSON.stringify(body));
        };
        if (url.pathname === '/review') {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          return res.end(designIndex);
        }
        if (!url.pathname.startsWith('/api/')) return next();
        if (url.pathname === '/api/auth/me') return mode ? json(200, reviewAccount) : json(401, {});
        if (url.pathname === '/api/auth/crashout/start') {
          res.writeHead(302, { location: 'https://crashout-network.pages.dev/' });
          return res.end();
        }
        if (url.pathname === '/api/telegram/config') return json(200, { enabled: false });
        if (!mode) return json(401, { error: 'Open a signed-in fixture from /review.' });
        if (url.pathname === '/api/hosted-games') return json(200, { games: reviewGames });
        const nights = reviewNights();
        if (url.pathname === '/api/poker-nights' && req.method === 'GET') return json(200, { nights });
        if (url.pathname === '/api/poker-nights/' + nights[0].id && req.method === 'GET') return json(200, { night: nights[0] });
        if (url.pathname === `/api/tables/${code}` && req.method === 'GET') {
          const seated = url.searchParams.get('token') === token;
          if (!seated) return json(200, reviewState('room'));
          if (Date.now() > firstSnapshotAt + 18000) firstSnapshotAt = Date.now();
          return json(200, reviewState(mode === 'room' ? 'hand' : mode, firstSnapshotAt));
        }
        if (url.pathname === `/api/tables/${code}/join`) return json(200, { token });
        if (url.pathname === `/api/tables/${code}/recover`) return json(404, {});
        if (url.pathname === `/api/tables/${code}/action` && req.method === 'POST') {
          let body = '';
          req.on('data', chunk => { if (body.length < 8192) body += chunk; });
          req.on('end', () => {
            let action;
            try { action = JSON.parse(body); } catch { return json(400, { error: 'Invalid request.' }); }
            if (action?.type === 'profile' && action.token === token) {
              return json(200, reviewState(mode === 'room' ? 'hand' : mode, firstSnapshotAt));
            }
            return json(409, { error: 'This isolated visual fixture does not submit gameplay or commerce actions.' });
          });
          return;
        }
        if (req.method !== 'GET') {
          return json(409, { error: 'This isolated visual fixture does not submit gameplay or commerce actions.' });
        }
        return json(404, { error: 'This route is not included in the review fixture.' });
      });
    }
  }]
});
server.httpServer.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== `/api/tables/${code}/ws` || url.searchParams.get('token') !== token) {
    socket.destroy();
    return;
  }
  websocket.handleUpgrade(req, socket, head, connection => {
    connection.on('message', payload => { if (payload.toString() === 'ping') connection.send('pong'); });
  });
});
server.printUrls();
