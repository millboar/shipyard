/* Battlefleet Commander rules engine: Fleet Manual playtest v1.0.
   Every number here comes from the Ship construction, Points, Optional rules and Ordnance chapters. */
const BFC = (() => {
  const WEAPONS = {
    beam:     { name: 'Beam',            mass: 0.5,  value: 1.0,  range: '36',    rule: '' },
    kinetic:  { name: 'Kinetic battery', mass: 0.5,  value: 1.0,  range: '30',    rule: 'Shields -1' },
    massdriver:{name: 'Mass driver',     mass: 0.75, value: 1.1,  range: '36',    rule: 'Ignores shields' },
    lance:    { name: 'Lance',           mass: 0.5,  value: 1.1,  range: '30',    rule: 'Armour -1' },
    plasma:   { name: 'Plasma cannon',   mass: 0.5,  value: 1.0,  range: '18',    rule: 'x6 at short range' },
    ion:      { name: 'Ion cannon',      mass: 0.5,  value: 1.05, range: '24',    rule: 'Shield breaker' },
    siege:    { name: 'Siege cannon',    mass: 0.75, value: 1.1,  range: '18-60', rule: 'Blast, never combines' },
    torpedo:  { name: 'Torpedo',         mass: 0.5,  value: 1.25, range: '30',    rule: 'Reload, never combines' },
    missile:  { name: 'Missile launcher',mass: 0.5,  value: 1.0,  range: '48',    rule: 'Salvo' },
    smart:    { name: 'Smart missile',   mass: 0.75, value: 1.5,  range: '48',    rule: 'Homing salvo' },
    nuclear:  { name: 'Nuclear missile', mass: 0.5,  value: 1.0,  range: '48',    rule: 'One shot, never combines' },
    flak:     { name: 'Flak battery',    mass: 0.5,  value: 0.75, range: '6',     rule: 'Barrage, all round' },
  };
  const NO_CHARGE = ['missile', 'smart', 'nuclear', 'flak'];
  const ARC_MASS = { 1: 1, 2: 1.25, 3: 1.5, 4: 1.75, spinal: 0.75, charged: 1 };
  const ARC_VALUE = { 1: 1, 2: 1.15, 3: 1.25, 4: 1.35, spinal: 0.85, charged: 1 };
  const SHIELD_VALUE = [0, 0.5, 1.5, 2.5];
  const SIZE = [[2, 1.10], [3, 1.07], [4, 1.05], [5, 1.03], [7, 1.02], [9, 1.00], [12, 0.98], [15, 0.96], [20, 0.95], [27, 0.93], [36, 0.91], [50, 0.89], [Infinity, 0.87]];
  const CLASSES = [[10, 'Frigate', 'Escort', 1], [16, 'Destroyer', 'Escort', 1], [26, 'Light cruiser', 'Cruiser', 2], [38, 'Heavy cruiser', 'Cruiser', 2],
    [52, 'Battlecruiser', 'Capital', 3], [70, 'Battleship', 'Capital', 3], [92, 'Dreadnought', 'Capital', 3], [120, 'Superdreadnought', 'Capital', 3], [Infinity, 'Titan', 'Titan', 4]];
  const HANDLING = { Escort: [4, 5], Cruiser: [3, 4], Capital: [2, 3], Titan: [1, 2] };
  const TECH = { '-1': ['Primitive (-1)', 1.2], '0': ['Standard (0)', 1], '1': ['Advanced (+1)', 0.85], '2': ['Exotic (+2)', 0.7] };
  const SYSTEMS = {
    asp:        { name: 'Area shield projector',   pct: 0.15, pts: 8, big: true, module: 'Core', note: 'Friendly ships within 6" count shields 1 higher (max 4)' },
    sensors:    { name: 'Enhanced sensors',        pct: 0.03, pts: 2, module: 'Electronic warfare', note: 'Scan numbers 1 lower' },
    stealth:    { name: 'Stealth',                 pct: 0.10, mult: 1.1, module: 'Electronic warfare', note: 'Starts the game running dark' },
    sfp:        { name: 'Stealth field projector', pct: 0.15, pts: 8, big: true, module: 'Electronic warfare', note: 'Friendly units within 6" count as stealthed when scanned' },
    interdictor:{ name: 'Interdiction field',      pct: 0.10, pts: 3, module: 'FTL arrivals and escapes', note: 'No ship may arrive or jump out within 36"' },
    tractor:    { name: 'Tractor beam',            pct: 0.05, pts: 3, module: 'Tractor beams', note: 'Lock on within 6" instead of firing one group' },
  };
  const ROLES = {
    interceptor: { name: 'Interceptor',    strike: 2,  dog: 8, icpt: 4, op: 'Sustained', note: 'Dogfights within 6"' },
    fighter:     { name: 'Fighter',        strike: 4,  dog: 6, icpt: 3, op: 'Sustained', note: '' },
    fbomber:     { name: 'Fighter-bomber', strike: 6,  dog: 4, icpt: 2, op: 'Sustained', note: '' },
    bomber:      { name: 'Bomber',         strike: 14, dog: 2, icpt: 0, op: 'Strike', note: 'Ignores shields' },
    ew:          { name: 'EW flight',      strike: null, dog: 2, icpt: 2, op: 'Sustained', note: 'Defence +1; jamming, spotting' },
    assault:     { name: 'Assault boat',   strike: null, dog: 2, icpt: 0, op: 'Strike', note: 'Delivers a marine team' },
  };
  const WEIGHTS = { light: { name: 'Light', move: 24, def: 4, hits: 1, mod: -2 }, medium: { name: 'Medium', move: 18, def: 3, hits: 1, mod: 0 }, heavy: { name: 'Heavy', move: 12, def: 2, hits: 2, mod: 0 } };
  const GUNSHIPS = { light: { name: 'Light gunship (raider)', move: 20, strike: 8, dog: 6, icpt: 2, def: 5, hits: 2 },
    medium: { name: 'Gunship', move: 16, strike: 8, dog: 6, icpt: 2, def: 4, hits: 3 }, heavy: { name: 'Heavy gunship', move: 12, strike: 10, dog: 4, icpt: 2, def: 3, hits: 4 } };
  const QUALITY = { green: ['Green', 0.9, '4+'], regular: ['Regular', 1, '3+'], veteran: ['Veteran', 1.1, '2+'] };
  const ARCS = ['fore', 'port', 'stbd', 'aft'];
  const ARC_NAMES = { fore: 'fore', port: 'port', stbd: 'starboard', aft: 'aft' };

  const up = x => Math.ceil(x * 2 - 1e-9) / 2;
  const classOf = M => { for (const [top, name, group, fc] of CLASSES) if (M <= top) return { name, group, fc }; };
  const sizeFactor = S => SIZE.find(([top]) => S <= top)[1];
  const speedFactor = E => 0.9 + 0.05 * E;
  const maxStructure = M => Math.floor(2 + M / 4);
  const marineBoxes = S => { let n = 0; for (let i = 1; i <= S; i++) if ((S - i) % 4 === 2) n++; return n; };
  const crewTeams = S => Math.ceil(S / 4);

  function mountInfo(w) {
    if (w.type === 'flak') return { key: 4, label: 'All round', glyph: { arcs: ARCS } , builtIn: true };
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
  function craftStats(c) {
    if (c.kind === 'gunship') { const g = GUNSHIPS[c.size]; return { label: g.name, ...g, op: 'Sustained', note: 'Fills two bays' + (c.marine ? '; carries a marine team' : '') }; }
    const r = ROLES[c.role], w = WEIGHTS[c.weight];
    const mod = v => v == null ? null : Math.max(0, v + w.mod);
    return { label: `${w.name} ${c.role === 'ew' ? 'EW flight' : r.name.toLowerCase()}`, move: w.move, def: w.def + (c.role === 'ew' ? 1 : 0), hits: w.hits, strike: mod(r.strike), dog: mod(r.dog), icpt: r.icpt, op: r.op,
      note: r.note + (c.role === 'assault' && c.marine ? (r.note ? '; ' : '') + 'team aboard' : '') };
  }

  /* One hull: a whole ship, or one titan section.
     ctx: { M: mass for percentages, engineMass: mass for engine cost, group, baseFC, tech, section: 'fore'|... or null, titan } */
  function hull(h, ctx) {
    const tm = TECH[String(ctx.tech || 0)][1];
    const M = ctx.M, items = [], errors = [], warnings = [];
    const add = (key, label, mass, note) => items.push({ key, label, mass, note });
    const S = h.S | 0;
    add('structure', `Structure ${S} boxes`, up(Math.max(0, S - 2) * 1.5), S > 2 ? `2 frame + ${S - 2} bought` : 'frame only');
    if (S > maxStructure(M)) errors.push(`Structure ${S} is over the limit of ${maxStructure(M)} for ${M} mass.`);
    if (S < 1) errors.push('A hull needs at least 1 structure box.');
    const A = h.A | 0;
    add('armour', `Armour ${A}`, up(Math.max(0, A - 2) * 0.06 * M * tm), A > 2 ? `${A - 2} level${A - 2 > 1 ? 's' : ''} above 2` : '2 free');
    if (A > 6) errors.push('Armour is limited to 6.');
    if (h.prow) add('prow', 'Armoured prow', up(0.06 * M * tm), '+2 armour from the fore arc');
    const Sh = h.Sh | 0;
    if (Sh) add('shields', `Shields ${Sh}`, up(Sh * 0.04 * M * tm));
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
    if (pd) { add('pd', `Point defence ${pd} AF`, up(pd * 0.25 * tm)); O += pd * 0.5; }
    const fcx = h.fcx | 0;
    if (fcx) add('fc', `Extra fire control +${fcx}`, fcx * 1);
    if (fcx > 2) errors.push('Fire control can be raised by at most 2 above the class base.');
    const bays = flightsBays(h.craft);
    if (bays) { add('bays', `Fighter bays ${bays}`, bays * 3); O += bays * 9; }
    if (h.agile) add('agile', 'Agile thrusters', up(0.05 * M));
    let extras = fcx, mult = 1;
    const sys = h.sys || {};
    for (const [k, s] of Object.entries(SYSTEMS)) {
      if (!sys[k]) continue;
      add('sys', s.name, up(s.pct * M));
      if (s.pts) extras += s.pts;
      if (s.mult) mult *= s.mult;
      if (s.big && !(ctx.group === 'Cruiser' || ctx.group === 'Capital')) errors.push(`${s.name}: cruisers and capitals only.`);
    }
    const marines = h.marines | 0;
    if (marines) { add('marines', `Marines ${marines} team${marines > 1 ? 's' : ''}`, marines * 0.5); extras += marines; }
    if (marines > marineBoxes(S)) errors.push(`Only ${marineBoxes(S)} marine box${marineBoxes(S) === 1 ? '' : 'es'} on a ${S}-box track.`);
    for (const c of h.craft || []) if (c.marine && (c.kind === 'gunship' || c.role === 'assault')) extras += 1;
    const used = items.reduce((s, x) => s + x.mass, 0);
    const shV = SHIELD_VALUE[Math.min(3, Sh)] || 0;
    const dPer = A + shV + (ctx.group === 'Escort' ? 1 : 0) + (h.agile ? 0.7 : 0) + (h.prow ? 0.4 : 0) - (ctx.titan ? 1 : 0);
    return { items, used, O, S, dPer, D: S * dPer, extras, mult, groups, pd, bays, errors, warnings, A, Sh, fcx, marines };
  }

  function priceCore(O, D, E, S) { return 0.5 * Math.sqrt(Math.max(0, O * D)) * speedFactor(E) * sizeFactor(S); }

  /* Full design. n = squadron size for escorts (ignored otherwise). */
  function analyse(d, n) {
    const M = Math.max(1, d.mass | 0), c = classOf(M), titan = c.group === 'Titan';
    const sectioned = titan && d.sectioned;
    const tech = d.tech || 0;
    const res = { M, cls: c, titan, sectioned, escort: c.group === 'Escort', tech, errors: [], warnings: [] };
    if (!sectioned) {
      const h = hull(d.hull, { M, engineMass: M, group: c.group, baseFC: c.fc, tech, section: null, titan });
      const E = d.hull.E | 0;
      const k = res.escort ? Math.max(1, n || d.squad || 2) : 1;
      const O = h.O * k, S = h.S * k, D = S * h.dPer;
      const core = priceCore(O, D, E, S) * h.mult;
      const raw = core + h.extras * k;
      Object.assign(res, { hulls: [h], E, used: h.used, capacity: M, n: k, O, D, S, speedF: speedFactor(E), sizeF: sizeFactor(S), core, extras: h.extras * k, raw, pts: Math.round(raw), FC: c.fc + h.fcx });
      res.errors.push(...h.errors); res.warnings.push(...h.warnings);
      if (h.used > M + 1e-9) res.errors.unshift(`Over mass by ${fmt(h.used - M)}.`);
    } else {
      const sm = M / 4, E = d.sections.aft.E | 0;
      const secs = ARCS.map(a => ({ arc: a, ...hull(d.sections[a], { M: sm, engineMass: M, group: 'Titan', baseFC: 4, tech, section: a, titan: true }) }));
      let fcx = 0, asp = 0;
      for (const s of secs) {
        s.core = priceCore(s.O, s.D, E, s.S) * s.mult; s.raw = s.core + s.extras; s.pts = Math.round(s.raw);
        s.sizeF = sizeFactor(s.S); fcx += s.fcx;
        if (s.used > sm + 1e-9) res.errors.push(`${cap(ARC_NAMES[s.arc])} section is over mass by ${fmt(s.used - sm)}.`);
        res.errors.push(...s.errors.map(e => `${cap(ARC_NAMES[s.arc])} section: ${e}`)); res.warnings.push(...s.warnings.map(e => `${cap(ARC_NAMES[s.arc])}: ${e}`));
      }
      if (fcx > 2) res.errors.push('Extra fire control across all sections is limited to 2.');
      Object.assign(res, { hulls: secs, sectionMass: sm, E, used: secs.reduce((s, x) => s + x.used, 0), capacity: M, n: 1, O: secs.reduce((s, x) => s + x.O, 0), D: secs.reduce((s, x) => s + x.D, 0),
        S: secs.reduce((s, x) => s + x.S, 0), speedF: speedFactor(E), pts: secs.reduce((s, x) => s + x.pts, 0), FC: 4 + fcx });
      res.raw = res.pts;
    }
    res.maxSpeed = 4 * res.E;
    res.handling = HANDLING[c.group];
    return res;
  }
  const fmt = x => (Math.round(x * 100) / 100).toString();
  const cap = s => s[0].toUpperCase() + s.slice(1);

  function blankHull() { return { S: 2, A: 2, prow: false, Sh: 0, E: 0, fcx: 0, agile: false, pd: 0, weapons: [], craft: [], sys: {}, marines: 0 }; }

  return { WEAPONS, NO_CHARGE, ARC_MASS, ARC_VALUE, SHIELD_VALUE, CLASSES, HANDLING, TECH, SYSTEMS, ROLES, WEIGHTS, GUNSHIPS, QUALITY, ARCS, ARC_NAMES,
    up, classOf, sizeFactor, speedFactor, maxStructure, marineBoxes, crewTeams, mountInfo, flightsBays, craftStats, hull, analyse, blankHull, fmt, cap };
})();
if (typeof module !== 'undefined') module.exports = BFC;
