# PØker audio and CrashØut StatiØn

PØker ships an original effects library and a separate station player. The release starts with an empty station catalog. When the owner publishes programming, the player reads it from the configured catalog.

## Table sound effects

The table uses 22 short edits of Kenney Casino Audio recordings. The [source ledger](../public/assets/poker-foley/table/SOURCE.md) identifies each recording and its CC0 license. The original synthesized navigation, confirm, and cancel samples still cover interface interactions. The older synthesized table files remain in the asset tree for reference.

Action POSTs and WebSocket state messages both feed the table connection. The connection rejects older revisions within the same physical table. `useTableMotion` reads accepted state after the table commits and plays a cue from the visible beat, such as a check label, chip landing, card reveal, or payout flight. Intermediate actions in a batched snapshot that never appear at a seat stay silent. Initial acquisition, reconnect and background catch-up establish the current state silently. When motion is reduced, the cues follow the immediate DOM update. A board that appears all at once gets one board cue, and simultaneous awards get one chip push with split texture if any pot was split.

In normal motion, each pass of the hole-card deal gets one light brush. An all-in board advances flop, turn and river on the same animation timeline as their cues. Only opponents' newly visible faces trigger a showdown cue because the seated viewer can already see their own cards. Pots move to the listed winners with one cue per displayed pot. Uncalled returns, blinds, turn clocks and knockouts are silent.

Audio unlocks after a trusted pointer or keyboard gesture. Loading or locked samples that miss their visible beat are dropped. Table audio uses a separate effects gain and limiter. CrashØut StatiØn keeps its own volume, mute and playback controls. Master Audio still controls both. Audio settings are available from Appearance and from the Room drawer. Table SFX settings use `poker.audio.v1` and migrate the old `crashout_sfx_volume` and `crashout_sfx_muted` values. The station owns the separate `crashout.station.v1` preferences.

## Publishing station content

The reusable module lives in [packages/crashout-station](../packages/crashout-station/README.md). It owns catalog parsing, one media session, playlist progression, errors, preferences and independent gain. It can be packed and installed independently of PØker and has no game or authentication dependency.

PØker uses `/station/manifest.json` by default. This static catalog ships empty with public cross-origin headers. For a shared, independently updated catalog, host the manifest and owner media as described in the package guide and set `VITE_CRASHOUT_STATION_MANIFEST` in the frontend build to that public HTTPS manifest. Configure each participating game to the same endpoint. The initial configuration requires a build. Subsequent changes to the catalog or media on that host can be published without a frontend build. The initial ordered playlist service uses public catalog and media storage.

Settings can be shared by apps on one origin. Other origins use their own local storage until a Network preference adapter is connected. The package documents that adapter and the separate requirements for cross-app playback handoff. Network profile sync and synchronized broadcasting remain future integrations.

## Verification

Run `npm test`, `npm run build`, `npm run station:check`, `npm run check:worker`, `npm run qa:audio`, and `npm run qa:gameplay`. The focused audio suite checks the table route on accepted local and remote actions, revision ordering, animation contact, runout, side and split payouts, duplicate and reconnect snapshots, reduced motion, touch unlock, and background cancellation. The station tests use short QA-only signals for media recovery, playlist playback and independent controls.
