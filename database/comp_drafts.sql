-- Season rollover drafts: saved draft draws awaiting admin confirmation. Run once in the Supabase SQL editor.
create table if not exists public.comp_drafts (
  draft_id    text primary key,
  title       text not null default '',
  source_comp text,
  new_comp    text,
  status      text not null default 'draft',
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);
alter table public.comp_drafts enable row level security;   -- no policies: only the service role (Apps Script) can read or write
