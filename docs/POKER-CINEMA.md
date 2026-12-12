# PØker cinematic frontend

BLACK GLASS is the presentation name for the PØker entrance, lobby, and pre-table experience. The feature branch starts from the deployed PØker candidate at `e8a3d1c` on `rebuild/after-hours-v2`.

## Surfaces and data sources

| Surface | Implementation and existing source |
| --- | --- |
| Public entry and sign-in return | Skippable 3.5-second reveal of the existing wordmark, permanent home navigation, Network session status, and the existing CrashØut NetwØrk redirect. Sign-in returns and direct entry links skip the introduction. |
| Signed-in lobby | The same club navigation, practice entry, profile, Appearance, CrashØut StatiØn, and engine/fairness report. |
| Create | Free quick tables with the existing presets, custom stack/blind inputs and listing setting. Entitled accounts can expand existing multi-table, ante, and break controls. The Network Store continues to own licensing. |
| Join | Accepts table codes, local or full room/tournament links, and Telegram Mini App invitations. A pasted link resolves to a local route. The existing session and server checks determine whether the player can take a seat or spectate. |
| Discovery and PØker Nights | The existing authenticated hosted-games endpoint supplies current public listings. Browse filters by host, code, or kind, can sort by open seats, and can show listing details. Scheduled games keep their existing reservations, waitlists, and links. |
| Pre-table and waiting room | A short lighting transition leads into the existing table surface. Error, full, closed, underway, and tournament-registration states use the existing routes and state. The active game starts rendering as soon as authoritative state arrives. |
| Settings | Display controls cover cinematic quality, motion, reflections, and opening introduction. Audio retains the existing master, Station, and sound effects controls and adds independent environmental, card, chip, and turn/timer controls. Account opens the existing profile and Network management. |
| Live play | Tables, legal actions, practice, tournaments, realtime and reconnection use the established implementations. Cinematic frames unmount on route exit. Personal table skins, deck choice, and card secrecy use their established paths. |

The public directory API currently supplies game type, code, host, occupancy, and capacity. It does not expose blind structure, waiting-list position, or spectator permissions for arbitrary directory entries. The room and scheduled-event pages display further information when the appropriate APIs provide it. The frontend introduces no new table sizes, entitlement keys, policy content, purchases, game rules, database migrations, or backend configuration.

## Cinematic collection

| Collection | Enabled compositions | Production source |
| --- | --- | --- |
| The Private Club | The private room, The threshold, Reflected tables, A seat in reserve, The quiet lounge, The second room | Generated architectural photography |
| The Deck | Sealed deck, Cut deck, The river, Hole cards, Flop, Paper edge | Blender render with textures derived from the production rank and suit vectors |
| The Stack | Chip towers, Edge spots, Single chip, Stack break, Split stacks, Clay circle | Blender render of existing play-chip denominations with modeled clay rims, edge spots, and center marks |
| The Table | Overhead, The rail in profile, Dealer’s view, At the blind, Light on the board, Two tables | Blender render informed by the existing table geometry, silhouettes, finishes, and card assets |
| The Player | Hands at rest, A considered chip, Seated in profile, Wrist detail | Generated editorial photographs of anonymous subjects |
| Black Glass | The slash, Smoked layers, Silver cut, Obsidian reflection | Blender render of brushed metal, glass, and dark stone |

All 32 are enabled runtime artwork. Each is a distinct still with a detail and compact WebP. Playback uses authored procedural motion, depth-safe responsive crops, and independent reflections. The generated architectural photographs depict a cinematic entrance campaign. The live table uses its existing personal skin artwork. Studio branding and the orange Ø come from the existing product. Instrument Serif is self-hosted with its SIL Open Font License in `public/fonts`.

The source asset directory on the production workspace is `/workspace/poker-black-glass-masters`. The 10 photographic scenes came from four masters. The full-size room and entrance briefs asked for an empty private cardroom or ribbed-glass threshold, obsidian stone, smoked mirrors, muted warm lighting, and a right-side subject. The architectural and player contact sheets specified hard quadrant boundaries. The player sheet shows clothed hands, an anonymous silhouette, and restrained accessories. All prompts excluded commercial logos, UI, and live poker information. Blender source, textures, optimization, and audio synthesis are reproducible from `scripts/cinematics`.

## Runtime architecture and presets

- `src/cinema/manifest.json` is the catalog. The weighted shuffle bag uses category weights and per-scene weights. The previous committed scene is carried through the browser visit to avoid repeated placement across route and bag boundaries.
- `useCinema.js` loads only the current and immediate next scene. It selects data-saver assets for compact, data-saver, or slow connections in Automatic mode. Browser visibility suspends advancement and decorative video, and leaving the lobby disposes timers and in-flight preloads. Reduced motion keeps a single still. The existing approved private room remains the fallback.
- Motion presets are **still** for an unanimated composition, **drift** for slow lateral camera travel, **push** for a restrained scale change, and **light** for a subtle localized material treatment. A reflection layer adds an independent moving highlight where authored.
- Transitions are **dissolve** (1.1 s), **dark-cut** (0.65 s), **light-wipe** (1 s), and **focus** (0.95 s). Navigation stays mounted in the same position. Web Animations moves the actual wordmark during the introduction. The player can skip it immediately or use Escape, and keyboard focus reveals navigation immediately.
- `ClubDialog.jsx` uses native modal semantics, Escape and focus restoration. `ClubPanels.jsx` connects the settings, entry, and discovery flows. `CreateTable.jsx` posts the established payloads and disables duplicate submissions.
- `src/audio/atmosphere.js` connects original room and optional lounge loops to the existing Web Audio master. Both require a browser-permitted gesture. Volume changes fade, and the loops release off the home route. Existing audio preferences migrate with their established defaults. Station playback and preferences are independent.

