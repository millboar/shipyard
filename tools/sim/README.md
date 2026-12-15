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

## Several lists per faction

```
node tools/sim/lists.js build                 # writes lists.json: the sample fleet plus line, cruiser, escort and carrier lists
node tools/sim/lists.js run 20 0 2 > a.txt    # half the pairings, 20 games a seat (run part 1 alongside on the other core)
node tools/sim/lists.js report a.txt b.txt    # faction and list averages, and how much of the spread is faction, list or matchup
```

`price.js` uses every list as opponents by default from 12 December 2026 (35 with the Peacekeepers, added the same day; test fleets are the seven sample
fleets, `GAUNTLET=6` for the six before the Peacekeepers); `GAUNTLET=samples` plays only the sample fleets as before. To choose a sample fleet:

```
node tools/sim/lists.js candidates kestrel-free-systems 60 > k.txt   # candidate fleets (book ships only for Meridian and Kestrel)
node tools/sim/lists.js score kestrel-free-systems k.txt 6 0 2       # average, worst matchup and losses over 500 against other factions' lists
```

`DDCAP=4` with `candidates` keeps destroyer squadrons (14 mass and up) to 4 ships, as the 13 December 2026 samples were chosen.

`lists.js build aurelian-synod` rebuilds only the named factions and keeps the rest of `lists.json`. Tech levels are left out of the lists like other optional rules, except for a faction whose every hull shares one tech level (the Aurelian Synod, all Advanced, added 14 December 2026).

With one list per faction, a fleet's average depends mostly on which lopsided matchups it lands in, so tuning
one sample fleet moves another faction's average. Faction balance is better judged across several lists.
The builder draws each list from a template (capitals, cruisers, carriers, escort squadrons) with a fixed seed,
then sizes the last escort squadron so the list totals 1470 to 1500 with no unit over 600. It leaves out what
the simulator doesn't play: optional rules other than Boarding, mine layers, titans, and escorts
with long-range sensors as filler. The 375 cross-faction pairings of the first six factions (525 with the Peacekeepers) at 20 games a seat take about 7 minutes on
two cores.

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

72 by 48 inch table, Pitched battle, 8 turns, entering from opposite long edges. Alternating movement (one unit
at a time, the initiative winner choosing who goes first; `MOVE=plot` restores secret plotting) with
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
Combat thrusters, command bridges and the fire-direction centre. The optional boarding rules (below).

## Craft AI fixes (13 December 2026)

Two changes after a per-role count of what each flight does (`game.stats.roles`: launches, turns out, strike AF,
dogfight hits, AF intercepted and losses per role and side):

- **Drone swarms** wait aboard until an enemy ship is within two moves (36 inches for a swarm). Launched at once,
  they spent most of their three turns flying and struck for about 2.6 AF a launch; held, about 6.8.
- **Interceptors** with nothing to intercept (no enemy craft out, none ready aboard an enemy carrier, no enemy
  missile ships) join the strike instead of circling the flagship.

`CRAFT_AI=old` restores both; `AI_OFF=swarmhold` or `AI_OFF=icptstrike` turns one off. Carriers with defensive
wings gained most (Vantage Subsidiary about 0 to 0.74 VP a point in the design test, Thalassan Orumaren 0.78 to 1.32).

## Boarding and crew

On by default (rules of 13 December 2026); `BOARD=0` turns boarding actions off.

- **Crew and marines live on the structure track.** Each row (each ship of a squadron) keeps its crew teams
  (icons in the last box and every fourth box back) and marine teams (two boxes before the last, then every
  fourth box back). A marked box takes its team with it. Damage control uses the crew left, and a repair tender
  that restores a crew box brings that team back.
- **Ships board** in the fire step: a ship ending within 2 inches of an enemy sends all its marines across
  instead of firing one weapon group, when the chance of a capture is worth more than the attack it gives up.
- **Boarding torpedoes:** one a turn at a ship within 12 inches, instead of a weapon group; the target and
  friends within 6 inches fire point defence at it as a salvo, and any box rolled stops it.
- **Assault boats** with a team fly to one boarding target a side and put their team aboard in the ordnance step
  (point defence and flak may fire at them first; `BOARD_PD=0` stops that). **Marine gunships** board instead of
  striking when that is worth more.
