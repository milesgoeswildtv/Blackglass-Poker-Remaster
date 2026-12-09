# PØker audio and CrashØut StatiØn

PØker ships an original effects library and a separate station player. The release starts with an empty station catalog. When the owner publishes programming, the player reads it from the configured catalog.

## PØker sound effects

The 52 mono MP3 files in `public/assets/poker-foley` were generated for PØker with `node scripts/render-poker-sfx.mjs`. The renderer needs FFmpeg with libmp3lame. It uses seeded noise and resonances for paper, wood, clay and short alert metals. All inputs are generated in the renderer. Only the compiled MP3s ship. The older 110-file effects pack, Telegram-specific audio fallback, and old settings panel were removed.

`src/audio/poker-cues.js` maps incoming engine snapshots to sound cues. Initial and resynchronization snapshots seed the state silently. The presenter tracks action IDs, hand numbers, board progression, settlement, and local turns. Current decisions produce checking, folding, calling, raising and all-in cues. New hands and board streets produce chip placement, dealing and card releases. The reveal, award, split-pot and bust cues use result metadata. Your own turn gets a cue and one low-time warning near six seconds. Audio preferences are stored independently of Appearance.

`src/audio/effects.js` owns lazy sample loading, variation, voices and audio smoothing. The gameplay and interface gains feed a PØker master gain and limiter. CrashØut StatiØn takes its own path to the output with independent volume and mute. PØker supplies a shared browser AudioContext and applies the master gain multiplier to the station’s output. The optional ducking control lowers that output by 25% for about 630 ms after a played local-turn alert. Default ducking is off. Unavailable or stale effects are dropped at the presentation layer.

Every SFX personality uses the same action cues. Default uses the most neutral treatment. Neon brightens the attacks with metallic accents. Satanic drops the pitch and extends the dark decay. Baddie adds brighter, paired metal accents. Royalty uses warmer pitched metal and a longer room tail. Junkie uses lower, uneven clay strikes. These choices affect SFX only. There is no ambient bed.

Audio unlocks after a trusted pointer or keyboard gesture. Returning to a visible table can resume the audio context after suspension. Catch-up snapshots are silent. Restarting station playback after an interruption takes a user gesture. The station uses Web Audio volume control where available, including the path designed for iPhone, with a native media fallback. System output levels, silent mode and background playback can still depend on the browser and device.

## Controls and preferences

- Open **Appearance → Audio settings** in the lobby or at the table. The Room drawer also links to Audio settings.
- **Master Audio** has its own gain and mute. **PØker SFX** has a gameplay toggle, gameplay gain, interface gain, SFX mute, independent personality, and optional turn-alert ducking.
- **CrashØut StatiØn** has independent gain, mute, playback enable and Play/Pause. The in-game dock sits in the existing utility row. When audio is available it includes playback and mute without opening the expanded player.
- PØker audio settings use `poker.audio.v1`. On first load the old `crashout_sfx_volume` and `crashout_sfx_muted` values carry over to the SFX section. Master and station mute use separate preferences. Versioned preferences take precedence over old data after migration. Station preferences use the shared `crashout.station.v1` key and are owned by the station player.
- The station starts paused. A user can enable playback without starting it and can mute either audio path independently.

## Publishing station content

The reusable module lives in [packages/crashout-station](../packages/crashout-station/README.md). It owns catalog parsing, one media session, playlist progression, errors, preferences and independent gain. It can be packed and installed independently of PØker and has no game or authentication dependency.

PØker uses `/station/manifest.json` by default. This static catalog ships empty with public cross-origin headers. For a shared, independently updated catalog, host the manifest and owner media as described in the package guide and set `VITE_CRASHOUT_STATION_MANIFEST` in the frontend build to that public HTTPS manifest. Configure each participating game to the same endpoint. The initial configuration requires a build. Subsequent changes to the catalog or media on that host can be published without a frontend build. The initial ordered playlist service uses public catalog and media storage.

Settings can be shared by apps on one origin. Other origins use their own local storage until a Network preference adapter is connected. The package documents that adapter and the separate requirements for cross-app playback handoff. Network profile sync and synchronized broadcasting remain future integrations.

## Verification

Run `npm test`, `npm run build`, `npm run station:check`, `npm run check:worker`, and `npm run qa:audio`. The browser suite starts the built app and uses a real audio element with short, generated waveform fixtures. Fixtures are in QA only. Tests exercise an empty catalog, a rejected Play request, recovery from missing content, playlist progression, one media element, preference isolation, docking on a 360-pixel-wide table and duplicate-snapshot handling. CI runs the focused audio suite on the supported release branch and includes evidence in the build artifacts.

FFmpeg decoded all 52 MP3s. The sum of their file sizes was 255,229 bytes. The highest decoded peak was −4.2 dBFS. Sample RMS measurements ranged from −25.3 to −19.8 dBFS. Those are source-file measurements. Actual output depends on the mix and the listener’s device. An iPhone hardware and headphone listening pass remains outstanding.

The local regression run passed 67 Node test files and 109 Chromium browser checks. The five focused audio checks also passed in headless WebKit on Linux with a virtual audio sink. The production bundle, station catalog validator, visual release verifier and Worker dry run passed. The shared package was packed and imported from a separate directory. Physical iPhone speakers, headphone output, OS interruptions and background playback still require a device check.
