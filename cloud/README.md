# Putting the studio online

Cloudflare serves the pages. Supabase holds the sign-in, the library and the sound files. Sounds are made in your browser.

## 1. Supabase
1. At supabase.com, create a project just for the studio. Choose the London region.
2. Authentication, Sign In / Providers: turn **off** "Allow new users to sign up".
3. Authentication, Users, Add user: enter your email and a strong password, and confirm the email automatically.
4. SQL Editor: paste all of `supabase/migrations/20261223000000_sound_studio.sql` and run it once.
5. SQL Editor: let yourself in, with your own email in place of the example:

   ```sql
   insert into public.studio_members (user_id) select id from auth.users where email = 'you@example.com';
   ```
6. From **Connect** or Settings, API Keys, copy the project URL and the **publishable** key (`sb_publishable_...`). Never use the secret key here.

## 2. Cloudflare
1. Workers & Pages, Create application, GitHub, then choose `tallgrove-sound-studio`.
2. Settings: name `tallgrove-sound-studio`, branch `cloud-version`, build command `npm run cloud:build`, deploy command `npx wrangler deploy`.
3. Build variables: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
4. Save and Deploy.

## 3. Check it
Sign in, make one effect, reload, play it, download it, delete it. Then open the address in a private window: it must ask you to sign in.

## Limits
- Free Supabase holds 1 GB of files, about 80 minutes of sound, and pauses a project nobody uses for a week.
- Nothing is backed up on the free plan. Download what you want to keep.
- AI songs need the page to stay open.
- Sounds on your PC are not moved across by themselves. Fill in `.env.cloud`, then run `node cloud/copy-from-pc.js "path/to/data"`. It asks you to sign in, copies what is missing and leaves the PC copies alone.
