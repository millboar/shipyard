/* Points calibration with the battle simulator.
   Usage:
     node tools/sim/price.js weapons [games]      value per AF each weapon type has earned, against beams
     node tools/sim/price.js systems [games]      points each system is worth, against what it costs
     node tools/sim/price.js craft [games]        value of each flight role, against fighters
     node tools/sim/price.js fleets [games]       how the official sample fleets do against each other
     node tools/sim/price.js attributes [games]   VP per point for firepower, structure, armour, shields, engine, PD
   Method: every test fleet plays the official sample fleets (all six factions from rules 1.7; four before) as a gauntlet, with the same
   dice for every variant (common random numbers). The VP it gains or loses against its baseline is turned
   into points on that fleet's own curve: the same fleet with all its guns scaled from 70% to 130% AF. */
'use strict';
const sim = require('./sim.js');
const B = sim.B;
// the gauntlet: every official faction's sample fleet (rules 1.7 review: all six; Peacekeepers added 12 December 2026;
// GAUNTLET=4 for the original four, GAUNTLET=6 for the six before the Peacekeepers)
const SIX = ['meridian-directorate', 'kestrel-free-systems', 'veyr-ascendancy', 'thalassan-communion', 'solarian-remnant', 'vantage-consortium'];
const PACKS = process.env.GAUNTLET === '4' ? SIX.slice(0, 4) : process.env.GAUNTLET === '6' ? SIX : [...SIX, 'peacekeepers', 'aurelian-synod'];
const packs = PACKS.map(p => require('../../official/' + p + '.json'));
const names = packs.map(p => p.name.split(' ')[0]);
const gauntlet = packs.map(p => sim.packFleet(p));
// opponents: from 12 December 2026 every list in lists.json (five per faction), so a test isn't decided by a few
// lopsided matchups; GAUNTLET=samples (or 4) plays only the sample fleets as before. Test fleets are still the sample fleets.
const LISTS = !process.env.GAUNTLET || process.env.GAUNTLET === 'lists';
const opponents = LISTS ? (() => {
  const L = require('./lists.json'), out = [];
  for (const id of Object.keys(L)) { const p = require('../../official/' + id + '.json'); for (const l of L[id]) out.push(l.units.map(u => ({ design: p.designs.find(d => d.id === u.design), n: u.n }))); }
  return out;
})() : gauntlet;
const clone = o => JSON.parse(JSON.stringify(o));
const N = +process.argv[3] || 100;
const DIRECT = t => !['missile', 'smart', 'nuclear', 'mine', 'flak'].includes(t);

