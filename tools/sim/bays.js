/* What a fighter bay is worth, by role and weight, and whether spare flights (more craft than bays) would earn
   their keep.
   Usage: node tools/sim/bays.js values [games] [part] [parts]   offence value per bay for each role and weight
          node tools/sim/bays.js spares [games]                  spare flights, and how carrier wings fare
          node tools/sim/bays.js decks [games]                   rearming decks: offence per strike bay they earn
   Test fleets: each official 150-point sample fleet plus one more carrier from its own pack (Meridian Garrison,
   Kestrel Roost, Veyr Vrenhathra, Thalassan Oruthal). Every carrier's launch catapults and rearming decks are
   turned into beams so they don't colour the result, and every bay is filled with the flight under test.
   The control fleet has no bays at all: their mass is beams too. The VP the flights earn over the control is
   turned into points on the control's own AF curve (as in price.js), and the suggested value is the bay
   offence that makes the Shipyard charge exactly that. */
'use strict';
const sim = require('./sim.js');
const B = sim.B;
const PACKS = ['meridian-directorate', 'kestrel-free-systems', 'veyr-ascendancy', 'thalassan-communion'];
const ADD = ['Garrison', 'Roost', 'Vrenhathra', 'Oruthal'];
const packs = PACKS.map(p => require('../../official/' + p + '.json'));
const names = packs.map(p => p.name.split(' ')[0]);
const gauntlet = packs.map(p => sim.packFleet(p));
const clone = o => JSON.parse(JSON.stringify(o));
const N = +process.argv[3] || 50;
const DIRECT = t => !['missile', 'smart', 'nuclear', 'mine', 'flak'].includes(t);
const hullsOf = d => d.sectioned ? ['fore', 'port', 'stbd', 'aft'].map(a => d.sections[a]) : [d.hull];
const raw = fl => fl.reduce((a, e) => a + B.analyse(e.design, e.n || 1).raw, 0);

function margin(fleet, stats) {
  let m = 0, k = 0;
  gauntlet.forEach((opp, j) => { for (let i = 0; i < N; i++) { sim.setSeed(1 + i * 7919 + j * 104729); const r = sim.play(fleet, opp); m += r.vp[0] - r.vp[1]; k++; if (stats) stats(r); } });
  return m / k;
}
const GRID = [0.7, 0.85, 1, 1.15, 1.3];
function scaleAF(fleet, f) { return fleet.map(e => { const d = clone(e.design); for (const h of hullsOf(d)) for (const w of h.weapons || []) if (DIRECT(w.type)) w.af = Math.max(1, Math.round(w.af * f)); return { design: d, n: e.n }; }); }
function curve(fleet) { return GRID.map(f => { const x = scaleAF(fleet, f); return { f, p: raw(x), m: margin(x) }; }); }
function slope(cv) { const mp = cv.reduce((a, c) => a + c.p, 0) / cv.length, mm = cv.reduce((a, c) => a + c.m, 0) / cv.length; return cv.reduce((a, c) => a + (c.p - mp) * (c.m - mm), 0) / cv.reduce((a, c) => a + (c.p - mp) ** 2, 0); }
const pointsFor = (cv, m) => (m - cv.find(c => c.f === 1).m) / slope(cv);

