# FØLDED · Operation Breakpoint

## Launch decision

**Hold launch certification.** The audited casual CØIN ledger reconciled without a discrepancy. A tournament balance move can still stall both tables, and multi-table tournaments lack CØIN registration, prize escrow, refunds and payouts. The existing $5 USD Tournament License grants permission to host. Rules for tournament fees, refunds, splits, abandonment and settlement require approval before the missing financial path can be built and tested.

Hosted identity and checkout, managed-service disaster recovery, and the 24-hour soak remain open. Audit changes are in the local FØLDED branch `operation-breakpoint`. The FØLDED baseline was `ae81bdb164f059787da71ec0968c2b765ec8f34c` and the NetwØrk baseline was `bac09ee7bfbc13b04ccfe1548f84851431d2c6f0`. Production received no deployment, synthetic traffic, accounts, or transactions.

## Architecture and supported play

| Layer | Audited behavior |
| --- | --- |
| Accounts and admission | FØLDED uses NetwØrk sign-in and a signed session cookie. The account identity gates regular entries and determines the tournament host entitlement. The audit uses synthetic NetwØrk users with the same local session creation code and server-side identity mapping. |
| Public funded tables | Ð 50, A 250, Ø 1,500 CØIN. The exact buy-in is the starting chip count. A minimum of 4 seats is required to start and 8 seats are available. Public rooms are automatically listed and have a six-character invitation code. |
| Standard settlement | NetwØrk reserves CØIN, enforces affordability and a single active funded entry per member, and settles or refunds through its ledger. Eligible pre-start withdrawals and cancellations refund buy-ins. Completed games pay the first three seats with weights 5:2:1 and largest-remainder rounding. Hand winnings remain in chips until final settlement. There is no mid-game stack withdrawal in the audited rules. |
| Play-chip and practice | The play-chip table entry is available when funded admission is closed. The table engine supports 2–9 seats in this mode. Practice has one player and three in-engine opponents, with no economy effect. |
| Multi-table tournaments | 2–50 entrants and up to 8 seats per child table. A 50-player start provisions 7 tables. The planner has a 10-table guard. Settings include 100–1,000,000,000 starting chips, 1–1,440 minutes per blind level, standard/deep/turbo or up to 30 custom non-decreasing levels, optional big-blind ante, and optional scheduled breaks. The default break is 5 minutes every 55 minutes. The coordinator owns registration, seating, balancing, eliminations and standings. |
| Runtime | Cloudflare Worker with SQLite Durable Objects for accounts, tables, and tournaments, plus WebSocket game snapshots. The server owns the deck, betting order, timers and results. NetwØrk owns spendable CØIN and authoritative ledger records. Worker-side CØIN data tracks room terms and settlement state. |

## Executed and passed

