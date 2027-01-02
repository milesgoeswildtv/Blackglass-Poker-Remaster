# PØker audio and CrashØut FM

PØker plays interface and table sound effects alongside the separate CrashØut FM player. The lobby cinematics are silent.

FM starts after the catalog is ready and the listener clicks, taps, or presses Enter or Space outside the FM controls. Muted and disabled stations stay quiet. After a manual pause, other page interactions leave playback paused. If the browser blocks playback, the listener can press Play in the station.

## Table sound effects

The table uses 22 short edits of Kenney Casino Audio recordings. The [source ledger](../public/assets/poker-foley/table/SOURCE.md) identifies each recording and its CC0 license. The [interface sound audit](INTERFACE-SFX.md) covers the four lobby and interface cues.

Action POSTs and WebSocket state messages both feed the table connection. The connection rejects older revisions within the same physical table. `useTableMotion` reads accepted state after the table commits and plays a cue from the visible beat, such as a check label, chip landing, card reveal, or payout flight. Intermediate actions in a batched snapshot that never appear at a seat stay silent. Initial acquisition, reconnect and background catch-up establish the current state silently. When motion is reduced, the cues follow the immediate DOM update. A board that appears all at once gets one board cue, and simultaneous awards get one chip push with split texture if any pot was split.

In normal motion, each pass of the hole-card deal gets one light brush. An all-in board advances flop, turn and river on the same animation timeline as their cues. Only opponents' newly visible faces trigger a showdown cue because the seated viewer can already see their own cards. Pots move to the listed winners with one cue per displayed pot. Uncalled returns, blinds, turn clocks and knockouts are silent.

Audio unlocks after a trusted pointer or keyboard gesture. Loading or locked samples that miss their visible beat are dropped. Table audio uses a separate effects gain and limiter. CrashØut FM keeps its own volume, mute and playback controls. Master Audio still controls both. Audio settings are available from Appearance and from the Room drawer. Table SFX settings use `poker.audio.v1` and migrate the old `crashout_sfx_volume` and `crashout_sfx_muted` values. The station owns the separate `crashout.station.v1` preferences.

## CrashØut FM catalog

FØlded reads the [NetwØrk catalog](https://crashout-fm.pages.dev/station/manifest.json) and starts with FØlded selected in a fresh session. NetwØrk starts with CrashØut NetwØrk. Click the FM display on the lobby or table to choose either playlist. Volume and mute are local to each app. The playlist selection lasts for the current browser tab session.

The [shared player](../packages/crashout-station/README.md) supports the same catalog schema in both apps. Publish updates with the importer in the NetwØrk repository. FØlded can override the catalog URL for local QA with `VITE_CRASHOUT_STATION_MANIFEST`.

## Verification

Run `npm test`, `npm run build`, `npm run station:check`, `npm run check:worker`, `npm run qa:audio`, and `npm run qa:gameplay`. The focused audio suite checks the table route on accepted local and remote actions, revision ordering, animation contact, runout, side and split payouts, duplicate and reconnect snapshots, reduced motion, touch unlock, and background cancellation. The station tests use short QA-only signals for media recovery, playlist playback and independent controls.
