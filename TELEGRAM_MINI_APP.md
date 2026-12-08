# PØker — Telegram Mini App

PØker’s Telegram client is the same React application and authoritative Cloudflare/Durable Object poker backend used by the website. Telegram does not run a separate poker engine, player pool, tournament coordinator, or chip ledger.

## Current behavior

- Website players authenticate through CrashØut NetwØrk.
- Telegram Mini App players authenticate from signed `Telegram.WebApp.initData`.
- Telegram launch data is validated server-side before a normal Crashout account session is issued.
- Discord and Telegram identities can be explicitly linked into one canonical Crashout Poker account.
- Telegram and website users share the same tables, tournaments, and lifetime stats.
- Telegram bot notifications support tournament starts, table moves, tournament results, hosted-table events, and optional turn reminders.

## Telegram setup

Use BotFather to create/select the Crashout Poker bot and configure its Main Mini App (or named Mini App) to the deployed site.

Production URL example:

```text
https://full-tilt-poker-site.milesgoeswildtv.workers.dev/
```

Telegram's official Mini App bridge is loaded by `index.html` before React.

## Cloudflare configuration

Set the TELEGRAM_BOT_TOKEN Worker secret for signed launch validation and outbound game notifications. Never commit the bot token to GitHub.

Set the Worker variables TELEGRAM_BOT_USERNAME, TELEGRAM_APP_SHORT_NAME for a named Mini App if used, and TELEGRAM_INITDATA_MAX_AGE to control the launch data age limit.

## Direct game links

Crashout encodes only the game type and six-character public game code in Telegram `startapp` parameters. Private session bearer tokens are never placed in Telegram invite links.

Main Mini App:

```text
https://t.me/<bot_username>?startapp=table_FT7K2Q
https://t.me/<bot_username>?startapp=tournament_ABC123
```

Named Mini App:

```text
https://t.me/<bot_username>/<app_short_name>?startapp=table_FT7K2Q
https://t.me/<bot_username>/<app_short_name>?startapp=tournament_ABC123
```

## Authentication contract

The browser sends raw `Telegram.WebApp.initData` to:

```text
POST /api/auth/telegram
```

The Worker validates Telegram's signed launch data, rejects stale/malformed identities, maps the user to `telegram:<id>`, resolves any canonical Discord link, synchronizes the standard PlayerAccount, and issues the same signed HttpOnly Secure Crashout account cookie used by the website.

The application never trusts `Telegram.WebApp.initDataUnsafe` as authentication evidence.

## Pre-release verification

1. Verify signed Mini App launch data opens the expected game and loads the player profile.
2. Check that shared tables and tournament links work from both clients.
3. Check notification preferences and outbound bot delivery in the configured environment.
4. Re-run PØker CI on the exact release commit.
