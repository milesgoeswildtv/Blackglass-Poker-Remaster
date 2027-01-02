# FØLDED · Operation Breakpoint

## Launch giveaway handoff

The isolated staging Worker and NetwØrk Pages site serve FØLDED `95b2ab3` and NetwØrk `646ab28`. The FØLDED host lobby offers a share link and opens an editable NetwØrk Feed draft for listed tournaments with seats available. The draft uses the existing Publish action and audience settings. The Feed displays a **Join FØLDED tournament** link for valid invitations. The game retains the tournament code across NetwØrk sign-in. Registration still respects the host’s tournament rules and capacity. [Staging deployment](https://github.com/milesgoeswildtv/crashout-network/actions/runs/53186944415)

Seven FØLDED browser checks and two NetwØrk browser checks passed. They covered desktop and mobile copy and sharing, keeping seat credentials out of invite URLs, explicit Feed publication, link validation and sign-in continuity. A separate hosted browser smoke confirmed both deployed staging sign-in screens preserved the invite destination. The hosted smoke exercised signed-out navigation. The signed-in Feed publish and lobby flows used local browser fixtures.

The complimentary license migration was tested in Supabase staging. A rollback-only check verified that the existing entitlement check recognizes a zero-cost complimentary record, rejects duplicate licenses, and rejects complimentary records with Stripe transaction identifiers. Production received only this migration and the requested launch giveaway host entitlement. The account matched the exact NetwØrk username and player code. The existing entitlement check returned active and a separate query verified one zero-cost license with an audit reason and empty Stripe fields. The grant transaction confirmed the CØIN balance was unchanged. Both projects record the migration under the repository version `20270101191728`. No application release accompanied the grant.

This earlier staging deployment stopped during Auth provisioning with a Supabase Management API HTTP 401. The current release evidence and production hold are tracked below. [Durable runner setup](https://github.com/milesgoeswildtv/crashout-network/blob/ops/folded-clearance-runner/scripts/clearance/README.md)

## Current launch criteria

The release owner moved the continuous 24-hour active-game soak to follow-up operations. The full soak remains unrun. The monitoring, reconciliation, alerting and uninterrupted runtime requirements still apply when it runs.

The hosted account, wallet and entitlement checks and Stripe Test Mode checkout passed on the staged `dec4958` and `280bd94` pair. Production clearance remains on hold because the hosted peak-capacity run failed. Both production branches advanced independently. The combined candidates preserve those changes and require hosted verification before promotion. The sections below retain the evidence and criteria from earlier runs.

### Hosted verification on the release pair

FØLDED `dec4958` and NetwØrk `280bd94` were confirmed from matching release markers for staging run `53192652118`. GitHub's staging secret store returned HTTP 403 even after the GitHub CLI was authorized, so its automated Auth provisioning step still used the rejected token. The remaining staging verification used the paired Supabase Management session and dedicated Cloudflare staging credentials. No application deployment or payment took place in production. [Staging deployment run](https://github.com/milesgoeswildtv/crashout-network/actions/runs/53192652118)

| Gate | Result |
| --- | --- |
| Hosted OAuth and authoritative wallet | **Passed.** Four isolated accounts signed in through NetwØrk, completed consent and callback, matched their account identities, refreshed their sessions, and signed out and back in. An unlicensed account could not host. The funded match reserved and paid 200 CØIN. A subsequent cancellation refunded 50 CØIN. Both apps returned the authoritative wallet amounts. |
| Stripe Test Mode and entitlement | **Passed.** The hosted Exchange cart opened Stripe Checkout for USD 500 cents. A sandbox payment returned to the Exchange and created one entitlement that FØLDED recognized. Staging also verified a declined card, canceled and expired Checkout, a rejected unsigned webhook, and a provider resend of the same signed event. A second sandbox payment showed pending until delivery resumed, granted one entitlement on delivery, and retained hosting access through logout and re-login. Neither payment changed the authoritative CØIN balance. |
| Hosted capacity | **Peak failed.** Two sets of hosted waves completed at 116, 290, and 580 simultaneous WebSockets. Both peak attempts started 20 tournaments and 15 funded casual tables. The first stopped during socket setup and all its games were recovered and settled. The retest stopped after 734 sockets were simultaneously open. Cloudflare attributed the HTTP 500 to its Durable Objects free-tier request quota. The required 1,120 simultaneous WebSockets with completed gameplay and clean reconciliation remain unverified. |

| Completed hosted pilot | Concurrent sockets | Completed hands | CØIN committed and reconciled | Funded registration p95 |
| --- | ---: | ---: | ---: | ---: |
| 2 tournaments and 2 casual tables | 116 | 32 | 25,800 | 649 ms |
| 5 tournaments and 5 casual tables | 290 | 86 | 77,000 | 604 ms |
| 10 tournaments and 10 casual tables | 580 | 167 | 129,000 | 642 ms |

### Hosted capacity ramp and interruption recovery

All 1,120 staged OAuth fixtures were provisioned after a recoverable setup timeout. Exactly 3,360,000 synthetic CØIN was allocated to those accounts. An early 116-socket pilot stopped on a tournament action HTTP 400 and recovered all 25,000 CØIN committed by its two original tournaments. The runner checks the actor’s current table and turn before sending an action.

| Completed hosted ramp | Simultaneous sockets | Hands | Actions | CØIN committed and paid | Funded registration p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 tournaments and 2 funded casual tables | 116 | 35 | 158 | 25,800 | 538 ms |
| 5 tournaments and 5 funded casual tables | 290 | 79 | 374 | 77,000 | 590 ms |
| 10 tournaments and 10 funded casual tables | 580 | 159 | 751 | 129,000 | 560 ms |

- The first 20-tournament peak attempt stopped on WebSocket setup at 00:56 UTC on January 2, 2027. The runner did not capture an exact failing connection count or an attributable server error. It recovered the original 35 rooms through their existing account-linked seats. Recovery recorded 666 completed hands, 1,808 actions and 256,000 CØIN committed and paid. It compared each wallet to expected standings and cash-outs. That recovery did not exercise concurrent sockets.
- The repeat attempt reached 734 sockets and then received HTTP 500 at 01:01:47 UTC. Cloudflare logged `Exceeded allowed volume of requests in Durable Objects free tier` from the staging Worker’s account lookup. Cloudflare Analytics recorded 131,844 Durable Object requests across the account in the January 2 sample. That metric includes account activity beyond this workload. The staging and production Workers have separate object namespaces and share the Cloudflare account quota. No matching quota exception was returned for the production Worker in the inspected interval. [Durable Objects limits and pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- At 15:35 UTC, the staged ledger reported 250,000 CØIN held for ten started funded tournaments. A separate database check accounted for 6,000 CØIN held by 15 started funded casual tables. The tournament reconciliation reported zero unexplained differences, invalid entries, overdue lobbies or negative wallets. These commitments belong to the second interrupted run and remain pending recovery. They have not been reported as paid, refunded or reconciled to zero escrow.
- The interruption checkpoint preserves the existing room codes and opening wallet balances. Supabase CLI pairing restored staging access. All 1,120 checkpoint identities were matched to the existing synthetic pool, and an isolated fixture successfully renewed its Auth login with zero wallet writes. The authorized staging operations route still returned the Durable Objects quota error after pairing, so the hosted recovery could not start. Recover the test players through staged OAuth and the existing server recovery endpoints once quota is available. Reconcile that wave before admitting a new wave. Keep the next peak test on infrastructure with sufficient Durable Objects headroom isolated from live traffic. The connected Cloudflare tool cannot start a paid subscription. Workers Paid starts at USD $5 per account per month, plus applicable usage. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)

**Highest completed hosted capacity:** 580 simultaneous WebSockets, 10 tournaments, and 10 funded casual tables. The 734-socket observation is a failed test level. The previous local 1,120-socket result remains separate evidence. The 24-hour active-game soak remains deferred and unrun.

The hosted giveaway test created a free tournament from a licensed desktop account, copied a token-free invitation, published an edited staging Feed post, and admitted an unlicensed mobile account through its join link. The signed-out route preserved the invite destination. The test then removed the post and canceled the tournament. Both account wallets were unchanged.

### Refreshed release candidates

- FØLDED `31d63ab` includes the approved interface updates and FM fixes through `b45f30d`. Its runtime at `4abc3bf` passed the build, Worker dry run, 34-asset release check, all 350 unit tests and 54 focused browser tests, with one browser test skipped. CI found an older browser assertion that still expected a removed stack preset. The test now verifies the approved stack slider, exact entry, blind review and preserved advanced settings. All 17 home-interface checks and the subsequent full FØLDED CI run passed. [FØLDED CI](https://github.com/milesgoeswildtv/Blackglass-Poker-Remaster/actions/runs/53320125695)
- NetwØrk `070292e` retains FM and WELCØME onboarding from `69fe555`. The build, migration structure check and three Feed and FM browser tests passed, with one browser test skipped. Full CI applied all migrations and passed the database security, CØin concurrency and adapter checks. Its first browser run had 47 passes, one skip, and one failure saving a short status in the existing DeØen Home flow. A rerun on the same revision passed full CI with 48 browser passes and one skip. [NetwØrk CI rerun](https://github.com/milesgoeswildtv/crashout-network/actions/runs/53319703426/attempts/2)
- The renewed production migration preview listed only the three reviewed FØLDED ledger migrations. The refreshed NetwØrk candidate contains the already applied WELCØME migration. This certification run has made no production migration, Edge, Stripe or app deployment changes. [Refreshed production dry run](https://github.com/milesgoeswildtv/crashout-network/actions/runs/53319496244)
- Staging still serves the earlier pair so the interrupted games can be recovered through the same release. After recovery, verify the WELCØME schema in the isolated staging database and apply its reviewed migration if absent. Recheck the account and entitlement flows on the refreshed pair and run the complete peak with adequate isolated Cloudflare capacity. [Production deployment and rollback plan](BREAKPOINT-RELEASE-RUNBOOK.md)

### Staging credential preparation

A dedicated temporary Stripe sandbox now has an active USD 500-cent one-time Tournament License price `price_1UtBucDyIoPNr89TBZ6HFFpt` and snapshot destination `we_1UtBudDyIoPNr89Tj2OWsfEQ` pointing to the dedicated staging Supabase project. The earlier destination in the account's built-in Test Mode remains available. The temporary sandbox expires January 8, 2027. Replace its credentials with an ongoing sandbox credential before relying on checkout beyond that date.

NetwØrk `280bd94` accepts the official temporary Stripe sandbox credential only in the dedicated staging project. All four checkout and webhook unit tests passed. Staging runs version 5 of `poker-host-checkout`, `poker-host-webhook`, and `poker-host-access`. Both provider CLI sign-ins completed. Supabase staging accepted the credentials, and the existing production storefront continued to advertise the $5 offer. GitHub returned HTTP 403 for the staging secret store. Hosted verification ran against the staged services using separate staging credentials.

### Earlier release preparation

- NetwØrk `6690cda` reconciles the giveaway candidate with `main` at `7ee64a5`. It passed the build, type checking, migration structure checks and both Feed invitation browser checks. The production migration inventory already includes DeØen catalogue migrations `20270101041036` and `20270101120000` and the complimentary host license `20270101191728`. The three older FØLDED tournament migrations remain pending there. [Integrated NetwØrk release candidate](https://github.com/milesgoeswildtv/crashout-network/tree/ops/folded-launch-integration)
- FØLDED `dec4958` corrects the staging buy-license link so it opens the staging Exchange. Eight tournament browser checks passed, including the new routing check. The deployed staging build also opened the staged Exchange with a stubbed signed-in browser account. The preceding candidate passed 347 unit tests, the Worker packaging dry run, and the release check for 34 approved images. [FØLDED release candidate](https://github.com/milesgoeswildtv/Blackglass-Poker-Remaster/tree/ops/launch-giveaway-folded)
- Staging Stripe Test Mode is connected. A staging-only snapshot webhook was created for successful, failed and expired Checkout and refund events. The staging checkout still reports unavailable. The matching $5 Test Mode price, test API key and webhook signing secret must be available to the staging Edge functions before a purchase can be tested. No charge has been made. [Stripe test webhook](https://dashboard.stripe.com/test/workbench/webhooks/we_1UtBc03QTFSC6caBCHn9ENmz)
- Staging reported zero open tournaments, expected escrow, ledger escrow, negative wallets or unreconciled events and a database `max_connections` setting of 60. CI run `53189614849` deployed both candidates, confirmed by matching markers, and received HTTP 401 from Supabase Management while provisioning OAuth accounts. The staging workflow can run the capacity ramp after signed-in and wallet verification, using an existing Actions runner and retaining only the test reports. The 1,120-connection target remains untested on hosted infrastructure. [Staging workflow run](https://github.com/milesgoeswildtv/crashout-network/actions/runs/53189614849)

## Final Clearance

**Production launch remains on hold.** Hosted OAuth sign-in passed on this earlier pair. The signed-in wallet and entitlement check, Stripe checkout and hosted capacity remain open. The 24-hour soak is tracked as follow-up operations.

### Deployed staging and verified evidence

Both isolated sites serve deployment markers for FØLDED `c333f3744fe82a6fab24b8c103461293d4be52da` and CRASHØUT NETWØRK `c200e8c136594c3271035f65dcedeea30f4af445`. The Workflow published the FØLDED Worker and NetwØrk Pages site, then stopped when Supabase rejected the staging GitHub Actions Management API token with HTTP 401. The hosted verification was subsequently run against those deployed candidates with four separate staging Auth accounts. [Staging deployment 53155167460](https://github.com/milesgoeswildtv/crashout-network/actions/runs/53155167460)

The isolated database `ehoiimqjovoecqjgpksl` received the three candidate tournament migrations. The staged Edge deployments are `network-game-events` v7, `poker-host-checkout` v4, `poker-host-access` v4 and `poker-host-webhook` v4. The authoritative staging baseline reconciled with zero open escrows, invalid entries, negative wallets or discrepancies. The temporary provisioner was closed with HTTP 410, the four fixture login grants were expired, and their four wallets retained a combined 400 synthetic CØIN. No room entry or host-license order was recorded for those accounts.

| Certification gate | Final Clearance evidence |
| --- | --- |
| Hosted OAuth | **Passed for sign-in and session behavior.** Four distinct accounts signed into hosted NetwØrk Auth, refreshed their sessions, loaded the staged consent page, approved the staged client, returned through the FØLDED OAuth callback and matched the expected NetwØrk identities. Logout cleared the game cookie, the signed-out route returned 401, and re-login restored the original identity. The separate wallet and entitlement bridge check failed when the candidate Worker’s retained adapter credential was rejected by the staging Edge function. |
| Stripe Test Mode Tournament License | **Blocked.** The staging checkout returned `available: false` and advertised a $5 USD offer. The Stripe connection exposed Live mode only. There is no sandbox Checkout session, signed Stripe delivery, or licensed-host result for this gate. The previous isolated webhook test remains separate evidence. |
| Hosted capacity | **Blocked before load.** The paired release preflight passed the deployment marker checks. The supervisor captured a nonzero preflight failure when its staging service-role credential was absent. The staging wallet/entitlement bridge also requires a matching adapter credential. Staging PostgreSQL reported 60 `max_connections`. No hosted load ceiling or capacity result was established. |
| Continuous 24-hour active-game soak | **Follow-up, not started.** A staging-only runner and Linux systemd units are prepared. They enforce the release pair, hold concurrent WebSockets, run real game actions, reconcile every wave with staging wallets, record timestamped samples, stop for gaps or discrepancies and alert on failure through journald and the operator’s configured destination. The 134-second local smoke remains local evidence. The durable runner, credentials and approved staging workload are still needed. |

The hosted OAuth evidence is preserved alongside this report. Staging Edge logs recorded the wallet and entitlement adapter’s HTTP 401 separately from the verified Auth sign-in. The initial local HTTP probe failed because it had not enabled the Cloud proxy. A proxy-enabled retry reached the staged release and the isolated Auth run above. No live deployment, live stress test or real payment took place. [Hosted evidence](breakpoint-final-clearance-evidence.json)

### Remaining operator actions

1. Replace `SUPABASE_ACCESS_TOKEN` in GitHub’s **crashout-network → Settings → Environments → staging → Environment secrets** with a valid Management API token for the isolated staging project. Configure `FOLDED_OPERATIONS_SECRET` there with a separate secret also held by the runner. Rerun **Verify FØLDED staging release** on `ops/folded-staging`. The workflow will pair a fresh staging Worker adapter key with its Edge hash and verify the authoritative wallet and entitlement bridge. [Staging workflow](https://github.com/milesgoeswildtv/crashout-network/actions/workflows/verify-folded-staging.yml)
2. Connect or provision a Stripe sandbox. Create a one-time USD 500-cent price. Set the sandbox key, Price ID and webhook signing secret in the staging Supabase Edge Function secret store and point the sandbox webhook to the staged `poker-host-webhook` endpoint. The runner instructions list the exact environment names and events. Verify a real sandbox Checkout session, idempotent webhook delivery, exactly one paid host entitlement, and matching wallet balances before and after. [Staging setup and Stripe verification](https://github.com/milesgoeswildtv/crashout-network/blob/ops/folded-clearance-runner/scripts/clearance/README.md)
3. Verify the staging load limits, including the ramp to 20 tournaments, 15 tables and 1,120 sockets. Provision the isolated synthetic player pool and record the capacity result. For the follow-up soak, use the supplied service units on a persistent Linux Node 24 runner with staging-only credentials and a failure-alert destination. Freeze the tested staging deployments during the soak. [Persistent runner setup](https://github.com/milesgoeswildtv/crashout-network/blob/ops/folded-clearance-runner/scripts/clearance/README.md)

The release and rollback plan accounts for the current production migration history and the shared authoritative ledger. Any later merged or rebased release that changes executable code needs verification of the resulting release pair. [Production deployment and rollback plan](BREAKPOINT-RELEASE-RUNBOOK.md)

## Final phase

**Production launch certification remains on hold.** The isolated recovery and mixed workload passed after a checkpoint validation correction. Hosted OAuth, Stripe Test Mode, hosted capacity and the continuous 24-hour active-game soak still require verification. No production deployment, real payment, or production stress test was performed. The work builds on FØLDED `2264d93` and CRASHØUT NETWØRK `80b6003`.

### Tournament recovery

- An unstarted funded lobby can be canceled before registration locks. The existing 30-minute funded registration deadline also cancels an expired lobby. NetwØrk returns all remaining buy-ins and FØLDED records cancellation notices in the affected account inboxes. Opted-in Telegram notifications use the existing delivery channel.
- An active incident freezes coordinator gameplay and child tables. The existing Durable Object state holds the deck, player cards, committed chips, seating, action history and game deadlines. Recovery restores the original hand and remaining time. A recovered manually paused tournament stays paused. A restarted tournament reconciles child state before resuming.
- The coordinator checks active checkpoints every 45 seconds. It makes three automatic recovery attempts with delays of 5 and 15 seconds between attempts. A temporary outage leaves gameplay suspended for review. An operator can restart recovery after correcting the cause.
- An unrecoverable cancellation requires the separate server-side recovery key, the incident ID, a recorded decision and a fresh read that confirms a missing or invalid child checkpoint. The NetwØrk ledger refunds each still-committed original buy-in, including eliminated entrants. The database checks the original debit, pays no prizes, and records the recovery receipt. Free tournaments use the same gameplay procedure without wallet writes.
- An authoritative final result stays visible during interrupted settlement. The coordinator persists the original command and retries it using the same reference. After eight failures it stops automatic retries and records a review. The results window starts when settlement is confirmed. Administrative retry uses the locked standings and existing command. An operator cannot convert a completed tournament into refunds.

The first repeated peak run found a false recovery incident. A completed showdown could already have its next table roster and cleared cards when the watchdog examined the previous deck. Recovery now recognizes a reported, settled hand at that boundary. It still checks the deck and game state of an active hand. The focused regression and the corrected peak run both passed. The abandoned run left 50,000 CØIN in two known synthetic escrows. The test ledger matched both balances to the original buy-ins before the disposable database was removed. The incomplete run is excluded from completed-run totals.

The first short soak attempt stopped at its baseline query because PostgreSQL rejected the monitor’s spelled-out timeout unit. The harness now uses `5s`. That failure occurred before synthetic play or ledger transactions began.

### Registration and measured capacity

The coordinator keeps admission serialized within each tournament and groups arrivals into short batches of up to 24. Different tournaments can write independently. NetwØrk still locks the event and the same authoritative wallets used by the Exchange. Each member retains their own original transaction reference and outcome. The worker verifies both the registered seat count and committed amount before applying the batch. A signed NetwØrk session supplies the player's name and avatar at tournament registration, avoiding an extra profile round trip. Canonical identity and ledger balance checks still run.

| Local service measurement | Prior result | Final phase |
| --- | ---: | ---: |
| Earlier peak registration p95, legacy tournament mix | 6.32 s | Different mix from the final run |
| Peak funded registration p95, 20 tournaments, 15 funded casual tables, 1,120 sockets | 9.49 s | **4.67 s** |
| Peak funded coordinator queue p95 | 8.15 s | **2.18 s** |
| Peak free registration p95 | 2.29 s | 4.35 s |
| Peak combined registration p95 | 9.18 s | 4.62 s |
| Normal funded registration p95, 2 max-capacity tournaments, 3 funded tables, 124 sockets | No directly comparable measurement | **0.51 s** |
| Peak tournament game action p95 / p99 | 0.90 / 1.29 s | 1.69 / 2.28 s |
| Peak first WebSocket snapshot p95 | 2.93 s | 3.82 s |

The comparable mixed peak used seed `3172042`. Both funded latency targets passed locally. The peak completed ten funded and ten free tournaments with 50 entrants each, 15 funded casual tables and 1,570 gameplay actions. It booked 250,000 CØIN in tournament buy-ins and paid all 250,000 in prizes. The casual ledger booked 72,100 CØIN, paid 72,000 and refunded 100. The batch gateway p95 was 209 ms and the tournament settlement gateway p95 was 76 ms. The load driver's sampled resident memory reached roughly 562 MB with 1,120 sockets. That number is for the driver process. Independent tournaments still share a Worker and Postgres instance in the test, and client, control plane and storage compete for resources. Free admission, gameplay action and WebSocket latency rose in the repeat. A hosted run should measure these longer tails with multiple clients and platform resource telemetry before setting a launch limit.

### Certification coverage and dependencies

| Requirement | Result |
| --- | --- |
| Local engine and gameplay | 2,598,960 five-card ranks, 50,000 seven-card ranks, and 10,000 deck checks passed. Seed `3172043` completed 2,000 casual sessions and 10,476 hands. Seed `3172031` completed 104 tournaments and 3,360 hands. Seed `3172040` completed 2,100 tournaments and 32,392 hands across every capacity from 2 to 50. |
| Recovery and finance | The actual local Worker restored identical private cards, board, chips, blinds and history after restart. A real PostgREST connection interruption then caused the watchdog to suspend an active funded tournament. It resumed the saved hand after database connections returned with the same 400 CØIN in escrow. The recovery fixture returned 700 CØIN over pre-start and unrecoverable cancellation, including an eliminated entrant. Four account notices arrived. A free event recovered with unchanged wallets. The completed-settlement regression retained identical standings and payment reference across a simulated outage. The peak recovered deliberately dropped post-commit responses. |
| Economy regression | **100,217 attempts** across 20 local ledger lanes at seed `3172045`. The run accepted 92,884 requests, rejected 6,975 and exercised 358 database rollbacks plus 72,523 idempotent retries. Across 1,970 settlements and 530 cancellations, the ledger reconciled **75,691,282 CØIN** as 56,913,696 paid and 18,777,586 refunded. All 251 independent checks passed. The opening and closing balances both totaled 320,000,000 CØIN and all escrow from this run was cleared. Gateway reserve p95 was 1.15 s and settlement p95 was 1.80 s under this separate, sustained ledger workload. |
| Cross-platform spending | 24 tournament registration races ran against the real local Exchange purchase RPC. One debit won each race. Nineteen participants registered, including 12 using batch admission, and five purchased the Exchange item. Replaying the batch receipt had no additional financial effect. The cases returned 10,750 CØIN in authorized refunds. |
| Desktop and mobile | 58 Chromium tests passed for the FØLDED lobby, tournament and gameplay paths, including the recovery and refund UI at 390 and 1,440 px. Two NetwØrk cart tests passed at 320 and 1,440 px with a checkout fixture. The remaining NetwØrk shop suite requires its separate Supabase Auth fixture. Hosted browser and physical-device OAuth coverage remain open. |
| License webhook and entitlement | The actual webhook handled ten isolated deliveries, including an expired timestamp, wrong test mode, unpaid sessions, duplicate deliveries and a late expiry after payment. The ledger had one paid license, two expired orders, zero tournament entries and no license-related CØIN movement. A new FØLDED session recognized the paid license. |
| Hosted authentication | The existing staging Worker returned 200 for health, 401 for signed-out identity and 302 to the staging Supabase OAuth endpoint. The successful hosted smoke used an older Worker and four isolated fixture accounts. To verify this release, run the paired revisions on dedicated staging through its OIDC-authorized Actions runner, with the exact staged callback, the staging NetwØrk adapter and appropriately seeded accounts. Verify login, logout, restoration, account switching, refresh, license recognition and both wallet views on that release. [Earlier staging run](https://github.com/milesgoeswildtv/crashout-network/actions/runs/52996110845) |
| Stripe Test Mode | The connected account exposed Live mode only. Use a dedicated Stripe test account or sandbox, a $5 USD one-time test Price ID, and the staging secret store for `NETWORK_STRIPE_MODE=test`, `NETWORK_STRIPE_SECRET_KEY`, `NETWORK_STRIPE_POKER_PRICE_ID`, `NETWORK_STRIPE_POKER_WEBHOOK_SECRET` and `NETWORK_POKER_HOST_CHECKOUT_ENABLED=true`. Route the Stripe test destination to the staging `poker-host-webhook`. Run real Stripe test checkout and verify delivery, retries and entitlement with a staging account. |
| Hosted capacity | Requires an isolated Worker and Durable Object namespaces pointed at a dedicated NetwØrk database and real staging Edge adapter, plus authorized test accounts and a documented Cloudflare and database load ceiling. The load runner needs access to deployed Worker and Supabase logs, regional latency, CPU, memory and database telemetry. Stage 2, 5, 10 then 20 tournaments with 15 funded tables and 1,120 sockets at the final level. The local result establishes no hosted operating limit. |
| 24-hour active-game soak | A **134-second local smoke run** finished two active waves with four tournaments, four funded casual tables, 84 casual hands, 358 actions and 116 concurrent sockets. The mixed waves accounted for 55,600 CØIN. Separate fixtures exercised another 48 Exchange spending races and two recoveries. End-of-wave checks found zero unexplained CØIN and zero outstanding escrow. An 84-second follow-up verified the monotonic timer and continuous sampling. The harness defaults to 24 hours and records reconciliation and telemetry. A resumed run retains earlier artifacts and starts a new timer. The continuous 24-hour requirement remains open. |

FØLDED's 347 default tests, production build and Worker deployment dry run passed. NetwØrk's typecheck and migration checks passed, and a fresh isolated database applied all 55 migrations. The checkout webhook and monitoring queries also ran against migrated PostgreSQL. Both production npm dependency audits reported zero advisories.

### Launch operations and rollback

1. Verify the two release revisions together in staging. Apply the additive NetwØrk migrations, deploy `network-game-events` and confirm escrow reconciliation before deploying the FØLDED Worker. Verify staging-only OAuth and Stripe secrets, the approved load envelope and the monitor. Use production credentials and bindings only after explicit release approval.
2. Configure separate secrets for normal game administration (`ACCESS_ADMIN_SECRET`), incident cancellation (`CRASHOUT_RECOVERY_ADMIN_SECRET`) and read-only monitoring (`FOLDED_OPERATIONS_SECRET`). Monitor `/api/access/admin/games/operations` using the read-only secret. The endpoint pages through game summaries and reconciles active and recently finalized tournament events through the NetwØrk ledger. Keep its output private. Use `scripts/breakpoint/operations-monitor.mjs` to append JSONL samples and report alerts. Forward its stderr to the operator alert destination. Configure platform alerts for Worker and Edge errors, registration error rates, OAuth `401`/`403` changes, database lock and connection limits, and WebSocket reconnect rates. Alert thresholds and launch paging require validation on the hosted release.
3. Investigate a discrepancy immediately. Correlate the game code with the coordinator’s incident or pending command. Compare `folded_events`, `folded_event_commands`, and the ledger debit, refund and payout references in `folded_event_entries`. Treat stale play, sustained registration queue growth, abandoned lobbies and missing recovery snapshots as operator review signals. Preserve the evidence and verify authoritative status before acting. If a coordinator itself is unavailable, restore its state using platform recovery and verify it against NetwØrk receipts before approving a financial action.
4. Use `POST /api/access/admin/games/tournament/<CODE>/control` with `recovery-begin`, `recovery-retry` and the incident reference, or `funding-retry` for an escalated financial transaction. Use `recovery-cancel` only after the recovery decision is documented and the platform confirms loss, with the incident ID, decision text and dedicated key. Verify escrow reached zero and participant notices were recorded. A completed tournament uses `funding-retry` when settlement is outstanding.
5. If registration needs to be rolled back, use `CRASHOUT_MTT_BATCH=off` to resume individual reservations. Existing batched intents still need their Edge handler and additive RPCs. For a wider rollback, close new funded admission through the existing NetwØrk funding control, which also affects funded casual tables. Reconcile and drain all pending recoveries and payments, then roll back the FØLDED Worker first. Keep additive schema, command receipts, wallet history and funds in place. Restore new admission only after an isolated rollback verification and clean reconciliation.

No production operating limit is proposed while hosted capacity and soak evidence are missing. Use 20 tournaments, 15 casual tables and 1,120 connections as the first hosted peak validation point after the ramp. This is a test target.

### Reproduce final phase

Use separate disposable fixtures for tests that interrupt database connections. A clean database is required for the soak. The scripts use the isolated NetwØrk adapter, PostgREST and PostgreSQL, local Workerd and existing game services. Stripe webhook fixtures run entirely on loopback.

```bash
bash scripts/breakpoint/database.sh start "$BREAKPOINT_DATABASE" "$BREAKPOINT_NETWORK"
npm test
npm run build
WRANGLER_SEND_METRICS=false npm run check:worker
BREAKPOINT_RECOVERY_FIXTURE=1 node scripts/breakpoint/recovery-service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/recovery"
# Only use a dedicated local fixture for this test. It suspends its PostgREST sessions.
BREAKPOINT_RECOVERY_FIXTURE=1 BREAKPOINT_ACTIVE_DATABASE_OUTAGE=1 \
  node scripts/breakpoint/recovery-service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/active-database-recovery"
node scripts/breakpoint/license-webhook.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/license-webhook"
node scripts/breakpoint/tournament-cross-spend.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/cross-spend"
BREAKPOINT_SEED=3172045 BREAKPOINT_ATTEMPTS=100000 BREAKPOINT_LEDGER_LANES=20 \
  node scripts/breakpoint/tournament-economy.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/ledger"
BREAKPOINT_SEED=3172042 BREAKPOINT_SERVICE_TABLES=15 BREAKPOINT_SERVICE_MTTS=20 \
  node scripts/breakpoint/service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/peak"
BREAKPOINT_ACTIVE_SOAK_SECONDS=86400 \
  node scripts/breakpoint/active-soak.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/active-soak"
node scripts/breakpoint/operations-monitor.mjs "$FOLDED_STAGING_ORIGIN" "$BREAKPOINT_OUT/operations.jsonl"
```

## Resølution

The original balancing stall is resolved in the isolated engine and Worker runs. Both tournament modes now share the same engine and host license. Funded registration and settlement run through the NetwØrk wallet and ledger. **Production launch certification remains on hold.** This release has no hosted OAuth or Stripe test payment evidence, no authorized hosted capacity run and no 24-hour active-game soak.

### Rules and recovery

- A normal balance transfer keeps the existing button and chooses the worst valid open seat. If all open seats are small-blind seats, the receiving table advances the intended button the shortest clockwise distance that lets the transferring player post the big blind. Equal choices use the lower numbered seat. The original seed and focused heads-up and three-player cases now pass.
- Licensed hosts can create free or CØIN tournaments with an optional capacity of 2–50. Stacks are 100–10,000 chips and funded entry is 1:1. Starting blinds scale from 2/5 at 100 chips with half-up integer rounding. The selected progression, level duration, ante, breaks and visibility are locked at creation.
- Hosts set their own payout percentages to two decimal places. The balances use integer basis points. Whole-CØIN allocations use largest remainder with higher placement breaking equal remainders. Both services verify positive prizes, first-place profit of at least 1 CØIN and the registered roster before start and settlement. NetwØrk checks the actual linked ledger debits before paying.
- Every committed CØIN in a completed tournament goes to the configured finishers. The host license is a separate purchase. Free tournament stacks are for play, and independent organizers handle any external giveaways.
- A funded host reserves their own seat when opening registration. Eligible guests can withdraw and the host can cancel before play. An unstarted funded lobby follows the existing 30-minute CØIN registration window and refunds all remaining entries when it expires. A partially provisioned lobby can be cancelled while escrow is still open. After the authoritative start, recovery resumes play. There is no host-controlled end or payout path for a started funded event. The policy for a started tournament that can never resume or finish still needs approval.
- The coordinator persists a financial intent and its alarm before submitting it to NetwØrk. Retrying the same command reuses its receipt and ledger references. A gameplay result can be visible as payout pending until the escrow transaction commits and the coordinator verifies every award. Free tournaments never open, debit or settle CØIN escrow.

### Evidence from this release

| Check | Recorded result |
| --- | --- |
| Original regression | Seed `3172031` reproduced the stall before the change. After the change, all 104 max-capacity tournaments in the same run completed. |
| Variable tournament matrix | **2,100 complete tournaments**, 32,392 hands and 241,487 decisions. Seed `3172040` covered every capacity from 2 to 50, varied stacks and blind progressions, 1,799 tournament runs with a table break, and 13 with balancing. This is an engine run. |
| Tournament economy volume | **100,345 attempts** through local Deno, PostgREST and PostgreSQL at 20 lanes. The run processed 93,020 accepted or replayed responses, 6,967 expected rejections, 358 deliberate rollbacks and 72,621 same-reference repeats. |
| CØIN reconciliation | **80,314,859 CØIN** across the volume run and the 6,280-attempt final-schema retest. The 2,500-scenario volume run committed 75,316,242 CØIN, with 55,952,465 CØIN paid and 19,363,777 CØIN refunded. The final-schema retest committed 4,998,617 CØIN, with 3,948,687 CØIN paid and 1,049,930 CØIN refunded. Both runs ended with zero unexplained CØIN and zero escrow remaining. |
| Shared-wallet spending | **24** races between tournament admission and the authenticated Exchange purchase RPC. The tournament won nine and the Exchange won fifteen. Each race had exactly one debit and no negative balance or excess refund. A signed-in member could not execute the privileged tournament escrow RPC. |
| Concurrent Worker integration | Two mixed runs each completed **20 max-capacity tournaments**, ten funded and ten free, plus **15 funded casual tables** and **1,120 concurrent WebSockets**. They reconciled 500,300 CØIN in tournament entries, with 500,000 CØIN paid and 300 CØIN refunded. Free entrants' balances were verified unchanged. The harness also exercised denied premature start, duplicate entry, lost reservation and payout responses, withdrawal, re-entry, cancellation and restart. |
| Browser regressions | **56 Chromium tests passed**, including custom payout entry and validation at 1,440 px and 390 px. A separate real Worker run verified licensed creation and custom prizes on desktop and funded entry, withdrawal and refund on an emulated phone. It also verified pre-start cancellation and timed expiry refunds. The first browser run exposed that withdrawal was missing from the lobby. The corrected end-to-end run completed and returned all escrow. |
| Database outage | A funded registration met a real PostgREST connection outage. While the database role was unavailable, the guest wallet stayed unchanged. The database pool recovered after **20.18 seconds**. A repeat registration took one buy-in, and subsequent cancellation and withdrawal accounted for all 300 CØIN. |
| Casual regression | **2,000 sessions** and **10,476 completed hands** at seed `3172043`. The exhaustive 2,598,960 five-card ranks, 50,000 sampled seven-card ranks and 10,000 deck-integrity checks passed again. |
| Schema and build | A fresh database applied all 53 migrations, including tournament escrow. NetwØrk typechecking and migration checks, FØLDED's 341 default tests, build and Worker dry run passed. |

The first mixed Worker run had 12.30 s combined registration p95 against 6.32 s in the prior audit. Funded registration p95 was 14.09 s and free registration p95 was 4.92 s, with a simultaneous ledger stress run. Individual funded reserve calls had a 135 ms gateway p95 and settlement a 298 ms p95. Registration has a per-tournament durable commit queue for escrow and seats. The gate now reuses the canonical identity obtained during the profile lookup, avoiding its duplicate lookup.

The instrumented repeat measured **9.18 s** combined registration p95, **9.49 s** funded and **2.29 s** free. Funded registration spent 8.15 s p95 waiting for earlier registrations in the same coordinator, while its own state update and ledger work took 597 ms p95. The funded reserve gateway p95 was 95 ms and settlement was 77 ms. Tournament action p95/p99 were 903/1,287 ms, and the first WebSocket snapshot p95 was 2,929 ms. The repeat had a different workload mix from the first run and was not a controlled estimate of the effect of the profile lookup change. Bursty funded registration remains the measured bottleneck.

Twelve PostgreSQL connection snapshots during the final economy retest observed up to six active application sessions and four waiting for locks in one sample. This confirms lock contention during the test and does not establish production lock-wait latency.

### Verification limits

- Supabase confirmed the dedicated staging project and its hosted fixtures exist. The checked-in hosted workflow pins an older FØLDED revision and uses test adapter functions. This release was exercised locally with actual OAuth session handling after the callback and a fixture paid license. The new tournament escrow flow was outside hosted verification. The connected Stripe account exposed Live mode only. No payment or test against a live venue was made.
- The isolated Workerd peak is a completed test level. Hosted latency, service quotas and failure rates require a separately authorized staging run. A 120-second postgame soak retained 124 WebSockets and reconciled 23 additional create, join, withdrawal and cancellation cycles. The active-game 24-hour soak was outside the completed runs.
- No prod deployment, prod synthetic account, prod stress traffic or real-money settlement was made. Ship the NetwØrk schema and authenticated Edge adapter before the FØLDED Worker when release approval is granted.

### Operational reconciliation

Use the tournament reference to correlate the coordinator's pending action, the locked event in `network_economy.folded_events`, its `folded_event_commands` receipts and the `wallet_ledger` rows linked from `folded_event_entries`. Reconcile each tournament as committed entry debits minus recorded refunds and payouts. Keep open tournaments and pending payments distinct from closed ones. Investigate failed settlement alarms, prolonged registration queues and an open event past its deadline. A started tournament with no recoverable game state requires a separately approved resolution. The existing retry action preserves the original request identity and completes a recoverable transaction through the authoritative adapter.

### Reproduce the resolution

Use a disposable database and the setup prerequisites in the original report below.

```bash
BREAKPOINT_ENGINE_TEST=1 BREAKPOINT_SEED=3172031 BREAKPOINT_MTT_WAVES=2x2,5x2,10x2,15x2,20x2 \
  node --test tests/mtt-full-engine-sim.test.js
BREAKPOINT_ENGINE_TEST=1 BREAKPOINT_MTT_MATRIX=1 BREAKPOINT_SEED=3172040 BREAKPOINT_MTT_WAVES=20x105 \
  node --test tests/mtt-full-engine-sim.test.js
BREAKPOINT_ATTEMPTS=100000 BREAKPOINT_LEDGER_LANES=20 \
  node scripts/breakpoint/tournament-economy.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/tournament-ledger"
node scripts/breakpoint/tournament-cross-spend.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/cross-spend"
BREAKPOINT_SERVICE_TABLES=15 BREAKPOINT_SERVICE_MTTS=20 BREAKPOINT_TOURNAMENT_MODE=mixed \
  BREAKPOINT_TEST_TOURNAMENT_LIFECYCLE=1 \
  node scripts/breakpoint/service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/mixed"
BREAKPOINT_SERVICE_TABLES=1 BREAKPOINT_SERVICE_MTTS=2 BREAKPOINT_BROWSER=1 BREAKPOINT_BROWSER_TOURNAMENT=1 \
  node scripts/breakpoint/service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/tournament-browser"
# Run alone on the isolated database. This temporarily blocks the real PostgREST database role.
BREAKPOINT_SERVICE_TABLES=1 BREAKPOINT_SERVICE_MTTS=0 BREAKPOINT_TEST_TOURNAMENT_LIFECYCLE=1 \
  BREAKPOINT_TEST_TOURNAMENT_DB_OUTAGE=1 \
  node scripts/breakpoint/service.mjs "$BREAKPOINT_NETWORK" "$BREAKPOINT_OUT/tournament-outage"
```

## Baseline launch decision at 93b79ec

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

At the baseline revision, the balance reproduction exercised the full engine with its normal assertions and exposed the blocker. The same command now passes with the Resølution change.

```bash
BREAKPOINT_ENGINE_TEST=1 BREAKPOINT_SEED=3172031 BREAKPOINT_MTT_WAVES=2x2,5x2,10x2,15x2,20x2 \
  node --test tests/mtt-full-engine-sim.test.js
```

## Infrastructure required before certification

1. Use a dedicated hosted FØLDED Worker, Supabase staging project and approved OAuth callback with synthetic users. Configure the shared adapter credential, enable staging-only CØIN terms and configure Stripe test mode and the staging webhook there.
2. Record structured metrics for Worker action latency, socket action-to-delivery delay, gateway retry and pending settlement, database execution and lock wait, wallet refresh latency, and open tables and sockets. Keep transaction references and game state separate from player-visible information.
3. Run repeated hosted 2/5/10-plus tournament waves and a rolling 24-hour active-hand soak with a capacity ramp, bursts, account switches and database failovers. Reconcile balances and escrow throughout the run. Include staging wallet reports and a retained rollback/reconciliation procedure in the approval evidence.
