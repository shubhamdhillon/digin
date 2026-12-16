# Working on Dig In

## Rules

1. **Plan first, then wait.** Before editing anything, list the files you'll change and what you'll change in each. Wait for the go-ahead before making the edits.
2. **No git commit or push.** Never run `git add`, `git commit` or `git push`. Make the changes, then stop and say what changed. The owner commits and pushes.
3. **No SQL or database commands.** Never run SQL, `supabase db push`, migrations or any other command that changes the database. Write the SQL (also as a file in `supabase/migrations/`) and hand it over; the owner runs it in the Supabase SQL editor.
4. **The Today log always syncs to the account.** It must never be device-only. Every change is saved on the device first and then sent to the user's row in the `journals` table, and merged with other devices' copies:
   - `src/today/merge.ts`: the merge rules. Every change is recorded with an entry ID, when it last changed, and a record of anything removed. Water is counted per device.
   - `src/lib/journalSync.ts` and `src/today/useJournalSync.ts`: sending the log to the account and reading it back.
   - In `src/screens/Home.tsx`, all saving goes through `store()`, so each change is recorded and then synced. New features that change the log must go through it too.
