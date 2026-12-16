-- Each account's Today log, so it follows the person to every device.
-- One row per user. data is the whole log (src/today/log.ts, Journal);
-- devices merge their copy with it (src/today/merge.ts).
-- rev goes up by one on every save: a device only saves over the version it read.

create table public.journals (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb       not null,
  rev        integer     not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.journals enable row level security;

-- Signed-in users reach only their own row. No delete from the app:
-- the row goes when the account is deleted.
create policy "Read own journal"
  on public.journals for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Create own journal"
  on public.journals for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Update own journal"
  on public.journals for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
