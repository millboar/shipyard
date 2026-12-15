/* Several fleet lists per faction, so faction balance isn't set by a handful of lopsided matchups.

   node tools/sim/lists.js build                  writes tools/sim/lists.json (5 lists per official faction)
   node tools/sim/lists.js run 20 [part] [parts]  every list against every other faction's lists, 20 games a seat;
                                                  one JSON line per pairing on stdout
   node tools/sim/lists.js report out1 out2 ...   faction and list averages from run output

   Lists use only designs the simulator models fully: no optional rules except Boarding (played since
   13 December 2026; BOARD=0 turns it off), no assault ships (kept out so the lists stay as they were), no mine layers,
   no titans; escorts with long-range sensors only as cruisers' company, never as filler. Every list totals 1470 to 1500 with no unit over 600, like the sample fleets. */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('./sim.js'), B = sim.B;
const ROOT = path.join(__dirname, '..', '..'), FILE = path.join(__dirname, 'lists.json');
const FACTIONS = ['meridian-directorate', 'kestrel-free-systems', 'veyr-ascendancy', 'thalassan-communion', 'solarian-remnant', 'vantage-consortium', 'peacekeepers', 'aurelian-synod'];
const SHORT = { 'meridian-directorate': 'Meridian', 'kestrel-free-systems': 'Kestrel', 'veyr-ascendancy': 'Veyr',
  'thalassan-communion': 'Thalassan', 'solarian-remnant': 'Solarian', 'vantage-consortium': 'Vantage', 'peacekeepers': 'Peacekeepers', 'aurelian-synod': 'Aurelian' };
const pack = id => JSON.parse(fs.readFileSync(path.join(ROOT, 'official', id + '.json')));

const CAP = ['Battleship', 'Dreadnought', 'Battlecruiser', 'Command ship', 'Superdreadnought'];
const CRU = ['Heavy cruiser', 'Light cruiser', 'Patrol cruiser', 'Escort cruiser', 'Artillery ship', 'Fleet tender'];
const CAR = ['Fleet carrier', 'Strike carrier', 'Light carrier', 'Escort carrier', 'Super carrier'];
const LO = 1470, HI = 1500, UNIT_MAX = 600;

let s = 1;
const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const pick = a => a[Math.floor(rnd() * a.length)];
const range = (a, b) => a + Math.floor(rnd() * (b - a + 1));

function usable(d) {
  if (d.sectioned || d.type === 'Assault ship') return false;
  if ((d.hull.weapons || []).some(w => w.type === 'mine')) return false;
  return B.optionalRules(d).every(r => r.rule === 'Boarding' || techOK(d, r));
}
/* Tech levels: the simulator plays them (the engine prices them). Allowed only for a faction whose every hull shares one
   tech level (the Aurelian Synod, all Advanced, 14 December 2026), so the other factions' lists stay as they were. */
const ALL_TECH = ['Aurelian Synod'];
function techOK(d, r) { return r.rule === 'Tech levels' && ALL_TECH.includes(d.faction); }

/* A template says how many ships to draw from each pool before filling with escort squadrons. */
const TEMPLATES = {
  line:     { CAP: [1, 2], CRU: [2, 3], CAR: [0, 0], esc: [1, 3] },
  cruisers: { CAP: [0, 0], CRU: [5, 7], CAR: [0, 0], esc: [0, 2] },
  escorts:  { CAP: [0, 0], CRU: [0, 1], CAR: [0, 0], esc: [4, 6] },
  carrier:  { CAP: [0, 1], CRU: [1, 2], CAR: [1, 2], esc: [1, 3] },
};

