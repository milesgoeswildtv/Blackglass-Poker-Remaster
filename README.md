# PØker

Private play-chip No-Limit Texas Hold’em for the CrashØut NetwØrk community, built as a React/Vite frontend on a Cloudflare Worker with Durable Objects.

## Accounts and access

- Sign in through CrashØut NetwØrk. The Worker keeps profile data and lifetime stats in PlayerAccount.
- Players can practice with bots or join hosted games. CrashØut NetwØrk is authoritative for permanent host access and handles purchases.
- PØker stores the selected Appearance skin in the browser. It applies to that player's view of the lobby and table.

### Public policy + support
- `/terms.html`
- `/privacy.html`
- `/contact.html`
- Past purchases and PØker account support: `fckthefees@gmail.com`

PØker uses play chips only. It does not provide real-money wagering, cash-out, purchased playable chips, or monetary prizes.

## Cloudflare architecture

`TABLES` → `PokerTable` Durable Objects  
`TOURNAMENTS` → `TournamentCoordinator` Durable Objects  
`TOURNAMENT_CHATS` → `TournamentChat` Durable Objects  
`ACCOUNTS` → `PlayerAccount` Durable Objects  
`ASSETS` → built Vite frontend

All `/api/*` requests are routed through the Worker before SPA asset fallback. Wrangler migrations contain all Durable Object classes; do not remove or rename existing migration entries on a deployed environment.

## Discord configuration

Required Worker secrets:

```text
DISCORD_CLIENT_ID
DISCORD_CLIENT_SECRET
AUTH_SECRET
```

Optional:

```text
DISCORD_REDIRECT_URI
```

The production callback must use the same authoritative Cloudflare Worker origin
that serves the React application and `/api/*`. Obtain that origin from the
existing `blackglass-poker-remaster` Worker in the Afterdarklabs dashboard; do
not infer it from the script name or reuse an older account's hostname.

```text
<verified-existing-worker-origin>/api/auth/callback
```

## Crashout Network identity linking

Crashout Poker links an already-authenticated Discord or Telegram Poker account to the user's Crashout Network identity without replacing the Poker account or changing its stats, sessions, or canonical player ID.

Worker secrets:

```text
CRASHOUT_OIDC_CLIENT_ID
CRASHOUT_OIDC_CLIENT_SECRET
CRASHOUT_POKER_ADAPTER_KEY
```

The confidential OAuth client must be registered in the shared Supabase project's Authentication → OAuth Apps with this exact redirect URI:

```text
https://blackglass-poker-remaster.afterdarklabs.workers.dev/api/auth/crashout/callback
```

The shared `claim-destination-identity` Edge Function also requires these Supabase function secrets: `CRASHOUT_POKER_ADAPTER_KEY_SHA256` (SHA-256 hex digest of the Worker adapter key) and `CRASHOUT_OIDC_CLIENT_ID_POKER` (the registered confidential OAuth client ID). The Edge Function verifies the OAuth ID token, issuer, audience, nonce, and adapter key before claiming the existing Poker canonical account ID.

The profile's Connected Accounts section starts the link flow. OAuth state, PKCE verifier, and nonce are held in secure, HTTP-only, short-lived cookies. The callback only marks the canonical Poker account as linked after the shared identity claim succeeds.

## Test bot QA toggle

The pregame **+ Test Bot** control is intended for launch QA and can be switched without editing the React layout.

```text
CRASHOUT_TEST_BOTS=on
```

- `on` (default in `wrangler.jsonc`) shows the control to the configured Crashout owner. If `CRASHOUT_OWNER_ACCOUNT_ID` is not configured yet, the table host can use it for QA.
- `off` hides the control and rejects `addbot` actions server-side.
- Set `CRASHOUT_TEST_BOTS` to `off` before public launch when test seating is no longer needed.

## Verification

Pushes to `main`, `visual-remaster`, `rebuild/after-hours-v2`, and
`codex/rebuild-00-access-foundation` run GitHub Actions on Node 22. Pull requests
into `main` or `rebuild/after-hours-v2` run the same checks:

```bash
npm install
npm run audit:prod
npm run audit:all
npm test
npm run build
npm run check:worker
```

`npm run check:worker` performs a Wrangler deployment dry-run. It validates the Worker and bindings but does not publish to Cloudflare.