function hullsOf(d) { return d.sectioned ? ['fore', 'port', 'stbd', 'aft'].map(a => d.sections[a]) : [d.hull]; }
// every direct-fire group becomes `type`, at the same mass
function convert(fleet, type) {
  return fleet.map(e => {
    const d = clone(e.design);
    for (const h of hullsOf(d)) for (const w of h.weapons || []) {
      if (!DIRECT(w.type)) continue;
      const m0 = B.WEAPONS[w.type].mass, m1 = B.WEAPONS[type].mass;
      w.af = Math.max(1, Math.floor(w.af * m0 / m1 + 1e-9));
      w.type = type;
      if (B.NO_CHARGE.includes(type) && w.spinal === 'charged') w.spinal = 'spinal';
      if (['missile', 'smart', 'nuclear', 'swarm'].includes(type) && w.spinal !== 'none') { w.spinal = 'none'; w.arcs = ['fore']; }
    }
    return { design: d, n: e.n };
  });
}
const raw = fl => fl.reduce((a, e) => { const r = B.analyse(e.design, e.n || 1); return a + (r.raw != null ? r.raw : r.pts); }, 0);
const pts = fl => fl.reduce((a, e) => a + B.analyse(e.design, e.n || 1).pts, 0);
function margin(fleet, tag = +(process.env.SEED || 0)) {
  let m = 0, k = 0;
  opponents.forEach((opp, j) => { for (let i = 0; i < N; i++) { sim.setSeed(1 + i * 7919 + j * 104729 + tag); const r = sim.play(fleet, opp); m += r.vp[0] - r.vp[1]; k++; } });
  return m / k;
}
// VP per point: take units out of the fleet one at a time
// The points currency: scale every direct-fire group's AF in a fleet by f. Buying and selling firepower is
// what points do, so the margin it gains per point is the exchange rate, measured on each fleet's own curve.
const GRID = [0.7, 0.85, 1, 1.15, 1.3];
function scaleAF(fleet, f) {
  return fleet.map(e => { const d = clone(e.design); for (const h of hullsOf(d)) for (const w of h.weapons || []) if (DIRECT(w.type)) w.af = Math.max(1, Math.round(w.af * f)); return { design: d, n: e.n }; });
}
function curve(fleet) {
  return GRID.map(f => { const x = scaleAF(fleet, f); return { f, p: raw(x), m: margin(x) }; });
}
// points a change in margin is worth on this fleet's curve: a straight line fitted through all five points,
// so one noisy point can't flip the sign
function pointsFor(cv, m) {
  const base = cv.find(c => c.f === 1).m;
  return (m - base) / slope(cv);
}
function slope(cv) {   // least-squares VP per point
  const n = cv.length, mp = cv.reduce((a, c) => a + c.p, 0) / n, mm = cv.reduce((a, c) => a + c.m, 0) / n;
  return cv.reduce((a, c) => a + (c.p - mp) * (c.m - mm), 0) / cv.reduce((a, c) => a + (c.p - mp) ** 2, 0);
}
function solveValue(type, fleet, target) {
  const keep = B.WEAPONS[type].value; let lo = 0.1, hi = 5;
  for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; B.WEAPONS[type].value = mid; if (raw(fleet) < target) lo = mid; else hi = mid; }
  B.WEAPONS[type].value = keep; return (lo + hi) / 2;
}
const fmt = (x, d = 2) => (x >= 0 ? ' ' : '') + x.toFixed(d);

function weapons() {
  const types = (process.argv[4] || 'kinetic,massdriver,lance,plasma,scatter,ion,disruptor,graviton,thermal,siege,torpedo,swarm,missile,smart').split(',');
  const base = gauntlet.map(f => convert(f, 'beam'));
  const cv = base.map(f => curve(f)), bm = cv.map(c => c.find(x => x.f === 1).m);
  console.log('Beam baselines (VP margin vs gauntlet, VP per point of firepower):', base.map((f, i) => `${names[i]} ${bm[i].toFixed(1)} @ ${slope(cv[i]).toFixed(2)}`).join(', '));
  console.log('type        current  suggested  (per fleet: suggested value)');
  for (const t of types) {
    const vals = [];
    base.forEach((bf, i) => {
      const xf = convert(gauntlet[i], t);
      if (xf.some(e => B.analyse(e.design, e.n || 1).errors.length)) return;
      const fair = raw(bf) + pointsFor(cv[i], margin(xf));
      vals.push(solveValue(t, xf, fair));
    });
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    console.log(t.padEnd(12), B.WEAPONS[t].value.toFixed(2).padStart(7), avg.toFixed(2).padStart(10), '  (' + vals.map(v => v.toFixed(2)).join(', ') + ')');
  }
}

function fleets() {
  console.log('Row fleet against column fleet: mean VP margin (wins/draws/losses of', N, 'games)');
  gauntlet.forEach((a, i) => {
    const row = gauntlet.map((b, j) => { let m = 0, w = 0, l = 0; for (let k = 0; k < N; k++) { sim.setSeed(1 + k * 7919 + j * 104729); const r = sim.play(a, b); m += r.vp[0] - r.vp[1]; if (r.result === 0) w++; if (r.result === 1) l++; } return `${(m / N).toFixed(1).padStart(6)} ${w}/${N - w - l}/${l}`; });
    console.log(names[i].padEnd(10), row.join('   '));
  });
}

