# Pokeя website sign-in

The site's only account entry is CrashØut Network. Sign-in and first-time registration use the same OAuth flow. The site validates PKCE, state, the signed ID token and nonce, then looks up or initializes the Pokeя player with a deterministic Network subject. Deep links to private tables and tournaments survive the redirect. Host keys and private invitations still govern access.

Local legacy fixtures require both an explicit fixture flag and a loopback request. Hosted Discord and Telegram login endpoints and old provider sessions are refused. Existing provider accounts, game records and purchases are retained in storage. Their balances and entitlements are not copied into the new Network player. A verified migration would be a separate operation. The Mini App uses the same Network sign-in and website checkout. Telegram bot webhook and payment callbacks continue to process previously issued orders.

## Release procedure

Use the existing confidential Pokeя OAuth client and exact Worker callback `https://blackglass-poker-remaster.afterdarklabs.workers.dev/api/auth/crashout/callback`. Configure `CRASHOUT_OIDC_CLIENT_ID`, `CRASHOUT_OIDC_CLIENT_SECRET` and the existing `AUTH_SECRET` on the Worker. Confirm hosted sign-in and private invite reentry on a configured preview. Preserve the version 300 visual approval check and the existing production release workflow. Retire direct Discord website credentials after the replacement passes hosted checks.