- **Fights** come first in the End phase: every team aboard rolls, 5 or 6 removes an enemy team, and the
  defender loses marines before crew. No defenders left means a capture: the ship counts as destroyed and gives
  up all its points (escape pods don't help); in a squadron the lead ship is taken; on a titan, one section.
- **The AI** values boarding with the exact chance of winning the fight in the turns left (`captureProb`). Ships
  give a boarding chance at their end position a small weight (`BOARD_W`, default 0.2), and fear enemy marines
  the same way. Letting the whole fleet pick its fighting range for boarding (`BOARD_RANGE=1`) made Veyr
  fleets weaker, so it is off. `BOARD_OFF=ships,torp,gunship,move` switches single parts off for tests.
- Not played: the Boarding doctrine and the Duelling code's boarding bonus (no doctrines in the simulator).

Damage control follows the rules since 13 December 2026: each crew team works on one critical hit a turn (fires
first, up to 5 teams on one), and a thermal cannon's Fire on a ship already burning costs a structure box instead.
Before, every team worked on every critical hit, so fires went out too fast. `OLD_DC=1` restores the old way.

## Quarter-speed turning trial (14 December 2026)

`TURNS` picks where turns may happen. Adopted 14 December 2026: `q-agile` is the default and the rule in the Fleet Manual. `legs` (the rules before): the move is split into equal legs, one more
than the turns. The quarter rules: a moving ship turns only after moving at least a quarter of its speed this turn,
rounded up to a whole inch, since the start of its move or its last turn. `q-noend`: the move must also end with at
least a quarter after the last turn. `q-end`: a turn may come at the very end. `q-agile`: only ships with agile
thrusters may turn at the very end. The computer tries each turn early, late, at the very end where allowed and in
equal legs where that is legal.

35 lists, 4 games a seat, same dice (VP a game):

| Faction | legs | q-noend | q-end | q-agile |
| --- | --- | --- | --- | --- |
| Meridian | -125 | -125 | -153 | -140 |
| Kestrel | -184 | -152 | -188 | -138 |
| Veyr | +243 | +277 | +238 | +263 |
| Thalassan | +124 | +132 | +156 | +160 |
| Solarian | +42 | +7 | +23 | 0 |
| Vantage | -3 | -46 | -13 | -45 |
| Peacekeepers | -97 | -93 | -64 | -99 |

Escort lists +70, +37, +42, +45; line lists -209, -178, -177, -174. VP per extra unit 46, 46, 56, 42. Agile
thrusters (all removed from the Kestrel and Thalassan lists, `bal1/ft.js` noAgile, 2 games a seat): 0.45 and 0.89 VP
per point with legs, 2.2 and 1.45 with q-agile.

## Initiative ties (13 December 2026)

Each side rolls a d6 and the higher roll wins. A tie goes to the player with fewer units left (not destroyed, captured or
withdrawn); with equal numbers, reroll. `INIT=coin` restores the old even toss. Same 35 lists, 6 games a seat: each unit
more than the opponent is worth 50 VP a game (±9.5) with the even toss and 45.5 (±9.4) with the tie rule. Ties come up
one roll in six, so the side with fewer units wins initiative about 58% of the time instead of 50%; faction margins
moved by 17 VP at most. It is a light touch on the activation lever, not a fix.

## How the ships are flown

Players take turns moving one unit at a time (13 December 2026). The initiative winner makes the other player go first,
and each side moves its cheapest unit next (`MOVE_ORDER=far`: the one furthest from the enemy). A unit picks its move
when it activates, from the plans its engine allows, seeing every unit that has already moved where it is and guessing
that the rest carry on straight at their speed. A plan scores what the ship can hit
from there this turn, less what can hit it (weighted by `caution`), and then looks a turn further on:

- **Fighting range.** Each side works out its exchange at every range from 0 to 60 inches: the value its
  guns take off the enemy fleet, less the value the enemy's guns take off it, every gun assumed to bear.
  The best range is the fleet's fighting range: a long-range gunline wants to stand off, brawlers want to
  close. A ship with no guns of its own (a carrier) stands off out of the enemy's reach.
- **Speed.** From the end of each plan the ship works out how close to that range it can be next turn, with
  the speed it will have and the way it will be facing, while the nearest enemy moves to its own preferred
  range as fast as it can. Only the guns that will bear count: the ship takes the best facing its turns
  allow (nose on for spinals and fore guns, side on for broadsides). The faster side gets the fight it
  wants, so engine points now earn their keep.
- **Combat thrusters** are spent once a game, when the extra two engine points improve the plan by at least
  a box and a half of the ship's value.
- **Formation.** Area shield projector ships stay with their friends; repair tenders head for the most
  damaged friend.
- **Command bridge.** Once a turn, straight after a unit within 12 inches of a working bridge moves, the side moves a
  second such unit (its cheapest). Under `MOVE=plot` it holds back its most valuable unit to plot last instead.
- **Reactor overcharge** is used only when the extra half of its group's attack is worth more than the one
  in six chance of a power surge.
- **Fire-direction centre.** Ships within 6 inches of a working centre fire together as a squadron,
  combining same-type attacks on a target; the other player then fires that many ships in a row.
- **Decoy launchers** also shoot at incoming bombers and torpedo bombers, without using the ship's point
  defence for the turn.

`AI=old` brings back the earlier AI (one-turn lookahead, a fixed preferred range of three quarters of the
longest gun, overcharge every turn, no bridges, centres or thrusters) for comparison. `AI_OFF=move,bear,
thr,ocharge,bridge,fdc,decoy` switches single parts of the new AI off. `LA` and `HOLD` set the weight of the
look-ahead and of keeping to the fighting range (0.8 and 0.5). Against the old AI, with every sample fleet
on both sides, the new one wins by about 200 VP a game at 1500 points, and every fleet does better with it.

## Experiments for the speed review

These change the game in the simulator only; they are not rules.

- `SCEN=deep`: fleets enter from the short edges, 68 inches apart.
- `SCEN=obj`: three objectives across the centre line; from turn 3 each one held at the end of a turn (more
  uncrippled points within 6 inches) scores 2% of the game size, and the AI steers for them.
- Speed bonuses follow the rules: fast (8 to 11 inches) +1 defence, very fast (12 or more) +2. `MIDFAST=0 FASTDEF=1` gives the old single fast state (12 or more, +1); `MIDFAST=0` alone gives +2 at 12 inches only; `VFAST=n` tries fast +1 and very fast +2 from n inches.
- `AFT=2`: attacks from the aft arc ignore 2 armour instead of 1.
- `node price.js mounts 40`: whether the mount multipliers are earned. Each group with the mount under test
  becomes a fore-only group of the same AF; VP change over points change should match firepower's VP per point.

## What it leaves out

- **The players.** Ships plan one at a time, a turn ahead, against a fighting range for the whole fleet.
  Real players coordinate, screen and bait. Treat results as "worth it in a straightforward fight", and
  expect weapons that reward clever play to be undervalued.
- Graviton pushes and turns, mines and mine layers, minelayer and minesweeper flights, admirals, doctrines, crew quality, terrain and every optional module (EW, FTL,
  tractor beams, morale).
- Other scenarios. Everything is a pitched battle.

Results are evidence for playtesting, not answers on their own. A suggested value far from the current
one is a reason to look, especially when all four sample fleets agree.

## Step by step (battle viewer)

`playSteps(fleetA, fleetB, opts)` is the same game as `play()` as a generator: it yields `{ phase, game, unit }`
after deployment, movement, ordnance, each unit's fire and the End phase, then returns the result. With
`opts.log = true` the game also keeps `game.log`, an event list (attacks with their dice, critical hits, launches,
salvos, boardings, captures, losses). `play()` drains `playSteps()`, so batch results are unchanged with the
same seed. The Shipyard's Battle page inlines this file (build.py wraps it as `BFCSIM`) and plays it in the browser.

## AI fixes, 13 December 2026 (Riley watched games in the Battle page)

- **Table edges.** The check that kept moves on the table read `pt.x` of path points stored as `[x, y]` pairs, so it
  never caught a move that crossed an edge: about 1.2 units a game flew off, some on turn 1 or 2. Fixed, and a ship
  now also avoids a pose from which it cannot make a legal move next turn, and pays for heading at speed towards a
  nearby edge. `OLD_EDGE=1` restores the old behaviour.
- **Entry.** Units enter on turn 1 from their table edge (y = 0 or 48), as the rules say, in a concentrated line
  5 inches apart with the most valuable units in the centre; carriers cannot launch on the turn they arrive, and an
  entering unit must move at least 1 inch. `OLD_DEPLOY=1` restores the even spread 2 inches in.
- **Fleet pacing.** Until a fleet's main body is in its fighting range, a ship pays for ending more than 4 inches
  ahead of the main body's front, and a little for straying far from the fleet's centre. `AI_OFF=cohesion` or `COH=0`
  turns it off; `COH=2` doubles it.
- Effect over the seven sample fleets (2 games a pairing): units leaving the table 1.20 a game to 0.00; ship attacks
  on targets with no friend within 12 inches 37% to 21%.
- These change every balance figure measured before them: rerun the list tournament before using older numbers.

## Players (Battle page)

`playSteps(a, b, { human: [true, false] })` pauses for side 0's decisions: it yields `{ need: 'first' }` when the
player wins the initiative, `{ need: 'move', ready, bonus }` for each of the player's activations and
`{ need: 'fire', ready }`, and takes the answer from `next()`:
- first: `{ first: 'me' | 'them' }`
- move: `{ unit, plot: { dv, turns: [+1 left | -1 right, ...], thr }, launch: true, strike: enemyId }`; on turn 1 also
  `x` (entry point, inches from the left corner) and `v` (starting speed, 1 to top speed), in place of `dv`. With
  `bonus` (a command bridge's second unit) `{ pass: true }` declines. `checkPlot(unit, plot)` checks a move and gives
  its path. After every activation the generator yields `{ phase: 'move', unit }` so a viewer can show it.
- Under `MOVE=plot` it yields `{ need: 'entry' }` and `{ need: 'plot' }` as before.
- fire: `{ unit, orders: [{ sec, grp, target }], over: { sec, grp } }` or `{ unit, auto: true }`
  (`fireView(unit, sec, grp, target, game)` gives arc, range, firepower, defence and column)
Not yet for players: splitting a group's fire, fire-direction centre groups, boarding actions.

## Alternating movement trial (13 December 2026)

Same 35 lists, 6 games a seat, plotted against alternating (`lists.js run 6`):

| Faction | Plotted | Alternating (cheap first) | Alternating (far first) |
| --- | --- | --- | --- |
| Veyr | +77 | +223 | +146 |
| Thalassan | +103 | +115 | +132 |
| Solarian | +104 | +115 | +98 |
| Vantage | +22 | +103 | +75 |
| Kestrel | +14 | -99 | -91 |
| Meridian | -112 | -161 | -139 |
| Peacekeepers | -209 | -297 | -227 |

- Each extra unit over the opponent is worth about 72 VP a game more than under plotting, both orders alike.
  Cruiser lists gained about 115, line lists (few big ships) lost about 100.
- Spinal mounts bear more often (57% to 63% of the times a target was in reach; single-arc guns 66% both
  ways), but Meridian, the most spinal-heavy faction, still lost ground, so arc prices stay as they are.
- Faction strength now explains 0.32 of the spread between pairings (0.17 under plotting): a faction rebalance
  is due.

## Smaller turns for the AI (13 December 2026)

Turns are up to 45 degrees. The AI first finds its best move in whole 45-degree turns, then tries the same move with the last turn cut to a quarter, half or three quarters, or with one small turn added to a straight move, each still costing a whole turn. Platforms may also turn 22.5 degrees.

- `FINE=0` keeps whole 45-degree turns only (exactly the old AI).
- `FINE_SIDE=0` (or 1) gives smaller turns to one side only, for head-to-head tests.

Over 294 games (7 sample fleets, every pairing, both sides) smaller turns against whole turns came out level: about +1 VP a game and 53% wins once the side bias is taken out. The AI judges a pose against where it predicts the enemy will be, so finer facing gains it little; it costs about 4% more time a game.

## Player fire orders: split fire, fire-direction centre groups, boarding (13 December 2026)

The `fire` decision takes more than one target per group and the player's own centre groups and boarding:

- `orders: [{ sec, grp, target, af }]`: several orders for one group split its fire. `af` is the share of the group's current AF fired at that target (`curAF(u, s, g)`); every target must lie in the same arc (`arcKey`: fore, port, stbd, aft, or spinal); each portion is a separate attack and uses one fire control. A launcher's salvo AF is split the same way.
- `fdc: [{ unit, orders, over }]`: fire as a fire-direction centre group. `fdcCentre(u, game)` is the unfired centre ship the unit is or is within 6 inches of (not shut down by a Targeting critical); `fdcMembers(centre, game)` the unfired friendly ships within 6 inches of it. Every member's combinable fire pools by target and weapon type, each ship's fire control counts separately, and the other player may then fire that many units less one in a row.
- `board: { marines: { target, n }, torp: { target } }`: each takes the place of one weapon group (the order for the groups beyond the rest is dropped). Marines go to an enemy ship within 2 inches; a boarding torpedo goes at one within 12 inches in any arc, uses one fire control, and the target and its friends within 6 inches may shoot it down with point defence (event `torpstop`). `boardOptions(u, game)` lists what a unit can do.

## Morale and admirals (13 December 2026)

Off unless asked for (the computer's default games are unchanged):

- `opts.morale`: crew quality from each fleet entry's `q` (green, regular, veteran; default regular). In the End phase every unit that has lost half its structure (`halfLost`) rolls a d6 against its quality (`QUAL_PASS`: 4, 3, 2). A failure withdraws it (`u.routing`): it moves itself at full speed for the nearest edge (`routeMove`), fires only at ships that attacked it that turn (`u.hitBy`), and scores as withdrawn even if it is still on the table. A fleet that has lost half its starting points to destruction or withdrawal breaks and the battle ends after that End phase (`game.broken`). Events: `nerve`, `break`.
- `opts.admiral: [bool, bool]`: an admiral aboard the fleet entry marked `flag`. Once a game: seize the initiative after the roll (the computer does it the first turn the fleets are within 36 inches; a player gets need `seize`, answering `{ seize }`), or re-roll a failed nerve test (the computer for units worth 15% of its fleet; a player gets need `reroll` with `unit`, `roll` and `pass`, answering `{ reroll }`). A Command critical on the flagship stops the admiral (`admReady`); if the flagship is destroyed or captured the enemy scores the admiral's cost. Events: `seize`, `reroll`.
- Computer against computer, all 42 sample pairings with morale and admirals on: 27% of nerve tests failed, 17 games ended in a fleet break, average 7.4 turns.
- Not yet: admiral re-rolls of attack dice (the player is offered nerve tests and the initiative only).

## Graviton pushes, precision strikes and fleet doctrines (13 December 2026)

- Graviton projectors push or turn their target when the attack does damage (`gravity`; core rule, on by default, `GRAV=0` for the old simulator). Player orders may carry `grav`: away, edge, left, right (default: the computer's choice, off the table if it can, otherwise the push or turn that leaves the target's guns bearing least on the firer). Collisions: each ship takes an attack of half the other's starting structure at multiplier 3, armour only (kind `ram`). Event `grav` (`rot` for a turn; `push` and `into` for a push).
- `opts.precision`: a critical from an attack made only by small craft hits Shields while they are up, otherwise Command.
- `opts.doctrine: [key, key]`: each unit the doctrine covers (engine `B.DOCTRINES[key].covers`) carries `u.doc`. Played: Line discipline (strain after the third attack within 3 inches of another covered ship; speed changes of at most 2 inches; combining fire as a squadron not yet), Carrier doctrine, Raider tactics (not the short-edge entry), Missile doctrine, Boarding doctrine, Long-range gunnery, Close assault, Escort screen, Shield discipline, Damage control drill, Siege doctrine, Torpedo doctrine, Fortress doctrine (not the reserves drawback). Not yet: Duelling code, Stealth doctrine. The AI's range choice counts the gunnery and close assault column shifts (`colShift`).
- Each doctrine given to side 0 only, all 42 sample pairings, same dice, doctrine cost not charged (VP a game): Line +41, Carrier -25, Raider +75, Missile +12, Boarding -5, Long-range gunnery -121, Close assault +124, Escort screen -143, Shield -32, Damage control +1, Siege 0, Torpedo +25, Fortress 0. Read with care: the AI doesn't play to every doctrine (it doesn't keep escorts between its big ships and the enemy, so Escort screen is all drawback), and pitched battles close to short range, which punishes Long-range gunnery.

## Electronic warfare for the player (13 December 2026)

With `opts.ew` set and a human side, the Fire phase starts with need `scan`. Every unit scans once (an escort squadron from its lead ship; `OLD_SCANS=1` for once per ship) (when the player has a unit able to scan and the enemy has a blip): answer `{ scans: { unitId: [targetId, ...] } }`. `scanOptions(u, game)` gives the number of scans and each blip in range with its scan number. Each chosen scan rolls a d6 against the scan number (event `scan` with `need`, `roll`, `ok`; the computer's scans log `scan` with `ok` only). The move decision takes `dark: true` to run dark. A stealth ship starts the game running dark. `fireView` refuses unscanned blips and units running dark. Stealth doctrine is played: scans against the doctrine's side and by it need 1 more, and it gets a dummy blip per 250 points. Dummy blips stay abstract (they soak the computer's scans; the player isn't shown any).

## Mines (13 December 2026)

Mine layer groups are kept (`s.layers`; `MINES=0` drops them as before). After its ship moves, each group lays one marker on the path with its current AF (an escort squadron one a turn), keeping at most 3 (the oldest goes). The computer lays at the point nearest where enemy ships are expected; a player's move decision takes `mine`: 'start', 'mid', 'end', a fraction 0 to 1, or 'none'. In the ordnance step (`mineStep`, after salvos): minelayer flights within 2 inches of an enemy ship drop a 6 AF mine (4 light) and are spent; minesweeper flights within 2 inches remove 6 AF; flak sweeps enemy mines within 6 inches and point defence one within 2 inches of its ship (defence 2, hull die, 3 AF a box); then each mine attacks the nearest enemy ship within 2 inches at multiplier 3 (a side's mines on one ship pool) and is removed. The AI's moves avoid ending within 2 inches of enemy mines. Events: `mine`, `sweep`, attack kind `mine`. Thirty test games with layers: about 8 mines laid a game, few attacks and little damage (mines carry small AF).

## Ramming and tractor beams (13 December 2026)

- `opts.ram` (optional rule): a ram is declared with a move. A player's move decision takes `ram: targetId` (`ramTargets(u, path, game)`: enemy ships the path passes within 1 inch of, base edge to path). The target evades on a d6 of 4+ (3+ with the higher engine rating; platforms never). Otherwise each ship takes one attack with AF equal to the other ship's starting structure x the rammer's speed / 4 (an escort squadron counts one ship), multiplier 3, armour only, and neither may fire this turn (`u.noFire`). The computer rams when the expected trade, including the fire both ships lose, is in its favour. Reading taken: each ship's damage comes from the other ship's structure, as in the graviton collision rule. Event `ram`.
- Tractor beams (played whenever a design carries one): instead of one weapon group, lock on to an enemy ship of lower design mass within 6 inches (not a platform; craft not yet); on a 4+ it moves at speed 0 next turn (`u.held`). A player's fire decision takes `tractor: targetId` (`tractorTargets`). The computer uses one on the most valuable target when holding it is worth more than its least useful attack. Event `tractor`.
- Computer against computer with ramming on, 42 sample pairings: about 5 rams a game, half evaded, about 9 structure boxes a game from rams. Ramming at speed hits hard.
- 13 December 2026, later: the rammer now takes a morale test (Green 4+, Regular 3+, Veteran 2+) before the target rolls to evade. On a failure the ram is called off (event `ram` with `balk`) and the ship moves and fires as normal. The computer weighs the chance of passing. Same 42 pairings: 230 rams declared, 68 called off, 102 evaded, 60 hit (was 101), about 5 boxes a game (was 9). `OLD_RAM=1` skips the test.

## FTL arrivals and escapes (13 December 2026)

`opts.ftl` (optional rule). A player is asked for reserves before deployment (need `reserves` with `max`, answer `{ reserve: [ids] }`, up to half their units); the computer holds none. Reserve units are off the table (`u.reserve`; `alive` is false). From turn 2, at the start of the Move phase, each rolls to arrive (4+, 3+ on turn 3, 2+ later; event `arrive`) and is placed at `arrivalSpot` (about 26 inches from the enemy, behind their facing); a player's move decision for it may give `ax, ay, ahd, av` (checked by `arrivalOK`: on the table, 24 inches from every enemy ship, outside 36 inches of any interdiction field). Shields count 0 the turn it arrives. Escapes: a fire decision `{ unit, jump: true }` for a unit that started the turn at half its top speed or more (`canJump`); it leaves in the End phase as withdrawn (events `jump`, `offtable` with `jump`). The computer jumps out crippled units with 3 boxes or fewer left.

## Duelling code, Line discipline's combined fire, Raider entry (13 December 2026)

- Duelling code: at the start of the Fire phase covered ships may challenge an enemy ship within 12 inches in their fore arc (`duelTargets`). A player gets need `duel` (answer `{ duels: { unitId: targetId } }`); the computer challenges the most valuable such ship when 60% of its firepower bears on it. The challenger fires only at that ship; both ships' weapon group attacks on each other gain +1 column; marines aboard the challenged ship fight on 4+. Event `duel`.
- Line discipline: covered ships within 3 inches of the firing one combine fire as a squadron (`lineMembers`), for the computer and for the player (the fire decision's `fdc` list, as for a fire-direction centre). The other player then fires that many units in a row.
- Raider tactics: an entering covered unit may come in on either short edge within 12 inches of its own edge (move decision `edge: 'left' | 'right'` with `x` as the distance from its own edge; `raiderEntry`). The computer still enters on its own edge.
- Each on side 0 only, 42 sample pairings, same dice, cost not charged: Duelling code +39 VP a game; Line discipline -7 now that it combines fire (it was +41 without), because each combined group gives the opponent that many activations in a row.

## Terrain (13 December 2026)

`opts.terrain`: 'random' (four pieces, at most one planet), 'place' (players alternate two pieces each; a player gets need `terrain` with `n`, answering `{ type, x, y }`; the computer places at random), or an array of `{ type, x, y }`. Pieces are round (`TERRAIN_R`: gas 6, dust 4, asteroid 4, planet 3 inches radius; the rules give no sizes) and kept 12 inches from the entry edges (`terrainOK`). Line of fire (`lof`): planets block, an asteroid field blocks a line passing right through it and gives +2 defence to a target inside, gas +1 per 3 inches crossed, dust +1 per inch, wrecks +1 per base crossed; applied to weapon group and point defence fire, and `bears` refuses a blocked line, so the AI's position scoring counts cover. Movement (`terrainHazard`, from the move path): a d6 per 3 inches inside dust or asteroids and per wreck base crossed, a 1 costing a box (event `hazard`); touching a planet destroys the ship (event `planet`). Destroyed ships and each lost escort leave a wreck (`game.wrecks`, base-sized). The AI scores hazards and its one-turn look-ahead treats a pose with no next move clear of planets as boxed in. Default games (no terrain) are unchanged. Computer against computer on random terrain: about 11 hazard rolls and 2 boxes lost a game, no planet crashes, about 300 ms a game.

## Scenarios: framework, Meeting engagement, Breakthrough (13 December 2026)

`opts.scenario` ('pitched', 'meeting', 'breakthrough'; `SCEN_INFO`), `opts.attacker` (0 or 1) for scenarios with roles. Entry edges are segments (`entrySegs(game, side, u)`, each running from the side's left to its right with the heading into the table; Raider tactics adds the two short-edge stretches). The AI's entry line is centred on its first segment; a player's move decision for an entering unit takes `eseg` and `et` (segment and inches along it; `snapEntry` finds the nearest). Any unit that has not entered yet enters as its move (`u.entered`). Pitched battles place every unit exactly as before.

- Meeting engagement: entry on the left half of each side's edge. Vanguard of up to half the fleet's points on turn 1 (a player gets need `vanguard` with `cap`, answering `{ vanguard: [ids] }`; the computer sends its fastest units). The rest (`u.reserve`, `u.reinf`) roll from turn 2: 4+, 3+, then automatically on turn 4 (event `arrive` with `reinf`). From turn 3 the side with more points of uncrippled units within 12 inches of the centre scores 5% a turn (event `score`, `why: 'beacon'`). The AI is drawn to the beacon from turn 2.
- Breakthrough: an attacker's unit leaving by the defender's edge breaks through (`u.broke`, event `broke`), scoring half its points (a quarter if crippled), rounded up, for the attacker (`BREAK_FULL=1` restores full points, half if crippled) and nothing for the defender. From turn 3 the defender scores 5% a turn if it has more points of uncrippled units than the attacker within 12 inches of its edge. Attackers press on for the far edge (exits allowed in their move search); defenders hold within 12 inches of their edge and fire first at runners nearest the line.
- Hold the field is scored only in a pitched battle. Scenario points go into `game.objVP`.
- Computer against computer, 42 sample pairings (side 0 attacking): Meeting engagement 20 wins, 17 losses, 5 draws, VP 807 to 832. Breakthrough: the attacker won 38 of 42 (VP 1320 to 547), about 1000 VP a game from units breaking through. The scenario as written pays the attacker heavily for running; a rules question for Riley.

## Planetary assault, Caught at anchor, Convoy raid (13 December 2026)

- Planetary assault: a planet (terrain, `scen: true`) 6 inches across, 12 inches from the defender's edge; the defender's platforms start within 12 inches of it. Before the End phase each attacker's cruiser or capital within 6 inches of the planet's edge that moved 4 inches or less and fired nothing (`!u.shot`) bombards once a game for half its points (event `bombard`). From turn 3 the defender scores 5% a turn for orbital control (12 inches of the planet's edge). Attacking cruisers and capitals close in, slow down and hold their fire when placed to bombard; defenders hold orbit.
- Caught at anchor: short edges (`shortX`). The defender starts on the table within 24 inches of its edge at speed 0 with a free starbase (`BULWARK`, `u.starbase`, 6 inches from its edge, scoring nothing itself; the AI values it at 10%) and its platforms beside it. Turn 1: the attacker has the initiative and the defender's units spend half their engine points (`u.Ecold`). Starbase destroyed: attacker 10%; still there at the end: defender 10%.
- Convoy raid: 10 turns. Six free freighters (`FREIGHTER`: structure 6, armour 3, engine 2, point defence 2; `u.freighter`) enter with the defender from its short edge and move themselves at full speed for the far short edge (`convoyMove`; no activations, no fire orders). The attacker enters from either long edge at least 48 inches from the defender's short edge (two segments). Freighters escaping: defender 10% each (event `escape`); destroyed: attacker 10% each; crippled at the end: attacker 5%. Attackers hunt the freighters; defenders stay near them.
- Computer against computer, 42 sample pairings, side 0 attacking: Planetary assault 15-23-4 (about 61 VP a game from bombardment, 245 from orbital control); Caught at anchor 20-11-11; Convoy raid 10-24-8 (under half a freighter escapes a game).

## Breakthrough at half points (13 December 2026)

Riley's change: a unit that breaks through scores half its points, a quarter if crippled. The attackers' pull towards the far edge is scaled to match (`BREAK_W` overrides the weight). Side 0 attacking, 42 sample pairings:

| Variant | Attacker VP | Defender VP | Attacker wins / losses / draws |
| --- | --- | --- | --- |
| Full points (old) | 1320 | 547 | 38 / 3 / 1 |
| Half points | 828 | 597 | 24 / 7 / 11 |
| Half points, old pull to the edge | 819 | 547 | 27 / 5 / 10 |

## Rebalance for alternating movement (13 December 2026)

Per-feature tests on every faction's five lists (VP lost per point saved, 2 games a seat; about 1.7 is fair value):
firepower 1.8 to 2.5, structure 1.0 to 2.0, armour 1.3 to 2.1, shields 1.1 to 3.3, engine 0.4 to 1.2 for a step down from
engine 4 or 5 (Meridian, engine 3.5: 2.5 for a step down, 0.65 for a step up; Kestrel 0.05 for a step up), armoured prow 2.6 to
3.4, point defence 0.4 to 0.5, hardened shields about 3. Main weapons were near fair (thermal 1.8, ion 1.6, beam 1.6, mass
driver 2.3, plasma 2.1). Applied, about halfway to the measured values: speed factor by engine rating 0.90, 0.94, 0.99, 1.05,
1.09, 1.12, 1.15 (engines 0 to 6; was 0.9 + 0.05 x engine), point defence 0.3 offence per AF (0.5), hardened shields +0.35
defence (0.25), armoured prow +0.8 (0.6). These move faction margins little (official designs 1% to 4% cheaper).

Faction strength depends mostly on which ships a list draws: 20 random fleets per faction against the other factions' lists
put Veyr +118 and the Peacekeepers -182, the rest within about 90 of each other (each ±50), while the template lists ranked
Thalassan and Vantage near the top. New sample fleets were chosen by scoring 20 to 60 candidates per faction against the
lists, then a 3-per-faction finalist matrix (40 games a pairing) and the most even set, confirmed on fresh dice at 40 games a
pairing: Thalassan +81, Solarian +78, Meridian +5, Vantage -23, Kestrel -30, Veyr -47, Peacekeepers -63.

## Computer tactics, player choices and dummy blips (13 to 14 December 2026)

Measured on the rebalanced sample fleets (5ed72b8), side 0 only, same dice, VP a game:

- Long-range gunnery: chasing the long range bonus when picking its fighting range cost the computer 132 VP a game (126 games); avoiding short range only, 83; ignoring the doctrine when picking range, 32. The computer now ignores it when picking range and takes the column shifts as they come (`GUNPREF=full` chases the bonus, `near` avoids short range only). Attack events carry their range (`rng`).
- Escort screen: the bonus applied to about 2% of attacks on screened ships. A pull for escorts to screen (`SCREEN_W`) got it to 5% to 16% but lost more VP than it saved, so it is off by default. Rule variants (`SCREEN_RULE`): within 6 inches, -96; from any side, -81; escorts keep the fast bonus, +19 (as written, -89). The cost is the drawback.
- FTL reserves: the computer holds its fastest unit back (`AI_RES`: none, one, fast, quarter, half). Arrival spot now 24 to 25 inches from the nearest enemy, behind their facing and near more of them (`ARR=old` for the old). Against holding none, 168 games: one -16, fast -30; earlier quarter 0, half -204. Reserves are roughly break-even.
- Raider tactics: the computer tries its usual entry point and points on both short edges (0, 6, 12 inches from its edge) and enters where its move scores best (event `raid`; `OLD_RAIDER=1`). 85 of 120 raider units used a short edge. Doctrine: +12 before, +132 now (126 games).
- Convoy raid: the freighters move as one squadron, one activation, the lead's move copied by the rest (`OLD_CONVOY=1`: six activations). Attacker 22-13-7 (was 11-13-18 on the same fleets).
- Player choices: `need: 'anchor'` (Caught at anchor defender placement, `dec.place` id -> {x, y, hd}, checked by `anchorOK`); precision strike pick on the move decision (`dec.prec`: auto, command, shields, roll); the convoy lead freighter takes player orders; the admiral's re-roll of one attack from a fire decision (`dec.reroll` = n, the n-th attack those orders made, events numbered `rri`) or a failed ram test (`dec.reroll: 'ram'` on the move decision). Re-rolled dice come from their own stream (`altDice`), so every other roll in the game is unchanged.
- Dummy blips are counters on the table (`game.decoys`, ids 9000 up): each shadows one of its fleet's units at an offset, moving at most 12 inches a turn, and is removed when an enemy scan or recon flight finds it (scan events with `dummy`). The computer can't tell them from real blips (it counts each as the average hidden enemy). `OLD_DUMMY=1` restores the counted-only dummies. 42 games with the rules variant: 168 dummies found, 551 units identified.
- Planetary assault and Caught at anchor refuse to start if the defender puts more than 25% of its points into defence platforms (Battle page).
