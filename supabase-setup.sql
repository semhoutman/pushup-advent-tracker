-- Voer dit script eenmalig uit in de Supabase SQL Editor
-- (Nieuw project of bestaand project -> SQL Editor -> New query -> Run)

create table if not exists public.pushup_advent_leaderboard (
  id uuid primary key default gen_random_uuid(),
  player_name text not null,
  name_key text not null unique,
  pin_hash text not null,
  total_reps integer not null default 0 check (total_reps >= 0 and total_reps <= 100000),
  today_reps integer not null default 0 check (today_reps >= 0 and today_reps <= 20000),
  open_doors integer not null default 0 check (open_doors >= 0 and open_doors <= 24),
  intensity numeric not null default 1 check (intensity > 0 and intensity <= 5),
  last_day integer not null default 1 check (last_day >= 1 and last_day <= 24),
  updated_at timestamptz not null default now()
);

alter table public.pushup_advent_leaderboard enable row level security;

create or replace function public.get_pushup_leaderboard()
returns table (
  id uuid,
  player_name text,
  total_reps integer,
  today_reps integer,
  open_doors integer,
  intensity numeric,
  last_day integer,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    id,
    player_name,
    total_reps,
    today_reps,
    open_doors,
    intensity,
    last_day,
    updated_at
  from public.pushup_advent_leaderboard
  order by total_reps desc, open_doors desc, updated_at asc
  limit 100;
$$;

create or replace function public.upsert_pushup_score(
  p_name text,
  p_pin text,
  p_total_reps integer,
  p_today_reps integer,
  p_open_doors integer,
  p_intensity numeric,
  p_last_day integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_name text;
  v_name_key text;
  v_clean_pin text;
  v_pin_hash text;
  v_existing_hash text;
  v_row public.pushup_advent_leaderboard;
begin
  v_clean_name := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_name_key := lower(v_clean_name);
  v_clean_pin := trim(coalesce(p_pin, ''));

  if char_length(v_clean_name) < 2 or char_length(v_clean_name) > 30 then
    raise exception 'Naam moet tussen 2 en 30 tekens zijn';
  end if;

  if char_length(v_clean_pin) < 4 or char_length(v_clean_pin) > 20 then
    raise exception 'Pincode moet minimaal 4 tekens zijn';
  end if;

  v_pin_hash := encode(sha256(convert_to(v_name_key || ':' || v_clean_pin, 'UTF8')), 'hex');

  select pin_hash into v_existing_hash
  from public.pushup_advent_leaderboard
  where name_key = v_name_key;

  if found then
    if v_existing_hash <> v_pin_hash then
      raise exception 'Verkeerde pincode voor deze naam';
    end if;

    update public.pushup_advent_leaderboard
    set
      player_name = v_clean_name,
      total_reps = greatest(0, least(100000, coalesce(p_total_reps, 0))),
      today_reps = greatest(0, least(20000, coalesce(p_today_reps, 0))),
      open_doors = greatest(0, least(24, coalesce(p_open_doors, 0))),
      intensity = coalesce(p_intensity, 1),
      last_day = greatest(1, least(24, coalesce(p_last_day, 1))),
      updated_at = now()
    where name_key = v_name_key
    returning * into v_row;
  else
    insert into public.pushup_advent_leaderboard (
      player_name,
      name_key,
      pin_hash,
      total_reps,
      today_reps,
      open_doors,
      intensity,
      last_day
    )
    values (
      v_clean_name,
      v_name_key,
      v_pin_hash,
      greatest(0, least(100000, coalesce(p_total_reps, 0))),
      greatest(0, least(20000, coalesce(p_today_reps, 0))),
      greatest(0, least(24, coalesce(p_open_doors, 0))),
      coalesce(p_intensity, 1),
      greatest(1, least(24, coalesce(p_last_day, 1)))
    )
    returning * into v_row;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'player_name', v_row.player_name,
    'total_reps', v_row.total_reps,
    'today_reps', v_row.today_reps,
    'open_doors', v_row.open_doors,
    'intensity', v_row.intensity,
    'last_day', v_row.last_day,
    'updated_at', v_row.updated_at
  );
end;
$$;

revoke all on function public.get_pushup_leaderboard() from public;
grant execute on function public.get_pushup_leaderboard() to anon, authenticated;

revoke all on function public.upsert_pushup_score(text, text, integer, integer, integer, numeric, integer) from public;
grant execute on function public.upsert_pushup_score(text, text, integer, integer, integer, numeric, integer) to anon, authenticated;
