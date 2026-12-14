-- Online battles between two players. The host creates a match with a join code and its own fleet and rules;
-- a friend joins with the code and their fleet. Both browsers run the same game from the same dice seed, and the
-- only thing passed between them is each player's orders, in order, as rows of match_moves. The host is side 0,
-- the guest side 1. Only the two players can see a match or its moves.

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  host uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  guest uuid references public.profiles (id) on delete cascade,
  host_name text not null check (char_length(host_name) between 1 and 120),
  guest_name text check (guest_name is null or char_length(guest_name) between 1 and 120),
  setup jsonb not null check (jsonb_typeof(setup) = 'object' and pg_column_size(setup) <= 1000000),
  guest_fleet jsonb check (guest_fleet is null or (jsonb_typeof(guest_fleet) = 'object' and pg_column_size(guest_fleet) <= 1000000)),
  status text not null default 'open' check (status in ('open', 'playing', 'done', 'abandoned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (guest is null or guest <> host)
);

create index matches_host_idx on public.matches (host);
create index matches_guest_idx on public.matches (guest);

create trigger matches_updated_at before update on public.matches
  for each row execute function public.set_updated_at();

-- at most 20 unfinished matches a host
create or replace function public.matches_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.matches where host = new.host and status in ('open', 'playing')) >= 20 then
    raise exception 'You have 20 online games still open. Finish or leave one to start another.';
  end if;
  return new;
end;
$$;

create trigger matches_limit before insert on public.matches
  for each row execute function public.matches_limit();

create table public.match_moves (
  match_id uuid not null references public.matches (id) on delete cascade,
  seq integer not null check (seq between 0 and 100000),
  side smallint not null check (side in (0, 1)),
  need text not null check (char_length(need) between 1 and 40),
  turn integer not null default 0 check (turn between 0 and 1000),
  dec jsonb not null check (pg_column_size(dec) <= 100000),
  chk text check (chk is null or char_length(chk) <= 64),
  created_at timestamptz not null default now(),
  primary key (match_id, seq)
);

-- the seat a player holds in a match: 0 for the host, 1 for the guest, null for anyone else
create or replace function public.match_seat(m uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select case when x.host = (select auth.uid()) then 0::smallint when x.guest = (select auth.uid()) then 1::smallint end
  from public.matches x where x.id = m;
$$;

alter table public.matches enable row level security;
alter table public.match_moves enable row level security;

create policy "Players see their matches" on public.matches
  for select to authenticated
  using (host = (select auth.uid()) or guest = (select auth.uid()));

create policy "Hosts create matches" on public.matches
  for insert to authenticated
  with check (host = (select auth.uid()) and guest is null and status = 'open');

create policy "Players update their matches" on public.matches
  for update to authenticated
  using (host = (select auth.uid()) or guest = (select auth.uid()))
  with check (host = (select auth.uid()) or guest = (select auth.uid()));

create policy "Hosts delete their matches" on public.matches
  for delete to authenticated
  using (host = (select auth.uid()));

create policy "Players see their moves" on public.match_moves
  for select to authenticated
  using (public.match_seat(match_id) is not null);

-- a player adds orders only for their own side, and only while the match is being played
create policy "Players add their own moves" on public.match_moves
  for insert to authenticated
  with check (side = public.match_seat(match_id)
    and exists (select 1 from public.matches x where x.id = match_id and x.status = 'playing'));

-- before joining, a friend with the code may look at the open match: who made it, their fleet and the rules
create or replace function public.match_peek(p_code text)
returns table (id uuid, host_name text, setup jsonb, status text, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select x.id, x.host_name, x.setup, x.status, (x.host = (select auth.uid()) or x.guest = (select auth.uid()))
  from public.matches x
  where x.code = upper(p_code) and (x.status = 'open' or x.host = (select auth.uid()) or x.guest = (select auth.uid()));
$$;

-- joining: takes the guest seat of an open match, with the guest's fleet
create or replace function public.match_join(p_code text, p_name text, p_fleet jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare r public.matches;
begin
  if (select auth.uid()) is null then raise exception 'Sign in to join a game.'; end if;
  select * into r from public.matches where code = upper(p_code) for update;
  if not found then raise exception 'No game has that code.'; end if;
  if r.guest = (select auth.uid()) then return r.id; end if;
  if r.host = (select auth.uid()) then raise exception 'This is your own game. Send the code to a friend.'; end if;
  if r.status <> 'open' or r.guest is not null then raise exception 'Someone has already joined that game.'; end if;
  if p_fleet is null or jsonb_typeof(p_fleet) <> 'object' or pg_column_size(p_fleet) > 1000000 then raise exception 'That fleet could not be read.'; end if;
  update public.matches set guest = (select auth.uid()), guest_name = left(coalesce(nullif(trim(p_name), ''), 'Friend'), 120),
    guest_fleet = p_fleet, status = 'playing' where id = r.id;
  return r.id;
end;
$$;

revoke all on public.matches, public.match_moves from anon, authenticated;
grant select, delete on public.matches to authenticated;
grant insert (code, host_name, setup) on public.matches to authenticated;
grant update (status) on public.matches to authenticated;
grant select, insert on public.match_moves to authenticated;
grant all on public.matches, public.match_moves to service_role;
revoke all on function public.match_seat(uuid), public.match_peek(text), public.match_join(text, text, jsonb) from public, anon;
grant execute on function public.match_seat(uuid), public.match_peek(text), public.match_join(text, text, jsonb) to authenticated;

-- live updates: each browser hears the other's orders as they arrive
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.matches, public.match_moves;
  end if;
end;
$$;
