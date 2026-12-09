-- create plays
-- A play is one coach-authored beat in the same shape as src/lessons.js:
-- a starting formation plus a timeline of events the Director animates.
create table public.plays (
  id          uuid primary key default gen_random_uuid(),   -- random, so share links can't be guessed
  owner_id    text not null default auth.uid()
              references auth."user"(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  beat        jsonb not null,                                -- { formation, events, caption, ... }
  is_shared   boolean not null default false,               -- true: anyone with the link can view
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index plays_owner_idx on public.plays (owner_id);

alter table public.plays enable row level security;

-- Coaches see their own plays; anyone (signed in or not) can read a shared play.
create policy "plays_read_shared_or_own" on public.plays for select to anon, authenticated
  using (is_shared or owner_id = (select auth.uid()));
create policy "plays_insert_own" on public.plays for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "plays_update_own" on public.plays for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "plays_delete_own" on public.plays for delete to authenticated
  using ((select auth.uid()) = owner_id);

grant select on public.plays to anon, authenticated;
grant insert, update, delete on public.plays to authenticated;
