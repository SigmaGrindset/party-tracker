create table if not exists characters (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null unique check (owner_email = lower(owner_email)),
  sheet jsonb not null,
  version int not null default 1,
  notes text not null default '',
  notes_version int not null default 1,
  recent_ops text[] not null default '{}',
  undos jsonb not null default '[]',
  note_saves text[] not null default '{}',
  updated_at timestamptz not null default now()
);
