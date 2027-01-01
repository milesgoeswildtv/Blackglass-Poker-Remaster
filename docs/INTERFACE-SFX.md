# FØlded interface sound audit

The reference is the approved table foley and timing in `81bbedc`. The active release identified during the audit was `rebuild/after-hours-v2` at `ae81bdb`. This change builds on the local table and CrashØut FM integration commits. [Live release manifest](https://foldedpoker.com/BLACKGLASS_BUILD.json)

## Inventory and ownership

| Player route or surface | Before | Current |
| --- | --- | --- |
| Entry, intro, Network sign-in and return | Muted cinematic visuals, optional room and lounge stems, and a generic hash-navigation sample on some returns | Sign-in, passive callbacks, intro, and route arrival are quiet. The optional atmosphere controls remain available. |
| Home, room browser, tournaments and settings | Delegated click samples played on launch buttons and settings tabs. Hash changes could add another. | One damped tick when an important panel opens. Browsing rows, scrolling, hover, focus, code entry, tabs and ordinary dismissals are quiet. |
| Public or invite room, CØIN quote, join, room creation | Route navigation could sound before a seat was shown. Failed and successful join were hard to distinguish. | The quote view owns its panel cue. A rejected action sounds with the visible explanation. The accepted action hands a one-use receipt to the seated destination. Pending requests and recovery loads are quiet. |
| Tournament registration, seating and provisioning | The Create Tournament button could play confirmation on press. Registration outcomes and actual table readiness had no distinct cue. | The visible registration owns confirmation. A continuously observed transition to a provisioned running table owns the ready cue. Initial, reconnect, break and moved-table snapshots play silently. |
| PØker Nights | Calendar refresh, reservation, waitlist and room opening had no dedicated cues. | Explicit reservations confirm, rejected actions sound with their explanation, and an observed ready room for a confirmed seat can use the ready cue. This build has registration, reservation and automatic seat provisioning. It has no separate check-in control. |
| Waiting room and seating | Table readiness was visual only. | An observed transition to ready gets one gentle two-contact cue per waiting episode. Reconnect, initial state and repeated snapshots establish state silently. |
| Practice, rail, table gameplay, breakdowns and results | Generic hash audio could sound entering mid-hand. Table contacts already had visual ownership. | Practice setup and rail arrival stay quiet. The approved cues still own deals, decisions, cards and awards. Results, breakdowns, time bank, hand clocks, breaks, eliminations and lobby return add no celebration or navigation cue. Opening Room, Chat, Hand Log or Replay uses the panel cue. |
| Appearance, profile, notifications and audio | Appearance opened with a sample, closing used a cancel sample and even applying the same appearance could confirm. | Open uses panel. Applying a changed appearance and saving notifications can confirm. Close, drafts, previews of skins, sliders and toggles are quiet. The explicit SFX preview plays one table check. |
| CrashØut FM | Panel audio plus the station’s playback. | Opening FM uses panel. Playlist, transport, mute and volume changes use the media itself or the visible control. FM has its own mixer control. |

## Mixer and review

The four interface cues are dry, edited CC0 foley. The existing SFX volume applies to interface and table audio. The interface level is an additional trim, and the shared SFX mute applies to both buses. FM retains independent gain and mute. [Sample sources](../public/assets/poker-foley/interface/SOURCE.md)

The walkthrough uses an isolated local staging server with the production frontend routes and a real PokerTable engine for joining and playing the hand. It seeds the account session at the OAuth boundary and uses play chips. The failed join is a real server name-collision response. Browser regressions exercise tournament registration, provisioning, reconnect, mobile unlock and the two mute controls. Hosted OAuth, live buy-ins, Telegram delivery and physical-device listening are outside the recorded run.

In the desktop capture, the call and raise waveform onsets followed chip contact by about 60–70 ms, including browser audio output and capture. Their playback requests followed the contact callbacks by 14–19 ms. Intro and lobby return had no cues. The failed join, accepted seat and payout produced one cue each. The first panel after a cold WebKit unlock can arrive later while the output device wakes. The engine gives only that panel a bounded 240 ms startup window. Server outcomes and table events never wait for a gesture.