// systems: add the system where it is allowed, paying for its mass by taking AF off the biggest direct-fire group
// returns the fleet with the system, and a control fleet with the same guns taken off but no system
function addSystem(fleet, key, eligible, single) {
  let added = 0; const control = [];
  // one-per-fleet systems (their bonuses don't add up) go on the most expensive ship that can carry them
  const only = single ? fleet.filter(e => !e.design.sectioned && !e.design.platform && eligible(e.design, B.analyse(e.design, e.n || 1))).sort((a, b) => B.analyse(b.design, b.n || 1).pts - B.analyse(a.design, a.n || 1).pts)[0] : null;
  const out = fleet.map(e => {
    const d = clone(e.design);
    if (d.sectioned || d.platform) { control.push({ design: clone(d), n: e.n }); return { design: d, n: e.n }; }
    const r0 = B.analyse(d, e.n || 1);
    if (!eligible(d, r0) || (d.hull.sys || {})[key] || (single && e !== only)) { control.push({ design: clone(d), n: e.n }); return { design: d, n: e.n }; }
    d.hull.sys = { ...(d.hull.sys || {}), [key]: true };
    for (let guard = 0; guard < 40; guard++) {
      const r = B.analyse(d, e.n || 1);
      if (r.used <= r.capacity + 1e-9 && !r.errors.length) break;
      const g = (d.hull.weapons || []).filter(w => DIRECT(w.type) && w.af > 1).sort((a, b) => b.af - a.af)[0];
      if (!g) { d.hull.sys[key] = false; break; }
      g.af -= 1;
    }
    if (d.hull.sys[key]) added++;
    const c = clone(d); c.hull.sys = { ...c.hull.sys, [key]: false }; control.push({ design: c, n: e.n });
    return { design: d, n: e.n };
  });
  return { fleet: out, control, added };
}
function systems() {
  const big = (d, r) => r.cls && ['Cruiser', 'Capital'].includes(r.cls.group);
  const tests = [
    ['asp', 'Area shield projector (one ship)', big, true], ['tender', 'Repair tender (one ship)', big, true], ['overcharge', 'Reactor overcharge', (d) => (d.hull.weapons || []).some(w => DIRECT(w.type))],
    ['hardened', 'Hardened shields', d => d.hull.Sh > 0], ['decoy', 'Decoy launchers', d => d.hull.pd > 0], ['pods', 'Escape pods', () => true],
  ];
  const cv = gauntlet.map(f => curve(f)), bm = cv.map(c => c.find(x => x.f === 1).m);
  console.log('Sample fleets (VP margin vs gauntlet, VP per point of firepower):', gauntlet.map((f, i) => `${names[i]} ${bm[i].toFixed(1)} @ ${slope(cv[i]).toFixed(2)}`).join(', '));
  console.log('system                             ships  points paid  points earned  (per fleet: earned/paid)');
  const only = process.argv[4] ? process.argv[4].split(',') : null;
  for (const [key, label, ok, single] of tests) {
    if (only && !only.includes(key)) continue;
    let paid = 0, earned = 0, ships = 0; const per = [];
    gauntlet.forEach((f, i) => {
      const { fleet, control, added } = addSystem(f, key, ok, single); if (!added) return;
      const p = raw(fleet) - raw(control), e = pointsFor(cv[i], margin(fleet)) - pointsFor(cv[i], margin(control));
      paid += p; earned += e; ships += added; per.push(`${names[i]} ${e.toFixed(1)}/${p.toFixed(1)}`);
    });
    console.log(label.padEnd(34), String(ships).padStart(5), paid.toFixed(1).padStart(12), earned.toFixed(1).padStart(14), '  (' + per.join(', ') + ')');
  }
}

