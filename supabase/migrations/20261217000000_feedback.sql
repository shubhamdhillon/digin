-- Feedback from the You page: one row per message. Signed-in people add their own; nobody reads rows back from the app.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 2000),
  app_version text,
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

create policy "insert own feedback" on public.feedback
  for insert to authenticated
  with check (user_id = auth.uid());

-- No select, update or delete policy: the app can't read, change or remove messages.
