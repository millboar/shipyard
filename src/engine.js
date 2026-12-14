/* Battlefleet Commander rules engine: Fleet Manual playtest v1.1.
   Every number here comes from the Ship construction, Points, Optional rules and Ordnance chapters. */
const BFC = (() => {
  const WEAPONS = {
    beam:     { name: 'Beam',            mass: 0.5,  value: 1.0,  range: '36',    rule: '' },
    kinetic:  { name: 'Kinetic battery', mass: 0.5,  value: 1.1,  range: '30',    rule: 'Shields -1' },
    massdriver:{name: 'Mass driver',     mass: 0.75, value: 1.1,  range: '36',    rule: 'Ignores shields' },
    lance:    { name: 'Lance',           mass: 0.5,  value: 1.5,  range: '30',    rule: 'Armour -1' },
    plasma:   { name: 'Plasma cannon',   mass: 0.5,  value: 1.5,  range: '18',    rule: 'x6 at short range' },
    scatter:  { name: 'Scatter cannon',  mass: 0.5,  value: 0.75, range: '12',    rule: 'Ignores escort and fast bonuses' },
    ion:      { name: 'Ion cannon',      mass: 0.5,  value: 1.15, range: '24',    rule: 'Ionising' },
    disruptor:{ name: 'Disruptor',       mass: 0.5,  value: 0.75, range: '24',    rule: 'Hull die hits weapons instead' },
    graviton: { name: 'Graviton projector', mass: 0.75, value: 1.1, range: '18',  rule: 'Damage pushes 2" or turns 45 degrees' },
    thermal:  { name: 'Thermal cannon',  mass: 0.5,  value: 1.25, range: '24',    rule: 'Hull die 5 or 6 starts a fire' },
    siege:    { name: 'Siege cannon',    mass: 0.75, value: 0.9,  range: '18-60', rule: 'Blast, never combines' },
    torpedo:  { name: 'Torpedo',         mass: 0.5,  value: 1.05, range: '30',    rule: 'Reload, never combines' },
    swarm:    { name: 'Swarm rockets',   mass: 0.5,  value: 0.65, range: '18',    rule: 'x3 at any range; PD at half; reload' },
    missile:  { name: 'Missile launcher',mass: 0.5,  value: 1.0,  range: '48',    rule: 'Salvo' },
    smart:    { name: 'Smart missile',   mass: 0.75, value: 1.2,  range: '48',    rule: 'Homing salvo' },
    nuclear:  { name: 'Nuclear missile', mass: 0.5,  value: 1.0,  range: '48',    rule: 'One shot, never combines' },
    mine:     { name: 'Mine layer',      mass: 0.5,  value: 1.0,  range: 'Drop',  rule: 'Drops mines astern, up to 3' },
    flak:     { name: 'Flak battery',    mass: 0.5,  value: 0.75, range: '6',     rule: 'Barrage, all round' },
  };
  /* Range bands printed on a display: one row per band the weapon can reach, with its multiplier.
     Launchers and mine layers print plain AF (it goes on a marker); point defence and flak print short range only. */
  const BAND_REACH = { S: 12, M: 24, L: 36 };
  function bands(type) {
    const W = WEAPONS[type];
    if (['missile', 'smart', 'nuclear'].includes(type)) return [{ band: 'AF', mult: 1, reach: W.range + '"' }];
    if (type === 'mine') return [{ band: 'AF', mult: 1, reach: 'Drop' }];
    /* Point defence: an Int row against ordnance and craft, and a Ship row (multiplier 1) against ships. */
    if (type === 'flak') return [{ band: 'Int', mult: 3, reach: '6"' }];
    if (type === 'pd') return [{ band: 'Int', mult: 3, reach: '6"' }, { band: 'Ship', mult: 1, reach: '6"' }];
    if (type === 'plasma') return [{ band: 'S', mult: 6, reach: '12"' }, { band: 'M', mult: 2, reach: '18"' }];
    /* Same multiplier at every range: one row, marked All. */
    if (type === 'siege') return [{ band: 'All', mult: 2, reach: '18-60"' }];
    if (type === 'torpedo') return [{ band: 'All', mult: 3, reach: '30"' }];
    if (type === 'swarm') return [{ band: 'All', mult: 3, reach: '18"' }];
    const R = parseInt(W.range, 10), out = [];
    const std = { S: 3, M: 2, L: 1 };
    let lo = 0;
    for (const b of ['S', 'M', 'L']) {
      if (R > lo) out.push({ band: b, mult: std[b], reach: Math.min(R, BAND_REACH[b]) + '"' });
      lo = BAND_REACH[b];
    }
    return out;
  }
  /* Firepower printed for each boxes-left column: AF x boxes left / structure, rounded down, then x multiplier. */
  const firepower = (S, AF, k) => { const o = []; for (let b = S; b >= 1; b--) o.push(Math.floor(AF * b / S) * k); return o; };
  const NO_CHARGE = ['missile', 'smart', 'nuclear', 'flak', 'swarm', 'mine'];
  const ARC_MASS = { 1: 1, 2: 1.25, 3: 1.5, 4: 1.75, spinal: 0.75, charged: 1 };
  const ARC_VALUE = { 1: 1, 2: 1.15, 3: 1.25, 4: 1.35, spinal: 0.85, charged: 1 };
  const SHIELD_VALUE = [0, 0.5, 1.5, 2.5];
  const CLASSES = [[10, 'Frigate', 'Escort', 1], [16, 'Destroyer', 'Escort', 1], [26, 'Light cruiser', 'Cruiser', 2], [38, 'Heavy cruiser', 'Cruiser', 2],
    [52, 'Battlecruiser', 'Capital', 3], [70, 'Battleship', 'Capital', 3], [92, 'Dreadnought', 'Capital', 3], [120, 'Superdreadnought', 'Capital', 3], [Infinity, 'Titan', 'Titan', 4]];
  const HANDLING = { Escort: [4, 5], Cruiser: [3, 4], Capital: [2, 3], Titan: [1, 2] };
  // [name, mass multiplier, points multiplier]. Points: work out the design as usual, multiply, round up (rules 1.6).
  const TECH = { '-1': ['Primitive (-1)', 1.2, 0.85], '0': ['Standard (0)', 1, 1], '1': ['Advanced (+1)', 0.85, 1.1], '2': ['Exotic (+2)', 0.7, 1.25] };
  /* Systems. pct of hull mass (rounded up to 0.5), plus points per mass of the hull (ppm, rules 1.7 from 13 December 2026;
     a titan section counts its own mass), flat pts or a points multiplier.
     big: cruisers and capitals only. cap: capitals and titans only. needs: what the hull must have.
     calc: systems whose cost depends on the rest of the hull (handled in hull()). */
  const SYSTEMS = {
    asp:        { name: 'Area shield projector',   pct: 0.15, ppm: 1, big: true, module: 'Core', note: 'Friendly ships within 6" count shields 1 higher (max 4)' },
    bridge:     { name: 'Command bridge',          pct: 0.10, ppm: 1, cap: true, module: 'Core', note: 'Once a turn, after a friendly unit within 12" moves, a second one within 12" may move straight away' },
    fdc:        { name: 'Fire-direction centre',   pct: 0.05, ppm: 0.5, big: true, module: 'Core', note: 'Friendly ships within 6" combine fire with it as one squadron' },
    tender:     { name: 'Repair tender',           pct: 0.10, ppm: 0.3, big: true, module: 'Core', note: 'End phase: restore 1 structure to another friendly ship within 3"' },
    lrs:        { name: 'Long-range sensors',      pct: 0.05, ppm: 1, module: 'Core', note: 'Siege cannons +1 column within 36"; scan 84", ignore stealth fields' },
    hardened:   { name: 'Hardened shields',        pct: 0, calc: 'hardened', needs: 'shields', module: 'Core', hint: 'Shields cost 5% per level instead of 4%; defence value +0.35', note: 'Shields do not drop under strain' },
    decoy:      { name: 'Decoy launchers',         pct: 0.03, calc: 'decoy', needs: 'pd', module: 'Core', hint: '3% mass, +10 points per 4 point defence AF', note: 'Once a turn, intercept a smart salvo or bomber pool at half point defence' },
    overcharge: { name: 'Reactor overcharge',      pct: 0, calc: 'overcharge', needs: 'weapons', module: 'Core', hint: '0.1 mass per AF of the largest group; adds a sixth of that group\'s offence', note: 'Once a turn, one group fires at 1.5 x AF; on a d6 roll of 1, Power surge' },
    thrusters:  { name: 'Combat thrusters',        pct: 0.03, ppm: 0.2, needs: 'engine', module: 'Core', note: 'Once per game, 2 extra engine points for one move', oneShot: true },
    pods:       { name: 'Escape pods',             pct: 0.02, mult: 1.03, module: 'Core', note: 'Destroyed, it gives up 75% of its points' },
    catapults:  { name: 'Launch catapults',        pct: 0.03, ppm: 0.33, needs: 'bays', module: 'Core', note: 'Launch one extra bay each turn' },
    rearm:      { name: 'Rearming decks',          pct: 0.05, calc: 'rearm', perBay: 1, needs: 'bays', module: 'Core', hint: '5% mass; 1 offence per strike bay (bombers, torpedo bombers, assault boats, minelayers)', note: 'Spent strike craft rearm as soon as they land' },
    sensors:    { name: 'Enhanced sensors',        pct: 0.03, ppm: 0.75, module: 'Electronic warfare', note: 'Scan numbers 1 lower' },
    stealth:    { name: 'Stealth',                 pct: 0.10, mult: 1.05, module: 'Electronic warfare', note: 'Scans +2, or +4 running dark; fades back into a blip beyond 24"' },
    sfp:        { name: 'Stealth field projector', pct: 0.15, ppm: 3, big: true, module: 'Electronic warfare', note: 'Friendly units within 6" count as stealthed when scanned' },
    interdictor:{ name: 'Interdiction field',      pct: 0.10, ppm: 0.8, module: 'FTL arrivals and escapes', note: 'No ship may arrive or jump out within 36"' },
    tractor:    { name: 'Tractor beam',            pct: 0.05, ppm: 0.8, module: 'Tractor beams', note: 'Lock on within 6" instead of firing one group' },
  };
  const ROLES = {
    interceptor: { name: 'Interceptor',    strike: 2,  dog: 8, icpt: 4, bayO: 2, op: 'Sustained', note: 'Dogfights within 6"' },
    fighter:     { name: 'Fighter',        strike: 4,  dog: 6, icpt: 3, bayO: 3, op: 'Sustained', note: '' },
    fbomber:     { name: 'Fighter-bomber', strike: 6,  dog: 4, icpt: 2, bayO: 6, op: 'Sustained', note: '' },
    bomber:      { name: 'Bomber',         strike: 14, dog: 2, icpt: 0, bayO: 6, op: 'Strike', note: 'Ignores shields' },
    torpedo:     { name: 'Torpedo bomber', strike: 18, dog: 2, icpt: 0, bayO: 4, op: 'Strike', moveMod: -6, noHeavy: true, note: 'Point defence and flak +1 column against it; light or medium only' },
    ew:          { name: 'EW flight',      strike: null, dog: 2, icpt: 2, bayO: 2, op: 'Sustained', note: 'Defence +1; jamming, spotting' },
    recon:       { name: 'Recon flight',   strike: null, dog: 2, icpt: 0, bayO: 2, op: 'Sustained', note: 'Siege cannons and smart missiles +1 column within 12"; reveals blips' },
    decoy:       { name: 'Decoy drones',   strike: null, dog: 0, icpt: 6, bayO: 2, op: 'Sustained', note: 'Takes 6 AF off one salvo (smart included) or strike pool at a ship within 2"' },
    assault:     { name: 'Assault boat',   strike: null, dog: 2, icpt: 0, bayO: 2, op: 'Strike', note: 'Delivers a marine team' },
    repair:      { name: 'Repair shuttle', strike: null, dog: 0, icpt: 0, bayO: 2, op: 'Sustained', note: 'Touching a friendly ship: +1 crew team for damage control' },
    sweeper:     { name: 'Minesweeper',    strike: null, dog: 2, icpt: 2, bayO: 2, op: 'Sustained', note: 'Removes 6 AF from an enemy mine within 2"' },
    layer:       { name: 'Minelayer',      strike: null, dog: 2, icpt: 0, bayO: 2, op: 'Strike', mine: 6, note: 'Lays one mine instead of attacking' },
    swarm:       { name: 'Drone swarm',    strike: 4, dog: 4, icpt: 2, op: 'Sustained', fixed: { move: 18, def: 3, hits: 1 }, bayMass: 1, bayO: 3, note: 'Never lands; removed after 3 turns or a hit' },
  };
  const WEIGHTS = { light: { name: 'Light', move: 24, def: 4, hits: 1, mod: -2 }, medium: { name: 'Medium', move: 18, def: 3, hits: 1, mod: 0 }, heavy: { name: 'Heavy', move: 12, def: 2, hits: 2, mod: 0 } };
  const GUNSHIPS = { light: { name: 'Light gunship (raider)', move: 20, strike: 8, dog: 6, icpt: 2, def: 5, hits: 2 },
    medium: { name: 'Gunship', move: 16, strike: 8, dog: 6, icpt: 2, def: 4, hits: 3 }, heavy: { name: 'Heavy gunship', move: 12, strike: 10, dog: 4, icpt: 2, def: 3, hits: 4 } };
  const VARIANTS = {
    standard:    { name: 'Standard' },
    interdictor: { name: 'Interdictor', strike: -4, note: 'Gravity net: a ship within 2" counts as slow until the End phase' },
    missile:     { name: 'Missile boat', strike: -3, note: 'One shot: a 12 AF missile salvo at a ship within 24"' },
    pd:          { name: 'Point-defence escort', strike: -4, dog: 2, icpt: 2, note: 'Intercepts for friendly ships within 6" without giving up its attack' },
  };
  const RULES_VERSION = '1.7';
  /* Optional rules modules that a design or fleet can use (the Fleet Manual's Optional rules chapter).
     short: the label on tags in the Library and Fleets. Play-only modules (ramming, terrain, precision strikes) have nothing to build. */
  const OPTIONAL = {
    'Electronic warfare':       { short: 'EW' },
    'Boarding':                 { short: 'Boarding' },
    'FTL arrivals and escapes': { short: 'FTL' },
    'Tractor beams':            { short: 'Tractor beams' },
    'Tech levels':              { short: 'Tech levels' },
    'Titans and sections':      { short: 'Titans' },
    'Morale and withdrawal':    { short: 'Morale' },
    'Fleet doctrines':          { short: 'Doctrines' },
    'Admirals':                 { short: 'Admirals' },
  };
  /* Which optional rules a design needs, each with the parts that need it: [{ rule, items: [...] }] in chapter order. */
  function optionalRules(d) {
    const out = new Map(), add = (rule, item) => { if (!out.has(rule)) out.set(rule, new Set()); out.get(rule).add(item); };
    const hulls = d.sectioned && d.sections ? ARCS.map(a => d.sections[a]).filter(Boolean) : [d.hull || {}];
    for (const h of hulls) {
      for (const [k, s] of Object.entries(SYSTEMS)) if (h.sys && h.sys[k] && s.module && s.module !== 'Core') add(s.module, s.name);
      if ((h.marines | 0) > 0) add('Boarding', 'Marine teams');
      if ((h.btorp | 0) > 0) add('Boarding', 'Boarding torpedoes');
      for (const c of h.craft || []) {
        if (c.kind !== 'gunship' && c.role === 'assault') add('Boarding', 'Assault boats');
        if (c.kind === 'gunship' && c.marine) add('Boarding', 'Gunship marine teams');
      }
    }
    if ((d.tech | 0) !== 0) add('Tech levels', TECH[String(d.tech | 0)][0]);
    if (!d.platform && (d.mass | 0) > 120) add('Titans and sections', d.sectioned ? 'Titan in four sections' : 'Titan');
    const order = Object.keys(OPTIONAL);
    return [...out.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([rule, items]) => ({ rule, short: OPTIONAL[rule].short, items: [...items] }));
  }
  /* Fleet doctrines (optional rule): one per fleet. Cost = pct of the points of the units it covers, rounded up, minimum 1.
     covers(r, d) gets the unit's analysis and design. */
  const hasType = (d, types) => (d.sectioned && d.sections ? Object.values(d.sections) : [d.hull]).some(h => (h.weapons || []).some(w => types.includes(w.type) && (w.af | 0) > 0));
  const bigShip = r => !r.platform && ['Cruiser', 'Capital', 'Titan'].includes(r.cls.group);
  const DOCTRINES = {
    line:     { name: 'Line discipline', pct: 0.05, units: 'cruisers, capitals and titans', covers: r => bigShip(r),
                benefit: 'Within 3" of another of these friendly ships, a ship takes strain only after the third attack in a turn, and they may combine fire as one squadron.', drawback: 'These ships change speed by at most 2" a turn.' },
    carrier:  { name: 'Carrier doctrine', pct: 0.05, units: 'ships with fighter bays', covers: r => r.hulls.some(h => h.bays > 0),
                benefit: 'Each carrier launches one extra bay a turn, and craft within 12" of their own carrier gain +1 defence.', drawback: 'A carrier cannot fire its weapon groups in a turn it launches craft.' },
    raider:   { name: 'Raider tactics', pct: 0.10, units: 'escorts and ships with engine 5 or more', covers: r => !r.platform && (r.escort || r.E >= 5),
                benefit: 'They gain 1 more defence for moving fast or very fast (mass drivers do not double the extra point), and may enter the table along either short edge, within 12" of their own edge.', drawback: 'These units give up three quarters of their points when crippled or withdrawn, not half.' },
    missile:  { name: 'Missile doctrine', pct: 0.05, units: 'ships with missile launchers or nuclear missiles', covers: (r, d) => hasType(d, ['missile', 'nuclear']),
                benefit: 'Point defence and flak remove only 2 AF per box from these ships\' salvos, instead of 3.', drawback: 'Their launchers cannot place salvos on targets within 12".' },
    boarding: { name: 'Boarding doctrine', pct: 0.10, module: 'Boarding', units: 'ships carrying marines, assault boats, marine gunships or boarding torpedoes',
                covers: (r, d) => (d.sectioned && d.sections ? Object.values(d.sections) : [d.hull]).some(h => (h.marines | 0) || (h.btorp | 0) || (h.craft || []).some(c => c.marine || c.role === 'assault')),
                benefit: 'Your marine teams remove an enemy team on a 4 or more, instead of 5 or more.', drawback: 'Crews defending your own ships remove an enemy team only on a 6.' },
    gunnery:  { name: 'Long-range gunnery', pct: 0.05, units: 'all units with weapon groups', covers: r => r.hulls.some(h => h.groups.length),
                benefit: 'Weapon group attacks over 24" gain +1 column, if the firing ship did not move very fast this turn.', drawback: 'Weapon group attacks within 12" lose 1 column.' },
    assault:  { name: 'Close assault', pct: 0.05, units: 'all units with weapon groups', covers: r => r.hulls.some(h => h.groups.length),
                benefit: 'Weapon group attacks within 12" gain +1 column.', drawback: 'Weapon group attacks over 24" lose 1 column.' },
    duel:     { name: 'Duelling code', pct: 0.05, units: 'cruisers, capitals and titans', covers: r => bigShip(r),
                benefit: 'At the start of the Fire phase, each of these ships may challenge one enemy ship within 12" in its fore arc. That turn, its weapon group attacks on that ship gain +1 column, and its marine teams aboard that ship remove an enemy team on a 4 or more.',
                drawback: 'A challenger fires its weapon groups only at the ship it challenged that turn, and that ship\'s weapon group attacks on the challenger also gain +1 column.' },
    screen:   { name: 'Escort screen', pct: 0.05, units: 'cruisers, capitals and titans', covers: r => bigShip(r),
                benefit: 'Attacks on one of these ships count its defence 1 higher while a friendly escort is within 3" of it and closer to the attacker.', drawback: 'Your escorts never gain the fast bonus to defence.' },
    shield:   { name: 'Shield discipline', pct: 0.05, units: 'ships with shields', covers: r => r.hulls.some(h => h.Sh > 0),
                benefit: 'Ion cannons do not lower their shields, and they repair Shields critical hits on a d6 + teams of 4 or more.', drawback: 'Their shields count 1 lower against attacks from their aft arc.' },
    damage:   { name: 'Damage control drill', pct: 0.05, units: 'all units', covers: () => true,
                benefit: 'Damage control repairs a critical hit on a d6 + teams of 5 or more, instead of 6.', drawback: 'A Power surge critical hit costs D3 + 1 structure boxes.' },
    siege:    { name: 'Siege doctrine', pct: 0.05, units: 'ships with siege cannons', covers: (r, d) => hasType(d, ['siege']),
                benefit: 'Their siege cannons fire from 12" instead of 18", and their blast never hits friendly ships.', drawback: 'They cannot fire siege cannons in a turn they moved very fast.' },
    torpedo:  { name: 'Torpedo doctrine', pct: 0.10, units: 'ships with torpedoes', covers: (r, d) => hasType(d, ['torpedo']),
                benefit: 'Their torpedoes may also fire on the turn after firing, at half firepower (rounded down).', drawback: 'A ship that fires torpedoes at half firepower counts defence 1 lower until the End phase.' },
    stealth:  { name: 'Stealth doctrine', pct: 0.05, module: 'Electronic warfare', units: 'all units', covers: () => true,
                benefit: 'Scans against your units need 1 more, and you may place one dummy blip per 250 points instead of per 500.', drawback: 'Your own scans need 1 more.' },
    fortress: { name: 'Fortress doctrine', pct: 0.10, units: 'defence platforms', covers: r => r.platform,
                benefit: 'Your platforms ignore their -1 defence, and repair critical hits on a d6 + teams of 5 or more.', drawback: 'None of your units may be held in reserve or choose to arrive after turn 1.' },
  };
  /* units: [{ r: analyse(), d: design, pts }] */
  function doctrineCost(key, units) {
    const D = DOCTRINES[key]; if (!D) return { pts: 0, base: 0, covered: 0 };
    const cov = units.filter(u => D.covers(u.r, u.d));
    const base = cov.reduce((s, u) => s + u.pts, 0);
    return { pts: Math.max(10, Math.ceil(D.pct * base - 1e-9)), base, covered: cov.length };
  }
  const admiralCost = limit => Math.ceil(0.03 * (limit | 0) - 1e-9);
  const QUALITY = { green: ['Green', 0.9, '4+'], regular: ['Regular', 1, '3+'], veteran: ['Veteran', 1.1, '2+'] };
  const ARCS = ['fore', 'port', 'stbd', 'aft'];
  const ARC_NAMES = { fore: 'fore', port: 'port', stbd: 'starboard', aft: 'aft' };

  /* Defence platforms: fixed hulls of up to 120 mass. They use their size group for fire control and systems,
     but never count as escorts, buy no engines, and take -1 defence (priced like a titan's). */
  const PLATFORM_MAX = 120;
  const platformClass = M => { const c = classOf(Math.min(M, PLATFORM_MAX)); const size = { Escort: 'Small', Cruiser: 'Medium', Capital: 'Large' }[c.group] || 'Large';
    return { name: `${size} platform`, group: c.group, fc: c.fc, platform: true }; };
  const up = x => Math.ceil(x * 2 - 1e-9) / 2;
  const classOf = M => { for (const [top, name, group, fc] of CLASSES) if (M <= top) return { name, group, fc }; };
  /* Hull factor (rules 1.7, 13 December 2026), in place of the old size factor by total structure. The simulator
     found destroyers and capitals over-delivering for their points and the size factor's discount for big units
     the wrong way round: destroyers 1.05, battlecruisers and battleships 1.15, dreadnoughts and superdreadnoughts 1.20.
     Frigates, cruisers, titan sections and platforms 1.00. Since 13 December 2026 the class factor applies only to the
     share of offence that comes from guns and point defence, not from craft bays and rearming decks: a carrier pays
     close to 1.00 and a gunship with a few token bays pays nearly its full class factor. */
  const classFactor = (c, platform) => platform || !c ? 1 : c.name === 'Destroyer' ? 1.05
    : c.name === 'Dreadnought' || c.name === 'Superdreadnought' ? 1.20 : c.group === 'Capital' ? 1.15 : 1;
  const hullFactor = (c, M, platform, gunShare = 1) => 1 + (classFactor(c, platform) - 1) * Math.max(0, Math.min(1, gunShare));
  // speed factor by engine rating: each step up is worth less than the one before (measured under alternating
  // movement, 13 December 2026); platforms (engine 0) stay at 0.90
  const SPEED_F = [0.90, 0.94, 0.99, 1.05, 1.09, 1.12, 1.15];
  const speedFactor = E => E <= 6 ? SPEED_F[Math.max(0, E | 0)] : 1.15 + 0.03 * (E - 6);
  const maxStructure = M => Math.floor(2 + M / 4);
  const marineBoxes = S => { let n = 0; for (let i = 1; i <= S; i++) if ((S - i) % 4 === 2) n++; return n; };
  const crewTeams = S => Math.ceil(S / 4);

  function mountInfo(w) {
    if (w.type === 'flak') return { key: 4, label: 'All round', glyph: { arcs: ARCS } , builtIn: true };
    if (w.type === 'mine') return { key: 1, label: 'Aft', glyph: { arcs: ['aft'] } };
    if (w.spinal === 'charged') return { key: 'charged', label: 'Charged spinal', glyph: { spinal: true, charged: true } };
    if (w.spinal === 'spinal') return { key: 'spinal', label: 'Spinal', glyph: { spinal: true } };
    const arcs = ARCS.filter(a => (w.arcs || []).includes(a));
    const n = arcs.length;
    let label;
    if (n === 4) label = 'All round';
    else if (n === 0) label = 'No arc';
    else { const words = arcs.map(a => ARC_NAMES[a]); label = words.length === 1 ? words[0] : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1]; label = label[0].toUpperCase() + label.slice(1); }
    return { key: Math.max(1, n), label, glyph: { arcs } };
  }
  function flightsBays(craft) { return (craft || []).reduce((s, c) => s + (c.kind === 'gunship' ? 2 : 1), 0); }
  /* Mass and offence of the bays (rules 1.6, 11 December 2026): 2 mass a bay, offence by role (bombers and
     fighter-bombers 6, torpedo bombers 4, fighters 3, every other role 2); a gunship 4 mass and 4 offence; a drone
     swarm rack 1 mass and 3 offence. */
  /* Bays holding strike craft (spent after one attack): what rearming decks are priced on. Gunships and drone
     swarms are sustained. */
  function strikeBays(craft) { return (craft || []).filter(c => c.kind !== 'gunship' && ROLES[c.role] && ROLES[c.role].op === 'Strike').length; }
  function bayCost(c) {
    if (c.kind === 'gunship') return { mass: 4, O: 4 };
    const r = ROLES[c.role] || {};
    return { mass: r.bayMass || 2, O: r.bayO != null ? r.bayO : 2 };
  }
  function craftStats(c) {
    if (c.kind === 'gunship') {
      const g = GUNSHIPS[c.size], v = VARIANTS[c.variant] || VARIANTS.standard;
      const vn = c.variant && c.variant !== 'standard';
      return { label: vn ? `${g.name.replace(/ \(raider\)/, '')} ${v.name.toLowerCase()}` : g.name, ...g, strike: Math.max(0, g.strike + (v.strike || 0)), dog: g.dog + (v.dog || 0), icpt: g.icpt + (v.icpt || 0),
        op: 'Sustained', note: ['Fills two bays', v.note, c.marine ? 'carries a marine team' : ''].filter(Boolean).join('; ') };
    }
    const r = ROLES[c.role], w = WEIGHTS[c.weight] || WEIGHTS.medium;
    if (r.fixed) return { label: r.name, move: r.fixed.move, def: r.fixed.def, hits: r.fixed.hits, strike: r.strike, dog: r.dog, icpt: r.icpt, op: r.op, note: r.note };
    const mod = v => v == null ? null : Math.max(0, v + w.mod);
    const note = r.mine ? `Lays one ${Math.max(0, r.mine + w.mod)} AF mine instead of attacking` : r.note;
    return { label: `${w.name} ${['ew'].includes(c.role) ? 'EW flight' : r.name.toLowerCase()}`, move: Math.max(0, w.move + (r.moveMod || 0)), def: w.def + (c.role === 'ew' ? 1 : 0), hits: w.hits, strike: mod(r.strike), dog: mod(r.dog), icpt: r.icpt, op: r.op,
      note: note + (c.role === 'assault' && c.marine ? (note ? '; ' : '') + 'team aboard' : '') };
  }

  /* One hull: a whole ship, or one titan section.
     ctx: { M: mass for percentages, engineMass: mass for engine cost, group, baseFC, tech, section: 'fore'|... or null, titan } */
  function hull(h, ctx) {
    const tm = TECH[String(ctx.tech || 0)][1];
    const M = ctx.M, items = [], errors = [], warnings = [];
    const add = (key, label, mass, note) => items.push({ key, label, mass, note });
    const S = h.S | 0;
    add('structure', `Structure ${S} boxes`, up(Math.max(0, S - 2) * 1.5), S > 2 ? `2 frame + ${S - 2} bought` : 'frame only');
    const abl = Math.max(0, h.abl | 0);
    if (abl) add('abl', `Ablative plating ${abl} box${abl > 1 ? 'es' : ''}`, abl * 1);
    if (abl > Math.floor(S / 2)) errors.push(`Ablative plating is limited to half the structure (${Math.floor(S / 2)} boxes).`);
    if (S > maxStructure(M)) errors.push(`Structure ${S} is over the limit of ${maxStructure(M)} for ${M} mass.`);
    if (S < 1) errors.push('A hull needs at least 1 structure box.');
    const A = h.A | 0;
    add('armour', `Armour ${A}`, up(Math.max(0, A - 2) * 0.06 * M * tm), A > 2 ? `${A - 2} level${A - 2 > 1 ? 's' : ''} above 2` : '2 free');
    if (A > 6) errors.push('Armour is limited to 6.');
    if (h.prow) add('prow', 'Armoured prow', up(0.06 * M * tm), '+2 armour from the fore arc');
    const Sh = h.Sh | 0, sys = h.sys || {};
    const hard = !!sys.hardened;
    if (Sh) add('shields', `Shields ${Sh}${hard ? ', hardened' : ''}`, up(Sh * (hard ? 0.05 : 0.04) * M * tm), hard ? '5% per level' : '');
    if (Sh > 3) errors.push('Shields are limited to 3.');
    if (ctx.section == null || ctx.section === 'aft') {
      const E = h.E | 0;
      if (E) add('engines', `Engine ${E}`, up(E * 0.06 * ctx.engineMass * tm), ctx.section === 'aft' ? '6% of the whole titan per point' : '');
      if (E > 6) errors.push('Engine rating is limited to 6.');
    }
    let O = 0, spinals = 0;
    const groups = (h.weapons || []).map((w, i) => {
      const W = WEAPONS[w.type], mt = mountInfo(w), af = Math.max(0, w.af | 0);
      const gm = up(af * W.mass * (mt.builtIn ? 1 : ARC_MASS[mt.key]) * tm);
      const val = af * W.value * (mt.builtIn ? 1 : ARC_VALUE[mt.key]);
      O += val;
      if (mt.key === 'spinal' || mt.key === 'charged') spinals++;
      if (mt.key === 'charged' && NO_CHARGE.includes(w.type)) errors.push(`${W.name} cannot use a charged spinal mount.`);
      if (!w.spinal && !(w.arcs || []).length && w.type !== 'flak') errors.push(`${W.name} group ${i + 1} has no arc.`);
      if (ctx.section && w.type !== 'flak') {
        const own = ctx.section;
        const ok = (own === 'fore' && (w.spinal && w.spinal !== 'none')) || (!w.spinal || w.spinal === 'none') && (w.arcs || []).length === 1 && w.arcs[0] === own;
        if (!ok) errors.push(`${W.name}: weapons in the ${ARC_NAMES[own]} section fire only into the ${ARC_NAMES[own]} arc${own === 'fore' ? ' (or a spinal mount)' : ''}.`);
      }
      if (af < 1) warnings.push(`${W.name} group ${i + 1} has no attack factor.`);
      add('weapon', `${W.name} ${af} AF, ${mt.label.toLowerCase()}`, gm);
      return { ...w, af, W, mount: mt, mass: gm, value: val };
    });
    if (groups.length > 5) errors.push('A hull may carry at most 5 weapon groups.');
    if (spinals > 2) errors.push('At most 2 weapon groups may be spinal.');
    const pd = Math.max(0, h.pd | 0);
    if (pd > 2 * S) errors.push(`Point defence is limited to twice the structure (${2 * S} AF).`);
    if (pd) { add('pd', `Point defence ${pd} AF`, up(pd * 0.25 * tm)); O += pd * 0.3; }
    const fcx = h.fcx | 0;
    if (fcx) add('fc', `Extra fire control +${fcx}`, fcx * 1);
    if (fcx > 2) errors.push('Fire control can be raised by at most 2 above the class base.');
    const bays = flightsBays(h.craft);
    let craftO = 0;
    if (bays) { const bc = (h.craft || []).map(bayCost); add('bays', `Fighter bays ${bays}`, bc.reduce((s, x) => s + x.mass, 0)); craftO = bc.reduce((s, x) => s + x.O, 0); O += craftO; }
    if ((h.craft || []).some(c => c.kind !== 'gunship' && ROLES[c.role] && ROLES[c.role].noHeavy && c.weight === 'heavy')) errors.push('Torpedo bombers can be light or medium only.');
    if (h.agile) add('agile', 'Agile thrusters', up(0.05 * M));
    let extras = 10 * fcx, mult = 1;
    const top = groups.reduce((t, g) => !t || g.af > t.af || (g.af === t.af && g.value > t.value) ? g : t, null);
    for (const [k, s] of Object.entries(SYSTEMS)) {
      if (!sys[k]) continue;
      if (s.calc === 'hardened') { /* priced in the shields item and the defence value */ }
      else if (s.calc === 'rearm') {
        const sb = strikeBays(h.craft);
        add('sys', s.name, up(s.pct * M), `${s.perBay} offence for each of ${sb} strike bay${sb === 1 ? '' : 's'}`); O += s.perBay * sb; craftO += s.perBay * sb;
        if (!sb && bays) warnings.push('Rearming decks do nothing without strike craft (bombers, torpedo bombers, assault boats or minelayers).');
      } else if (s.calc === 'overcharge') {
        if (top && top.af > 0) { add('sys', s.name, up(0.1 * top.af), `0.1 per AF of ${top.W.name.toLowerCase()} ${top.af}`); O += top.value / 6; }
      } else {
        add('sys', s.name, up(s.pct * M));
        if (s.calc === 'decoy') extras += 10 * Math.max(1, Math.ceil(pd / 4));
        if (s.ppm) extras += s.ppm * M; else if (s.pts) extras += s.pts;
        if (s.mult) mult *= s.mult;
      }
      if (s.big && !(ctx.group === 'Cruiser' || ctx.group === 'Capital')) errors.push(`${s.name}: cruisers and capitals only.`);
      if (s.cap && !(ctx.group === 'Capital' || ctx.group === 'Titan')) errors.push(`${s.name}: capitals and titans only.`);
      if (s.needs === 'shields' && !Sh) errors.push(`${s.name} needs shields.`);
      if (s.needs === 'pd' && !pd) errors.push(`${s.name} needs point defence.`);
      if (s.needs === 'weapons' && !(top && top.af > 0)) errors.push(`${s.name} needs a weapon group.`);
      if (s.needs === 'bays' && !bays) errors.push(`${s.name} needs fighter bays.`);
      if (s.needs === 'engine' && ctx.section == null && !(h.E | 0)) errors.push(`${s.name} needs an engine rating.`);
    }
    const marines = h.marines | 0;
    if (marines) { add('marines', `Marines ${marines} team${marines > 1 ? 's' : ''}`, marines * 0.5); extras += 5 * marines; }
    if (marines > marineBoxes(S)) errors.push(`Only ${marineBoxes(S)} marine box${marineBoxes(S) === 1 ? '' : 'es'} on a ${S}-box track.`);
    for (const c of h.craft || []) if (c.marine && (c.kind === 'gunship' || c.role === 'assault')) extras += 5;
    const btorp = Math.max(0, h.btorp | 0);
    if (btorp) { add('btorp', `Boarding torpedoes ${btorp}`, btorp * 1, 'marine team included'); extras += btorp * 10; }
    if (btorp > 4) errors.push('A ship may carry at most 4 boarding torpedoes.');
    const used = items.reduce((s, x) => s + x.mass, 0);
    const shV = SHIELD_VALUE[Math.min(3, Sh)] || 0;
    if (ctx.platform) {
      if (h.E | 0) errors.push('A defence platform has no engines.');
      if (h.agile) errors.push('A defence platform cannot have agile thrusters.');
      if (h.prow) errors.push('A defence platform cannot have an armoured prow.');
      if (sys.thrusters) errors.push('A defence platform cannot have combat thrusters.');
    }
    const dPer = A + shV + (hard && Sh ? 0.35 : 0) + (ctx.group === 'Escort' && !ctx.platform ? 1 : 0) + (h.agile ? 0.7 : 0) + (h.prow ? 0.8 : 0) - (ctx.titan || ctx.platform ? 1 : 0);
    const Seff = S + (ctx.group === 'Escort' && !ctx.platform ? 1.5 : 0.75) * abl;
    return { items, used, O, craftO, gunShare: O > 0 ? (O - craftO) / O : 1, S, abl, Seff, dPer, D: Seff * dPer, extras, mult, groups, pd, bays, errors, warnings, A, Sh, fcx, marines, btorp, top };
  }

  /* Rules 1.7 (11 December 2026): points are on a scale ten times the old one (a 150-point game is now 1500),
     so the core is 5 x the square root and every flat extra is 10 times its old value. */
  function priceCore(O, D, E, F) { return 5 * Math.sqrt(Math.max(0, O * D)) * speedFactor(E) * F; }

  /* Full design. n = squadron size for escorts (ignored otherwise). */
  function analyse(d, n) {
    const M = Math.max(1, d.mass | 0), platform = !!d.platform;
    const c = platform ? platformClass(M) : classOf(M), titan = c.group === 'Titan';
    const sectioned = titan && d.sectioned;
    const tech = d.tech || 0;
    const res = { M, cls: c, titan, platform, sectioned, escort: c.group === 'Escort' && !platform, tech, errors: [], warnings: [] };
    if (platform && M > PLATFORM_MAX) res.errors.push(`A defence platform may have at most ${PLATFORM_MAX} mass.`);
    if (!sectioned) {
      const h = hull(d.hull, { M, engineMass: M, group: c.group, baseFC: c.fc, tech, section: null, titan, platform });
      const E = d.hull.E | 0;
      const k = res.escort ? Math.max(1, n || d.squad || 2) : 1;
      const O = h.O * k, S = h.S * k, D = h.Seff * k * h.dPer;
      const hullF = hullFactor(c, M, platform, h.gunShare);
      const core = priceCore(O, D, E, hullF) * h.mult;
      const raw = core + h.extras * k;
      Object.assign(res, { hulls: [h], E, used: h.used, capacity: M, n: k, O, D, S, speedF: speedFactor(E), hullF, core, extras: h.extras * k, raw, pts: Math.round(raw), FC: c.fc + h.fcx });
      res.errors.push(...h.errors); res.warnings.push(...h.warnings);
      if (h.used > M + 1e-9) res.errors.unshift(`Over mass by ${fmt(h.used - M)}.`);
    } else {
      const sm = M / 4, E = d.sections.aft.E | 0;
      const secs = ARCS.map(a => ({ arc: a, ...hull(d.sections[a], { M: sm, engineMass: M, group: 'Titan', baseFC: 4, tech, section: a, titan: true }) }));
      let fcx = 0, asp = 0;
      for (const s of secs) {
        s.core = priceCore(s.O, s.D, E, 1) * s.mult; s.raw = s.core + s.extras; s.pts = Math.round(s.raw);
        s.hullF = 1; fcx += s.fcx;
        if (s.used > sm + 1e-9) res.errors.push(`${cap(ARC_NAMES[s.arc])} section is over mass by ${fmt(s.used - sm)}.`);
        res.errors.push(...s.errors.map(e => `${cap(ARC_NAMES[s.arc])} section: ${e}`)); res.warnings.push(...s.warnings.map(e => `${cap(ARC_NAMES[s.arc])}: ${e}`));
      }
      if (fcx > 2) res.errors.push('Extra fire control across all sections is limited to 2.');
      Object.assign(res, { hulls: secs, sectionMass: sm, E, used: secs.reduce((s, x) => s + x.used, 0), capacity: M, n: 1, O: secs.reduce((s, x) => s + x.O, 0), D: secs.reduce((s, x) => s + x.D, 0),
        S: secs.reduce((s, x) => s + x.S, 0), speedF: speedFactor(E), pts: secs.reduce((s, x) => s + x.pts, 0), FC: 4 + fcx });
      res.raw = res.pts;
    }
    // tech level points multiplier: on the finished design (whole squadron or all sections), rounded up
    res.techF = TECH[String(tech | 0)][2];
    if (res.techF !== 1) { res.basePts = res.pts; res.pts = Math.ceil(res.pts * res.techF - 1e-9); res.raw = res.raw * res.techF; }
    res.maxSpeed = 4 * res.E;
    res.handling = platform ? [0, 0] : HANDLING[c.group];
    return res;
  }
  const fmt = x => (Math.round(x * 100) / 100).toString();
  const cap = s => s[0].toUpperCase() + s.slice(1);

  function blankHull() { return { S: 2, A: 2, prow: false, Sh: 0, E: 0, fcx: 0, agile: false, pd: 0, weapons: [], craft: [], sys: {}, marines: 0, abl: 0, btorp: 0 }; }

  return { OPTIONAL, optionalRules, bands, firepower, RULES_VERSION, DOCTRINES, doctrineCost, admiralCost, PLATFORM_MAX, platformClass, WEAPONS, NO_CHARGE, ARC_MASS, ARC_VALUE, SHIELD_VALUE, CLASSES, HANDLING, TECH, SYSTEMS, ROLES, WEIGHTS, GUNSHIPS, VARIANTS, QUALITY, ARCS, ARC_NAMES,
    up, classOf, classFactor, hullFactor, speedFactor, maxStructure, marineBoxes, crewTeams, mountInfo, flightsBays, strikeBays, bayCost, craftStats, hull, analyse, blankHull, fmt, cap };
})();
if (typeof module !== 'undefined') module.exports = BFC;
