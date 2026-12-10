# PØker Default redesign

The approved coral-and-petrol mockup is the reference for Default. The lobby has a photographed-style damaged coral Ø fixture and translucent resin on a dark petrol wall. Gameplay uses a separate overhead timber room, matte felt, a stitched charcoal rail, three practical lights, engraved dark backs, and ivory card faces. The orange product letter stays the same across every skin.

## Assets

| Runtime asset in `public/assets/poker-coral` | Size | Production and use |
| --- | --- | --- |
| `lobby-wall.webp` | 960 × 1200 | ImageGen reinterpreted the approved lobby illustration as a clean photograph of the wall and sign. Used on the landing page and as secondary room art. |
| `lobby-wall-small.webp` | 480 × 600 | Reduced version of the same master for smaller screens. |
| `table-room.webp` | 1440 × 1080 | ImageGen produced a dark overhead timber floor with a rug edge and warm architectural spill. The artwork sits below the independent table and contains no game information. |
| `felt.webp` | 384 × 384 | Deterministic textile fibers and fine grain from `scripts/generate-coral-materials.py`. |
| `rail.webp` | 384 × 384 | Deterministic fine-grained charcoal rail material from the same script. |
| `social.webp` | 1200 × 630 | WebP capture of the rendered signed-out Default landing page for link previews. |

The generation source was the approved concept board at `/workspace/poker-default-concept/poker-default-concept.png`. Full-resolution masters are kept separately at `/workspace/poker-default-art-masters/`. Production prompts requested isolated assets with physical lighting and surface details. The room prompt called for a clear empty center. The sign prompt called for a single cracked Ø, unlit segment, exposed conduit, and translucent orange drips. The runtime images are optimized WebP exports.

## Presentation

`src/CoralRoom.jsx` owns the independent sign art and decorative SVG rail fixtures. `src/coral-room.css` applies the presentation to Default and respects the operating system and player motion settings. The sign spill breathes slowly, a brief highlight runs down the existing resin, and the lower rail fixture brightens on the local player’s actual turn. These effects sit below game content and ignore pointer input. The card renderer, seat coordinates, pot and chip amounts, turn clock, wagers, realtime events, storage, and Network account handoff use their existing paths. The Default palette also applies to dialogs, entry screens, tournament presentation, and policy pages. Other interface skins keep their own presentation.

The new artwork has its own runtime paths. The historical approved CSS and image files still pass the existing release checks.

## Review

Run `npm run build` and `npm run preview:review`, then open `/review` on the configured preview port. The review index has public entry, a signed-in lobby, room entry, a fully occupied river hand, and a split-pot showdown. Review identities, rooms, and actions are isolated fixtures. The preview accepts display-only profile initialization and does not submit wagers or purchases.

The Playwright appearance suite checks Default art and rail layers, all six skins at eight seats, mobile board and control visibility, personal skin changes during hands, and both sources of reduced-motion preference. The gameplay suite covers nine-seat compatibility, legal actions, pots, mobile and desktop layouts, showdown, disconnection, and reconnection.
