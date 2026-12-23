create table if not exists sounds (
  id text primary key,
  title text not null check (length(title) between 1 and 120),
  kind text not null check (kind in ('song','music','effect')),
  engine text not null check (engine in ('builtin','ai-free','ai-fast')),
  recipe text not null,                 -- JSON: everything needed to make it again
  seconds real not null check (seconds > 0),
  loudness real, peak real,
  loops integer not null default 0 check (loops in (0,1)),
  favourite integer not null default 0 check (favourite in (0,1)),
  notes text not null default '',
  licence text not null,
  waveform text not null,               -- JSON: 200 peaks, 0 to 1
  parent_id text references sounds(id) on delete set null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) strict;
create index if not exists sounds_created on sounds(created_at desc);
create index if not exists sounds_parent on sounds(parent_id);

create table if not exists jobs (
  id text primary key,
  status text not null check (status in ('waiting','working','done','failed','stopped')),
  request text not null,
  error text,
  sound_ids text not null default '[]',
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) strict;
create index if not exists jobs_created on jobs(created_at desc);
