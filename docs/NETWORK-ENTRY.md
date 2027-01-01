# PØker entry and host access

PØker uses the existing CrashØut NetwØrk OAuth client and callback from the previously released Network sign-in adapter. The browser goes from PØker to the Network to sign in or create an account. The callback verifies the provider response and opens a PØker session. An existing Network player keeps the same destination record keyed by `network:<Network subject>`. PØker gameplay and stats remain in their existing Durable Objects. Earlier Discord or Telegram player records and purchases remain in storage. They require verified ownership mapping before any migration.

Signed-in Network players can practice and join play-chip tournaments for free. When CØIN admission is enabled, standard tables use the NetwØrk balance for entry and settlement. Public tables appear in the lobby and have an invitation code. Table credentials remain in the existing per-player session. Practice runs on a separate table instance per Network player and is excluded from the directory and career statistics. See [PØker lobby and poker nights](POKER-NIGHTS.md) for scheduled games and reservations.

Permanent tournament hosting is a one-time $5 USD purchase. The Network grants the account-bound entitlement after a verified payment webhook. A full refund removes tournament hosting access. PØker checks the Network entitlement before creating a tournament and keeps regular play available if the Store is unavailable. Historical PØker host credits remain in account storage. [CrashØut NetwØrk PØker Exchange](https://crashout.games/exchange/poker)

## Release verification

1. In the Network repository, apply the host-pass migration and deploy the three Edge Functions to the approved test project. Follow `docs/POKER_HOST_PASS.md` in that repository for the test Stripe setup.
2. Configure PØker's existing `CRASHOUT_OIDC_CLIENT_ID`, `CRASHOUT_OIDC_CLIENT_SECRET`, `AUTH_SECRET` and matching server-side `CRASHOUT_POKER_ADAPTER_KEY`. For a non-production Worker set `CRASHOUT_OIDC_REDIRECT_URI` to that exact HTTPS callback at `/api/auth/crashout/callback` and register it with the approved OAuth client.
3. Complete a hosted Network sign-in with a disposable account, verify that the deep link returns to PØker, and join an open game. Confirm practice and regular table creation work before buying. Complete a Stripe test-mode payment, verify the same account gains tournament creation, then host and join its tournament. Confirm another account can join but cannot host that tournament without its own entitlement.
4. Preserve the guarded production release and cutover approvals. The local workspace has no hosted OAuth or Stripe credentials, so hosted sign-in and real payment fulfillment were left for this verification.

Local checks include the Network provider round trip, retired routes, free joins, paid host gating, the bot practice engine, and the UI on desktop and mobile.