| Test surface | Measured outcome |
| --- | --- |
| Five-card evaluator | All **2,598,960** combinations matched an independent classifier and full tiebreak vector. This includes 4 royal flushes, 36 other straight flushes and wheel straights. |
| Seven-card evaluator and shuffling | **50,000** seven-card samples matched the independent reference. **10,000** production shuffles each contained 52 unique cards. The first-position chi-square observation was 52.723 with 51 degrees of freedom. |
| Casual engine simulation | **4,000 complete sessions, 21,025 completed hands and 109,461 decisions** across a fixed seed and a newly selected seed. All modeled tier and seat combinations were exercised. There were 5,734 side-pot hands, up to 5 pots in one hand, 1,113 split-pot hands, 45 odd-chip cases, 1,476 timeouts, and 572 reloads of persisted engine state. |
| Full tournament engine | **640 completed 50-player tournaments, 20,567 hands and 167,609 decisions** from six successful batches through actual PokerTable and coordinator logic in-process. Waves ran at 2, 5, 10, 15, and 20 parallel tournaments. The 20-room wave held 1,000 synthetic players and up to 140 initial child tables. The test checks tournament ownership, standings, chip conservation, manual controls, and movement between child tables. The separately failed balance runs are listed below and excluded from these totals. |
| Tournament coordinator stress | **500** additional 50-player runs with **56,968 synthetic outcomes**, covering balancing, reconnect continuity, blind transitions, elimination ties and final-table consolidation. These outcomes are outside the full-engine hand totals. |
| Worker integration | Real local Workerd and SQLite Durable Objects, real WebSocket connections, actual Deno Edge Functions and authoritative PostgreSQL. The two-, five-, ten-, fifteen- and twenty-tournament scenarios completed all 52 tournaments and all 46 funded tables. The harness checked 50 distinct standings per tournament, 25,000 conserved chips per tournament, hidden-card shaping, correct local payouts, live wallet responses and recovery after a Worker restart. |
| Browser coverage | **54 Chromium QA tests passed** for desktop, mobile portrait/landscape, gameplay controls, rendering, reconnect and lobby flows with existing route fixtures. A separate actual-Worker browser test passed on desktop and an emulated iPhone viewport with synthetic signed-in accounts, live balances, code and public-directory entry, reload, refunds, and the license link into the NetwØrk Exchange. |
| Database interruption | PostgreSQL denied the PostgREST pool's real database connections during a seat reservation. FØLDED returned a temporary failure. Following database access restoration, the application recovered in **12.3 seconds**. The guest's wallet was unchanged until retry, the retry booked one seat, and subsequent withdrawal and cancellation restored both balances. |
| Dependencies and schema | All **52** NetwØrk migrations applied to isolated PostgreSQL. NetwØrk typechecking and migration checks passed. FØLDED's **337 default automated tests**, client build and Worker deployment dry run passed. Its production npm dependency audit reported zero advisories at run time. |

### CØIN reconciliation

The authoritative ledger run used 162 synthetic accounts and 20 active lanes. It completed **100,538 attempts** across Deno, PostgREST and PostgreSQL. This includes 93,882 accepted responses (including idempotent repeats), 6,041 expected rejections and 615 intentional reserve rollbacks. The harness checked 1,230 discarded-response retries, 224 settlement/cancellation races and a same-wallet race between a poker buy-in and an authenticated NetwØrk Exchange purchase.

| Ledger measure | Result |
| --- | ---: |
| Opening spendable balances | 80,000,251 CØIN |
| Total committed buy-ins | **8,959,750 CØIN** |
| Settled tables | 1,637 |
| Cancelled tables | 823 |
| Payouts returned to wallets | 8,461,200 CØIN |
| Refunds returned to wallets | 498,550 CØIN |
| Authorized store spend | 250 CØIN |
| Closing spendable balances | 80,000,001 CØIN |
| Reconciliation checkpoints | 249 |
| Unexplained discrepancy | **0 CØIN** |

Each wave compared independent per-account expected balances against the database before the run, after funding, and after finalization. The transaction-reference audit matched buy-in, refund and payout ledger entries to the same match, checked recipient awards against independent payout math, and confirmed no synthetic escrow remained open at run end. The 2,460 ledger-only sessions do not count toward the 4,000 full gameplay sessions.

Across the five combined runtime waves, the Worker separately reconciled 219,100 CØIN in buy-ins with 216,400 CØIN in payouts and 2,700 CØIN in refunds. The final database-wide check also included smoke runs and table cleanup after failed harness attempts. It accounted for **9,266,350 CØIN** across 1,705 settled and 866 cancelled synthetic tables, with 8,758,250 CØIN paid, 508,100 CØIN refunded and zero escrow remaining.

### Local load and latency

