# Battlefleet Commander: The Reclamation Age: Shipyard (Fleet Manual v1.6)

Ship design, display printing and fleet building for the Fleet Manual (playtest version 1.2).

Live at https://shipyard.battlefleetcommander.com (GitHub Pages, published from the root of `main`).

## Hosting
`index.html` is the whole app; GitHub Pages serves it from this repository. `CNAME` sets the custom address and `.nojekyll` tells Pages to serve the files as they are.
Players' designs are saved in their own browser for this address, so keep the address stable.

## Change it
- `src/engine.js`: every rules value and formula (weapons, mounts, shields, hull factors, systems, craft).
- `official/`: the official Faction Packs (one JSON file each), built into the site and listed first on the Browse tab. See `official/README.md` to add one.
- `src/ssd.js`: the ship display renderer (Figure 2-1 style).
- `src/app.js`, `src/app.css`, `src/index.html`: the app itself.

After editing, run `python3 build.py` to rebuild `index.html`, then `node tests/check_samples.js` to confirm the sample ships still match the book.

## Cloud library (optional)
Players can sign in with an email link or Google to back up their library, use it on other devices, publish Faction Packs and browse other players' packs. Everything is private until a pack is published. The Shipyard works fully without signing in.
- `src/cloud.js`: sign-in, backup and restore, publishing, the Browse tab.
- `src/links.js`: linked packs. Imported packs stay linked to their source and update automatically; official packs always, player packs until the player detaches them. The project URL and publishable key at the top are public by design; the database's row level security protects the data.
- `vendor/supabase.js`: the Supabase browser library, version 2.119.2 (MIT licence in `vendor/supabase-js-LICENSE.txt`).
- `supabase/migrations/`: the database tables and access rules, applied by Supabase when they land on `main`.
- `supabase/tests/access_rules_check.mjs`: checks the access rules on an embedded Postgres.
- Online battles (Battle page, Play a friend online): `matches` holds a game's join code, the host's fleet and rules and the guest's fleet; `match_moves` holds each player's orders in order. Both browsers run the same game from the same dice seed and exchange only orders (Supabase Realtime, with polling as a fallback). The host is side 0, the guest side 1, whose view is turned round.
