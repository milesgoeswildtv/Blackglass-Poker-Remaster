# PØker entry and host access

PØker uses the existing CrashØut NetwØrk OAuth client and callback from the previously released Network sign-in adapter. The browser goes from PØker to the Network to sign in or create an account. The callback verifies the provider response and opens a PØker session. An existing Network player keeps the same destination record keyed by `network:<Network subject>`. PØker gameplay and stats remain in their existing Durable Objects. Earlier Discord or Telegram player records and purchases remain in storage. They require verified ownership mapping before any migration.

Signed-in Network players can practice and join free tournaments without a buy-in. CØIN tournaments use the same engine and require a disclosed buy-in from the NetwØrk balance. The Network holds the buy-ins and settles the final standings against the host's locked prize distribution. When CØIN admission is enabled, standard tables also use the NetwØrk balance for entry and settlement. Public tables appear in the lobby and have an invitation code. Table credentials remain in the existing per-player session. Practice runs on a separate table instance per Network player and stays outside the directory and career statistics. [PØker lobby and poker nights](POKER-NIGHTS.md)

Permanent tournament hosting is a one-time $5 USD purchase. The Network grants the account-bound entitlement after a verified payment webhook. A full refund removes tournament hosting access. PØker checks the Network entitlement before creating a tournament and keeps regular play available if the Store is unavailable. Historical PØker host credits remain in account storage. [CrashØut NetwØrk PØker Exchange](https://crashout.games/exchange/poker)

## Release verification

1. In the Network repository, apply the host-pass and tournament escrow migrations to the approved test project. Deploy the host-pass Edge Functions and the authenticated `network-game-events` adapter with the tournament operation. Follow `docs/POKER_HOST_PASS.md` in that repository for the test Stripe setup.
2. Configure PØker's existing `CRASHOUT_OIDC_CLIENT_ID`, `CRASHOUT_OIDC_CLIENT_SECRET`, `AUTH_SECRET` and matching server-side `CRASHOUT_POKER_ADAPTER_KEY`. For a non-production Worker set `CRASHOUT_OIDC_REDIRECT_URI` to that exact HTTPS callback at `/api/auth/crashout/callback` and register it with the approved OAuth client.
3. Complete a hosted Network sign-in with a disposable account, verify that the deep link returns to PØker, and join an open game. Confirm practice and regular table creation work before buying. Complete a Stripe test-mode payment, verify the same account gains tournament creation, then host and join its tournament. Confirm another account can join but cannot host that tournament without its own entitlement.
4. Verify that a free tournament leaves balances unchanged and a funded tournament debits, pays or refunds through the same NetwØrk account. Follow the isolated harness and verification limits in the [Operation Breakpoint report](OPERATION-BREAKPOINT.md).
5. Preserve the guarded production release and cutover approvals. The local workspace has no hosted OAuth or Stripe Test credential for this release.

Local checks include the Network provider round trip, retired routes, free joins, paid host gating, the bot practice engine, and the UI on desktop and mobile.