## Registering another composition

1. Save a wide photographic still or a short seamless loop with its scene category under `public/cinematics/`. Use a descriptive kebab-case name. Place meaningful subjects away from the desktop navigation on the left, and choose a crop that keeps the main subject inside the right-center area on a narrow phone.
2. Aim for a **1920 × 1080** or **2560 × 1440** production master. Use WebP at up to **1440 px** wide for detail, and a **640 px** wide `-m.webp` derivative. Current render masters are 1120 px wide, and generated contact-sheet tiles preserve their native resolution. Aim for **100 KiB** detail and **35 KiB** compact for future stills. Preserve transparency when adding an overlay.
3. For a moving source, keep the main loop at 12–20 seconds with no audio or flashing elements. Produce an MP4 H.264 export at 1080p for broad mobile compatibility, and a still poster in WebP. Choose video only where its motion cannot be achieved with a lightweight still.
4. Add a unique `id`, `name`, `category`, `type`, `source`, and `economy` (image) or `poster` (video), both positions, presets, `duration` in milliseconds, `weight`, and `enabled`. Set `audio` to `room`, `quiet`, or `silent`. A `tier` of `detail` leaves an entry out of data saver. The optional `layers` array accepts the built-in `reflection` or image layers with `source`, `placement`, `position`, `opacity`, and optional `tier`. Use foreground transparency or a transparent main image if a background layer needs to show through.
5. Run the manifest test and review the scene on wide desktop and narrow portrait. Keep captions or legal game information in HTML, and avoid baking any controls, balances, player cards, or live data into the artwork.

```sh
node scripts/cinematics/textures.mjs /tmp/poker-cinema-textures
blender -b -t 5 -P scripts/cinematics/render.py -- --out /path/to/masters/render --textures /tmp/poker-cinema-textures --size 1120 --samples 24
python scripts/cinematics/prepare.py /path/to/masters
python scripts/cinematics/ambience.py
npm run build
npm run preview:review
```

The optional live-action video catalog is open for future owner-supplied footage. The current campaign is entirely stills with procedural motion. The live table uses existing table artwork. Production sign-in, purchases, and deployment are outside this preview, and there is no existing PWA service worker in this branch. Mobile verification uses emulated viewports in Chromium. Physical iPhone Safari remains unverified.

## Review evidence

| View | Desktop | Mobile |
| --- | --- | --- |
| Public entrance | [1440 × 900](screenshots/poker-cinema/home-desktop.jpg) | [390 × 844](screenshots/poker-cinema/home-mobile.jpg), [320 × 640](screenshots/poker-cinema/home-small-phone.jpg), [844 × 390 landscape](screenshots/poker-cinema/home-landscape.jpg) |
| Signed-in lobby | [Desktop](screenshots/poker-cinema/lobby-desktop.jpg) | [Portrait](screenshots/poker-cinema/lobby-mobile.jpg) |
| Browse tables | [Desktop](screenshots/poker-cinema/browse-desktop.jpg) | [Portrait](screenshots/poker-cinema/browse-mobile.jpg) |
| Settings | [Desktop](screenshots/poker-cinema/settings-desktop.jpg) | [Portrait](screenshots/poker-cinema/settings-mobile.jpg) |
| Table invitation | [Desktop](screenshots/poker-cinema/entry-desktop.jpg) | [Portrait](screenshots/poker-cinema/entry-mobile.jpg) |

[Opening wordmark at 1.2 seconds](screenshots/poker-cinema/intro.jpg). [View all 32 scenes](screenshots/poker-cinema/scene-inventory.jpg). Signed-in and entry screenshots use isolated QA accounts and table snapshots. The same production React components and static assets render in the preview.

### Performance

The compiled JavaScript is about 119 kB gzip and CSS is about 50 kB gzip. The 64 WebPs and two original MP3s total about 1.76 MiB on disk. The representative room and next scene transferred 118.3 KiB of artwork at 1440 × 900 and 21.3 KiB at 390 × 844, as recorded by Chromium Resource Timing against the local preview. The full collection loads on demand. Both screenshots used the same scene pair. These local figures describe download size and exclude live-network latency.

### Verification

- The production Vite bundle built successfully. Wrangler bundled the unchanged Worker and bindings in dry-run mode.
- `npm test` passed all 68 Node test files, including the engine and tournament simulations. The six focused cinematic unit cases also passed individually.
- The full Chromium suite passed 122 browser cases. A final 55-case rerun passed after the finishing dialog, form, and table-light adjustments. Coverage includes authentication handoff, discovery, create payloads, seating and spectating, hand replay, legal actions, eight-seat and existing nine-seat layouts, every street, split awards, hidden cards, and reconnection.
- The approved visual release check verified all 34 previously registered assets. The existing CrashØut StatiØn catalog validator also passed.
