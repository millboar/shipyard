# Battlefleet Commander Shipyard v1.0

Ship design, display printing and fleet building for the Fleet Manual (playtest version 1.0).

Live at https://shipyard.battlefleetcommander.com (GitHub Pages, published from the root of `main`).

## Hosting
`index.html` is the whole app; GitHub Pages serves it from this repository. `CNAME` sets the custom address and `.nojekyll` tells Pages to serve the files as they are.
Players' designs are saved in their own browser for this address, so keep the address stable.

## Change it
- `src/engine.js`: every rules value and formula (weapons, mounts, shields, size factors, systems, craft).
- `src/samples.js`: the preloaded sample designs and fleets.
- `src/ssd.js`: the ship display renderer (Figure 2-1 style).
- `src/app.js`, `src/app.css`, `src/index.html`: the app itself.

After editing, run `python3 build.py` to rebuild `index.html`, then `node tests/check_samples.js` to confirm the sample ships still match the book.