| Concurrent MTTs | Funded tables | Initial tables, including MTT children | Peak open WebSockets | Observed hands | Accepted actions | Tournament action average / p95 / p99 | First socket snapshot p95 |
| ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| 2 | 3 | 17 | 124 | 42 | 190 | 62 / 257 / 261 ms | 297 ms |
| 5 | 6 | 41 | 298 | 90 | 407 | 164 / 407 / 413 ms | 929 ms |
| 10 | 10 | 80 | 580 | 187 | 837 | 453 / 1,433 / 1,802 ms | 1,882 ms |
| 15 | 12 | 117 | 846 | 274 | 1,235 | 323 / 884 / 1,267 ms | 2,326 ms |
| 20 | 15 | 155 | **1,120** | 360 | 1,600 | 513 / 1,680 / 2,133 ms | 3,443 ms |

The ten-tournament run produced 8,701 game snapshot deliveries. Its funded-action p95 was 828 ms and its wallet-read p95 was 50 ms. At 20 ledger lanes, reserve average/p95/p99 was 344/812/1,716 ms and settlement was 625/1,462/2,486 ms over the full 667-second run. Ledger timings include the request through the Edge Function and PostgREST, and wallet timings measure the local read after commit. Internal database execution time and hosted cross-platform propagation delay were outside these timings.

The largest completed local wave ran 20 tournaments alongside 15 funded tables, with 17,136 socket messages. Registration p95 reached 6,320 ms. Funded-action p95 was 485 ms and wallet-read p95 was 24 ms. The harness sampled about 547 MiB RSS. One 582-account setup attempt hit the Miniflare control bridge's concurrent fixture limit. Batching only fixture creation recovered it, while all live connection and registration requests still hit the real Worker listener. A point-in-time ledger sample showed PostgreSQL at about 169% CPU and 2.44 GiB container memory including shared/page-cache accounting. An instantaneous lock sample showed one active database session and no waiting locks. These samples do not establish peak CPU, mean database lock wait, or production capacity.

The first combined run completed a **120-second postgame soak** with 124 open sockets and 22 extra table create/join/withdraw/cancel cycles. It kept querying standings and reconciled each refund cycle. A 24-hour active-game soak and failure-rate benchmark remain unverified.

## Findings and repairs

| Severity | Finding | Disposition |
| --- | --- | --- |
| Launch blocker | In a late tournament, an in-flight balancing move can arrive at a table for which every available seat would be the immediate small blind. The destination retries the same failed seat assignment. The source can wait with one player and an unacknowledged move prevents the coordinator from scheduling consolidation. | Open. Seed `3172031`, run 75 of the seeded concurrency wave, twice reproduced an unseated player and two stalled tables with five players remaining. The rerun command is below. The recovery must preserve the established small-blind restriction and prevent a pending move from blocking consolidation. |
| Launch blocker | There is no implemented CØIN tournament lifecycle. The host entitlement is separate from buy-ins and payouts. | Open. Confirm the tournament rules, then build a NetwØrk-controlled tournament escrow with auditable entry and idempotent completion or refund. The audit did not introduce an economic rule. |
| High | When an authoritative payout committed and its reply was lost, frequent state reads repeatedly deferred the retry alarm. Players could see settlement pending indefinitely while a viewer continued polling. | Fixed. Preserve the first scheduled retry. A permanent regression and a real Worker test verified that confirmation now completes while viewers are active. The real ledger settled once and the eight wallet balances reconciled. |
| High | A queued betting decision carried no turn/table revision. A delayed first-party action could reach the same seat's later turn or the next tournament table. | Fixed for the first-party client. Versioned actions are compared against the server's table and turn and refresh on rejection. A regression confirms that a delayed decision and a decision from the previous table leave the current turn intact. Unversioned requests remain accepted for client compatibility. |
| High | The tournament router authenticated the browser session but relied on the seat credential alone for a linked player's access. | Fixed for linked accounts. The trusted account from the signed-in session is passed to the coordinator and verified for session reads, host controls, chat, and the child-table HTTP and WebSocket routes. Historical seats with no stored account ID retain their bearer credential behavior. |
| Medium | Host-access documentation still described a $25 purchase and an obsolete Store route. | Corrected the game documentation to match the $5 NetwØrk Exchange path. |
| Medium | User-facing policy text describes the site as play-chip only, while funded casual rooms commit and return NetwØrk CØIN. | Open. The product and policy owner should review the wording against actual funded-table and tournament behavior. Policy text was outside the tested code fixes. |
| Verification gap | The local runtime has no proven production concurrency ceiling or 24-hour failure rate. | Open. Repeat the load across hosted regions and document an operating limit after measuring managed Worker and database telemetry. |

