-- Saved battles: a player's games against the computer on the Battle page, kept in their account so a game follows
-- them between devices. A save holds both fleets, the dice seed and the player's orders, so the page rebuilds the
-- game exactly. Private to their owner, like fleets. At most 50 a player.

create table public.battles (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 1000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index battles_owner_idx on public.battles (owner);

create trigger battles_updated_at before update on public.battles
  for each row execute function public.set_updated_at();

create or replace function public.battles_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.battles where owner = new.owner) >= 50 then
    raise exception 'You can keep up to 50 saved battles. Delete one to save another.';
  end if;
  return new;
end;
$$;

create trigger battles_limit before insert on public.battles
  for each row execute function public.battles_limit();

alter table public.battles enable row level security;

create policy "Owners manage their battles" on public.battles
  for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

revoke all on public.battles from anon, authenticated;
grant select, insert, update, delete on public.battles to authenticated;
grant all on public.battles to service_role;
