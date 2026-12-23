# Components

Colours, type, spacing and radius are Tallgrove's own tokens, unchanged. Nothing was measured from the other tools.

| component | variants | states | accessibility | used on |
| --- | --- | --- | --- | --- |
| Button | primary, secondary, quiet, danger | hover, focus, disabled, busy | real `<button>`, 44px tall | all |
| Segmented control | 2 to 4 options | selected, focus | radio group, arrow keys | S01, S03 |
| Field | text, area, select, number, range | focus, error | label, hint and error linked | S01, S04 |
| Chip | effect, starter | selected, hover | `aria-pressed` | S01 |
| Heard panel | music, effect | empty, understood, unused words | polite live region | S01 |
| Grass waveform | large, small | idle, playing, seeking | slider with arrow keys and spoken time | S03, S04 |
| Job row | - | waiting, queued, making, done, failed, stopped | polite live region | S02 |
| Dialog | confirm delete | open | native `<dialog>`, focus returns | S04 |
| Toast | info, error | shown | status region | all |