No unexplained CØIN changes, duplicate payouts, negative wallets, critical hand-calculation errors, or cross-room state collisions were observed in the executed checks. The account and authorization coverage was defensive. It included unauthenticated entry, the unlicensed host gate, non-host controls, linked-account continuity, stale decisions, capacity, and per-viewer state inspection. Rate limits for invite validation, chat and throwables exist in the reviewed code. Blanket per-account registration or gameplay rate limits and production Cloudflare policy were outside the verified envelope.

## Coverage still open

- Hosted NetwØrk OAuth and full round trips from Exchange through Stripe and the verified webhook require dedicated staging settings. The audit used the actual post-auth session code and a synthetic paid order in the isolated database. It verified FØLDED's Exchange link without making a payment.
- CØIN tournament entry, refunds and payouts could not run because the application has no such settlement path. All tested tournament standings and payouts were scored as play-chip placement only.
- Maximum-capacity gameplay completed in-process and at service levels listed above. The reliable cloud capacity, prolonged regional outages and failover, production database locks, remote WebSocket delivery distribution and 24-hour soak were unverified. The harness exercises Worker restart, lost gateway replies, database connection loss, client reloads and normal retries. The first local outage attempt exceeded a ten-second harness recovery window. A subsequent run used a window that allows PostgREST's documented reconnect backoff, verified recovery and reconciled the money. Unit tests cover interrupted provisioning and coordinator control transitions.
- Settings coverage sampled basic, ante, blind, break and capacity configurations and used focused rule tests. Arbitrary custom-blind combinations across all ranges were not enumerated. The browser pass used Chromium and emulated mobile dimensions. Safari on physical devices, accessibility tooling for screen readers, and hosted cross-device sign-in were outside the run.
- The real-runtime bots use a fast all-in mix to finish concurrent events. The wider behavior mix and fault frequency come from the in-process simulation. Game-launch authorization, client request ordering, and state visibility were checked with normal authorized accounts and safe contract tests.

## Reproduce in isolation

Prerequisites are Node 24, the two repository worktrees, Docker with PostgreSQL 15 and PostgREST 16 images, Deno, `jq`, and Chromium for browser tests. Install dependencies from each repository's lockfile. The FØLDED browser app must be built for the actual-Worker browser smoke. Use a fresh workspace-only output directory for each Worker invocation. Test fixtures write only to the Docker database created by the commands below. Keep `database.json` private because it contains the synthetic JWT key. The actual engine uses production shuffle code in services and injects seeded entropy only inside the dedicated engine test process.