// a carrier's catapults and rearming decks (and, for the control, its bays) become a fore beam of the same mass
function toBeam(h, mass) { const af = Math.floor(mass / B.WEAPONS.beam.mass + 1e-9); if (af <= 0) return; const w = (h.weapons = h.weapons || []).find(w => w.type === 'beam' && w.tag === 'freed'); if (w) w.af += af; else h.weapons.push({ type: 'beam', af, spinal: 'none', arcs: ['fore'], tag: 'freed' }); }
function strip(h, dropBays) {
  for (const k of ['catapults', 'rearm']) if (h.sys && h.sys[k]) h.sys[k] = false;
  if (dropBays) h.craft = [];
}
function testFleet(i) {
  const d = clone(packs[i].designs.find(d => d.name === ADD[i]));
  for (const w of d.hull.weapons || []) if (!w.arcs) w.arcs = ['fore', 'port', 'stbd', 'aft'];   // all-round flak, as the simulator expects
  return [...gauntlet[i].map(e => ({ design: clone(e.design), n: e.n })), { design: d, n: 1 }];
}
// fill every bay with `make(bayIndex, bays)` flights; control = no bays
function loadout(fleet, make, control) {
  return fleet.map(e => {
    const d = clone(e.design);
    for (const h of hullsOf(d)) {
      const bays = B.flightsBays(h.craft || []); if (!bays) continue;
      const before = B.analyse(d, e.n || 1).used;
      strip(h, control);
      if (!control) { const c = []; for (let b = 0; b < bays;) { const f = make(b, bays); c.push(f); b += f.kind === 'gunship' ? 2 : 1; } h.craft = c; h.craft.forEach(c => { if (c.marine) c.marine = false; }); }
      // keep the mass exact: catapults and decks (and bays for the control) become beams; fix any rounding by trimming
      const after = B.analyse(d, e.n || 1).used;
      toBeam(h, (before - after) / (e.n || 1));
      // keep the hull exactly full: spare mass becomes beam AF, any excess comes off the biggest direct-fire group
      for (let k = 0; k < 40; k++) {
        const a = B.analyse(d, e.n || 1), room = (a.capacity - a.used) / (e.n || 1);
        if (room >= B.WEAPONS.beam.mass - 1e-9) { toBeam(h, room); continue; }
        if (room >= -1e-9) break;
        const w = (h.weapons || []).filter(w => DIRECT(w.type) && w.af > 0).sort((x, y) => y.af - x.af)[0]; if (w) w.af--; else if (h.pd > 0) h.pd--; else if (h.S > 2) h.S--; else break;
      }
      h.weapons = (h.weapons || []).filter(w => w.af > 0);
    }
    return { design: d, n: e.n };
  });
}
const flight = (role, weight) => () => role === 'swarm' ? { kind: 'flight', role: 'swarm', marine: false } : { kind: 'flight', role, weight, marine: false };
const gunship = size => (b, bays) => (bays - b >= 2 ? { kind: 'gunship', size, variant: 'standard', marine: false } : { kind: 'flight', role: 'fighter', weight: 'medium', marine: false });

// the bay offence value at which the Shipyard charges `target` raw points for this fleet
function solveO(fleet, role, target) {
  const R = B.ROLES[role], keep = R.bayO;
  const at = v => { R.bayO = v === 0 ? 1e-9 : v; return raw(fleet); };   // 0 would fall back to the default 9
  let lo = -20, hi = 60;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (at(mid) < target) lo = mid; else hi = mid; }
  R.bayO = keep;
  return (lo + hi) / 2;
}

function values() {
  const part = +process.argv[4] || 0, parts = +process.argv[5] || 1;
  const tests = [];
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  for (const r of ['fighter', 'interceptor', 'fbomber', 'bomber', 'torpedo', 'ew', 'recon', 'decoy', 'repair']) for (const w of ['light', 'medium', 'heavy']) tests.push([`${r} ${w}`, flight(r, w), r, false]);
  tests.push(['swarm', flight('swarm'), 'swarm', false]);
  for (const g of ['light', 'medium', 'heavy']) tests.push([`gunship ${g}`, gunship(g), 'fighter', true]);
  if (only) tests.splice(0, tests.length, ...tests.filter(t => only.includes(t[0])));
  const base = [0, 1, 2, 3].map(testFleet);
  const ctl = base.map(f => loadout(f, null, true));
  const cv = ctl.map(curve), m0 = cv.map(c => c.find(x => x.f === 1).m);
  console.log('control (no bays) margins ' + names.map((n, i) => `${n} ${m0[i].toFixed(1)} @ ${slope(cv[i]).toFixed(2)} VP/pt`).join(', '));
  tests.forEach(([label, make, role, gs], t) => {
    if (t % parts !== part) return;
    const per = [], vals = [];
    let bays = 0;
    base.forEach((f, i) => {
      const x = loadout(f, make, false);
      const mx = margin(x), earned = pointsFor(cv[i], mx);
      // a gunship is priced through a stand-in of two fighter flights per gunship, so the answer is per bay
      const priced = gs ? loadout(f, flight('fighter', 'medium'), false) : x;
      const nb = priced.reduce((a, e) => a + hullsOf(e.design).reduce((s, h) => s + B.flightsBays(h.craft || []), 0) * (e.n || 1), 0);
      const v = solveO(priced, role, raw(ctl[i]) + earned);
      bays += nb; vals.push([v, nb]); per.push(`${names[i]} ${v.toFixed(1)} (${earned >= 0 ? '+' : ''}${earned.toFixed(1)} pts)`);
      if (process.env.CACHE) require('fs').appendFileSync(process.env.CACHE, JSON.stringify({ label, fleet: names[i], margin: mx, earned, bays: nb, ctlRaw: raw(ctl[i]), slope: slope(cv[i]), ctlMargin: m0[i] }) + '\n');
    });
    const avg = vals.reduce((a, [v, n]) => a + v * n, 0) / vals.reduce((a, [, n]) => a + n, 0);
    console.log(`${label.padEnd(18)} suggested ${(gs ? 'per bay ' : '') + avg.toFixed(1).padStart(5)}${gs ? ' (' + (2 * avg).toFixed(1) + ' a gunship)' : ''}   per fleet: ${per.join(', ')}   [${bays} bays]`);
  });
}