function craft() {
  const roles = (process.argv[4] || 'interceptor,fbomber,bomber,torpedo,swarm,ew,recon,decoy').split(',');
  const withRole = (fleet, role) => fleet.map(e => { const d = clone(e.design); for (const h of hullsOf(d)) for (const c of h.craft || []) if (c.kind === 'flight' && !['repair', 'assault'].includes(c.role)) { c.role = role; if (role === 'swarm') delete c.weight; } return { design: d, n: e.n }; });
  const carriers = gauntlet.map((f, i) => [f, i]).filter(([f]) => f.some(e => hullsOf(e.design).some(h => (h.craft || []).length)));
  const base = carriers.map(([f, i]) => [withRole(f, 'fighter'), i]);
  const cv = base.map(([f]) => curve(f)), bm = cv.map(c => c.find(x => x.f === 1).m);
  console.log('Fighter baselines:', base.map(([f, i], k) => `${names[i]} ${bm[k].toFixed(1)} @ ${slope(cv[k]).toFixed(2)}`).join(', '));
  console.log('Bays are all priced alike (9 offence, swarm rack 5), so this shows what each role is worth in points per fleet, against fighters.');
  for (const r of roles) {
    const per = base.map(([f, i], k) => { const x = withRole(gauntlet[i], r); return `${names[i]} ${fmt(pointsFor(cv[k], margin(x)), 1)} pts (${raw(x) - raw(f) >= 0 ? '+' : ''}${(raw(x) - raw(f)).toFixed(1)} cost)`; });
    console.log(r.padEnd(12), per.join(', '));
  }
}


// What a point buys when it goes into each part of a ship: every ship in a sample fleet gets a little more or
// a little less of one thing, and the VP change is divided by the points change. If the points formula is
// right, every row costs the same VP per point.
function editHulls(fleet, fn) {
  return fleet.map(e => { const d = clone(e.design); if (!d.sectioned) fn(d.hull, d); return { design: d, n: e.n }; });
}
function attributes() {
  const tests = [
    ['Firepower (all direct-fire AF x0.85 / x1.15)', f => scaleAF(f, 0.85), f => scaleAF(f, 1.15)],
    ['Structure (x0.85 / x1.15)', f => editHulls(f, h => { h.S = Math.max(1, Math.round(h.S * 0.85)); }), f => editHulls(f, h => { h.S = Math.round(h.S * 1.15); })],
    ['Armour (-1 / +1)', f => editHulls(f, h => { h.A = Math.max(1, h.A - 1); }), f => editHulls(f, h => { h.A += 1; })],
    ['Shields (-1 / +1, max 3)', f => editHulls(f, h => { h.Sh = Math.max(0, h.Sh - 1); }), f => editHulls(f, h => { h.Sh = Math.min(3, h.Sh + 1); })],
    ['Engine (-1 / +1)', f => editHulls(f, (h, d) => { if (!d.platform) h.E = Math.max(1, h.E - 1); }), f => editHulls(f, (h, d) => { if (!d.platform) h.E += 1; })],
    ['Point defence (x0.5 / x1.5)', f => editHulls(f, h => { h.pd = Math.floor(h.pd * 0.5); }), f => editHulls(f, h => { h.pd = Math.round(h.pd * 1.5); })],
  ];
  const only = process.argv[4] ? process.argv[4].split(',').map(Number) : null;
  console.log('VP per point when points go into one thing (higher = better value for the points). Per fleet: ' + names.join(', '));
  tests.forEach(([label, lo, hi], k) => {
    if (only && !only.includes(k)) return;
    const per = gauntlet.map(f => { const a = lo(f), b = hi(f); const dp = raw(b) - raw(a); return dp > 5 ? (margin(b) - margin(a)) / dp : NaN; });
    const ok = per.filter(x => !isNaN(x)), avg = ok.reduce((a, b) => a + b, 0) / ok.length;
    console.log(label.padEnd(46), avg.toFixed(2).padStart(6), '  (' + per.map(x => isNaN(x) ? 'n/a' : x.toFixed(2)).join(', ') + ')');
  });
}

