# Official Faction Packs

Each `.json` file here is one official Faction Pack. They are built into the Shipyard and listed first on the Browse tab, where players import the ones they want into their own library.

To add an official pack:
1. Build its ships in the Shipyard, give them the pack's faction name, and use **Export pack** in the Library.
2. Save the file here, named after the pack (for example `crimson-hegemony.json`).
3. Add `"official": true`, an `"id"` matching the file name, `"pack_version": 1`, an `"order"` number (no longer used: Browse lists official packs alphabetically), a `"description"` (how the faction fights; the ship count and sample fleet show on the card already), and optionally a `"fleets"` list of sample fleets. A sample fleet must total 1470 to 1500 points with `"limit": 1500`, and no unit may cost more than 600 (rules 1.7; before that, exactly 150 of 150); `node tests/check_samples.js` checks this.
4. Run `python3 build.py` and `node tests/check_samples.js`, then push.

## Updating an official pack
Players' libraries stay linked to official packs, so every change reaches them the next time they open the Shipyard.
- Keep each ship's `"id"` the same, so fleets that use it follow the update.
- Raise `"pack_version"` by 1 and write a short `"changelog"` (for example "Rules v1.1: Bastion armour 6; new Vigilant escort carrier"). Players see it in the update notice.
- A ship removed from the file disappears from players' libraries, unless one of their fleets uses it; then it stays, marked as withdrawn.
