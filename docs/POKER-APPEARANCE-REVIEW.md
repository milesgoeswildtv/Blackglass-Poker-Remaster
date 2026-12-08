# PØker appearance review

This feature branch starts from the approved Worker source at `a5db304` on `rebuild/after-hours-v2`. The branch is for review. The production deployment workflow and its approved asset verification are unchanged.

## Review the build

Run `npm ci`, `npm run build` and `npm run preview:review`. Open `/review` on port 3000. The home link opens the public landing page. The other links serve clearly disclosed review fixtures to the real frontend from a separate Vite preview server. The fixtures support Appearance, profile, navigation, controls and the river and showdown displays. Real wagers and payments require the existing Worker and services. The fixtures never enter the Vite build or the Worker.

The Dropbox archive contained eight concept images. The design uses their broad spacing, table orientation and visual references. The actual Network CSS at `src/asset08/asset08.css` supplied Neon’s acid lime `#C8FF32`, violet `#A894FF` and purple `#7755E8`.

## Surface inventory

| Surface | Presentation and evidence |
| --- | --- |
| Public root and Network entry | New PØker masthead, eight-seat illustration, six-skin gallery, free play paths and Network CTA. Desktop and portrait captures and redirect-link assertion. Existing Network OAuth provider, callback and external account pages continue to handle authentication. |
| Lobby and access | Real hosted directory, practice link, existing Host Pass link or create controls. Empty and error feedback, no fabricated production listing. All six themed lobbies captured. |
| Room entry and staging | Code deep links, player occupancy, full and closed copy, existing join and spectate actions, staging share/start. Room entry captured in Neon. |
| Live table, including spectators and practice | Responsive overhead rail, real ordered seat array, stable board slots, independent hero cards, blinds, chip/call/raise display, turn timer, pre-actions and panels. All six skins on the same complete eight-seat hand at 1440 × 900, 390 × 844 and 360 × 640. Existing nine-seat quick tables still render every occupied seat. |
| Showdown, game interruptions and results | Server-projected split/main/side pots, winning amounts, folding, all-in, missing avatar fallbacks, reconnect and tournament breaks. Dedicated showdown and reconnect captures. |
| Tournament | Existing registration, roster, assignments, move, break, standings and results use the shared panels and surface tokens. Eight-max child table limit remains authoritative. |
| Hand log, replay, chat and utilities | Existing history, replay, room controls, chat, time bank, pre-actions, mute and volume. Panels use the shared palette. |
| Profile, settings and account | Career record, new-player guidance, Appearance, owned boosters, Network account link, notification settings, logout. Neon profile captured. |
| Shop and purchases | Existing catalog, cosmetic details, checkout return, purchase history and refund confirmation use shared surfaces. SKU IDs, ownership, routing and payment providers retain their existing contracts. |
| Policy, support and information | The five existing policy/support URLs retain their copy apart from product-name corrections. Pages share the skin read-only. Neon privacy page captured. Existing policy wording about historical identity providers remains for the owner’s separate policy review. |
| Internal design tools | The historical Afterdark QA route and approved assets remain available for comparing previous release evidence. They are separate from the player showcase and retain their existing test suite. |

## Implementation notes

Appearance is browser-local. The `poker.appearance.v1` preference stores skin, card-face style and motion separately. Sound remains under the existing audio controls. An unknown skin ID falls back to Default. A missing room image leaves the palette, felt, card backs and controls intact. The context updates the root’s data attributes and never writes to the room state, account equipment or player session.

The eight-seat portrait geometry leaves a dedicated column for the five community cards and the separate hero hand. The table consumes the engine’s authoritative array in clockwise order from the viewer’s seat. Quick tables still allow nine at the engine level and receive a nine-seat layout. The current engine has no per-quick-table eight-seat configuration. Enforcing eight on every table would require a separately authorized gameplay change.

Six 512 × 512 WebP files in `public/assets/poker-appearance` are the runtime environment art. They were cropped from a generated 1536 × 1024 six-panel master. The art prompt specifies material scenes with empty centers and no embedded labels, cards or chips. Each scene follows one of the six brief descriptions. The same art and material tokens are used by the lobby illustration, selector, profile and table surrounds. The social image and vector favicon are separate assets. Cards are built from authoritative rank and suit. Purchased booster assets still follow their original ownership rules.

The old pixel geometry baseline is superseded by the overhead layout. The browser suite now checks cohort size, secret-card visibility, collision geometry, critical type sizes, real action payloads and the new screenshot positions. Existing engine and security checks and the historical production asset guard remain in place. Replacing the legacy approval manifest requires separate review of the new visual evidence.

## Validation commands

- `npm test`
- `npm run build`
- `npm run check:worker`
- `npx playwright test`
- `npm run qa:appearance` captures the review set. Set `POKER_EVIDENCE_DIR` to select the output directory. Set `POKER_CHROMIUM_EXECUTABLE` only when using a system Chromium binary.

The browser tests exercise the real React runtime against isolated API/transport fixtures. They do not exercise hosted OAuth login, live Stripe payments, a real multiplayer session or physical phones. The smallest screenshot target is an emulated 360 × 640 portrait viewport with simulated 12 px top and 14 px bottom safe areas.
