/* One-off refit for the rearming deck price of 11 December 2026 (rules 1.6): decks are now priced per strike bay,
   so a carrier with decks and no strike craft (bombers, torpedo bombers, assault boats, minelayers) pays for
   nothing. Such carriers drop their decks and spend the freed mass as refit_bays.js does: more bays in the
   carrier's own mix, then point defence and the main gun.
   Usage: node tools/refit_decks.js [--write]   (without --write it only reports) */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('../src/engine.js');
const DIR = path.join(__dirname, '..', 'official');
const DIRECT = t => !['missile', 'smart', 'nuclear', 'mine', 'flak'].includes(t);
const key = c => JSON.stringify(c.kind === 'gunship' ? { k: 'g', s: c.size, v: c.variant || 'standard', m: !!c.marine } : { k: 'f', r: c.role, w: c.weight || null, m: !!c.marine });
const write = process.argv.includes('--write');
const check = d => { const a = B.analyse(d, 1); return { ok: a.used <= a.capacity + 1e-9 && !a.errors.length, a }; };
function tryStep(d, f) { const snap = JSON.stringify(d.hull); f(d.hull); if (check(d).ok) return true; d.hull = JSON.parse(snap); return false; }
for (const f of fs.readdirSync(DIR).filter(f => f.endsWith('.json'))) {
  const file = path.join(DIR, f), p = JSON.parse(fs.readFileSync(file, 'utf8'));
  let changed = 0;
  for (const d of p.designs) {
    if (d.sectioned || !d.hull || !(d.hull.sys || {}).rearm || B.strikeBays(d.hull.craft)) continue;
    const before = B.analyse(d, 1), oldCraft = d.hull.craft.map(c => ({ ...c })), oldPd = d.hull.pd | 0;
    d.hull.sys.rearm = false;
    const orig = {}; for (const c of oldCraft) orig[key(c)] = (orig[key(c)] || 0) + 1;
    const cur = { ...orig }, proto = {}; for (const c of oldCraft) proto[key(c)] = c;
    for (let k = 0; k < 50; k++) {
      const a = check(d).a, spare = a.capacity - a.used;
      const cand = Object.keys(orig).filter(t => B.bayCost(proto[t]).mass <= spare + 1e-9)
        .sort((x, y) => cur[x] / orig[x] - cur[y] / orig[y] || oldCraft.findIndex(c => key(c) === x) - oldCraft.findIndex(c => key(c) === y));
      if (!cand.length) break;
      d.hull.craft.push({ ...proto[cand[0]] });
      if (!check(d).ok) { d.hull.craft.pop(); break; }
      cur[cand[0]]++;
    }
    // keep each role's flights together, in the order they first appear
    const order = []; for (const c of d.hull.craft) if (!order.includes(key(c))) order.push(key(c));
    d.hull.craft.sort((x, y) => order.indexOf(key(x)) - order.indexOf(key(y)));
    const steps = [h => { h.pd = (h.pd | 0) + 1; }, h => { const w = (h.weapons || []).filter(w => DIRECT(w.type) && w.af > 0).sort((a, b) => b.af - a.af)[0]; if (!w) throw 0; w.af++; }];
    for (let k = 0; k < 200; k++) { let moved = false; for (const s of steps) { try { if (tryStep(d, s)) { moved = true; break; } } catch (e) { } } if (!moved) break; }
    const after = B.analyse(d, 1);
    console.log(`${p.name.split(' ')[0].padEnd(9)} ${d.name.padEnd(12)} bays ${B.flightsBays(oldCraft)} to ${B.flightsBays(d.hull.craft)} (+ ${d.hull.craft.length - oldCraft.length}), PD ${oldPd} to ${d.hull.pd | 0}, pts ${before.pts} to ${after.pts}, mass ${after.used}/${after.capacity}${after.errors.length ? ' ERRORS ' + after.errors.join('; ') : ''}`);
    changed++;
  }
  if (write && changed) fs.writeFileSync(file, JSON.stringify(p, null, 1) + '\n');
}
