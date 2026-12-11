# Battle simulator

A Monte Carlo model of Battlefleet Commander (rules 1.4) for checking points costs. It plays any Shipyard
designs against each other thousands of times and turns the results into points.

Points are on the rules 1.7 scale (ten times the old one: a standard game is 1500). Results written before
11 December 2026 below are in old points; multiply them by 10 to compare.

It runs on Node with no packages, and reads the rules engine in `src/engine.js`, so new weapons, systems
and designs are priced by the same code the Shipyard uses.

## Running it

```
node tools/sim/price.js fleets 300       # the official sample fleets against each other
node tools/sim/price.js weapons 150      # value per AF each weapon type earns, beams = 1.0
node tools/sim/price.js systems 150      # points each system earns against what it costs
node tools/sim/price.js craft 150        # points each flight role earns against fighters
node tools/sim/price.js attributes 120   # VP per point spent on firepower, structure, armour, shields, engine, PD
node tools/sim/price.js weapons 150 ion,kinetic   # only some weapon types
```

The number is games per opponent. 150 gives results steady to about 0.05 value per AF; a full weapons run
takes about 10 minutes on two cores.

From your own code:

```js
const sim = require('./tools/sim/sim.js');
sim.setSeed(1);
const r = sim.play(fleetA, fleetB);   // fleets are [{ design, n }], designs as in a Faction Pack
// r.vp = [VP of A, VP of B], r.result = 0 (A wins), 1 (B wins) or -1 (draw)
```

## Electronic warfare

`EW=rules` plays every game with the optional electronic warfare module: blips, one dummy per 50 points,
scans at the start of the Fire phase (escort squadrons once per ship), running dark, stealth, stealth field
projectors, enhanced and long-range sensors, and recon flights. Firing or launching reveals a blip; stealth
makes scans 2 harder, 4 while running dark; a revealed stealth ship that ran dark and ends the turn more than
24 inches from every enemy becomes a blip again. `EW=before` is the module as first written (stealth only
while dark, revealed for good, firing did not reveal) and `EW=reveal` adds firing reveals to that.
A blip runs dark when nothing is in reach of its weapons; a revealed stealth ship runs dark to fade when it is
more than 24 inches away and the trade at that range is poor, or it is crippled.

```
node tools/sim/price.js stealth 80              # stealth on every ship, and on the most expensive ship
EW=rules node tools/sim/price.js fleets 100     # any other test with electronic warfare in play
```

## Fighter bays and spare flights

`node tools/sim/bays.js values 60` prices a bay for every flight role and weight, gunship size and the drone
swarm rack: each sample fleet gets one more carrier from its own pack, catapults and rearming decks become
beams, every bay carries the flight under test, and the control has beams instead of bays. The suggested
value is the bay offence at which the Shipyard charges what the flights earned (`ONLY="bomber medium,..."`
runs a few). `node tools/sim/bays.js spares 60` reports how carrier wings wear down by turn and what spare
flights (sim-only `hull.spareFlights`: a spare refills a bay whose flight was destroyed) are worth.
Point defence against craft follows the rule adopted 11 December 2026: only the attacked ship's point defence
fires at craft attacking it (`PD_CRAFT=all` restores the old rule, where any ship's point defence within 6 inches
could fire). Point defence and flak fire at groups of craft (one type attacking one ship), and flak rolls against
each group attacking a friendly ship within 6 inches. Strike craft pick one target for the side and close to
attack together (`CRAFT_AI=old` sends them in one by one). `PD_VS_CRAFT=0.5` halves point defence against
craft, as a what-if.

`node tools/sim/bays.js decks 60` prices rearming decks per strike bay: every carrier in the test fleets is filled
with one flight type and played with decks (their 5% of hull mass taken from its beams) and without (that mass
left as beams). The answer is the offence per strike bay at which the Shipyard charges what the decks earned;
a fighter-bomber wing, which decks can't help, shows what the beams alone are worth. First run (11 December
2026): decks earned nothing measurable (bombers about -2, torpedo bombers about -1 offence per strike bay, all
within the fighter-bomber control's noise). Bombers strike mostly in turns 3 and 4; a fleet's bombers made about
11.3 attacks a game without decks and 11.8 with them, because few flights get back, land and relaunch before the
eight turns run out. Rules 1.6 prices decks at 1 offence per strike bay, above the simulator's reading, as
players will time second sorties better than its AI.

## How it prices things

- **The gauntlet.** Every test fleet plays every official sample fleet (all six factions from rules 1.7, 1470 to 1500 points each; `GAUNTLET=4` for the original four), with the same dice
  for every version of the fleet (common random numbers), so differences come from the change, not luck.
- **The exchange rate.** Each baseline fleet is also played with all its guns scaled from 70% to 130% AF.
  That curve says how many VP a point of firepower buys for that fleet, so any change in VP can be turned
  back into points. (Taking whole units out was tried first and gave too low a rate: a unit that would
  have died anyway also stops giving the enemy VP.)
- **Weapons.** Each sample fleet has every direct-fire group turned into beams at the same mass, then into
  the weapon under test. The VP gained over the beam fleet, at the exchange rate, gives the points it
  should cost; the value per AF that makes the Shipyard charge exactly that is the suggested value.
- **Systems.** The system is added to every ship that may carry it, paying for its mass with AF from the
  biggest gun. Points earned are compared with points paid.
- **Craft.** Every flight on the sample carriers is swapped to one role and compared with fighters.
- **Attributes.** Every ship gets a little less and a little more of one thing (firepower, structure, armour,
  shields, engine, point defence). VP change divided by points change should be the same for every row if
  the points formula is right.

## What it models

72 by 48 inch table, Pitched battle, 8 turns, entering from opposite long edges. Plotted movement with
engine points, speed changes, 45-degree turns, handling limits and movement states; agile thrusters; table
edges. Arcs, spinal cones, range bands, armoured prows, aft hits, escort, fast, slow, stationary, titan and
platform defence. Ordered ship fire with damage at once (1.4), fire control, same-type combined fire,
strain, ion stun, every direct-fire weapon rule except graviton pushes, charged spinals and reloads, siege
blast, point defence at ships. Salvos, smart and nuclear missiles, swarm rockets, interception by point
defence, flak, escorting craft and decoys. Small craft: launch limits, catapults, moving, dogfights,
point defence against craft, pooled strikes, spent strike craft landing and rearming, drone swarms,
decoys, repair shuttles, recon and EW flights. Weapons boxes taking two hits, criticals, fires, damage
control, repair tenders, area shield projectors, hardened shields, ablative plating, decoy launchers,
reactor overcharge, escape pods, titan sections. VP with crippled and withdrawn units and hold the field.

## What it leaves out

- **The players.** Each ship picks its move by looking one turn ahead (what it can hit, what can hit it,
  how far it is from the range it wants). Real players coordinate, screen and bait. Treat results as
  "worth it in a straightforward fight", and expect weapons that reward clever play to be undervalued.
- Graviton pushes and turns, mines and mine layers, boarding and marines, assault boats, minelayer and
  minesweeper flights, the fire-direction centre, command bridges, admirals, doctrines, crew quality,
  combat thrusters, terrain and every optional module (EW, FTL, tractor beams, morale).
- Other scenarios. Everything is a pitched battle.

Results are evidence for playtesting, not answers on their own. A suggested value far from the current
one is a reason to look, especially when all four sample fleets agree.