```bash
# From the root of FØLDED
export BREAKPOINT_NETWORK=/workspace/crashout-network
export BREAKPOINT_OUT="$(mktemp -d)"
export BREAKPOINT_DATABASE="$BREAKPOINT_OUT/database"

npm ci
npm test
npm run build
bash scripts/breakpoint/database.sh start "$BREAKPOINT_DATABASE" "$BREAKPOINT_NETWORK"

BREAKPOINT_SEED=3172026 node scripts/breakpoint/math.mjs > "$BREAKPOINT_OUT/math.json"
BREAKPOINT_ENGINE_TEST=1 BREAKPOINT_SEED=3172026 node scripts/breakpoint/engine.mjs > "$BREAKPOINT_OUT/engine.json"
BREAKPOINT_ENGINE_TEST=1 BREAKPOINT_SEED=948811372 node scripts/breakpoint/engine.mjs > "$BREAKPOINT_OUT/engine-random-replay.json"
BREAKPOINT_ENGINE_TEST=1 BREAKPOINT_SEED=3172026 BREAKPOINT_MTT_WAVES=2x5,5x4,10x4,15x2,20x1 \
  node --test tests/mtt-full-engine-sim.test.js > "$BREAKPOINT_OUT/mtt.log"
BREAKPOINT_SEED=3172026 BREAKPOINT_LEDGER_LANES=20 BREAKPOINT_ATTEMPTS=100000 \
  node scripts/breakpoint/economy.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT" > "$BREAKPOINT_OUT/economy.json"

for pair in 2:3 5:6 10:10 15:12 20:15; do
  mtts=${pair%:*}
  tables=${pair#*:}
  BREAKPOINT_SERVICE_MTTS="$mtts" BREAKPOINT_SERVICE_TABLES="$tables" \
    node scripts/breakpoint/service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/worker-$mtts" \
    > "$BREAKPOINT_OUT/worker-$mtts.json"
done

BREAKPOINT_SERVICE_MTTS=0 BREAKPOINT_SERVICE_TABLES=1 BREAKPOINT_BROWSER=1 \
  POKER_CHROMIUM_EXECUTABLE=/usr/bin/chromium \
  node scripts/breakpoint/service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/browser" > "$BREAKPOINT_OUT/browser.json"

# Run database pool interruption testing alone in this test environment.
BREAKPOINT_SERVICE_MTTS=0 BREAKPOINT_SERVICE_TABLES=1 BREAKPOINT_TEST_DB_OUTAGE=1 \
  node scripts/breakpoint/service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/db-recovery" > "$BREAKPOINT_OUT/db-recovery.json"

# This duration keeps postgame clients and refund churn running for a day.
BREAKPOINT_SOAK_SECONDS=86400 \
  node scripts/breakpoint/service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/soak" > "$BREAKPOINT_OUT/soak.json"

bash scripts/breakpoint/database.sh stop "$BREAKPOINT_DATABASE"
```

Use `BREAKPOINT_SEED=random` for a fresh engine seed. The engine harness prints the seed, session index and table configuration on failure. The engine defaults enforce 2,000 full sessions and 10,000 hands per run. The service harness reports action and adapter latency distributions and writes time-series samples, synthetic room codes, restart and recovery events, and soak observations. Its table and tournament counts can be set separately and `BREAKPOINT_SERVICE_SECONDS` controls the runtime deadline. To reproduce settlement-alarm recovery or verify stale decisions and account ownership, run `node --test tests/coin-tables.test.js tests/turn-delivery.test.js tests/mtt-public.test.js`.

The balance reproduction intentionally exercises the full engine with its normal assertions and fails while the blocker is open.

```bash
BREAKPOINT_ENGINE_TEST=1 BREAKPOINT_SEED=3172031 BREAKPOINT_MTT_WAVES=2x2,5x2,10x2,15x2,20x2 \
  node --test tests/mtt-full-engine-sim.test.js
```

## Infrastructure required before certification

1. Use a dedicated hosted FØLDED Worker, Supabase staging project and approved OAuth callback with synthetic users. Configure the shared adapter credential, enable staging-only CØIN terms and configure Stripe test mode and the staging webhook there.
2. Record structured metrics for Worker action latency, socket action-to-delivery delay, gateway retry and pending settlement, database execution and lock wait, wallet refresh latency, and open tables and sockets. Keep transaction references and game state separate from player-visible information.
3. Run repeated hosted 2/5/10-plus tournament waves and a rolling 24-hour active-hand soak with a capacity ramp, bursts, account switches and database failovers. Reconcile balances and escrow throughout the run. Include staging wallet reports and a retained rollback/reconciliation procedure in the approval evidence.
