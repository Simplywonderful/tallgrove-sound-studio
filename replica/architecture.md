# Architecture

**Stack:** Node 24 with its built-in web server and SQLite, plain JavaScript modules, no framework, no build step.

Tallgrove uses Next.js, Postgres and Vercel. This tool does not, on purpose: it is for one person, it runs on a 2012 dual-core laptop with 8 GB of memory, and rendering audio on Vercel would hit time limits. It shares Tallgrove's design tokens and its file rules, not its stack.

| layer | choice | why |
| --- | --- | --- |
| server | `node:http`, bound to 127.0.0.1 | no login needed because nothing outside this PC can reach it |
| data | `node:sqlite` | one file, no install |
| sound | our own synthesiser in a worker thread | free, offline, no licence questions, page stays responsive |
| AI | ACE-Step 1.5 over the public Gradio API | MIT licence; this PC has no usable GPU |
| MP3 | lamejs (LGPL-3.0), mpg123-decoder (MIT) | encode and decode without ffmpeg |
| tests | node:test, Playwright, axe | same tools as Tallgrove |

## Engines

| id | needs | sings | notes |
| --- | --- | --- | --- |
| `builtin` | nothing | no, plays the tune | seconds to make |
| `ai-free` | internet | yes | community-run free CPU host, several minutes a clip |
| `ai-fast` | a free Hugging Face token | yes | shared GPU with a daily allowance |

Not used: MusicGen weights (non-commercial licence). Stable Audio 3 (needs you to accept Stability's terms and register for commercial use).

## API

| method and path | does |
| --- | --- |
| GET `/api/status` | engines, storage used, options |
| POST `/api/understand` | what the composer heard in a description |
| POST `/api/jobs` | start a job |
| GET `/api/jobs` | recent jobs |
| POST `/api/jobs/:id/cancel`, `/retry` | stop, try again |
| GET `/api/sounds`, `/api/sounds/:id` | library, one sound |
| PATCH, DELETE `/api/sounds/:id` | rename, favourite, notes; delete |
| POST `/api/sounds/:id/edit` | trim and fade into a new sound |
| GET `/files/:id.mp3`, `.wav`, `/files/:id-tallgrove.mp3` | files |

## Parts that bite

Other websites calling the local server (Host and Origin checks), free hosts going down (clear message, settings kept), 2 MB limit (bit rate chosen by length), disk space (WAV is about 10 MB a minute; usage is shown), restart mid-job (marked interrupted, can be retried).

## Build order

1. Slice: describe, built-in render, play. 2. Library, detail, downloads, hand-over. 3. Effects, loops, trim, parts, longer. 4. AI engines. 5. Fixes X1 to X7.
