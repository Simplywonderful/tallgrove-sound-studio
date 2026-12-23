# Bugs

All found in testing on 23 December 2026. None open.

| id | sev | what happened | fixed by |
| --- | --- | --- | --- |
| B1 | S2 | the first AI host accepts jobs but its model is not loaded | switched hosts; clear "broken at its end" message |
| B2 | S3 | word filter blocked "shoot", "shooting star", "weed" and "blood" | removed them; test added |
| B3 | S3 | music under four bars missed the requested length by about a second | speed is now always fitted; test |
| B4 | S3 | a long unbroken title pushed the page sideways on phones | wrapping; test |
| B5 | S4 | MP3s were about 0.35 dB quieter than the WAV | level corrected; test |
| B6 | S4 | converting 48 kHz audio lost one sample | rounding; test |
| B7 | S4 | the favourite star sat under the waveform | layout |

## To check
- A real sung clip from the AI hosts.
- How everything sounds to a person. Tests measure level, length, clipping and joins, not whether it is pleasant.
