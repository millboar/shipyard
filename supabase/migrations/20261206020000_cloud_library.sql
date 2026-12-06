-- Battlefleet Commander Shipyard: cloud library and Faction Packs.
-- Players sign in; their packs, designs and fleets are private by default.
-- A pack switched to public is readable by everyone, signed in or not.

-- ---------------------------------------------------------------- helpers
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------- profiles
-- One row per player, created automatically when they first sign in.
-- Display names are public so that public packs can show their author.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Commander'
    check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- New sign-ins get a profile. The display name starts as the name their
-- sign-in provider gives (Discord or Google), never their email address.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'user_name'), ''),
      'Commander'), 40)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- packs
-- A Faction Pack: a named group of designs. Private until its owner publishes it.
create table public.packs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  rules_version text not null default '1.0' check (char_length(rules_version) <= 20),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, name)
);

create index packs_owner_idx on public.packs (owner);
create index packs_public_idx on public.packs (updated_at desc) where visibility = 'public';

create trigger packs_updated_at before update on public.packs
  for each row execute function public.set_updated_at();

-- Stamp the first time a pack goes public.
create or replace function public.stamp_published()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.visibility = 'public' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

create trigger packs_published before insert or update of visibility on public.packs
  for each row execute function public.stamp_published();

-- ---------------------------------------------------------------- designs
-- One ship design. "data" holds the same JSON the Shipyard exports, so a
-- design moves between a file, a player's library and the cloud unchanged.
-- name, ship_class, mass and points are copies for listing and searching;
-- the Shipyard always recalculates from "data" when a design is imported.
create table public.designs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  pack_id uuid references public.packs (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  ship_class text not null default '' check (char_length(ship_class) <= 40),
  mass integer not null default 0 check (mass between 0 and 10000),
  points integer not null default 0 check (points between 0 and 100000),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index designs_owner_idx on public.designs (owner);
create index designs_pack_idx on public.designs (pack_id);

create trigger designs_updated_at before update on public.designs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- fleets
-- Fleets are always private to their owner.
create table public.fleets (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index fleets_owner_idx on public.fleets (owner);

create trigger fleets_updated_at before update on public.fleets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- reports
-- Players can report a public pack once each. Only the project owner reads
-- reports, from the Supabase dashboard.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references public.packs (id) on delete cascade,
  reporter uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 1000),
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  unique (pack_id, reporter)
);

create index reports_open_idx on public.reports (created_at desc) where not resolved;

-- ---------------------------------------------------------------- row level security
alter table public.profiles enable row level security;
alter table public.packs enable row level security;
alter table public.designs enable row level security;
alter table public.fleets enable row level security;
alter table public.reports enable row level security;

-- profiles: anyone can read display names; players edit only their own.
create policy "Profiles are readable by everyone" on public.profiles
  for select to anon, authenticated using (true);
create policy "Players update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- packs: owners do everything with their own; everyone reads public ones.
create policy "Read own or public packs" on public.packs
  for select to anon, authenticated
  using (visibility = 'public' or owner = (select auth.uid()));
create policy "Create own packs" on public.packs
  for insert to authenticated with check (owner = (select auth.uid()));
create policy "Update own packs" on public.packs
  for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "Delete own packs" on public.packs
  for delete to authenticated using (owner = (select auth.uid()));

-- designs: owners do everything with their own; everyone reads designs in public packs.
-- A design can only be filed in a pack its owner also owns.
create policy "Read own designs or designs in public packs" on public.designs
  for select to anon, authenticated
  using (
    owner = (select auth.uid())
    or exists (select 1 from public.packs p where p.id = pack_id and p.visibility = 'public')
  );
create policy "Create own designs" on public.designs
  for insert to authenticated
  with check (
    owner = (select auth.uid())
    and (pack_id is null or exists (select 1 from public.packs p where p.id = pack_id and p.owner = (select auth.uid())))
  );
create policy "Update own designs" on public.designs
  for update to authenticated
  using (owner = (select auth.uid()))
  with check (
    owner = (select auth.uid())
    and (pack_id is null or exists (select 1 from public.packs p where p.id = pack_id and p.owner = (select auth.uid())))
  );
create policy "Delete own designs" on public.designs
  for delete to authenticated using (owner = (select auth.uid()));

-- fleets: owner only.
create policy "Owners manage their fleets" on public.fleets
  for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- reports: signed-in players file reports on public packs and see their own.
create policy "Report a public pack" on public.reports
  for insert to authenticated
  with check (
    reporter = (select auth.uid())
    and exists (select 1 from public.packs p where p.id = pack_id and p.visibility = 'public')
  );
create policy "See own reports" on public.reports
  for select to authenticated using (reporter = (select auth.uid()));

-- ---------------------------------------------------------------- browse view
-- Public packs with their author and design count, for the Browse tab.
-- security_invoker makes the view obey the tables' row level security.
create view public.public_packs with (security_invoker = true) as
  select p.id, p.name, p.description, p.rules_version, p.published_at, p.updated_at,
         pr.display_name as author,
         (select count(*) from public.designs d where d.pack_id = p.id) as design_count
  from public.packs p
  join public.profiles pr on pr.id = p.owner
  where p.visibility = 'public';

-- ---------------------------------------------------------------- access for the web page
-- The page uses the publishable key (role anon) and, once signed in, role authenticated.
-- Row level security above decides which rows each can see or change.
revoke all on public.profiles, public.packs, public.designs, public.fleets, public.reports, public.public_packs from anon, authenticated;
grant select on public.profiles, public.packs, public.designs, public.public_packs to anon, authenticated;
grant update (display_name) on public.profiles to authenticated;
grant insert, update, delete on public.packs, public.designs, public.fleets to authenticated;
grant select on public.fleets to authenticated;
grant insert (pack_id, reason) on public.reports to authenticated;
grant select on public.reports to authenticated;
grant all on public.profiles, public.packs, public.designs, public.fleets, public.reports, public.public_packs to service_role;

-- The sign-up trigger function runs with elevated rights; nobody calls it directly.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
