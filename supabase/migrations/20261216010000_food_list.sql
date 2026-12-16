-- The food list the app trusts for its numbers (see "How Dig In gets a number" in CLAUDE.md).
-- Numbers are per 100 g, or per 100 ml when per = 'ml'. A blank (null) number is unknown, never zero.
-- Signed-in users can read. Nobody can write from the app: the list is loaded in the
-- Supabase table editor from files that passed `npm run food:check`.
-- The food data itself is never in the repo.

create extension if not exists pg_trgm with schema extensions;

create table public.foods (
  id            text primary key check (btrim(id) <> ''),
  name          text not null check (btrim(name) <> ''),
  name_local    text,
  kind          text not null check (kind in ('dish', 'raw', 'packaged', 'restaurant')),
  place         text not null check (place in ('home', 'restaurant', 'street', 'packaged', 'any')),
  per           text not null check (per in ('g', 'ml')),
  basis         text check (basis in ('cooked', 'raw', 'as_sold', 'flour')),
  kcal          numeric check (kcal between 0 and 900),
  protein_g     numeric check (protein_g >= 0),
  carbs_g       numeric check (carbs_g >= 0),
  fat_g         numeric check (fat_g >= 0),
  fibre_g       numeric check (fibre_g >= 0),
  added_sugar_g numeric check (added_sugar_g >= 0),
  sat_fat_g     numeric check (sat_fat_g >= 0),
  sodium_mg     numeric check (sodium_mg >= 0),
  alcohol_g     numeric check (alcohol_g >= 0),
  caffeine_mg   numeric check (caffeine_mg >= 0),
  g_per_ml      numeric check (g_per_ml > 0 and g_per_ml <= 3),   -- grams one ml weighs
  processing    smallint check (processing between 1 and 4),
  source        text not null check (btrim(source) <> ''),
  grade         text not null check (grade in ('A', 'B', 'C', 'D', 'E')),
  checked       boolean not null default false,
  note          text
);

create table public.food_names (
  id      bigint generated always as identity primary key,
  food_id text not null references public.foods (id) on delete cascade,
  name    text not null check (btrim(name) <> ''),
  lang    text not null check (lang in ('en', 'hi', 'pa', 'ur', 'hinglish', 'brand'))
);
create unique index food_names_once on public.food_names (food_id, lower(name));
create index food_names_trgm on public.food_names using gin (lower(name) extensions.gin_trgm_ops);

create table public.food_portions (
  id         bigint generated always as identity primary key,
  food_id    text not null references public.foods (id) on delete cascade,
  unit       text not null check (btrim(unit) <> ''),
  label      text not null check (btrim(label) <> ''),
  amount     numeric not null check (amount > 0 and amount < 1500),   -- grams, or ml when the food is per ml
  is_default boolean not null default false,
  source     text,
  note       text
);
create index food_portions_food on public.food_portions (food_id);
create unique index food_portions_one_default on public.food_portions (food_id) where is_default;

-- Read by signed-in users only. No insert, update or delete rule, so the app can't write.
alter table public.foods enable row level security;
alter table public.food_names enable row level security;
alter table public.food_portions enable row level security;

create policy "Signed-in users read foods" on public.foods for select to authenticated using (true);
create policy "Signed-in users read food names" on public.food_names for select to authenticated using (true);
create policy "Signed-in users read food portions" on public.food_portions for select to authenticated using (true);

revoke all on public.foods, public.food_names, public.food_portions from anon, authenticated;
grant select on public.foods, public.food_names, public.food_portions to authenticated;

-- Finds foods by name, forgiving spelling. One call takes every phrase from a log
-- and returns up to per_phrase foods for each, best first.
-- A short phrase finds a longer name ("yippi" finds "Sunfeast Yippee noodles"):
-- the score is the better of word_similarity (the phrase against the best-matching
-- part of the name) and similarity (the whole name), both in lowercase.
-- exact: the phrase is one of the food's names, letter for letter (ignoring case).
create or replace function public.search_foods(
  phrases    text[],
  min_score  real default 0.3,
  per_phrase integer default 5
)
returns table (
  phrase_no    integer,   -- position in phrases, from 1
  phrase       text,
  food_id      text,
  score        real,
  matched_name text,
  exact        boolean,
  food         jsonb,
  portions     jsonb
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with q as (
    select p.ord::integer as phrase_no, btrim(p.txt) as phrase, lower(btrim(p.txt)) as lp
    from unnest(phrases[1:20]) with ordinality as p(txt, ord)
    where btrim(coalesce(p.txt, '')) <> ''
  ),
  names as (
    select n.food_id, n.name from public.food_names n
    union all
    select f.id, f.name from public.foods f
    union all
    select f.id, f.name_local from public.foods f where f.name_local is not null
  ),
  scored as (
    select q.phrase_no, q.phrase, n.food_id, n.name,
           greatest(word_similarity(q.lp, lower(n.name)), similarity(q.lp, lower(n.name))) as score,
           q.lp = lower(btrim(n.name)) as exact,
           starts_with(lower(btrim(n.name)), q.lp) as starts,   -- ties: "paneer" puts "paneer, cow milk" before "palak paneer"
           similarity(q.lp, lower(n.name)) as whole
    from q cross join names n
  ),
  best_name as (
    -- Each food once per phrase, under the name that matched it best
    select distinct on (phrase_no, food_id) *
    from scored
    where exact or score >= min_score
    order by phrase_no, food_id, exact desc, score desc, starts desc, whole desc, name
  ),
  ranked as (
    select b.*, row_number() over (partition by b.phrase_no order by b.exact desc, b.score desc, b.starts desc, b.whole desc, b.name) as rn
    from best_name b
  )
  select r.phrase_no, r.phrase, r.food_id, r.score, r.name, r.exact,
         to_jsonb(f) as food,
         coalesce((
           select jsonb_agg(to_jsonb(p) - 'id' order by p.is_default desc, p.amount)
           from public.food_portions p where p.food_id = r.food_id
         ), '[]'::jsonb) as portions
  from ranked r
  join public.foods f on f.id = r.food_id
  where r.rn <= least(greatest(per_phrase, 1), 10)
  order by r.phrase_no, r.rn;
$$;

revoke all on function public.search_foods(text[], real, integer) from public, anon;
grant execute on function public.search_foods(text[], real, integer) to authenticated;
