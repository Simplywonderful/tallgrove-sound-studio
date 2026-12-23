# Recon map: AI music and sound tools (web)

Scope: the core loop shared by the leading tools: describe a sound, get takes, refine, keep the file.
For: one person making sound for Tallgrove, a children's learning app. Date: 23 December 2026.
"Best tools" came from the Google results page supplied: Suno, Udio, Gemini (Lyria), Adobe Firefly, Stable Audio, ElevenLabs, AIVA, Beatoven, Mubert, Boomy.

## Sources

| # | source | URL | used for |
| --- | --- | --- | --- |
| 1 | Google results | https://www.google.com/search?q=best+sound+(music)+generation+AI+tools | which tools |
| 2 | Suno product summary | https://suno.com/llms.txt | songs, custom mode, stems, free tier |
| 3 | Suno help | https://help.suno.com/en/categories/550017-making-music | making music |
| 4 | ElevenLabs sound effects | https://elevenlabs.io/docs/overview/capabilities/sound-effects | length, looping, literal or creative |
| 5 | ElevenLabs composition plans | https://elevenlabs.io/docs/eleven-api/guides/how-to/music/composition-plans | sections |
| 6 | Stable Audio 3 | https://stability.ai/news-updates/meet-stable-audio-3-the-model-family-built-for-artistic-experimentation-with-open-weight-models | music and effects models |
| 7 | SoundGuys comparison | https://www.soundguys.com/best-ai-music-generators-134781 | comparison (search summary only) |

Read through search summaries and public pages. No account was used and no app was opened, so there are **no reference screenshots** and screen details are inferred.

## Core loop

Describe a sound, hear it, adjust it, keep the file.

## Screens

| ID | screen | route | purpose | states |
| --- | --- | --- | --- | --- |
| S01 | Create | `#/create` | song, music or effect | empty, filled, invalid, engine unavailable |
| S02 | Making | on S01 and S03 | progress of each job | waiting, working, done, failed, stopped |
| S03 | Library | `#/library` | find, play, favourite, delete | empty, filled, no matches |
| S04 | Sound | `#/sound/:id` | listen, refine, download, hand over | loading, ready, missing |
| S05 | Help | `#/help` | engines, licences, storage | engine on or off |

## Flows

```
F01 Make music from a description      S01 -> S02 -> S04      3 clicks
    edge: empty, very long, blocked words, named artist, nothing understood
F02 Make a song from lyrics            S01 -> S02 -> S04
    edge: no lyrics, very long lyrics, accents, AI host down
F03 Make a sound effect                S01 -> S02 -> S04
    edge: unknown effect, looping
F04 Refine: trim, fade, parts, longer, new take     S04 -> S02 -> S04
F05 Find and organise                  S03 -> S04
F06 Hand over to Tallgrove             S04 -> file + form text
    edge: too long for 2 MB
```

## Components

Button, segmented control, field, chip, waveform player, job row, sound row, toast, dialog.

## Data model

```
Sound  id, title, kind, engine, recipe, seconds, loudness, peak, favourite, parent_id, licence, files   high
Job    id, status, request, error, sound_ids                                                            high
```

## Out of scope

- Voice cloning and personas: a safety risk in a children's product.
- Artist or song imitation, public feeds, sharing and distribution.
- The tools' own models, voices and catalogues.

## Size

Screens 5, flows 6, entities 2. Hard parts: music that sounds good without a model, unreliable free AI hosts, a 2012 dual-core PC. Size: M.
