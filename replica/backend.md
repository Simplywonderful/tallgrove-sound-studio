# Backend

No accounts, payments, email or webhooks: one person uses this on their own computer.

- [x] listens on 127.0.0.1 only
- [x] refuses other websites (Host, Origin and content-type checks), tested
- [x] every input checked on the server, body limited to 64 KB, tested
- [x] files outside `public/` never served, tested
- [x] AI results accepted only from the host that made them, tested
- [x] token read from `.env.local`, which is git-ignored, and never sent to the page
- [x] `npm audit`: 0 vulnerabilities
- [ ] backups: none automatic. Copy `data/`.

Sent to the AI hosts: the description, lyrics, length, speed and seed. Nothing else. Do not put children's names in lyrics.
