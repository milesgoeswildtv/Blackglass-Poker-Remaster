# PØker lobby and poker nights

## Access and discovery

| Activity | Access |
| --- | --- |
| Private bot practice | Signed-in player, free |
| Create a regular table | Signed-in player, free. Share its link or opt in to the open-game list |
| Join a friend’s table or an open game | Signed-in player, free |
| Schedule a one-off or weekly PØker Night | Signed-in player, free |
| Join a tournament | Signed-in player. Entry is free or uses the host's locked CØIN buy-in |
| Create a tournament | Permanent CrashØut NetwØrk Exchange license, $5 USD |

The Network remains the source of truth for sign-in and the tournament license. Old PØker host credits stay in historical account records. The current create path checks the Network license for tournaments. An entitlement outage does not interrupt regular table creation, entry, or practice.

The existing open-game list shows actual waiting tables and open tournament registration. A friend can follow a six-character table link or enter the code in the lobby. Newly created regular tables from the UI start link-only unless their host checks the listing option. Older clients that omit the listing field keep the previous listing behavior. Standard tables retain their existing capacity.

## Scheduled games

Create an optional public listing or share the signed-in event link directly. Each event holds eight seats including the host. Reservations use the Network account and fill in order. Releasing a confirmed seat before the room opens promotes the first person on the waitlist. Hosts can open the room 15 minutes before start, up to one hour after. Opening the room locks the RSVP roster for the short seating window. During that window only confirmed accounts can take a seat. The host can deal at the scheduled start if everyone has arrived, or after the 15-minute hold if enough people are seated. Unclaimed seats then open to people with the event link, subject to the existing restriction on joining a game after it starts.

Weekly scheduling repeats the same UTC time, which can shift the local time during daylight-saving changes. The next occurrence appears when the game ends or one hour after its scheduled start, whichever comes first. Cancel the upcoming occurrence to stop the series. Each week has its own RSVP list. The lobby refreshes automatically and shows upcoming-room reminders for confirmed players. Existing linked Telegram accounts can opt into reminder and seat-promotion messages through their PØker profile. These messages use the existing outbox and do not require a new bot.

The summary and largest replayable settled pot still held in the table’s hand history are available to the players who actually sat. Replays contain public game steps and explicitly revealed cards. Event records and recaps expire after 30 days. PØker uses an isolated instance of the existing GameRegistry Durable Object for events and alarms, with no new binding or schema migration. Existing table sessions and poker rules supply all live gameplay state.

## Practice and return measurement

Practice uses three opponents with distinct tendencies. Muck Rat plays tight, River Goblin applies pressure, and Call Station calls wide. Their decisions use bot cards, board cards, and existing legal-action information. The Table & Hand Log shows a short review of the player’s last decision after a completed hand. This is a heuristic practice opponent and a general poker explanation.

The existing game-admin authorization protects `GET /api/access/admin/player-return`. Its UTC-day cohorts count first observed completed hands with at least two real signed-in players and repeat play on a later day within 14 days. Playback, practice, lobby traffic, and repeat games on the same UTC day do not increment the numerator. A cohort becomes final after its full 14-day window. Data starts at rollout, and the admin response returns daily counts for the last 45 UTC days. The registry stores an account digest for deduplication and no profile information. Collection is asynchronous and best-effort.

## Verification

`tests/practice-entry.test.js` runs the live Worker modules with isolated Durable Object fixtures. It covers free table creation without the Store, entitlement and refund behavior, an eight-seat game, waitlist promotion, attendee-only recap access, recurrence, private practice, and return counts. `qa/home-internal-runtime.spec.mjs` exercises the lobby and reservations in Chromium at desktop and portrait phone sizes. Telegram delivery requires a configured existing bot and linked test account.