function build(id) {
  const p = pack(id), ds = p.designs.filter(usable);
  const pts = (d, n) => B.analyse(d, n).pts;
  const pool = types => ds.filter(d => types.includes(d.type) && pts(d, 1) <= UNIT_MAX);
  // escorts with long-range sensors earn nothing in a pitched battle without electronic warfare, so they stay out of the filler
  const esc = ds.filter(d => B.analyse(d, 2).escort && !d.hull.sys.lrs);
  const lists = [{ name: 'sample', units: p.fleets[0].units.map(u => ({ design: u.design, n: u.n })) }];
  for (const [name, t] of Object.entries(TEMPLATES)) {
    s = 7919 * (FACTIONS.indexOf(id) + 1) + name.length * 131;
    let best = null;
    for (let tries = 0; tries < 20000 && !best; tries++) {
      const units = [], count = {};
      const add = (d, n) => { units.push({ design: d.id, n }); count[d.id] = (count[d.id] || 0) + 1; };
      let short = false;
      for (const [k, types] of [['CAP', CAP], ['CRU', CRU], ['CAR', CAR]]) {
        const P = pool(types), want = range(...t[k]); if (!want) continue;
        if (!P.length) { short = true; continue; }
        for (let i = want; i > 0; i--) { const d = pick(P); if ((count[d.id] || 0) < 2) add(d, 1); }
        if (t[k][0] && !units.some(u => types.includes(ds.find(d => d.id === u.design).type))) short = true;
      }
      if (short) continue;
      for (let i = range(...t.esc); i > 0; i--) { const d = pick(esc); if ((count[d.id] || 0) < 2) add(d, range(2, 6)); }
      const total = () => units.reduce((a, u) => a + pts(ds.find(d => d.id === u.design), u.n), 0);
      let T = total();
      // trim or grow the last escort squadron to land in the window
      for (let k = units.length - 1; k >= 0 && (T < LO || T > HI); k--) {
        const d = ds.find(x => x.id === units[k].design); if (!B.analyse(d, 2).escort) continue;
        for (let n = 2; n <= 6; n++) { const T2 = T - pts(d, units[k].n) + pts(d, n); if (T2 >= LO && T2 <= HI) { units[k].n = n; T = T2; break; } }
      }
      if (T >= LO && T <= HI && units.every(u => pts(ds.find(d => d.id === u.design), u.n) <= UNIT_MAX)) best = { name, units, total: T };
    }
    if (best) lists.push(best); else console.error(SHORT[id], name, 'no list found');
  }
  return lists.map(l => ({ ...l, total: l.units.reduce((a, u) => a + pts(p.designs.find(d => d.id === u.design), u.n), 0) }));
}

function load() {
  const L = JSON.parse(fs.readFileSync(FILE));
  const out = [];
  for (const id of FACTIONS) {
    const p = pack(id);
    for (const l of L[id]) out.push({ faction: SHORT[id], name: l.name, total: l.total,
      fleet: l.units.map(u => ({ design: p.designs.find(d => d.id === u.design), n: u.n })) });
  }
  return out;
}

