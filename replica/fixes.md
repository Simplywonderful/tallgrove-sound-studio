# Fix plan: AI music and sound tools, for Tallgrove

Sample: 686 unique reviews and comments, read 23 December 2026 from Apple's public review feed (five US apps, most recent first) and the Hacker News API. 537 have star ratings. Full ranking: `feedback.md`.
Limits: no Google Play, G2, Trustpilot or Reddit. Theme matching is by keyword, so counts are approximate. Every theme is a small share of all reviews (6% at most), and most recent ratings for four of the five apps are 5 stars.

## 1. What they hate

| rank | problem | reviews | sources | example |
| --- | --- | --- | --- | --- |
| 1 | Paywalls and price | 42 | 6 | "App not worth the money." [link](https://itunes.apple.com/us/review?id=6447001239&type=Purple%20Software#14748947350) |
| 2 | You cannot download or keep what you made | 32 | 6 | "They partnered with UMG and have locked downloads." [link](https://itunes.apple.com/us/review?id=6511211165&type=Purple%20Software#13364820619) |
| 3 | Bugs and crashes | 20 | 6 | "i’m a paying user and it’s impossible, the app keeps crashing" [link](https://itunes.apple.com/us/review?id=6755965224&type=Purple%20Software#14555085934) |
| 4 | Billing and refunds | 14 | 5 | "I want a refund." [link](https://itunes.apple.com/us/review?id=6511211165&type=Purple%20Software#14222845570) |
| 5 | Rights and licensing are unclear | 23 | 4 | "THIS APP GOT SUED FOR COPYRIGHT" [link](https://itunes.apple.com/us/review?id=6480136315&type=Purple%20Software#14922057272) |
| 6 | Credits run out or are wasted | 17 | 4 | "Paid $10 for credits, entered my lyrics in Custom Lyrics, and got complete gibberish" [link](https://itunes.apple.com/us/review?id=6511211165&type=Purple%20Software#14577553510) |
| 7 | It ignores what you asked for | 9 | 4 | "Never made my song" [link](https://itunes.apple.com/us/review?id=6447001239&type=Purple%20Software#14866265021) |
| 8 | Lost libraries | 9 | 3 | "They deleted all my recordings" [link](https://itunes.apple.com/us/review?id=6447001239&type=Purple%20Software#14931013351) |

## 2. What is missing

- Export and an API: 10 reviews, 2 sources.
- Finer control and separate parts: 13 reviews, 6 sources.

## 3. What is unsolved

- **Sound made for children.** Only 8 matches in 3 sources, and most are passing mentions, so the reviews do **not** prove demand. This comes from Tallgrove's own needs: loudness, reviewer approval, a 2 MB limit and licences allowed in a paid product.

## 4. Fix plan

| # | fix | size | skill | answers |
| --- | --- | --- | --- | --- |
| X1 | A built-in composer that runs on this PC: no account, credits or internet | L | build | 1, 4, 6 |
| X2 | Every sound is a file on your disk, MP3 and WAV | S | build | 2, 8 |
| X3 | A licence record on every sound; only engines cleared for paid products | S | build | 5 |
| X4 | "What I understood": shows which words were used and which were not | M | build | 7 |
| X5 | Child-safe finish: level loudness, no harsh peaks, soft starts | M | build | unsolved |
| X6 | One-step hand-over to Tallgrove's Studio: under 2 MB, with the form text ready | S | build | export |
| X7 | Jobs survive a refresh; a failed job keeps its settings | S | build | 3 |

## 5. The angle

1. **Recommended.** For a children's app maker who cannot keep or clear what other tools make, Tallgrove Sound Studio makes sounds you own as files, ready for a paid children's app. Evidence: downloads (32 reviews, 6 sources) and rights (23 reviews, 4 sources).
2. For makers tired of paying per try, a studio with no credits. Evidence: price (42, 6 sources), credits (17, 4 sources).
3. For people whose prompt was ignored, a composer that says what it understood. Evidence: 9 reviews, 4 sources. The weakest of the three.
