# Black Glass Poker production handoff

The baseline is `milesgoeswildtv/Blackglass-Poker-Remaster` at `693041ed9adee266fc27635b1bba61f93ef39019`. The workspace began without a checkout. The repository was cloned from its verified `main` and the working tree was clean before editing. Changes are local and can be reviewed against that commit. The previous room and table assets remain in the repository for older surfaces and rollback.

## Runtime architecture

- `worker/router.js` routes the app to Cloudflare Durable Objects. The table implementation in `worker/app.js` extends the engine in `worker/index.js`. The existing modules handle showdown, betting, time banks and replay, and the tournament coordinator owns multi-table assignment and progression.
- `src/useTableConnection.js` accepts server snapshots through HTTP and WebSocket. `App.jsx` keeps route, view and action state in React. The presentation reads stack amounts, bets, pots, deadlines, results and visible cards from those snapshots. Opponent faces can render only during a server-authorized showdown reveal. Spectators have their own read-only layout and all nine seats.
- The existing Discord and Telegram identity, account storage, invite entitlement, profile, cosmetic, Stripe and Telegram Stars paths are preserved. The depicted chip denominations represent the existing play-chip integer amounts.
- `TableSurface.jsx` owns stage-relative seats, bets, board and player rendering. The desktop and portrait images use dedicated photography angles and proportional fit. `TableDrawers.jsx` owns the independent club, table/history and chat panels. Panel visibility resets on entering a table. Audio volume and mute continue to use existing local preferences.
- `useTableMotion.js` animates only presentation using state deltas and public awards. New hands produce face-down trajectories. Board additions reveal, folds move toward the muck point, and authoritative commitments, returns and awarded pot portions have distinct paths. First loads do not replay earlier events. CSS and the animation hook respect reduced motion.
- `PlayingCard.jsx` and `black-glass-presentation.js` render the standard deck deterministically. SVG pips and reversible courts share the same indices and colors. Existing equipped backs remain supported. `ChipStack.jsx` groups existing amounts into face denominations, caps rendered pieces for clarity, and leaves the full authoritative amount readable beside them.
- `black-glass.css` defines the live view, drawered layouts, material treatments and shared brand palette. Existing modal, tournament, accessibility and settings behavior is reused. Static legal pages share the palette through `public/legal.css`.

## Production artwork

| Runtime asset | Dimensions | Approximate size | Production |
| --- | --- | ---: | --- |
| `environments/club-room.webp` | 1536 × 1024 | 110 KiB | Generated landscape architectural photography |
| `tables/gunmetal-landscape.webp` | 1580 × 691 | 207 KiB | Generated transparent table, alpha bounds cropped and resized |
| `tables/gunmetal-portrait.webp` | 890 × 1100 | 123 KiB | Generated reorientation using the landscape master and sized for portrait |
| `cards/obsidian.svg` | 160 × 224 view box | <1 KiB | Original vector inlay and repeated geometric print |

All production runtime paths above are relative to `public/assets/black-glass/`. Original PNG masters are retained in the workspace’s `generated_images` folder as `exec-3673ef96-5c2a-4c73-bffe-6910d2b5c70f.png` (room), `exec-26fc0c12-9f8a-4755-9350-d5744366c66e.png` (landscape table) and `exec-6e2e9839-c98a-47da-b1da-e0a6b841b5ff.png` (portrait table).

The room prompt specified an empty, photoreal brutalist basement with a smoked-glass booth, amber bar, dim metal slat divider and open dark stone floor. The table prompt specified an isolated transparent landscape racetrack with black stitched leather, gunmetal edges and emerald speedcloth. The portrait prompt referenced that render and requested the same materials with the long axis receding vertically. All three prompts excluded people, cards, chips, lettering and live game data. The source PNGs were converted to WebP using Pillow at quality 86, 90 and 88 respectively.

Desktop room, table and default back transfer about 318 KiB combined. Portrait transfers about 234 KiB for those assets. These byte counts exclude the application bundle, existing paid cosmetics and optional sound effects. No 3D runtime or additional frontend dependencies were introduced.

## Verification

Run `npm test`, `npm run build` and `npx playwright test` from the repository. The browser suites serve the production build and use isolated API/WebSocket fixtures when accessing signed-in and gaming states. They cover the visible poker interface independently of existing Node engine and tournament simulations. The Cloudflare Worker bundle can be checked with `npm run check:worker`, which invokes Wrangler with `--dry-run`.

## Remaining limits

- Gameplay references 01 and 03 were described in the brief and were not included as attachments. The production follows the written direction. The repository has separate prior reference art for Entry Gate and Home.
- The table contract exposes connection status for the viewing client, plus sit-out status for participants. Per-player network presence is not available in public snapshots. Winning seats and known face-up winning-player cards can be highlighted. The live payload does not identify the five winning cards as a separate set.
- The game is private and play-chip based. This handoff describes the original visual reconstruction. See `NETWORK-ENTRY.md` for the later sign-in, lobby, and hosting changes. The build adds no public table directory or unsupported social and economic systems.
- Browser tests use local fixtures for external identity, checkout and reconnect traffic. Production Discord, Telegram and Stripe were not contacted. No deployment or infrastructure changes were made.

## Recorded results

- The Node suite completed with 65 passing test entries. The focused engine run also passed its heads-up, short-blind, live-pot, muck and full multi-table tournament simulations.
- The Chromium suite completed with 73 passing cases against the built frontend. It covered the signed-out entry and host lobby, internal account screens, stage layouts from mobile portrait to ultrawide, touch drawers and keyboard focus, legal actions and request locking, hidden cards, table socket recovery, and fixture transitions through pre-flop, flop, turn, river and split showdown.
- Vite production build and the Wrangler Worker dry-run succeeded. The historical After Hours production verifier rejected the unchanged baseline and the reconstructed build because its approved Home asset marker is absent. The deployment workflow and verifier were left intact.
- Local signed-out Worker smoke tests returned HTTP 200 for the app and room artwork, and 401 for the signed-out account endpoint. In three fresh unthrottled Chromium contexts per viewport on that local Worker, median first contentful paint was 212 ms at 1440 × 900 and 168 ms at 390 × 844. The external Telegram script was stubbed during this measurement. Both viewports had zero horizontal overflow.
- Browser captures are in the local ignored `artifacts/browser-qa*` folders. The separately delivered archive includes representative gameplay states and account surfaces. Test players and amounts originate in isolated browser fixtures.