const mode = process.argv[2];
if (mode === 'build') {
  // lists.js build [faction id ...]: rebuild only those factions and keep the rest of lists.json as it is
  const only = process.argv.slice(3), L = only.length && fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE)) : {};
  for (const id of FACTIONS) if (!only.length || only.includes(id)) L[id] = build(id);
  fs.writeFileSync(FILE, JSON.stringify(L, null, 1) + '\n');
  for (const id of FACTIONS) {
    const p = pack(id), name = x => p.designs.find(d => d.id === x).name;
    for (const l of L[id]) console.log(SHORT[id].padEnd(10), l.name.padEnd(9), l.total, l.units.map(u => name(u.design) + (u.n > 1 ? ' x' + u.n : '')).join(', '));
  }
} else if (mode === 'run') {
  const N = +process.argv[3] || 20, part = +(process.argv[4] || 0), parts = +(process.argv[5] || 1);
  const all = load(); let k = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    if (all[i].faction === all[j].faction) continue;
    if (k++ % parts !== part) continue;
    let m = 0, w = 0, l = 0;
    for (let n = 0; n < N; n++) {
      const seed = 1000 + n * 131 + i * 7919 + j * 104729;
      sim.setSeed(seed); const a = sim.play(all[i].fleet, all[j].fleet);
      sim.setSeed(seed); const b = sim.play(all[j].fleet, all[i].fleet);
      m += (a.vp[0] - a.vp[1]) + (b.vp[1] - b.vp[0]);
      w += (a.result === 0) + (b.result === 1); l += (a.result === 1) + (b.result === 0);
    }
    console.log(JSON.stringify({ a: all[i].faction + ' ' + all[i].name, b: all[j].faction + ' ' + all[j].name, m: +(m / (2 * N)).toFixed(1), w, l, g: 2 * N }));
  }
} else if (mode === 'report') {
  const rows = process.argv.slice(3).flatMap(f => fs.readFileSync(f, 'utf8').split('\n').filter(x => x.startsWith('{')).map(JSON.parse));
  const M = {}; const add = (x, y, v) => { (M[x] = M[x] || {})[y] = v; };
  for (const r of rows) { add(r.a, r.b, r.m); add(r.b, r.a, -r.m); }
  const lists = Object.keys(M).sort(), fac = x => x.split(' ')[0], facs = [...new Set(lists.map(fac))];
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const listAvg = Object.fromEntries(lists.map(x => [x, avg(Object.values(M[x]))]));
  const facAvg = Object.fromEntries(facs.map(f => [f, avg(lists.filter(x => fac(x) === f).flatMap(x => Object.values(M[x])))]));
  console.log('Faction margins (VP a game, every list against every other faction\'s lists):');
  for (const f of facs.sort((a, b) => facAvg[b] - facAvg[a])) {
    const ls = lists.filter(x => fac(x) === f).map(x => listAvg[x]);
    console.log('  ' + f.padEnd(10), (facAvg[f] >= 0 ? '+' : '') + facAvg[f].toFixed(0).padStart(4), '  lists ' + Math.min(...ls).toFixed(0) + ' to ' + Math.max(...ls).toFixed(0));
  }
  console.log('Lists:');
  for (const x of lists.sort((a, b) => listAvg[b] - listAvg[a])) {
    const v = Object.values(M[x]);
    console.log('  ' + x.padEnd(20), (listAvg[x] >= 0 ? '+' : '') + listAvg[x].toFixed(0).padStart(4), '  worst ' + Math.min(...v).toFixed(0), ' best ' + Math.max(...v).toFixed(0));
  }
  // how much of the spread is faction, list within faction, and matchup
  let tot = 0, byFac = 0, byList = 0, n = 0;
  for (const r of rows) {
    const pf = facAvg[fac(r.a)] - facAvg[fac(r.b)], pl = listAvg[r.a] - listAvg[r.b];
    tot += r.m * r.m; byFac += (r.m - pf) ** 2; byList += (r.m - pl) ** 2; n++;
  }
  console.log(`Share of the spread across ${n} pairings explained by faction strength ${(1 - byFac / tot).toFixed(2)}, by list strength ${(1 - byList / tot).toFixed(2)}; the rest is matchups.`);
} else if (mode === 'candidates') {
  // node lists.js candidates <faction id> [count]: candidate sample fleets, one JSON line each.
  // Meridian and Kestrel use only the ships printed in the Fleet Manual; the others any design the lists may use,
  // core rules only except the Veyr (Boarding is their identity) and the Aurelians (Advanced tech on every hull).
  const id = process.argv[3], count = +(process.argv[4] || 40), p = pack(id);
  const BOOK = { 'meridian-directorate': ['Sovereign', 'Bastion', 'Warden', 'Lancer', 'Picket'], 'kestrel-free-systems': ['Aerie', 'Talon', 'Harrier', 'Corsair', 'Swift'] };
  const ds = p.designs.filter(d => usable(d) && (BOOK[id] ? BOOK[id].includes(d.name) : (id === 'veyr-ascendancy' || B.optionalRules(d).every(r => techOK(d, r)))));
  const pts = (d, n) => B.analyse(d, n).pts, isEsc = d => B.analyse(d, 2).escort;
  // DDCAP=4 keeps destroyer squadrons (14 mass or more) to 4 ships, for a possible cap on squadron size
  const maxN = d => (d.mass >= 14 && process.env.DDCAP ? +process.env.DDCAP : 6);
  const singles = ds.filter(d => !isEsc(d) && pts(d, 1) <= UNIT_MAX), escs = ds.filter(d => isEsc(d) && !d.hull.sys.lrs);
  const seen = new Set(), out = [];
  const key = units => units.map(u => u.design + ':' + u.n).sort().join(',');
  const push = units => { const T = units.reduce((a, u) => a + pts(ds.find(d => d.id === u.design) || p.designs.find(d => d.id === u.design), u.n), 0); const k = key(units);
    if (T >= LO && T <= HI && !seen.has(k)) { seen.add(k); out.push({ units, total: T }); } };
  push(p.fleets[0].units.map(u => ({ design: u.design, n: u.n })));
  s = 104729 * (FACTIONS.indexOf(id) + 1);
  for (let tries = 0; tries < 200000 && out.length < count; tries++) {
    const units = [], c = {};
    for (let i = range(3, 8); i > 0; i--) { const d = pick(singles); if ((c[d.id] || 0) < 3) { units.push({ design: d.id, n: 1 }); c[d.id] = (c[d.id] || 0) + 1; } }
    for (let i = range(1, 4); i > 0; i--) { const d = pick(escs); if ((c[d.id] || 0) < 2) { units.push({ design: d.id, n: range(2, maxN(d)) }); c[d.id] = (c[d.id] || 0) + 1; } }
    let T = units.reduce((a, u) => a + pts(ds.find(d => d.id === u.design), u.n), 0);
    for (let k = units.length - 1; k >= 0 && (T < LO || T > HI); k--) { const d = ds.find(x => x.id === units[k].design); if (!isEsc(d)) continue;
      for (let n = 2; n <= maxN(d); n++) { const T2 = T - pts(d, units[k].n) + pts(d, n); if (T2 >= LO && T2 <= HI) { units[k].n = n; T = T2; break; } } }
    push(units);
  }
  for (const c of out) console.log(JSON.stringify(c));
} else if (mode === 'score') {
  // node lists.js score <faction id> <candidates file> games [part parts]: each candidate against every other faction's lists
  const id = process.argv[3], file = process.argv[4], N = +(process.argv[5] || 6), part = +(process.argv[6] || 0), parts = +(process.argv[7] || 1);
  const p = pack(id), opp = load().filter(l => l.faction !== SHORT[id]);
  const cands = fs.readFileSync(file, 'utf8').split('\n').filter(x => x.startsWith('{')).map(JSON.parse);
  cands.forEach((c, ci) => {
    if (ci % parts !== part) return;
    const fleet = c.units.map(u => ({ design: p.designs.find(d => d.id === u.design), n: u.n }));
    const ms = opp.map((o, j) => { let m = 0; for (let n = 0; n < N; n++) { const seed = 1000 + n * 131 + j * 7919;
      sim.setSeed(seed); const a = sim.play(fleet, o.fleet); sim.setSeed(seed); const b = sim.play(o.fleet, fleet); m += (a.vp[0] - a.vp[1]) + (b.vp[1] - b.vp[0]); } return m / (2 * N); });
    const avg = ms.reduce((a, b) => a + b, 0) / ms.length, worst = Math.min(...ms), w = ms.indexOf(worst);
    console.log(JSON.stringify({ ci, total: c.total, avg: Math.round(avg), worst: Math.round(worst), worstVs: opp[w].faction + ' ' + opp[w].name, best: Math.round(Math.max(...ms)), over500: ms.filter(x => x < -500).length,
      fleet: c.units.map(u => p.designs.find(d => d.id === u.design).name + (u.n > 1 ? ' x' + u.n : '')).join(', ') }));
  });
} else {
  console.log('usage: lists.js build | run games [part parts] | report files... | candidates faction [count] | score faction file games [part parts]');
}
