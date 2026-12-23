-- Tallgrove Sound Studio. Safe to put in the same Supabase project as Tallgrove: every name starts with studio.
-- Signing in is not enough. Only people listed in studio_members can use the studio.
create table public.studio_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.studio_members enable row level security;
revoke all on public.studio_members from anon, authenticated;
grant select on public.studio_members to authenticated;
create policy "see own membership" on public.studio_members for select to authenticated using (user_id = (select auth.uid()));

create table public.studio_sounds (
  id uuid primary key,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  kind text not null check (kind in ('song','music','effect')),
  engine text not null check (engine in ('builtin','ai-free','ai-fast')),
  recipe jsonb not null check (pg_column_size(recipe) < 65536),
  seconds real not null check (seconds > 0),
  loudness real,
  peak real,
  loops boolean not null default false,
  favourite boolean not null default false,
  notes text not null default '' check (char_length(notes) <= 1000),
  licence text not null,
  waveform jsonb not null check (pg_column_size(waveform) < 16384),
  wav_bytes bigint not null check (wav_bytes > 0),
  mp3_bytes bigint check (mp3_bytes > 0),
  parent_id uuid references public.studio_sounds(id) on delete set null,
  created_at timestamptz not null default now()
);
create index studio_sounds_owner_created on public.studio_sounds(owner, created_at desc);
create index studio_sounds_parent on public.studio_sounds(parent_id);
alter table public.studio_sounds enable row level security;
revoke all on public.studio_sounds from anon, authenticated;
grant select, insert, update, delete on public.studio_sounds to authenticated;
create policy "members use their own sounds" on public.studio_sounds for all to authenticated
  using (owner = (select auth.uid()) and exists (select 1 from public.studio_members m where m.user_id = (select auth.uid())))
  with check (owner = (select auth.uid()) and exists (select 1 from public.studio_members m where m.user_id = (select auth.uid())));

-- Files are private and kept as <user id>/<sound id>.wav or .mp3
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-sounds', 'studio-sounds', false, 31457280, array['audio/wav','audio/mpeg'])
on conflict (id) do nothing;
create policy "studio members use their own files" on storage.objects for all to authenticated
  using (bucket_id = 'studio-sounds' and (storage.foldername(name))[1] = (select auth.uid())::text and exists (select 1 from public.studio_members m where m.user_id = (select auth.uid())))
  with check (bucket_id = 'studio-sounds' and (storage.foldername(name))[1] = (select auth.uid())::text and exists (select 1 from public.studio_members m where m.user_id = (select auth.uid())));
