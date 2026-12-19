-- Delete account: a signed-in person deletes their own account, and only their own.
-- Runs as its owner (security definer) because deleting from auth.users needs more than the signed-in role has.
-- What goes with it: the journals row and any feedback (both reference auth.users on delete cascade), and the
-- account's metadata (setup answers, plan numbers). No other table or storage bucket holds his data.
-- Run by the owner in the Supabase SQL editor.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
