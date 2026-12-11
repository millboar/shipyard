/* One-off refit of the official packs for the bay rules of 11 December 2026 (rules 1.6): a bay now takes 2 mass
   (a gunship 4, a drone swarm rack 1), so every design with bays has mass to spare.
   - Carriers (and platforms with bays) spend it on more bays, keeping the mix of roles they already carry.
   - Other ships with bays (tenders, recon, EW, assault ships, interdictors, the odd capital) put it into their
     biggest direct-fire weapon group, or point defence if they have none.
   Whatever is left (an odd mass, a part of one) goes into point defence, then the main gun.
   Usage: node tools/refit_bays.js [--write]   (without --write it only reports) */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('../src/engine.js');
const DIR = path.join(__dirname, '..', 'official');
const DIRECT = t => !['missile', 'smart', 'nuclear', 'mine', 'flak'].includes(t);
const key = c => JSON.stringify(c.kind === 'gunship' ? { k: 'g', s: c.size, v: c.variant || 'standard', m: !!c.marine } : { k: 'f', r: c.role, w: c.weight || null, m: !!c.marine });
const write = process.argv.includes('--write');

function check(d) { const a = B.analyse(d, d.escort || B.analyse(d, 2).escort ? 2 : 1); return { ok: a.used <= a.capacity + 1e-9 && !a.errors.length, a }; }
function tryStep(d, f) { const snap = JSON.stringify(d.hull); f(d.hull); if (check(d).ok) return true; d.hull = JSON.parse(snap); return false; }
function fill(d, carrier) {
  // spend what is left on point defence and the main gun, in that order for carriers and the reverse otherwise
  const gun = () => (d.hull.weapons || []).filter(w => DIRECT(w.type) && w.af > 0).sort((a, b) => b.af - a.af)[0];
  const steps = [h => { h.pd = (h.pd | 0) + 1; }, h => { const w = (h.weapons || []).filter(w => DIRECT(w.type) && w.af > 0).sort((a, b) => b.af - a.af)[0]; if (!w) throw 0; w.af++; }];
  if (!carrier && gun()) steps.reverse();
  for (let k = 0; k < 200; k++) {
    let moved = false;
    for (const s of steps) { try { if (tryStep(d, s)) { moved = true; break; } } catch (e) { /* no gun */ } }
    if (!moved) break;
  }
}
const report = [];
for (const f of fs.readdirSync(DIR).filter(f => f.endsWith('.json'))) {
  const file = path.join(DIR, f), p = JSON.parse(fs.readFileSync(file, 'utf8'));
  let changed = 0;
  for (const d of p.designs) {
    if (d.sectioned || !d.hull || !B.flightsBays(d.hull.craft || [])) continue;
    const n = B.analyse(d, 2).escort ? 2 : 1;
    const before = B.analyse(d, n), oldCraft = d.hull.craft.map(c => ({ ...c }));
    const first = (d.notes || '').split('.')[0].toLowerCase();
    const carrier = /carrier/.test(first) || !!d.platform || d.name === 'Aerie';
    if (carrier) {
      // add bays in the carrier's own mix: always the role furthest below its share of the original wing
      const orig = {}; for (const c of oldCraft) orig[key(c)] = (orig[key(c)] || 0) + 1;
      const cur = { ...orig }, proto = {}; for (const c of oldCraft) proto[key(c)] = c;
      for (let k = 0; k < 50; k++) {
        const room = check(d).a; const spare = room.capacity - room.used;
        const cand = Object.keys(orig).filter(t => B.bayCost(proto[t]).mass <= spare + 1e-9)
          .sort((a, b) => cur[a] / orig[a] - cur[b] / orig[b] || oldCraft.findIndex(c => key(c) === a) - oldCraft.findIndex(c => key(c) === b));
        if (!cand.length) break;
        const t = cand[0]; d.hull.craft.push({ ...proto[t] });
        if (!check(d).ok) { d.hull.craft.pop(); break; }
        cur[t]++;
      }
    }
    fill(d, carrier);
    const after = B.analyse(d, n);
    const added = d.hull.craft.length - oldCraft.length;
    report.push({ pack: p.name.split(' ')[0], name: d.name, bays: `${B.flightsBays(oldCraft)} to ${B.flightsBays(d.hull.craft)}`, added: d.hull.craft.slice(oldCraft.length).map(c => c.kind === 'gunship' ? c.size + ' gunship' : (c.weight ? c.weight + ' ' : '') + B.ROLES[c.role].name.toLowerCase()).join(', '), pts: `${before.pts} to ${after.pts}`, mass: `${after.used}/${after.capacity}`, errors: after.errors.join('; ') });
    changed++;
  }
  if (write && changed) fs.writeFileSync(file, JSON.stringify(p, null, 1) + '\n');
}
for (const r of report) console.log(`${r.pack.padEnd(9)} ${r.name.padEnd(13)} bays ${r.bays.padEnd(8)} pts ${r.pts.padEnd(9)} mass ${r.mass.padEnd(9)} ${r.added ? '+ ' + r.added : ''}${r.errors ? ' ERRORS ' + r.errors : ''}`);
