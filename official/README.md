# Official Faction Packs

Each `.json` file here is one official Faction Pack. They are built into the Shipyard and listed first on the Browse tab, where players import the ones they want into their own library.

To add an official pack:
1. Build its ships in the Shipyard, give them the pack's faction name, and use **Export pack** in the Library.
2. Save the file here, named after the pack (for example `crimson-hegemony.json`).
3. Optionally add `"official": true`, an `"order"` number (lower comes first), a `"description"` and a `"fleets"` list of sample fleets.
4. Run `python3 build.py` and `node tests/check_samples.js`, then push.
