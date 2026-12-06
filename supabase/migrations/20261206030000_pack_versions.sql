-- Linked Faction Packs: players who import a public pack stay linked to it and receive updates.
-- Each update to a published pack carries a version number and a short note of what changed.

alter table public.packs
  add column version integer not null default 1 check (version between 1 and 1000000),
  add column changelog text not null default '' check (char_length(changelog) <= 2000);

-- Same view as before, with the version and changelog added at the end.
create or replace view public.public_packs with (security_invoker = true) as
  select p.id, p.name, p.description, p.rules_version, p.published_at, p.updated_at,
         pr.display_name as author,
         (select count(*) from public.designs d where d.pack_id = p.id) as design_count,
         p.version, p.changelog
  from public.packs p
  join public.profiles pr on pr.id = p.owner
  where p.visibility = 'public';
