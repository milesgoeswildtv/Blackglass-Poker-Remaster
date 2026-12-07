# PØker entry and host access

PØker uses the existing CrashØut NetwØrk OAuth client and callback from the previously released Network sign-in adapter. The browser goes from PØker to the Network to sign in or create an account. The callback verifies the provider response and opens a PØker session. An existing Network player keeps the same destination record keyed by `network:<Network subject>`. PØker gameplay and stats remain in their existing Durable Objects. Earlier Discord or Telegram player records and purchases remain in storage. They require verified ownership mapping before any migration.

Signed-in Network players can join a listed quick table or tournament at no charge. Newly created hosted games are shown while registration or seating remains open. Existing game links still open their room, and table credentials stay in the existing per-player session. Practice uses a separate table instance per Network player and the existing engine and bots. Practice is excluded from the hosted directory and career statistics.

Permanent hosting is a one-time $25 USD purchase in the [CrashØut NetwØrk PØker store](https://crashout-network.pages.dev/#shop/poker). The Network grants the account-bound entitlement after a verified payment webhook. A full refund removes hosting access. PØker checks the Network entitlement before creating either kind of hosted game. A Network entitlement outage leaves joining and practice available.

During rollout, when Network explicitly reports the checkout is unavailable, signed-in Network accounts can still use host grants already redeemed on their linked PØker account. The existing one-time grants are consumed only for successful game creation. Redemption stays closed. Once Network checkout is available, the Network entitlement is the sole source of hosting access.

## Release verification

1. In the Network repository, apply the host-pass migration and deploy the three Edge Functions to the approved test project. Follow `docs/POKER_HOST_PASS.md` in that repository for the test Stripe setup.
2. Configure PØker's existing `CRASHOUT_OIDC_CLIENT_ID`, `CRASHOUT_OIDC_CLIENT_SECRET`, `AUTH_SECRET` and matching server-side `CRASHOUT_POKER_ADAPTER_KEY`. For a non-production Worker set `CRASHOUT_OIDC_REDIRECT_URI` to that exact HTTPS callback at `/api/auth/crashout/callback` and register it with the approved OAuth client.
3. Complete a hosted Network sign-in with a disposable account, verify that the deep link returns to PØker, and join an open game. Confirm practice works before buying. Complete a Stripe test-mode payment, verify that the same account gains the create controls, and host a table and tournament. Confirm a different account remains free-only.
4. Preserve the guarded production release and cutover approvals. The local workspace has no hosted OAuth or Stripe credentials, so hosted sign-in and real payment fulfillment were left for this verification.

Local checks include the Network provider round trip, retired routes, free joins, paid host gating, the bot practice engine, and the UI on desktop and mobile.