// Rearming decks: every carrier in the test fleets is filled with one flight type, then fitted with decks (their
// 5% of hull mass taken from its beams) or not (that mass left as beams). The decks' worth in points is the VP
// gained over the no-deck fleet, turned into points on the control curve, plus the beams the decks displaced.
// The answer is the offence per strike bay at which the Shipyard charges exactly that.
function withDecks(fleet, on) {
  return fleet.map(e => {
    const d = clone(e.design);
    for (const h of hullsOf(d)) {
      if (!B.flightsBays(h.craft || [])) continue;
      h.sys = h.sys || {}; h.sys.rearm = !!on;
      for (let k = 0; k < 60; k++) {
        const a = B.analyse(d, e.n || 1), room = (a.capacity - a.used) / (e.n || 1);
        if (room >= B.WEAPONS.beam.mass - 1e-9) { toBeam(h, room); continue; }
        if (room >= -1e-9) break;
        const w = (h.weapons || []).filter(w => DIRECT(w.type) && w.af > 0).sort((x, y) => y.af - x.af)[0]; if (w) w.af--; else if (h.pd > 0) h.pd--; else break;
      }
      h.weapons = (h.weapons || []).filter(w => w.af > 0);
    }
    return { design: d, n: e.n };
  });
}
function decks() {
  const base = [0, 1, 2, 3].map(testFleet);
  const ctl = base.map(f => loadout(f, null, true));
  const cv = ctl.map(curve);
  const R = B.SYSTEMS.rearm, keep = R.perBay;
  const solve = (fleet, target) => { let lo = -20, hi = 40; for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; R.perBay = mid; if (raw(fleet) < target) lo = mid; else hi = mid; } R.perBay = keep; return (lo + hi) / 2; };
  const tests = [['bomber medium', flight('bomber', 'medium')], ['bomber light', flight('bomber', 'light')], ['torpedo medium', flight('torpedo', 'medium')],
    ['fbomber medium (sustained)', flight('fbomber', 'medium')], ['half bombers, half fighters', (b) => b % 2 ? { kind: 'flight', role: 'fighter', weight: 'medium', marine: false } : { kind: 'flight', role: 'bomber', weight: 'medium', marine: false }]];
  for (const [label, make] of tests) {
    let gain = 0, sb = 0, vals = [], per = [], gms = 0; const lau = { off: 0, on: 0 }, stk = { off: 0, on: 0 };
    base.forEach((f, i) => {
      const filled = loadout(f, make, false);
      const off = withDecks(filled, false), on = withDecks(filled, true);
      const st = { off: [0, 0, 0], on: [0, 0, 0] };
      const rec = k => r => { st[k][0] += r.stats.launches || 0; st[k][1] += r.stats.craftStrikes || 0; st[k][2]++; };
      const mOff = margin(off, rec('off')), mOn = margin(on, rec('on'));
      lau.off += st.off[0]; lau.on += st.on[0]; stk.off += st.off[1]; stk.on += st.on[1]; gms += st.on[2];
      const earned = pointsFor(cv[i], mOn) - pointsFor(cv[i], mOff);   // VP gain in points, net of the beams given up
      R.perBay = 0; const rOff = raw(off), rOn0 = raw(on); R.perBay = keep;
      const target = rOff + earned;   // the deck fleet should cost what the no-deck fleet costs plus what decks add
      const n = on.reduce((a, e) => a + hullsOf(e.design).reduce((s, h) => s + B.strikeBays(h.craft), 0) * (e.n || 1), 0);
      const v = n ? solve(on, target) : 0;
      sb += n; vals.push([v, n]); gain += earned;
      per.push(`${names[i]} ${n ? v.toFixed(1) : '-'} (${earned >= 0 ? '+' : ''}${earned.toFixed(1)} pts, ${n} strike bays, raw at 0 ${(rOn0 - rOff).toFixed(1)})`);
    });
    const avg = sb ? vals.reduce((a, [v, n]) => a + v * n, 0) / sb : 0;
    console.log(`${label.padEnd(28)} per strike bay ${sb ? avg.toFixed(1) : 'n/a'}   gain ${gain.toFixed(1)} pts in all   launches a game ${(lau.off / gms).toFixed(1)} -> ${(lau.on / gms).toFixed(1)}, craft attacks ${(stk.off / gms).toFixed(1)} -> ${(stk.on / gms).toFixed(1)} (both sides)\n    ${per.join(', ')}`);
  }
}

