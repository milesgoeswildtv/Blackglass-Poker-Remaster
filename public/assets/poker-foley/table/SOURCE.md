# FØlded table foley sources

The table cues are edits of physical recordings from **Kenney Casino Audio**, licensed under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The source OGGs were already in this repository under `public/assets/sfx` at `693041ed9adee266fc27635b1bba61f93ef39019`, with the pack documented in `SOURCE-CC0.md`. [Kenney Casino Audio on OpenGameArt](https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips)

| Cue | Source takes, in variant order |
| --- | --- |
| Deal | `cards/single_deal_02`, `single_deal_03`, `single_deal_01` |
| Check | `table/check_tap_01` and `check_tap_02`, paired 65 and 71 ms apart with a softer second tap |
| Fold | `cards/fold_to_muck_01`, `fold_to_muck_02` |
| Flop | `cards/flop_spread_01` |
| Turn and river | `cards/turn_card`, `river_card`, `show_card_flip_02` |
| Call and small bet | `chips/small_stack_01`, `small_stack_02`, `small_stack_03` |
| Raise | `chips/medium_stack_01`, `medium_stack_02` |
| All-in | `chips/pot_push_to_winner` and `all_in_shove`, followed by the tail of `medium_stack_02` or `small_stack_01` |
| Showdown | `cards/show_card_flip_01`, `show_card_flip_02` |
| Award and split | `chips/pot_push_to_winner`, `results/split_pot` |

The edits trim pre-roll and tails, roll off sharp frequencies, and match peak levels across variants. The check has extra low-pass filtering to distinguish its double tap from the dry fold slide. The table plays these files at reduced gain with an overlap limit. The existing navigation, confirm, and cancel samples remain in use for the interface.
