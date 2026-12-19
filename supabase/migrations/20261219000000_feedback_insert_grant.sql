-- Signed-in people can send feedback: the table's insert policy needs the insert privilege behind it.
-- Already run on the live database (19 December 2026).
grant insert on public.feedback to authenticated;