function spares() {
  const base = [0, 1, 2, 3].map(testFleet);
  // how real carrier wings fare: the test fleets with their own loadouts (catapults and decks kept)
  const W = {};
  base.forEach(f => margin(f, r => { for (const t in (r.stats.wing || {})) { const a = W[t] || (W[t] = { c: 0, l: 0, w: 0, i: 0 }), b = r.stats.wing[t]; a.c += b.carriers; a.l += b.lostShare; a.w += b.wiped; a.i += b.idleBays; } }));
  console.log('Carrier wings with their own loadouts (all carriers in play at the end of each turn, both sides):');
  for (const t in W) { const a = W[t]; console.log(`  turn ${t}: ${a.c} carriers still in play; flights destroyed ${(100 * a.l / a.c).toFixed(0)}%, bays empty ${(100 * a.i / a.c).toFixed(0)}%, wing gone ${(100 * a.w / a.c).toFixed(0)}%`); }
  const ctl = base.map(f => loadout(f, null, true));
  const cv = ctl.map(curve);
  for (const [label, role] of [['medium fighters', 'fighter'], ['medium bombers', 'bomber']]) {
    const plain = base.map(f => loadout(f, flight(role, 'medium'), false));
    const m1 = plain.map(f => margin(f));
    for (const share of [0.5, 1]) {
      let used = 0, games = 0, earned = 0, nsp = 0;
      plain.forEach((f, i) => {
        const x = f.map(e => { const d = clone(e.design); for (const h of hullsOf(d)) { const b = B.flightsBays(h.craft || []); if (b) { h.spareFlights = Math.ceil(b * share); nsp += h.spareFlights * (e.n || 1); } } return { design: d, n: e.n }; });
        const m = margin(x, r => { used += r.stats.sparesUsed || 0; games++; });
        earned += pointsFor(cv[i], m) - pointsFor(cv[i], m1[i]);
      });
      // what one bay of this flight is worth on the same scale, for comparison
      const bayPts = plain.reduce((a, f, i) => a + pointsFor(cv[i], m1[i]), 0) / plain.reduce((a, f) => a + f.reduce((s, e) => s + hullsOf(e.design).reduce((q, h) => q + B.flightsBays(h.craft || []), 0) * (e.n || 1), 0), 0);
      console.log(`${label}, spares = ${share * 100}% of bays: ${nsp} spares across the four fleets earn ${earned.toFixed(1)} points (${(earned / nsp).toFixed(2)} a spare; a full bay earns ${bayPts.toFixed(2)}); spares launched ${(used / games).toFixed(2)} a game`);
    }
  }
}

if (require.main === module) ({ values, spares, decks })[process.argv[2] || 'values']();
module.exports = { testFleet, loadout, flight, gunship };