// Mounts: is the price of wider arcs and spinal mounts earned? Every group with the mount under test is turned
// into a fore-only group of the same AF (cheaper or dearer by the mount's value multiplier); VP change divided by
// points change should match firepower's VP per point if the multiplier is right.
function mounts() {
  const toFore = pred => f => f.map(e => { const d = clone(e.design); for (const h of hullsOf(d)) for (const w of h.weapons || []) if (DIRECT(w.type) && pred(w)) { w.spinal = 'none'; w.arcs = ['fore']; } return { design: d, n: e.n }; });
  const two = w => (w.spinal || 'none') === 'none' && (w.arcs || []).length === 2;
  const three = w => (w.spinal || 'none') === 'none' && (w.arcs || []).length >= 3;
  const spinal = w => w.spinal === 'spinal';
  const only = process.argv[4] ? process.argv[4].split(',').map(Number) : null;
  console.log('VP per point of the mount premium (fore-only version against the real one). Per fleet: ' + names.join(', '));
  [['Two arcs (x1.15) against fore only', two], ['Three or four arcs (x1.25, x1.35) against fore only', three], ['Spinal (x0.85) against fore only', spinal]].forEach(([label, pred], k) => {
    if (only && !only.includes(k)) return;
    const per = gauntlet.map(f => { const a = toFore(pred)(f), b = f; const dp = raw(b) - raw(a); return Math.abs(dp) > 5 ? (margin(b) - margin(a)) / dp : NaN; });
    const ok = per.filter(x => !isNaN(x)), avg = ok.reduce((a, b) => a + b, 0) / ok.length;
    console.log(label.padEnd(52), avg.toFixed(2).padStart(6), '  (' + per.map(x => isNaN(x) ? 'n/a' : x.toFixed(2)).join(', ') + ')');
  });
}

// Stealth under the electronic warfare rules (variant from EW=rules|before|reveal, default rules and before):
// stealth goes on every ship that can carry it, or on the fleet's most expensive ship only, paid for with AF
// as in the systems test; the control fleet loses the same AF without stealth. Both play with EW in use.
function stealth() {
  const variants = process.env.EW ? [process.env.EW] : ['rules', 'before'];
  const tests = [['Stealth, every ship', false], ['Stealth, most expensive ship', true]];
  for (const v of variants) {
    sim.setEW(v);
    const cv = gauntlet.map(f => curve(f)), bm = cv.map(c => c.find(x => x.f === 1).m);
    console.log(`\n== EW ${v} ==  sample fleets: ` + gauntlet.map((f, i) => `${names[i]} ${bm[i].toFixed(1)} @ ${slope(cv[i]).toFixed(2)}`).join(', '));
    for (const [label, single] of tests) {
      let paid = 0, earned = 0, ships = 0; const per = [], st = {};
      gauntlet.forEach((f, i) => {
        const { fleet, control, added } = addSystem(f, 'stealth', () => true, single); if (!added) return;
        let m = 0, k = 0;
        gauntlet.forEach((opp, j) => { for (let n = 0; n < N; n++) { sim.setSeed(1 + n * 7919 + j * 104729); const r = sim.play(fleet, opp); m += r.vp[0] - r.vp[1]; k++;
          for (const key of ['stealthTurns', 'stealthHidden', 'stealthDark', 'fades']) st[key] = (st[key] || 0) + (r.stats[key] || 0); st.games = (st.games || 0) + 1; } });
        const p = raw(fleet) - raw(control), e = pointsFor(cv[i], m / k) - pointsFor(cv[i], margin(control));
        paid += p; earned += e; ships += added; per.push(`${names[i]} ${e.toFixed(1)}/${p.toFixed(1)}`);
      });
      const T = st.stealthTurns || 1;
      console.log(label.padEnd(30), String(ships).padStart(3), 'ships  paid', paid.toFixed(1).padStart(6), ' earned', earned.toFixed(1).padStart(6), '  (' + per.join(', ') + ')');
      console.log(''.padEnd(30), `stealth ship-turns hidden ${(100 * st.stealthHidden / T).toFixed(0)}%, dark ${(100 * st.stealthDark / T).toFixed(0)}%, fades per game ${(st.fades / st.games).toFixed(2)}`);
    }
  }
}

({ weapons, systems, craft, fleets, attributes, stealth, mounts })[process.argv[2] || 'fleets']();
