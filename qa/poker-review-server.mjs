import { preview } from 'vite';
import { WebSocketServer } from 'ws';
import { createReadStream, statSync } from 'node:fs';
import { join } from 'node:path';
import { code, token, reviewAccount, reviewGames, reviewNights, reviewState } from './poker-review-fixtures.mjs';

const port = Number(process.env.POKER_REVIEW_PORT || 3000);
const attachments = process.env.POKER_REVIEW_ATTACHMENTS_DIR;
const cinemaScreens = [
  'intro', 'home-desktop', 'home-mobile', 'home-small-phone', 'home-landscape', 'lobby-desktop', 'lobby-mobile',
  'browse-desktop', 'browse-mobile', 'settings-desktop', 'settings-mobile', 'entry-desktop', 'entry-mobile', 'scene-inventory'
];
const attachedFiles = new Set([
  'poker-default-concept.png', 'poker-orange-neon-lobby.png',
  'poker-coral-lobby-desktop.png', 'poker-coral-lobby-mobile.png',
  'poker-coral-table-desktop.png', 'poker-coral-table-mobile.png'
]);
const modes = new Set(['lobby', 'room', 'hand', 'showdown', 'profile', 'reconnecting']);
const designIndex = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PØker cinematic review</title><link rel="icon" href="/poker-mark.svg"><link rel="stylesheet" href="/poker-brand.css"><style>
*{box-sizing:border-box}
body{margin:0;background:#08090a;color:#f1ece3;font:16px/1.45 system-ui}
main{max-width:760px;margin:8vh auto;padding:24px}
h1{font-size:clamp(2.4rem,8vw,4rem);letter-spacing:-.06em;line-height:1;margin:0}p{color:#c1b9b1}
nav,ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:9px;padding:0;list-style:none}
a{display:block;color:#f5ba9e;background:#171819;border:1px solid #393a3b;border-radius:2px;padding:12px;text-decoration:none}
a:focus-visible{outline:2px solid #ff9b77}
</style><main><h1>P<span class="pokerBrandGlyph">Ø</span>ker design review</h1>
<p>Open the public entrance to see the cinematic introduction. Signed-in review links use isolated account, wallet, and table fixtures. Fixture actions cannot reserve CØIN or process payments.</p>
<nav aria-label="Interactive review">
<a href="/">Public entrance</a><a href="/?review=lobby">Signed-in lobby, directory, and Settings</a>
<a href="/?review=room#/table/${code}">Room entry</a>
<a href="/?review=hand#/table/${code}?token=${token}">Eight-seat river</a>
<a href="/?review=showdown#/table/${code}?token=${token}">Split-pot showdown</a>
</nav><h2>Screenshots</h2><ul>${cinemaScreens.map(file => `<li><a href="/review/evidence/${file}.jpg">${file.replaceAll('-', ' ')}</a></li>`).join('')}</ul></main>`;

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
        const screen = url.pathname.match(/^\/review\/evidence\/([a-z-]+)\.jpg$/)?.[1];
        if (screen && cinemaScreens.includes(screen) && ['GET', 'HEAD'].includes(req.method)) {
          const file = join('docs/screenshots/poker-cinema', screen + '.jpg');
          try {
            const stat = statSync(file);
            res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': stat.size });
            if (req.method === 'HEAD') return res.end();
            return createReadStream(file).pipe(res);
          } catch {
            res.writeHead(404);
            return res.end('Screenshot unavailable.');
          }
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
          res.writeHead(302, { location: 'https://crashout.games/' });
          return res.end();
        }
        if (url.pathname === '/api/telegram/config') return json(200, { enabled: false });
        if (!mode) return json(401, { error: 'Open a signed-in fixture from /review.' });
        if (url.pathname === '/api/hosted-games') return json(200, { games: reviewGames });
        if (url.pathname === '/api/tables/coin-terms') return json(200, {
          available: true, buy_ins: { d: 50, a: 250, o: 1500 }, min_players: 4, max_players: 8
        });
        if (url.pathname === '/api/coin-wallet') return json(200, { balance: 2000 });
        if (url.pathname === `/api/tables/${code}/entry`) return json(200, { table: reviewGames[0] });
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
