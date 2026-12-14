/* Battlefleet Commander battle simulator (rules 1.4).
   Plays two fleets of Shipyard designs against each other on a 72 x 48 inch table, Pitched battle style,
   with plotted movement, arcs, defence modifiers, ordered ship fire, ordnance and small craft.
   Built for balancing: it answers "is this design, weapon or system worth its points?" by playing
   thousands of games. It is a model, not the game: see README.md for what it leaves out. */
'use strict';
const B = require('../../src/engine.js');

// ---------- random numbers (seedable, so runs can be repeated) ----------
let seed = 1;
function rng() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const setSeed = s => { seed = s >>> 0 || 1; };
// Electronic warfare (optional module): null = not in play. Variants:
//   rules:  the module as adopted 8 December 2026 (rules 1.6): firing or launching reveals a blip at the end of
//           the Fire phase; stealth makes scans 2 harder (4 while running dark); a revealed stealth ship that ran
//           dark and ends the turn more than 24 inches from every enemy unit becomes a blip again
//   before: the module as first written (stealth counted only while running dark; revealed was permanent;
//           firing did not reveal)
//   reveal: before, plus firing or launching reveals
const EW_VARIANTS = { rules: { fireReveals: true, lit: true, fade: true }, before: { fireReveals: false, lit: false, fade: false }, reveal: { fireReveals: true, lit: false, fade: false } };
let EW = process.env.EW ? EW_VARIANTS[process.env.EW] : null;
// point defence against craft. PD_CRAFT=all: any ship's point defence may fire at craft within 6 inches of it
// (rules to 1.6); PD_CRAFT=self (default from 11 December 2026): only the attacked ship's point defence fires at
// craft attacking it. PD_VS_CRAFT scales that firepower (0.5 = option 1, half point defence against craft).
// CRAFT_AI=old sends craft in one by one as before; the default holds strike craft back to attack together.
const PD_VS_CRAFT = +(process.env.PD_VS_CRAFT || 1);
const PD_CRAFT = process.env.PD_CRAFT || 'self';
const CRAFT_AI = process.env.CRAFT_AI || 'group';
// AI=old keeps the movement and firing behaviour used up to the rules 1.7 review. The default ('range', 11 December
// 2026) plans for the range each ship wins at and uses speed to get there or hold it, keeps formation round area
// shield projectors and tenders, fires reactor overcharge only when it pays, spends combat thrusters, and uses
// command bridges and fire-direction centres as the rules allow.
const AI = process.env.AI || 'range';
let SIDE_AI = null;   // play(..., { ai: { sides: ['range', 'old'] } }) pits the two AIs against each other
// SCEN=deep: fleets enter from the short edges, 68 inches apart. SCEN=obj: three objectives across the centre
// line; from turn 3 each one held at the end of a turn (more uncrippled points within 6 inches) scores 2% of the
// game size, and the AI steers for them. Experiments for the speed review, not rules.
const SCEN = process.env.SCEN || '';
const VFAST = +(process.env.VFAST || 0);
// Rules 1.7 (11 December 2026, Riley's two grades): fast (8 to 11 inches) +1 defence, very fast (12 or more) +2.
// MIDFAST=0 FASTDEF=1 gives the old single fast state (12 or more, +1).
const MIDFAST = process.env.MIDFAST != null ? +process.env.MIDFAST : 8;
const OBJS = () => [{ x: W / 4, y: H / 2 }, { x: W / 2, y: H / 2 }, { x: 3 * W / 4, y: H / 2 }];
const OFF = new Set((process.env.AI_OFF || '').split(',').filter(Boolean));   // switch single parts of the new AI off: move, bear, thr, ocharge, bridge, fdc, decoy
const oldAI = side => (SIDE_AI ? SIDE_AI[side] : AI) === 'old';
const setEW = v => { EW = v ? (typeof v === 'string' ? EW_VARIANTS[v] : v) : null; };
const d6 = () => 1 + Math.floor(rng() * 6);
// a re-roll's dice: their own stream (keyed by turn, target and a counter), so the game's other rolls stay the same
function altDice(game, a, b) {
  let t = (game.turn * 7919 + (a | 0) * 104729 + String(b).length * 31 + (game.altN = (game.altN || 0) + 1) * 2654435761) | 0;
  const r = () => { t = t + 0x6D2B79F5 | 0; let k = Math.imul(t ^ t >>> 15, 1 | t); k = k + Math.imul(k ^ k >>> 7, 61 | k) ^ k; return ((k ^ k >>> 14) >>> 0) / 4294967296; };
  return [1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)];
}
// event log for the battle viewer: play(..., { log: true }) or playSteps() fill game.log; batch runs leave it off
const LOG = (game, e) => { if (game && game.log) { e.turn = game.turn; game.log.push(e); } };
const d3 = () => 1 + Math.floor(rng() * 3);

// ---------- damage chart (Appendix B, columns 1 to 24) ----------
const CHART = [[0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,2,2,2,2],[0,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,2,2,2,2,2,2,2],
  [0,0,0,1,1,1,1,1,1,2,2,2,2,2,2,3,3,3,3,3,3,4,4,4],[0,0,1,1,1,1,1,2,2,2,2,2,2,2,3,3,3,3,3,4,4,4,4,4],
  [0,1,1,1,1,1,2,2,2,2,2,3,3,4,4,4,4,4,5,5,5,5,5,6],[1,1,1,1,2,2,2,2,2,2,3,3,4,4,4,4,5,5,5,5,5,5,6,6]];
const chart = (c, die) => CHART[die - 1][Math.min(24, c) - 1];

// ---------- geometry ----------
const W = 72, H = 48;
const rad = a => a * Math.PI / 180;
const norm = a => { a %= 360; if (a > 180) a -= 360; if (a <= -180) a += 360; return a; };
const snap = v => Math.round(v * 1e6) / 1e6;   // keeps both sides' rounding identical at arc and range edges
const dist = (a, b) => snap(Math.hypot(a.x - b.x, a.y - b.y));
const bearing = (from, to) => Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
function arcOf(ship, other) {           // which of ship's arcs other is in
  const r = snap(norm(bearing(ship, other) - ship.hd));
  if (Math.abs(r) <= 45) return 'fore';
  if (Math.abs(r) >= 135) return 'aft';
  return r > 0 ? 'port' : 'stbd';
}
const inSpinal = (ship, other) => Math.abs(snap(norm(bearing(ship, other) - ship.hd))) <= 22.5;

// ---------- weapons ----------
const LAUNCHERS = ['missile', 'smart', 'nuclear'];
function bandFor(type, r) {             // multiplier for this weapon at range r, or 0 if it cannot fire
  const W_ = B.WEAPONS[type];
  if (type === 'siege') return r > 18 && r <= 60 ? 2 : 0;
  if (type === 'torpedo') return r <= 30 ? 3 : 0;
  if (type === 'swarm') return r <= 18 ? 3 : 0;
  if (type === 'plasma') return r <= 12 ? 6 : r <= 18 ? 2 : 0;
  const R = parseInt(W_.range, 10);
  if (r > R) return 0;
  return r <= 12 ? 3 : r <= 24 ? 2 : 1;
}
const MAXR = t => t === 'siege' ? 60 : LAUNCHERS.includes(t) ? 48 : t === 'plasma' ? 18 : parseInt(B.WEAPONS[t].range, 10) || 0;

// ---------- building units from Shipyard designs ----------
let UID = 0;
// mines (13 December 2026): mine layer groups lay markers on their ship's path; MINES=0 leaves them out as before
const MINES = process.env.MINES !== '0';
let MID = 0;
function makeSection(h, sectionArc) {
  return {
    arc: sectionArc, S: h.S, abl: h.abl || 0, ablMax: h.abl || 0, A: h.A, Sh: h.Sh, prow: !!h.prow, pd: h.pd || 0,
    groups: h.groups.filter(g => g.type !== 'mine').map(g => ({ type: g.type, af: g.af, arcs: g.arcs, spinal: g.spinal, cd: 0, shots: 0 })),
    layers: MINES ? h.groups.filter(g => g.type === 'mine').map(g => ({ af: g.af, marks: [] })) : [],
    sys: h.sys || {}, dmg: 0, wh: 0, crits: {}, dead: false, pdUsed: false,
    mPer: h.marines | 0, btorp: h.btorp | 0, boarders: 0, bSide: -1, bRow: -1,
  };
}
// rows of the structure track: one per ship in an escort squadron, one for any other hull. Each row keeps its own
// crew teams (icons in the last box and every fourth box back) and marine teams (icons two boxes before the last,
// then every fourth box back); a marked box takes its icon's team with it, and teams lost in boarding fights or sent
// across come off the row as well
function initRows(u, s) {
  const per = u.escort ? u.shipS : s.S, n = u.escort ? u.n : 1;
  s.rows = Array.from({ length: n }, () => ({ S: per, crew: crewIcons(per, 0), m: Math.min(s.mPer, marineIcons(per, 0, s.mPer)) }));
}
function makeUnit(design, n, side) {
  const r = B.analyse(design, n), id = ++UID;
  const esc = !!r.escort, k = esc ? r.n : 1;
  const sections = r.hulls.map(h => {
    const hd = r.sectioned ? design.sections[h.arc] : design.hull;
    const s = makeSection({ ...h, prow: !!hd.prow, sys: hd.sys || {} }, r.sectioned ? h.arc : null);
    if (esc) { s.S *= k; s.abl *= k; s.ablMax *= k; s.pd *= k; s.btorp *= k; s.groups.forEach(g => { g.af *= k; }); s.layers.forEach(l => { l.af *= k; }); }
    return s;
  });
  const hull = r.sectioned ? design.sections.aft : design.hull;
  const craft = [];
  for (const s of (r.sectioned ? ['fore', 'port', 'stbd', 'aft'].map(a => design.sections[a]) : [design.hull]))
    for (const c of (s.craft || [])) for (let j = 0; j < k; j++) craft.push({ ...B.craftStats(c), role: c.kind === 'gunship' ? 'gunship' : c.role, kind: c.kind, marine: !!c.marine && (c.kind === 'gunship' || c.role === 'assault') });
  const per = Math.floor(r.pts / k), extra = r.pts - per * k;
  return {
    id, side, name: design.name, design, pts: r.pts, n: k, escort: esc, titan: !!r.titan || r.cls && r.cls.group === 'Titan', platform: !!design.platform,
    sectioned: !!r.sectioned, sections, shipS: esc ? r.hulls[0].S : null, E: r.E | 0, agileThr: !!hull.agile, FC: r.FC || 1,
    handling: r.handling || [2, 3], group: r.cls ? r.cls.group : 'Cruiser',
    shipVals: Array.from({ length: k }, (_, j) => per + (j < extra ? 1 : 0)),
    sys: Object.assign({}, ...sections.map(s => s.sys)),
    hangar: craft.map(c => ({ ...c, state: 'aboard', ready: true })), maxBays: craft.reduce((a, c) => a + (c.kind === 'gunship' ? 2 : 1), 0),
    spares: (hull.spareFlights | 0) * k, spareTpl: craft.filter(c => c.kind !== 'gunship')[0] || null,
    x: 0, y: 0, hd: 90, v: 0, moved: 0, spare: 0, fast: false, slow: false, stat: false,
    dead: false, withdrawn: false, fired: false, attacks: 0, stun: 0, overUsed: false,
    hidden: true, dark: false, revealNow: false, captured: false,
  };
}
function makeUnitFull(design, n, side) { const u = makeUnit(design, n, side); for (const s of u.sections) initRows(u, s); return u; }

// ---------- unit state helpers ----------
const S = u => u.sections.reduce((a, s) => a + s.S, 0);
const sLeft = s => s.S - s.dmg;
const crossed = s => Math.min(s.S, Math.floor(s.wh / 2));
const shipsLeft = u => u.escort ? Math.max(0, Math.ceil(sLeft(u.sections[0]) / u.shipS)) : 1;
const alive = u => !u.dead && !u.withdrawn && !u.reserve;   // a unit held in FTL reserve is not on the table
function boxesLeft(u, s) {
  let left = s.S - crossed(s);
  if (u.stun && left > 0) left = Math.max(1, left - u.stun);
  return left;
}
function sectionFacing(u, attacker) {   // titans: the section facing the attacker; otherwise the only section
  if (!u.sectioned) return u.sections[0];
  const arc = arcOf(u, attacker);
  let s = u.sections.find(x => x.arc === arc);
  if (!s || s.dead) s = u.sections.filter(x => !x.dead).sort((a, b) => sLeft(b) - sLeft(a))[0];
  return s;
}
function shieldsOf(u, s, game) {
  if (s.crits.shields || u.dark) return 0;
  if (u.arriving && u.arriving === game.turn) return 0;   // arrived from FTL this turn
  let sh = s.Sh;
  // area shield projectors within 6 inches (not its own ship), max 4, bonuses don't add
  if (game.asp.some(p => p !== u && p.side === u.side && alive(p) && !p.sections.some(x => x.crits.shields && x.sys.asp) && dist(p, u) <= 6)) sh = Math.min(4, Math.max(1, sh + 1));
  if (!s.sys.hardened && u.attacks >= (lineMate(u, game) ? 3 : 2)) sh -= 1;
  return Math.max(0, sh);
}
// Escort screen: a friendly escort within 3 inches of the ship and closer to the attacker (SCREEN_RULE tests variants:
// '6' within 6 inches, 'any' within 3 inches on any side, 'nofast' as written but escorts keep the fast bonus)
const SCREEN_RULE = process.env.SCREEN_RULE || '';
const screened = (u, attacker, game) => game.units.some(e => e.side === u.side && e.escort && alive(e) && dist(e, u) <= (SCREEN_RULE === '6' ? 6 : 3) && (SCREEN_RULE === 'any' || dist(e, attacker) < dist(u, attacker)));
function defence(u, s, kind, attacker, game, extra = {}) {
  let A = s.A, Sh = shieldsOf(u, s, game);
  const fromArc = attacker ? arcOf(u, attacker) : 'fore';
  if (s.prow && fromArc === 'fore') A += 2;
  if (fromArc === 'aft') A -= +(process.env.AFT || 1);   // AFT=2: experiment, aft hits ignore 2 armour
  if (['massdriver', 'salvo', 'smart', 'bomber', 'nuke', 'ram'].includes(kind)) Sh = 0;
  if (kind === 'kinetic' || (kind === 'ion' && u.doc !== 'shield')) Sh = Math.max(0, Sh - 1);
  if (u.doc === 'shield' && fromArc === 'aft') Sh = Math.max(0, Sh - 1);
  if (kind === 'lance') A = Math.max(1, A - 1);
  let d = A + Sh;
  const dbl = kind === 'massdriver' ? 2 : 1;
  if (u.escort && kind !== 'scatter') d += 1;
  if (u.agileNow) d += dbl;
  // VFAST=n: experiment with two gradations, fast +1 and very fast (n inches or more) +2; otherwise fast is +FASTDEF
  const noFast = u.escort && game.docSide && game.docSide[u.side] === 'screen' && SCREEN_RULE !== 'nofast';   // Escort screen: your escorts never gain the fast bonus
  if (u.fast && kind !== 'scatter' && !noFast) d += dbl * (VFAST > 0 ? (u.vfast ? 2 : 1) : +(process.env.FASTDEF || 2));
  if (u.mfast && kind !== 'scatter' && !noFast) d += dbl;
  if (u.doc === 'raider' && (u.fast || u.mfast) && kind !== 'scatter') d += 1;   // Raider tactics: 1 more for fast, never doubled
  if (u.doc === 'screen' && attacker && screened(u, attacker, game)) d += 1;
  if (u.slow) d -= 1;
  if (u.stat) d -= 2;
  if (u.titan) d -= 1;
  if (u.platform && u.doc !== 'fortress') d -= 1;
  if (u.torpHalf) d -= 1;   // Torpedo doctrine: a ship that fired torpedoes at half firepower this turn
  if (extra.jam) d += 1;
  if (attacker && attacker.sections && (game.terrain && game.terrain.length || game.wrecks && game.wrecks.length) && (WEAPON_KINDS.has(kind) || kind === 'pd')) d += lof(game, attacker, u).def;
  return Math.max(1, d);
}

// ---------- damage ----------
function crit(u, s, game, precise) {
  // precision strikes (optional rule): an attack made only by small craft picks Shields while they are up and not yet
  // knocked out, otherwise Command if it isn't already, instead of rolling
  let k = null;
  // a player may choose instead: 'command', 'shields' (Command if the ship has no shields) or 'roll' (as normal)
  if (precise === 'command') k = 'command';
  else if (precise === 'shields') k = s.Sh > 0 ? 'shields' : 'command';
  else if (precise && precise !== 'roll') k = s.Sh > 0 && !s.crits.shields ? 'shields' : !s.crits.command ? 'command' : null;
  if (!k) k = ['command', 'targeting', 'surge', 'drives', 'shields', 'fire'][d6() - 1];
  LOG(game, { t: 'crit', u: u.id, sec: s.arc, k });
  if (k === 'surge') return hullHit(u, s, d3() + (u.doc === 'damage' ? 1 : 0), game);
  if (s.crits[k]) return hullHit(u, s, 1, game);
  s.crits[k] = 1;
}
function hullHit(u, s, n, game) {
  const ab = Math.min(s.abl, n); s.abl -= ab; n -= ab;
  const lost0 = u.escort ? u.n - shipsLeft(u) : 0;
  s.dmg = Math.min(s.S, s.dmg + n);
  if (game.wrecks && u.escort) for (let k = lost0; k < u.n - shipsLeft(u); k++) game.wrecks.push({ id: u.id, x: u.x + (k % 2 ? 1.2 : -1.2) * Math.ceil(k / 2) * 0.6, y: u.y - 1.1 * Math.ceil(k / 2), r: baseR(u) });
  if (s.rows) capRows(u, s);
  if (u.escort) {                       // a lost ship takes its guns with it
    const lost = u.n - shipsLeft(u);
    if (crossed(s) < lost * u.shipS) s.wh = Math.max(s.wh, lost * u.shipS * 2);
  }
  if (s.dmg >= s.S && !s.dead) {
    s.dead = true;
    if (!u.sectioned || u.sections.every(x => x.dead)) { u.dead = true; LOG(game, { t: 'destroyed', u: u.id }); if (game.wrecks && !u.escort) game.wrecks.push({ id: u.id, x: u.x, y: u.y, r: baseR(u) }); }
    else LOG(game, { t: 'section', u: u.id, sec: s.arc });
    if (u.sectioned && s.arc === 'aft') u.E = 0;
  }
}
// OLD_DC=1: every crew team worked on every critical hit and a second thermal fire did nothing (before 13 December 2026)
const OLD_DC = process.env.OLD_DC === '1';
const DC_ORDER = ['fire', 'shields', 'targeting', 'drives', 'command'];
// ---------- crew, marines and boarding (optional boarding rules; BOARD=0 turns boarding actions off) ----------
// MOVE=alt: no plotting. Players take turns moving one unit at a time; the initiative winner chooses who moves first
// (the AI always makes the other player go first). Each unit picks its move when it activates, seeing every unit that
// has already moved where it is. A command bridge lets its side move a second unit straight after the first, once a
// turn. Rules from 13 December 2026; MOVE=plot brings back secret simultaneous plotting with opening orders.
const MOVE = process.env.MOVE || 'alt';
const INIT = process.env.INIT || 'tie';   // tie: ties go to the player with fewer units; coin: the old even toss
const MOVE_ORDER = process.env.MOVE_ORDER || 'cheap';   // which own unit an AI moves next: cheap first, or far (furthest from the enemy first)
const BOARD = process.env.BOARD !== '0';
const BOARD_PD = process.env.BOARD_PD !== '0';
const BOARD_W = +(process.env.BOARD_W || 0.2);   // how much the movement AI counts a boarding chance at its end position
const BOFF = new Set((process.env.BOARD_OFF || '').split(',').filter(Boolean));   // test switches: move, ships, torp, gunship, boat   // point defence and flak may fire at assault boats about to board
const crewIcons = (S, dmg) => { let n = 0; for (let b = S; b >= 1; b -= 4) if (b > dmg) n++; return n; };
const marineIcons = (S, dmg, m) => { let n = 0; for (let k = 0, b = S - 2; k < m && b >= 1; k++, b -= 4) if (b > dmg) n++; return n; };
const rowDmg = (u, s, j) => u.escort ? Math.max(0, Math.min(u.shipS, s.dmg - j * u.shipS)) : s.dmg;
function capRows(u, s) {
  s.rows.forEach((r, j) => { const d = rowDmg(u, s, j); r.crew = Math.min(r.crew, crewIcons(r.S, d)); r.m = Math.min(r.m, marineIcons(r.S, d, s.mPer)); });
  const lead = leadRow(u, s);
  if (s.boarders && (s.dead || lead !== s.bRow)) { s.boarders = 0; s.bSide = -1; }   // boarders die with the ship they were on
}
const leadRow = (u, s) => u.escort ? Math.min(u.n - 1, Math.floor(s.dmg / u.shipS)) : 0;
const crewTeams = s => s.rows ? s.rows.reduce((a, r) => a + r.crew, 0) : Math.ceil(sLeft(s) / 4);
const marinesHome = u => u.sections.reduce((a, s) => a + (s.dead || !s.rows ? 0 : s.rows.reduce((q, r) => q + r.m, 0)), 0);
const defenders = (u, s) => { if (!s.rows) return Math.ceil(sLeft(s) / 4); const r = s.rows[leadRow(u, s)]; return r.crew + r.m; };
// the chance that a boarders beat d defenders within T End phases (each team removes an enemy team on a 5 or 6)
const CP = new Map(), BIN = [];
function binom(n) {
  if (BIN[n]) return BIN[n];
  const p = 1 / 3, out = []; let c = 1;
  for (let k = 0; k <= n; k++) { out.push(c * Math.pow(p, k) * Math.pow(1 - p, n - k)); c = c * (n - k) / (k + 1); }
  return (BIN[n] = out);
}
function captureProb(a, d, T) {
  a = Math.min(a, 30); d = Math.min(d, 30);
  if (d <= 0) return 1; if (a <= 0 || T <= 0) return 0;
  const key = a * 10000 + d * 100 + T; if (CP.has(key)) return CP.get(key);
  const A = binom(a), D = binom(d); let p = 0;
  for (let i = 0; i <= a; i++) if (A[i] > 1e-6) for (let j = 0; j <= d; j++) if (D[j] > 1e-6) p += A[i] * D[j] * (i >= d ? 1 : captureProb(a - j, d - i, T - 1));
  CP.set(key, p); return p;
}
// what capturing the boarded part is worth to the captor, beyond what it has already scored
function capVal(t, s) {
  if (t.sectioned) return sLeft(s) * valuePerBox(t) * 1.2;
  if (t.escort) { const k = leadRow(t, s), v = t.shipVals[k], d = rowDmg(t, s, k); return d * 2 >= t.shipS ? v - Math.ceil(v / 2) : v; }
  return t.pts - vpOf(t);
}
const turnsLeft = game => game.turns - game.turn + 1;
// expected value of putting n more teams aboard section s of t this turn
function boardGain(game, side, t, s, n) {
  const mine = s.bSide === side ? s.boarders : 0, T = turnsLeft(game), d = defenders(t, s);
  return (captureProb(mine + n, d, T) - captureProb(mine, d, T)) * capVal(t, s);
}
const boardSection = (t, from) => t.sectioned ? t.sections.filter(x => !x.dead).sort((a, b) => defenders(t, a) - defenders(t, b))[0] : t.sections[0];
function putAboard(game, side, t, s, n, how) {
  if (!n || s.dead) return;
  if (s.bSide !== side) { s.boarders = 0; s.bSide = side; }
  s.boarders += n; s.bRow = leadRow(t, s);
  LOG(game, { t: 'board', side, u: t.id, n, how });
  game.stats[how] = (game.stats[how] || 0) + n; game.stats[how + side] = (game.stats[how + side] || 0) + n;
}
function capture(game, t, s) {
  const by = s.bSide, cv = Math.round(capVal(t, s));
  LOG(game, { t: 'capture', u: t.id, by });
  game.stats.captures = (game.stats.captures || 0) + 1; game.stats['captures' + by] = (game.stats['captures' + by] || 0) + 1;
  game.stats.capturedPts = (game.stats.capturedPts || 0) + cv; game.stats['capturedPts' + by] = (game.stats['capturedPts' + by] || 0) + cv;
  if (t.escort) {   // the lead ship is taken: it counts as lost, and its guns go with it
    const k = leadRow(t, s); s.abl = 0; hullHit(t, s, (k + 1) * t.shipS - s.dmg, game);
  } else { s.abl = 0; hullHit(t, s, sLeft(s), game); if (!t.sectioned) t.captured = true; }
  s.boarders = 0; s.bSide = -1;
}
// End phase boarding fights: every team aboard rolls, attackers and defenders together; defenders lose marines first
function boardingFights(game) {
  for (const t of game.units) if (alive(t)) for (const s of t.sections) {
    if (s.dead || !s.boarders || !s.rows) continue;
    const r = s.rows[leadRow(t, s)];
    let a = s.boarders, d = r.crew + r.m, hitD = 0, hitA = 0;
    const atk = (game.docSide && game.docSide[s.bSide] === 'boarding') || game.units.some(c => c.side === s.bSide && c.duel === t.id) ? 4 : 5, dfd = game.docSide && game.docSide[t.side] === 'boarding' ? 6 : 5;
    for (let i = 0; i < a; i++) if (d6() >= atk) hitD++;
    for (let i = 0; i < d; i++) if (d6() >= dfd) hitA++;
    s.boarders = Math.max(0, a - hitA);
    const fromM = Math.min(r.m, hitD); r.m -= fromM; r.crew = Math.max(0, r.crew - (hitD - fromM));
    game.stats.boardKills = (game.stats.boardKills || 0) + Math.min(d, hitD);
    if (r.crew + r.m <= 0) capture(game, t, s);
    else if (!s.boarders) s.bSide = -1;
  }
}

// one attack: returns hull boxes rolled
function attack(u, attacker, fp, kind, game, opts = {}) {
  if (!alive(u)) return 0;
  if (attacker && attacker.id != null && attacker.sections) (u.hitBy = u.hitBy || new Set()).add(attacker.id);   // for withdrawing units' fire
  const s = sectionFacing(u, attacker || { x: u.x + Math.cos(rad(u.hd)), y: u.y + Math.sin(rad(u.hd)) });
  if (!s) return 0;
  const dfn = defence(u, s, kind, attacker, game, opts);
  let col = Math.floor(fp / dfn) + (opts.colBonus || 0);
  if (attacker && WEAPON_KINDS.has(kind) && (attacker.duel === u.id || (u.duel != null && u.duel === attacker.id))) col += 1;   // a duel: both ways
  if (attacker && attacker.doc && WEAPON_KINDS.has(kind)) {
    const r = dist(attacker, u);
    if (attacker.doc === 'gunnery') col += (r > 24 && !attacker.fast ? 1 : 0) - (r <= 12 ? 1 : 0);
    if (attacker.doc === 'assault') col += (r <= 12 ? 1 : 0) - (r > 24 ? 1 : 0);
  }
  u.attacks++;
  game.stats.attacks++;
  const ev = game.log ? { t: 'attack', from: attacker ? attacker.id : null, src: opts.src || null, rng: attacker ? Math.round(dist(attacker, u)) : null, ...(u.doc === 'screen' && attacker && screened(u, attacker, game) ? { scr: 1 } : {}), u: u.id, sec: s.arc, kind, fp, def: dfn, col: Math.max(0, col), dice: [], hull: 0, weap: 0 } : null;
  if (ev) LOG(game, ev);
  if (col < 1) return 0;
  let hullTot = 0, rolled = false, redo = false;
  while (col > 0 && !s.dead) {
    const c = Math.min(24, col); col -= c;
    let a = d6(), b = d6();
    // the admiral's re-roll of one of a player's attacks (game.rr, from the fire decision): count the player's attacks
    // that roll dice and re-roll the chosen one's dice together, from a separate stream so every other roll is unchanged
    if (!rolled) { rolled = true; const R = game.rr; if (R && attacker && attacker.side === R.side && (ev && (ev.rri = R.i + 1), ++R.i === R.n)) { const A = admReady(game, R.side); if (A) { A.used = true; redo = true; } } }
    if (redo) { const a0 = a, b0 = b; [a, b] = altDice(game, u.id, s.arc); LOG(game, { t: 'reroll', u: attacker.id, tgt: u.id, what: 'attack', from: [a0, b0], to: [a, b] }); }
    if (kind === 'lance' && b > a) [a, b] = [b, a];
    let hb = chart(c, a), wb = chart(c, b);
    if (kind === 'disruptor') { wb += hb; hb = 0; }
    if (hb + wb > 0 && a === b) crit(u, s, game, game.precision && (kind === 'craft' || kind === 'bomber') ? (game.precPick && game.precPick[1 - u.side]) || 'auto' : null);
    if (kind === 'thermal' && hb + wb > 0 && a >= 5) {   // a Fire critical hit: one already burning costs a box instead
      game.stats.thermalFires = (game.stats.thermalFires || 0) + 1;
      if (s.crits.fire && !OLD_DC) hullHit(u, s, 1, game); else s.crits.fire = 1;
    }
    if (ev) { ev.dice.push([a, b]); ev.hull += hb; ev.weap += wb; }
    if (opts.out) opts.out.dmg = (opts.out.dmg || 0) + hb + wb;
    if (hb) hullHit(u, s, hb, game);
    s.wh += wb;
    hullTot += hb;
    if (opts.salvoAF) break;
  }
  if (kind === 'ion' && hullTot) {   // ion markers, at most 3 on a unit per turn (rules 1.6; opts.ionCap or ION_CAP to test others)
    const before = u.stun; u.stun = Math.min(game.ionCap, u.stun + hullTot);
    game.stats.ionPlaced += u.stun - before; game.stats.ionWasted += hullTot - (u.stun - before);
  }
  return hullTot;
}

// ---------- firepower ----------
function groupFP(u, s, g, r, turn) {
  if (s.dead) return 0;
  const half = g.cd === 1 && g.type === 'torpedo' && u.doc === 'torpedo';   // Torpedo doctrine: the turn after firing, at half
  if (g.cd > 0 && !half) return 0;
  if (u.doc === 'carrier' && u.launched && !['flak', 'mine'].includes(g.type)) return 0;   // Carrier doctrine: no fire the turn it launches
  if (u.noFire) return 0;   // rammed or rammer: no fire this turn
  if (LAUNCHERS.includes(g.type) && u.doc === 'missile' && r <= 12) return 0;   // Missile doctrine: no salvos within 12 inches
  if (g.type === 'siege' && u.doc === 'siege') { if (u.fast) return 0; if (r >= 12 && r < 18) r = 18; }   // Siege doctrine: from 12 inches, not when very fast
  if (g.type === 'nuclear' && g.shots) return 0;
  const m = LAUNCHERS.includes(g.type) ? 1 : bandFor(g.type, r);
  if (!m) return 0;
  let af = Math.floor(g.af * boxesLeft(u, s) / s.S) * (g.spinal === 'charged' ? 2 : 1);
  let fp = af * m;
  if (u.sections.some(x => x.crits.targeting) || s.crits.targeting) fp = Math.floor(fp / 2);
  if (half) fp = Math.floor(fp / 2);
  return fp;
}
// ---------- terrain (optional rule) ----------
// round pieces: gas cloud 12 inches across, dust cloud and asteroid field 8, planet 6 (sizes chosen for the Battle page;
// the rules give none). Wrecks are the bases destroyed ships leave.
const TERRAIN_R = { gas: 6, dust: 4, asteroid: 4, planet: 3 };
// length of the segment a-b inside a circle (centre c, radius r)
function segIn(a, b, c, r) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy); if (!L) return Math.hypot(a.x - c.x, a.y - c.y) < r ? 0 : 0;
  const fx = a.x - c.x, fy = a.y - c.y, A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - r * r, D = B * B - 4 * A * C;
  if (D <= 0) return 0;
  const sq = Math.sqrt(D), t1 = Math.max(0, (-B - sq) / (2 * A)), t2 = Math.min(1, (-B + sq) / (2 * A));
  return t2 > t1 ? (t2 - t1) * L : 0;
}
const inside = (p, c, r) => Math.hypot(p.x - c.x, p.y - c.y) < r;
// line of fire from a to t: blocked (planet, or an asteroid field the line passes right through) and the defence it adds
function lof(game, a, t) {
  let def = 0, blocked = null;
  for (const k of game.terrain || []) {
    const len = segIn(a, t, k, k.r); if (!len && !(k.type === 'asteroid' && inside(t, k, k.r))) continue;
    if (k.type === 'planet') blocked = 'a planet';
    else if (k.type === 'asteroid') { if (!inside(a, k, k.r) && !inside(t, k, k.r) && len > 0) blocked = blocked || 'an asteroid field'; else if (inside(t, k, k.r)) def += 2; }
    else if (k.type === 'gas') def += Math.floor(len / 3);
    else if (k.type === 'dust') def += Math.floor(len);
  }
  for (const w of game.wrecks || []) if (w.id !== a.id && w.id !== t.id && Math.hypot(w.x - t.x, w.y - t.y) > 0.01 && Math.hypot(w.x - a.x, w.y - a.y) > 0.01 && segIn(a, t, w, w.r) > 0) def += 1;
  return { def, blocked };
}
// moving through terrain: a d6 per 3 inches inside dust or asteroids and per wreck base crossed (a 1 costs a box); a ship
// that touches a planet is destroyed. Returns the expected boxes lost (for the AI) or applies the rolls.
function terrainHazard(game, u, path, roll) {
  if ((!game.terrain || !game.terrain.length) && (!game.wrecks || !game.wrecks.length)) return 0;
  let rolls = 0, planet = false;
  for (const k of game.terrain || []) {
    let len = 0, touch = false;
    for (let i = 1; i < path.length; i++) { const a = { x: path[i - 1][0], y: path[i - 1][1] }, b = { x: path[i][0], y: path[i][1] }; len += segIn(a, b, k, k.r); if (k.type === 'planet' && segIn(a, b, k, k.r + baseR(u)) > 0) touch = true; }
    if (k.type === 'planet' && (touch || (path.length === 1 && inside({ x: path[0][0], y: path[0][1] }, k, k.r + baseR(u))))) planet = true;
    if (k.type === 'dust' || k.type === 'asteroid') rolls += Math.floor(len / 3);
  }
  for (const w of game.wrecks || []) { let hit = false; for (let i = 1; i < path.length; i++) if (segIn({ x: path[i - 1][0], y: path[i - 1][1] }, { x: path[i][0], y: path[i][1] }, w, w.r) > 0) hit = true; if (hit && w.id !== u.id) rolls++; }
  if (!roll) return planet ? 1e3 : rolls / 6;
  if (planet) { for (const sx of u.sections) if (!sx.dead) hullHit(u, sx, sx.S, game); LOG(game, { t: 'planet', u: u.id }); return 0; }
  let lost = 0; for (let k = 0; k < rolls; k++) if (d6() === 1) lost++;
  if (rolls) LOG(game, { t: 'hazard', u: u.id, rolls, lost });
  if (lost) hullHit(u, u.sections.find(x => !x.dead) || u.sections[0], lost, game);
  return lost;
}
// terrain placement: at least 12 inches from the long edges where units enter, clear of other pieces
function terrainOK(game, k) { return k.y - k.r >= 12 && k.y + k.r <= H - 12 && k.x - k.r >= 0 && k.x + k.r <= W && !(game.terrain || []).some(o => Math.hypot(o.x - k.x, o.y - k.y) < o.r + k.r); }
function randomTerrain(game) {
  const types = ['gas', 'dust', 'asteroid', 'gas', 'dust', 'asteroid', 'planet'];
  for (let n = 0; n < 4; n++) for (let tries = 0; tries < 60; tries++) {
    let type = types[Math.floor(rng() * types.length)]; if (type === 'planet' && game.terrain.some(k => k.type === 'planet')) type = 'gas';   // at most one planet
    const r = TERRAIN_R[type], k = { type, r, x: Math.round(r + rng() * (W - 2 * r)), y: Math.round(12 + r + rng() * (H - 24 - 2 * r)) };
    if (terrainOK(game, k)) { game.terrain.push(k); break; }
  }
}
function bears(u, s, g, t) {
  if (g.type === 'flak' || g.type === 'mine') return false;   // flak fires only at craft and salvos (and has no arcs)
  const G = u._game; if (G && G.terrain && G.terrain.length && lof(G, u, t).blocked) return false;   // no line of fire
  if (g.spinal && g.spinal !== 'none') return inSpinal(u, t);
  const a = arcOf(u, t);
  return g.arcs.includes(a);
}
const valuePerBox = t => (t.aiPts != null ? t.aiPts : t.pts) / Math.max(1, S(t) + t.sections.reduce((a, s) => a + s.ablMax, 0));
function remaining(t) { return t.sections.reduce((a, s) => a + (s.dead ? 0 : sLeft(s) + s.abl), 0); }
// expected boxes of damage (both dice) from firepower fp against defence d
const expBoxes = (fp, d, cb = 0) => { const c = Math.floor(fp / d) + cb; return c >= 1 ? c / 3 : 0; };
// column shifts a doctrine gives a unit's weapon group attacks at range r (Long-range gunnery, Close assault)
const colShift = (u, r, veryFast) => u.doc === 'gunnery' ? (r > 24 && !veryFast ? 1 : 0) - (r <= 12 ? 1 : 0) : u.doc === 'assault' ? (r <= 12 ? 1 : 0) - (r > 24 ? 1 : 0) : 0;

// ---------- movement ----------
function moveState(dist_) { return dist_ === 0 ? 'stat' : dist_ <= 4 ? 'slow' : dist_ < 12 ? 'cruise' : 'fast'; }
const turnCost = st => st === 'stat' || st === 'slow' ? 0.5 : st === 'cruise' ? 1 : 2;
// where turns happen. legs: the move split into equal legs, one more than the turns (rules to 14 December 2026).
// The quarter rules (tested 14 December 2026; q-agile adopted the same day): a moving ship turns only after moving at least a quarter of its speed
// (rounded up to a whole inch) since the start or its last turn. q-noend: the move also ends with at least a quarter
// after the last turn; q-end: a turn may come at the very end; q-agile: only ships with agile thrusters may turn at the end
const TURNS = process.env.TURNS || 'q-agile';   // rules from 14 December 2026: q-agile
const quarter = v => Math.ceil(v / 4);
const endTurnOK = u => TURNS === 'q-end' || (TURNS === 'q-agile' && !!u.agileThr);
function maxTurnsAt(u, v) {
  if (TURNS === 'legs' || v <= 0) return Infinity;
  const n = Math.floor(v / quarter(v));
  return endTurnOK(u) ? n : n - 1;
}
// the places (inches from the start) where k turns can happen: early (swing round, then run), late (run, then swing),
// right at the end where allowed, and equal legs where that is legal
function turnPlaces(u, v, k) {
  if (!k) return [[]];
  if (v <= 0) return [Array(k).fill(0)];
  const q = quarter(v), out = [], seen = new Set();
  const add = at => { if (at[0] < q - 1e-9) return; for (let i = 1; i < k; i++) if (at[i] - at[i - 1] < q - 1e-9) return;
    if (at[k - 1] > v + 1e-9 || (!endTurnOK(u) && v - at[k - 1] < q - 1e-9)) return; const key = at.join(','); if (!seen.has(key)) { seen.add(key); out.push(at); } };
  add(Array.from({ length: k }, (_, i) => (i + 1) * q));
  add(Array.from({ length: k }, (_, i) => v - q - (k - 1 - i) * q));
  if (endTurnOK(u)) add(Array.from({ length: k }, (_, i) => v - (k - 1 - i) * q));
  add(Array.from({ length: k }, (_, i) => v * (i + 1) / (k + 1)));
  return out;
}
function plans(u, extra = 0) {
  // extra: combat thrusters' 2 engine points, for speed or turns, never past top speed or the handling limit
  const out = [], E = u.E + extra, max = 4 * u.E;
  const dvs = new Set([0]);
  for (const f of [1, 0.5]) { dvs.add(Math.round(E * f)); dvs.add(-Math.round(E * f)); }
  if (extra) { dvs.add(u.E); dvs.add(-u.E); }
  if (u.doc === 'line') { for (const d of [...dvs]) if (Math.abs(d) > 2) dvs.delete(d); dvs.add(Math.min(2, E)); dvs.add(-Math.min(2, E)); }   // Line discipline
  if (u.held && u._game && u.held === u._game.turn) { dvs.clear(); dvs.add(-u.v); }   // held by a tractor beam: speed 0
  if (u.platform) return [{ dv: 0, k: 0, dir: 0, rot: 0 }, { dv: 0, k: 0, dir: 0, rot: 45 }, { dv: 0, k: 0, dir: 0, rot: -45 }];
  for (const dv of dvs) {
    const v = u.v + dv; if (v < 0 || v > max) continue;
    if (u.v > max && dv >= 0) continue;
    if (u.held && u._game && u.held === u._game.turn && v !== 0) continue;
    const st = moveState(v), lim = u.handling[0] + (st === 'stat' || st === 'slow' ? 1 : 0);
    for (let k = 0; k <= lim; k++) {
      const cost = Math.abs(dv) + k * turnCost(st);
      if (cost > E + 1e-9 || k > maxTurnsAt(u, v)) break;
      for (const dir of k ? [1, -1] : [0]) {
        if (TURNS === 'legs' || !k) out.push({ dv, k, dir, v, spare: Math.floor(E - cost + 1e-9) });
        else for (const at of turnPlaces(u, v, k)) out.push({ dv, k, dir, v, at, spare: Math.floor(E - cost + 1e-9) });
      }
    }
  }
  return out;
}
// a player's plot: speed change dv and a list of turns; checks it against the rules (engine points, top speed,
// handling limit, combat thrusters once a game) and works out where it ends
function checkPlot(u, plot) {
  const thr = !!plot.thr && !!u.sys.thrusters && !u.thrUsed, E = u.E + (thr ? 2 : 0), max = 4 * u.E;
  const turns = plot.turns || [], dv = plot.dv | 0, v = u.v + dv, st = moveState(v);
  const lim = u.handling[0] + (st === 'stat' || st === 'slow' ? 1 : 0);
  const cost = Math.abs(dv) + turns.length * turnCost(st);
  const out = { v, st, lim, cost, E, thr, turns, dv, spare: Math.floor(E - cost + 1e-9), errors: [] };
  if (u.platform) { if (dv || turns.length > 1 || (turns[0] && Math.abs(turns[0]) > 1 + 1e-9)) out.errors.push('A platform can only turn up to 45 degrees.'); out.v = 0; out.st = 'stat'; out.spare = 0; }
  else {
    if (v < 0) out.errors.push('Speed cannot go below 0.');
    if (u.doc === 'line' && Math.abs(dv) > 2) out.errors.push('Line discipline: speed changes by at most 2 inches a turn.');
    if (u.held && u._game && u.held === u._game.turn && v !== 0) out.errors.push('Held by a tractor beam: speed 0 this turn.');
    if (v > max && dv >= 0) out.errors.push(`Top speed is ${max} inches.`);
    if (u.v > max && dv > -Math.min(E, u.v - max)) out.errors.push('Over top speed: it must slow down.');
    if (turns.length > lim) out.errors.push(`At most ${lim} turns at this speed.`);
    // a turn is up to 45 degrees (turns are stored as a share of 45: +1 is 45 degrees left, -0.5 is 22.5 right)
    if (turns.some(t => !(Math.abs(t) > 0) || Math.abs(t) > 1 + 1e-9)) out.errors.push('Each turn is up to 45 degrees.');
    if (cost > E + 1e-9) out.errors.push(`Needs ${cost} engine points; it has ${E}.`);
    // where the turns come: plot.at holds the inches from the start of the move to each turn; a turn with no place given
    // comes as early as it may (a quarter of the speed, rounded up, after the start or the previous turn)
    if (TURNS !== 'legs' && turns.length && v > 0) {
      const q = quarter(v), k = turns.length, at = [], mx = maxTurnsAt(u, v);
      for (let i = 0; i < k; i++) at.push(plot.at && plot.at[i] != null && isFinite(+plot.at[i]) ? +plot.at[i] : (i ? at[i - 1] : 0) + q);
      out.at = at; out.q = q;
      if (mx < k) out.errors.push(mx <= 0 ? `At ${v}" a ship cannot turn${u.agileThr ? '' : ' (agile thrusters could turn at the end)'}: stop to turn in place, or go faster.`
        : `At ${v}" at most ${mx} turn${mx > 1 ? 's' : ''} fit, ${q}" apart.`);
      else {
        if (at[0] < q - 1e-9) out.errors.push(`The first turn comes after at least ${q}" (a quarter of ${v}", rounded up).`);
        if (at.some((a, i) => i && a - at[i - 1] < q - 1e-9)) out.errors.push(`Turns must be at least ${q}" apart.`);
        if (at[k - 1] > v + 1e-9) out.errors.push(`A turn must come within the ${v}" move.`);
        else if (!endTurnOK(u) && v - at[k - 1] < q - 1e-9) out.errors.push(`Move at least ${q}" after the last turn${u.agileThr ? '' : ' (only agile thrusters may turn at the very end)'}.`);
      }
    }
  }
  out.pose = u.platform ? { x: u.x, y: u.y, hd: norm(u.hd + 45 * (turns[0] || 0)), v: 0, path: [[u.x, u.y]] } : simulateMove(u, { v: Math.max(0, v), turns, at: out.at });
  out.off = out.pose.path.some(offTable);
  return out;
}
// smaller turns around a plan in whole 45-degree turns: the last turn cut to a quarter, half or three quarters, or
// one small turn either way added to a straight move (when engine points and handling allow it)
const FINE = process.env.FINE !== '0', FINE_SHARES = [0.25, 0.5, 0.75];
const fineFor = side => FINE && (process.env.FINE_SIDE == null || +process.env.FINE_SIDE === side);   // test: FINE_SIDE=0 gives smaller turns to one side only
function finePlans(u, p, extra = 0) {
  const out = [];
  if (u.platform) { if (p.rot) for (const sh of [0.5]) out.push({ dv: 0, k: 0, dir: 0, rot: Math.sign(p.rot) * 45 * sh }); return out; }
  if (p.k >= 1) {
    for (const sh of FINE_SHARES) out.push({ ...p, turns: [...Array(p.k - 1).fill(p.dir), p.dir * sh] });
  } else {
    const st = moveState(p.v), lim = u.handling[0] + (st === 'stat' || st === 'slow' ? 1 : 0);
    const cost = Math.abs(p.dv) + turnCost(st), E = u.E + extra;
    if (lim >= 1 && cost <= E + 1e-9 && maxTurnsAt(u, p.v) >= 1) for (const at of (TURNS === 'legs' ? [undefined] : turnPlaces(u, p.v, 1))) for (const d of [1, -1]) for (const sh of FINE_SHARES)
      out.push({ ...p, k: 1, dir: d, turns: [d * sh], at, spare: Math.floor(E - cost + 1e-9) });
  }
  return out;
}
function simulateMove(u, p) {
  if (p.rot != null) return { x: u.x, y: u.y, hd: u.hd + p.rot, v: 0, path: [[u.x, u.y]] };
  // p.turns: a player's own sequence of turns, each a share of 45 degrees (+1 = 45 left, -0.5 = 22.5 right);
  // otherwise k turns of 45 degrees all one way
  const k = p.turns ? p.turns.length : p.k;
  let x = u.x, y = u.y, hd = u.hd; const path = [[x, y]];
  let at = p.at && p.at.length === k ? p.at.map(a => Math.max(0, Math.min(p.v, a))) : null;
  if (!at && TURNS !== 'legs' && k) { const pl = turnPlaces(u, p.v, k); at = pl.length ? pl[pl.length - 1] : null; }
  if (at) {
    let done = 0;
    for (let i = 0; i <= k; i++) {
      const L = (i < k ? at[i] : p.v) - done; done += L;
      if (L > 1e-9) { x += L * Math.cos(rad(hd)); y += L * Math.sin(rad(hd)); path.push([x, y]); }
      if (i < k) hd += 45 * (p.turns ? p.turns[i] : p.dir);
    }
  } else {
    const legs = k + 1, L = p.v / legs;
    for (let i = 0; i < legs; i++) {
      x += L * Math.cos(rad(hd)); y += L * Math.sin(rad(hd)); path.push([x, y]);
      if (i < k) hd += 45 * (p.turns ? p.turns[i] : p.dir);
    }
  }
  return { x: snap(x), y: snap(y), hd: norm(hd), v: p.v, path };
}
// a point is off the table; path points are [x, y] pairs, units and poses have x and y (before 13 December 2026 the
// path check read pt.x of a pair, so it never caught a move that crossed an edge: OLD_EDGE=1 brings that back)
const OLD_EDGE = process.env.OLD_EDGE === '1';
const offTable = pt => { const x = Array.isArray(pt) ? (OLD_EDGE ? undefined : pt[0]) : pt.x, y = Array.isArray(pt) ? (OLD_EDGE ? undefined : pt[1]) : pt.y; return x < 0 || x > W || y < 0 || y > H; };
// from this pose, can the ship still make a legal move next turn? (speed changes by at most its engine, turns as its
// handling allows; a ship that has boxed itself against an edge is forced off the table)
// distance straight ahead from a pose to the table edge
function rayToEdge(p) {
  const dx = Math.cos(rad(p.hd)), dy = Math.sin(rad(p.hd)); let t = 1e9;
  if (dx > 1e-9) t = Math.min(t, (W - p.x) / dx); if (dx < -1e-9) t = Math.min(t, -p.x / dx);
  if (dy > 1e-9) t = Math.min(t, (H - p.y) / dy); if (dy < -1e-9) t = Math.min(t, -p.y / dy);
  return Math.max(0, t);
}
function canStayOn(u, pose) {
  if (u.platform || OLD_EDGE) return true;
  const fake = { ...u, x: pose.x, y: pose.y, hd: pose.hd, v: pose.v != null ? pose.v : u.v };
  const G = u._game, planets = G && G.terrain && G.terrain.some(k => k.type === 'planet');
  for (const p of plans(fake)) { const path = simulateMove(fake, p).path; if ((!path.some(offTable) || (G && exitThrough(G, fake, path))) && !(planets && terrainHazard(G, fake, path, false) >= 100)) return true; }
  return false;
}
// predicted position of an enemy next turn: straight on at current speed
const predict = e => e.movedNow ? { x: e.x, y: e.y, hd: e.hd } : ({ x: e.x + e.v * Math.cos(rad(e.hd)), y: e.y + e.v * Math.sin(rad(e.hd)), hd: e.hd });
function poseThreat(me, pose, st, enemies, game, opts = {}) {
  // what I can deal, and what can be dealt to me, if I end at pose
  let off = 0, def = 0, board = 0;
  const fake = { ...me, x: pose.x, y: pose.y, hd: pose.hd, fast: st === 'fast', vfast: VFAST > 0 && (pose.v || 0) >= VFAST, mfast: MIDFAST > 0 && st === 'cruise' && (pose.v || 0) >= MIDFAST, slow: st === 'slow', stat: st === 'stat', agileNow: me.agileThr && pose.spare >= 1 };
  for (const e of enemies) {
    const ep = opts.noPredict ? e : { ...e, ...predict(e) };
    const r = dist(pose, ep);
    // my offence against e
    let best = 0;
    for (const s of me.sections) for (const g of s.groups) {
      if (!bears(fake, s, g, ep)) continue;
      const fp = groupFP(me, s, g, r);
      if (!fp) continue;
      const k = LAUNCHERS.includes(g.type) ? (g.type === 'smart' ? 2 : 3) * 0.8 : 1;
      best += expBoxes(fp * k, defence(e, sectionFacing(e, fake), g.type, fake, game), LAUNCHERS.includes(g.type) ? 0 : colShift(me, r, fake.fast));
    }
    off = Math.max(off, best * valuePerBox(e) * (game.ew && e.hidden ? 0.5 : 1));
    // e's offence against me (direct fire only)
    let inc = 0;
    for (const s of e.sections) for (const g of s.groups) {
      if (LAUNCHERS.includes(g.type) || !bears(ep, s, g, fake)) continue;
      const fp = groupFP(e, s, g, r);
      if (fp) inc += expBoxes(fp, defence(fake, sectionFacing(fake, ep), g.type, ep, game));
    }
    def += inc * valuePerBox(me);
    // boarding: ending close to an enemy lets marines go across, and lets theirs come over
    if (BOARD && !oldAI(me.side) && !BOFF.has('move') && r <= 6) {
      const near = (r <= 2 ? 1 : (6 - r) / 8) * BOARD_W;
      const mh = marinesHome(me), eh = marinesHome(e);
      if (mh) { const sx = boardSection(e); if (sx && sx.rows) board = Math.max(board, boardGain(game, me.side, e, sx, mh) * near); }
      if (eh) { const sx = boardSection(me); if (sx && sx.rows) def += boardGain(game, e.side, me, sx, eh) * near; }
    }
  }
  return { off: off + board, def };
}
function wantRange(u) {
  let w = 0, tot = 0;
  for (const s of u.sections) for (const g of s.groups) { const m = Math.min(MAXR(g.type), LAUNCHERS.includes(g.type) ? 40 : 99); w += g.af * m; tot += g.af; }
  if (!tot) return u.hangar.length ? 30 : 24;
  return Math.max(6, 0.75 * w / tot);
}
function chooseMove(u, enemies, game) {
  const center = { x: W / 2, y: H / 2 }, want = wantRange(u), late = game.turn >= game.turns - 2;
  let best = null, bs = -Infinity;
  for (const p of plans(u)) {
    const pose = simulateMove(u, p); pose.spare = p.spare;
    if (pose.path.some(offTable)) continue;
    const st = p.rot != null ? 'stat' : moveState(p.v);
    const { off, def } = poseThreat(u, pose, st, enemies, game);
    let sc = off - game.ai.caution * def * (game.ew && u.hidden ? (u.sys.stealth ? 0.3 : 0.7) : 1);
    const near = enemies.reduce((m, e) => Math.min(m, dist(pose, predict(e))), 99);
    sc -= game.ai.approach * Math.abs(near - want) * valuePerBox(u) * 0.1;
    const edge = Math.min(pose.x, W - pose.x, pose.y, H - pose.y);
    if (edge < 4) sc -= (4 - edge) * 0.2 * valuePerBox(u);
    if (late) sc -= game.ai.field * Math.max(0, dist(pose, center) - 15) * 0.05 * valuePerBox(u);
    // keep speed up a little: fast ships are harder to hit and can still turn later
    sc += (st === 'fast' ? 0.05 : 0) * valuePerBox(u);
    if (sc > bs) { bs = sc; best = { p, pose, st }; }
  }
  return best;
}
// ---- range-aware movement (AI 'range') ----
// what a unit expects to gain and lose per turn at each range against one enemy, guns assumed to bear: charged
// spinals, torpedoes and swarm rockets fire every other turn, so they count half
function potFP(u, s, g, r) {
  if (s.dead || ['flak', 'mine'].includes(g.type)) return 0;
  if (g.type === 'nuclear' && g.shots) return 0;
  const m = LAUNCHERS.includes(g.type) ? (r <= 48 ? 1 : 0) : bandFor(g.type, r);
  if (!m) return 0;
  let fp = Math.floor(g.af * boxesLeft(u, s) / s.S) * m;
  if (['torpedo', 'swarm'].includes(g.type)) fp = fp / 2;   // a charged spinal's double shot every other turn already averages its AF
  if (u.sections.some(x => x.crits.targeting)) fp /= 2;
  return fp;
}
// Long-range gunnery: the computer fights at its usual range and takes the column shifts as they come. Chasing the long
// range bonus measured worse (126 games: -132 VP a game chasing it, -32 ignoring it). GUNPREF=full chases it again
const SCREEN_W = process.env.SCREEN_W != null ? +process.env.SCREEN_W : 0;   // measured: screening on purpose costs more than it saves
const gunPref = (u, r) => { const m = process.env.GUNPREF || '0'; if (u.doc !== 'gunnery' || m === 'full') return colShift(u, r); return m === '0' ? 0 : m === 'near' ? (r <= 12 ? -1 : 0) : m === 'far' ? (r > 24 ? 1 : 0) : colShift(u, r); };
// expected value one unit's guns take off another at each range, guns assumed to bear (thermal fires add a box)
function pairGain(u, e, game) {
  const key = u.id + '>' + e.id;
  if (game.xcache.has(key)) return game.xcache.get(key);
  const X = new Float64Array(61), vE = valuePerBox(e), sE = sectionFacing(e, u);
  for (let r = 0; r <= 60; r++) {
    let g = 0;
    for (const s of u.sections) for (const gr of s.groups) {
      const fp = potFP(u, s, gr, r); if (!fp) continue;
      const L = LAUNCHERS.includes(gr.type), k = L ? (gr.type === 'smart' ? 2 : 3) * 0.75 : 1;
      const b = expBoxes(fp * k, defence(e, sE, L ? (gr.type === 'smart' ? 'smart' : 'salvo') : gr.type, null, game), L ? 0 : gunPref(u, r));
      g += b + (gr.type === 'thermal' && fp >= 5 && b > 0.3 ? 0.5 : 0);
    }
    X[r] = Math.min(g, remaining(e)) * vE;
  }
  if (BOARD && !oldAI(u.side) && process.env.BOARD_RANGE === '1') {   // test: the whole fleet counts boarding when picking its range (hurt Veyr fleets)
    const mh = marinesHome(u), sx = mh ? boardSection(e) : null;
    if (sx && sx.rows) { const bg = boardGain(game, u.side, e, sx, mh); for (let r = 0; r <= 4; r++) X[r] += bg * (r <= 2 ? 0.5 : 0.25); }
  }
  game.xcache.set(key, X);
  return X;
}
// the whole fleet's exchange at each range: what my side takes off theirs less what theirs takes off mine, each unit
// shooting an average enemy. Players pick a fighting range for the fleet, not ship by ship
function fleetExchange(side, game) {
  const key = 'F' + side;
  if (game.xcache.has(key)) return game.xcache.get(key);
  const us = game.units.filter(u => u.side === side && alive(u)), them = game.units.filter(u => u.side !== side && alive(u));
  const X = new Float64Array(61), G = new Float64Array(61), L = new Float64Array(61);
  if (us.length && them.length) for (let r = 0; r <= 60; r++) {
    let g = 0, l = 0;
    for (const u of us) { let a = 0; for (const e of them) a += pairGain(u, e, game)[r]; g += a / them.length; }
    for (const e of them) { let a = 0; for (const u of us) a += pairGain(e, u, game)[r]; l += a / us.length; }
    G[r] = g / us.length; L[r] = l / us.length; X[r] = G[r] - game.ai.caution * L[r];
  }
  X.G = G; X.L = L;
  game.xcache.set(key, X);
  return X;
}
const argmaxR = X => { let best = 60, bv = X[60]; for (let r = 59; r >= 2; r--) if (X[r] > bv + 1e-9) { bv = X[r]; best = r; } return best; };
// the range this unit wants: its fleet's, except a ship with no guns of its own (a carrier) stands off out of reach
function exchange(u, e, game) { return fleetExchange(u.side, game); }
function prefRange(u, e, game) {
  const fp = argmaxR(fleetExchange(u.side, game));
  const own = pairGain(u, e, game);
  if (own.some(v => v > 0)) return fp;
  const them = game.units.filter(f => f.side !== u.side && alive(f)), risk = new Float64Array(61);
  for (const f of them) { const g = pairGain(f, u, game); for (let r = 0; r <= 60; r++) risk[r] -= g[r]; }
  return Math.max(fp, argmaxR(risk));
}
const reachNext = (u, v) => Math.min(4 * u.E, v + u.E);
// how much of a ship's firepower will bear on t next turn, after the turns it can make from this pose at this speed
function bearNext(u, pose, t) {
  const st = moveState(pose.v || 0), lim = u.handling[0] + (st === 'stat' || st === 'slow' ? 1 : 0);
  const k = u.platform ? 1 : Math.min(lim, Math.floor(u.E / turnCost(st)), maxTurnsAt(u, pose.v || 0)), r = Math.min(60, Math.round(dist(pose, t)));
  let all = 0, best = 0;
  for (const s of u.sections) for (const g of s.groups) all += potFP(u, s, g, r);
  if (!all) return 1;
  // the best facing it can reach: nose on for spinals and fore guns, side on for broadsides
  for (let i = -k; i <= k; i++) {
    const fake = { ...u, x: pose.x, y: pose.y, hd: norm(pose.hd + 45 * i) };
    let b = 0;
    for (const s of u.sections) for (const g of s.groups) { const fp = potFP(u, s, g, r); if (fp && (LAUNCHERS.includes(g.type) || bears(fake, s, g, t))) b += fp; }
    if (b > best) best = b;
  }
  return best / all;
}
// where the main body of a fleet can be at the end of this move: the median of how close each fighting ship can get to
// its nearest enemy (stand-off ships and platforms left out), and the fleet's centre. Null once the main body is
// engaged (its front is within its fighting range plus 6 inches): from then on ships close as they like
function fleetPace(side, game, pe) {
  const key = 'P' + side; if (game.xcache.has(key)) return game.xcache.get(key);
  const us = game.units.filter(u => u.side === side && alive(u) && !u.platform), them = game.units.filter(u => u.side !== side && alive(u));
  let res = null;
  if (us.length > 1 && them.length) {
    const fighters = us.filter(u => u.sections.some(s => s.groups.some(g => !['flak', 'mine'].includes(g.type))));
    const reach = fighters.map(u => Math.max(0, Math.min(...them.map(e => dist(u, pe(e)))) - reachNext(u, u.v))).sort((a, b) => a - b);
    const pref = argmaxR(fleetExchange(side, game));
    if (reach.length) {
      const front = reach[Math.floor((reach.length - 1) / 2)];
      const cx = us.reduce((a, u) => a + u.x * u.pts, 0) / us.reduce((a, u) => a + u.pts, 0), cy = us.reduce((a, u) => a + u.y * u.pts, 0) / us.reduce((a, u) => a + u.pts, 0);
      const spread = Math.max(12, Math.sqrt(us.reduce((a, u) => a + (u.x - cx) ** 2 + (u.y - cy) ** 2, 0) / us.length) * 1.2);
      res = front > pref + 6 ? { front, cx, cy, spread } : { front: -99, cx, cy, spread: spread + 6 };
    }
  }
  game.xcache.set(key, res); return res;
}
function chooseMoveRange(u, enemies, game, opts = {}) {
  if (!enemies.length) return null;
  const center = { x: W / 2, y: H / 2 }, late = game.turn >= game.turns - 2, vpb = valuePerBox(u);
  const pe = e => opts.noPredict ? e : predict(e);
  // the enemy that matters most this turn: the nearest, unless a much more valuable one is nearly as close
  const e0 = enemies.map(e => [e, dist(u, pe(e)) - e.pts / 60]).sort((a, b) => a[1] - b[1])[0][0];
  const X = exchange(u, e0, game), pref = prefRange(u, e0, game), ePref = prefRange(e0, u, game);
  const eV = reachNext(e0, e0.v);
  // friends worth keeping near: an area shield projector's bubble, a tender's repair range
  const friends = game.units.filter(f => f !== u && f.side === u.side && alive(f));
  const hurt = friends.filter(f => f.sections.some(s => !s.dead && s.dmg > 0)).sort((a, b) => b.sections.reduce((x, s) => x + s.dmg, 0) * valuePerBox(b) - a.sections.reduce((x, s) => x + s.dmg, 0) * valuePerBox(a))[0];
  const pace = OFF.has('cohesion') || oldAI(u.side) ? null : fleetPace(u.side, game, pe);
  const score = (p, thr) => {
      const pose = simulateMove(u, p); pose.spare = thr ? 0 : p.spare;
      if (pose.path.some(offTable)) return exitThrough(game, u, pose.path) ? { p, pose, st: moveState(p.v), thr, sc: (crippled(u) ? u.pts / 2 : u.pts) + 1 } : null;
      const boxed = !canStayOn(u, pose);   // legal now, but no legal move next turn: only if nothing better exists
      const st = p.rot != null ? 'stat' : moveState(p.v);
      const { off, def } = poseThreat(u, pose, st, enemies, game, opts);
      let sc = off - game.ai.caution * def * (game.ew && u.hidden ? (u.sys.stealth ? 0.3 : 0.7) : 1);
      // next turn: from here, how close to the range I want can I get, given what the enemy wants and can do
      const near = dist(pose, pe(e0));
      const toward = Math.cos(rad(norm(bearing(pose, pe(e0)) - pose.hd)));
      const vN = u.platform ? 0 : reachNext(u, pose.v != null ? pose.v : u.v);
      const inR = vN * (0.6 + 0.4 * Math.max(0, toward)), outR = vN * (0.2 + 0.8 * Math.max(0, -toward));
      let d = Math.max(near - inR, Math.min(near + outR, pref));
      d = ePref < d ? Math.max(ePref, d - eV) : Math.min(ePref, d + eV);
      const dr = Math.max(0, Math.min(60, Math.round(d)));
      sc += game.ai.lookahead * (X.G[dr] * (OFF.has('bear') ? 1 : bearNext(u, pose, pe(e0))) - game.ai.caution * X.L[dr]);
      sc -= game.ai.hold * Math.abs(near - pref) * vpb * 0.06;
      // fleet pacing: until the fleets meet, don't run ahead of the main body, where the whole enemy fleet can pick
      // off one ship or squadron; once the main body is in range, every ship may close
      if (pace && !u.platform && near < pace.front - 4) sc -= game.ai.cohesion * (pace.front - 4 - near) * vpb * 0.12;
      // stay within support of friends: being far from the rest of the fleet costs a little
      if (pace && !u.platform && pace.cx != null) { const fd = Math.hypot(pose.x - pace.cx, pose.y - pace.cy); if (fd > pace.spread) sc -= game.ai.cohesion * (fd - pace.spread) * vpb * 0.03; }
      const runner = game.scen === 'breakthrough' && u.side === game.attacker;   // a breakthrough attacker wants its far edge
      const edge = runner ? Math.min(pose.x, W - pose.x, defEdgeY(game) === H ? pose.y : H - pose.y) : Math.min(pose.x, W - pose.x, pose.y, H - pose.y);
      if (edge < 4) sc -= (4 - edge) * 0.2 * vpb;
      // heading for an edge at speed: a ship needs room to slow or turn before it gets there (OLD_EDGE turns this off)
      if (!OLD_EDGE && !u.platform && !(runner && Math.sin(rad(pose.hd)) * (defEdgeY(game) === H ? 1 : -1) > 0.3)) { const ahead = rayToEdge(pose), need = (pose.v || 0) * 1.5 + 2; if (ahead < need) sc -= (need - ahead) * 0.15 * vpb; }
      if (late) sc -= game.ai.field * Math.max(0, dist(pose, center) - 15) * 0.05 * vpb;
      // scenario objectives
      if (game.scen === 'meeting' && game.turn >= 2 && !u.platform) {   // the beacon at the centre
        const od = dist(pose, { x: W / 2, y: H / 2 }), ov = game.limit * 0.05 * (game.turns - game.turn + 1) / 6;
        sc += od <= 12 ? ov * 0.3 : -(od - 12) * 0.01 * ov;
      }
      if (game.scen === 'breakthrough' && !u.platform) {
        const ey = defEdgeY(game), left = Math.abs(ey - pose.y);
        if (u.side === game.attacker) sc -= left * (process.env.BREAK_W ? +process.env.BREAK_W : 0.015 * BREAK_K) * u.pts;   // attackers press on for the defender's edge
        else sc -= Math.max(0, left - 12) * 0.006 * u.pts;          // defenders hold the line within 12 inches of it
      }
      if (game.scen === 'assault' && !u.platform) {
        const pl = planetOf(game), d0 = pl ? dist(pose, pl) - pl.r : 99;
        if (u.side === game.attacker && !u.escort && ['Cruiser', 'Capital'].includes(u.group) && !u.bombarded) sc += d0 <= 6 && (pose.v || 0) <= 4 ? 0.4 * u.pts : -Math.max(0, d0 - 6) * 0.012 * u.pts;   // close in, slow down, bombard
        else if (u.side !== game.attacker) sc -= Math.max(0, d0 - 12) * 0.006 * u.pts;   // hold orbit
      }
      if (game.scen === 'anchor' && !u.platform) {
        const sb = game.units.find(q => q.starbase && alive(q));
        if (sb) sc -= (u.side === game.attacker ? dist(pose, sb) * 0.004 : Math.max(0, dist(pose, sb) - 14) * 0.005) * u.pts;
      }
      if (game.scen === 'convoy' && !u.freighter) {
        const fr = game.units.filter(q => q.freighter && alive(q));
        if (fr.length) {
          if (u.side === game.attacker) sc -= Math.min(...fr.map(f => dist(pose, predict(f)))) * 0.008 * u.pts;   // hunt the freighters
          else { const cx = fr.reduce((a, f) => a + predict(f).x, 0) / fr.length, cy = fr.reduce((a, f) => a + predict(f).y, 0) / fr.length; sc -= Math.max(0, Math.hypot(pose.x - cx, pose.y - cy) - 8) * 0.008 * u.pts; }   // escort them
        }
      }
      // Escort screen: escorts stand within 3 inches of a screened ship, on the enemy's side of it, and screened ships keep
      // an escort between themselves and the enemy (SCREEN_W scales it; 0 turns it off)
      if (SCREEN_W && game.docSide && game.docSide[u.side] === 'screen' && !u.platform) {
        const foe = pe(e0), w = SCREEN_W * 0.05;
        if (u.escort) {
          let v = 0;
          for (const f of friends) if (f.doc === 'screen' && !f.platform) {
            const d = dist(pose, f), front = dist(pose, foe) < dist(f, foe);
            v += f.pts * (d <= 3 && front ? 1 : front ? Math.max(0, 1 - (d - 3) / 9) * 0.4 : 0);
          }
          sc += w * Math.min(v, 2 * Math.max(...friends.map(f => f.pts)));
        } else if (u.doc === 'screen' && friends.some(f => f.escort && dist(pose, f) <= 3 && dist(f, foe) < dist(pose, foe))) sc += w * u.pts;
      }
      if (SCEN === 'obj' && game.turn >= 2 && !u.platform) {
        const od = Math.min(...OBJS().map(o => dist(pose, o))), ov = game.limit * 0.02 * (game.turns - game.turn + 1) / 6;
        sc += od <= 6 ? ov * 0.3 : -(od - 6) * 0.01 * ov;
      }
      if (u.sys.asp) sc += 0.04 * friends.filter(f => dist(pose, pe(f)) <= 6).reduce((a, f) => a + f.pts, 0) / 10;
      if (u.sys.tender && hurt) sc -= Math.max(0, dist(pose, pe(hurt)) - 3) * 0.05 * vpb;
      // terrain: planets are fatal, dust, asteroids and wrecks cost an expected box per six rolls
      if (game.terrain && game.terrain.length || game.wrecks && game.wrecks.length) sc -= terrainHazard(game, u, pose.path, false) * vpb;
      // enemy mines: ending within 2 inches of one sets it off (expected boxes at this ship's defence)
      if (game.mines && game.mines.length) for (const m of game.mines) if (m.side !== u.side && dist(pose, m) <= 2.2) sc -= expBoxes(m.af * 3, Math.max(1, (u.sections[0].A || 0) + (u.sections[0].Sh || 0))) * vpb;
      if (boxed) sc -= 1e6;
      return { p, pose, st, thr, sc };
  };
  const run = thr => {
    let best = null;
    for (const p of plans(u, thr ? 2 : 0)) {
      if (thr && Math.abs(p.dv) + p.k * turnCost(moveState(p.v)) <= u.E + 1e-9) continue;   // only moves that need the thrusters
      if (!u.entered && !OLD_DEPLOY && !u.platform && p.v < 1) continue;   // a unit entering the table must move at least 1 inch
      const r = score(p, thr);
      if (r && (!best || r.sc > best.sc)) best = r;
    }
    // turns are up to 45 degrees: around the best plan in whole turns, try a smaller last turn (or one small turn
    // where it went straight on), each still costing a whole turn (FINE=0 keeps whole 45-degree turns only)
    if (best && fineFor(u.side)) for (const p of finePlans(u, best.p, thr ? 2 : 0)) {
      const r = score(p, thr);
      if (r && r.sc > best.sc) best = r;
    }
    return best;
  };
  const best = run(false);
  if (u.sys.thrusters && !u.thrUsed && !u.platform && !OFF.has('thr')) {
    const t = run(true);
    // once per game: spend them when they are worth at least a box and a half of this ship
    if (t && (!best || t.sc > best.sc + 1.5 * vpb)) return t;
  }
  return best;
}
function applyMove(u, m) {
  if (!m) { m = { p: { v: u.v, k: 0, dir: 0, spare: 0 }, pose: simulateMove(u, { v: u.v, k: 0, dir: 0 }) }; m.st = moveState(u.v); }
  const end = m.pose;
  u.x = end.x; u.y = end.y; u.hd = end.hd; u.v = m.p.v != null ? m.p.v : 0;
  if (end.path && u._game && !u.platform) terrainHazard(u._game, u, end.path, true);
  u.entered = true;   // on the table now (until its first move a unit waits beyond its edge)
  const st = m.st || moveState(u.v);
  u.fast = st === 'fast'; u.vfast = VFAST > 0 && u.v >= VFAST; u.mfast = MIDFAST > 0 && st === 'cruise' && u.v >= MIDFAST; u.slow = st === 'slow'; u.stat = st === 'stat';
  u.agileNow = u.agileThr && !m.thr && m.p.spare >= 1;
  if (m.thr) { u.thrUsed = true; }
  if (offTable(u) && !u.withdrawn) {
    const G = u._game;
    if (G && G.scen === 'convoy' && u.freighter && end.path && end.path.some(q => (shortX(1 - G.attacker) === 0 ? q[0] > W : q[0] < 0))) { u.withdrawn = true; u.escaped = true; const v = Math.round(G.limit * 0.1); G.objVP[u.side] += v; LOG(G, { t: 'escape', u: u.id, vp: v }); }
    else if (G && end.path && exitThrough(G, u, end.path)) { u.withdrawn = true; u.broke = true; const v = breakVP(u); G.objVP[u.side] += v; LOG(G, { t: 'broke', u: u.id, vp: v }); }
    else { u.withdrawn = true; LOG(G, { t: 'offtable', u: u.id }); }
  }
}

// ---------- small craft ----------
const rk = c => c.kind === 'gunship' ? 'gunship' + (c.label || '').split(' ')[0] : c.role;
function RS(game, c, f, n = 1) { const R = game.stats.roles || (game.stats.roles = {}); const k = rk(c) + ':' + c.side; const o = R[k] || (R[k] = {}); o[f] = (o[f] || 0) + n; }
function launchCraft(game, u) {
  if (!alive(u) || !u.hangar.length) return;
  let allowance = Math.ceil(u.hangar.filter(c => c.state === 'aboard').reduce((a, c) => a + (c.kind === 'gunship' ? 2 : 1), 0) / 2) + (u.sys.catapults ? 1 : 0) + (u.doc === 'carrier' ? 1 : 0);
  for (const c of u.hangar) {
    if (allowance <= 0) break;
    if (c.state !== 'aboard' || !c.ready) continue;
    // drone swarms last three turns: hold them until an enemy ship is close enough for two strikes (CRAFT_AI=old: launch at once)
    if (c.role === 'swarm' && CRAFT_AI !== 'old' && !OFF.has('swarmhold') && !game.units.some(e => e.side !== u.side && alive(e) && dist(e, u) <= 2 * c.move)) continue;
    if (c.role === 'assault') {   // assault boats go only when they carry a team and an enemy ship is within reach
      if (!BOARD || !c.marine || !game.units.some(e => e.side !== u.side && alive(e) && dist(e, u) <= c.move + 6)) continue;
    } else if (c.role === 'layer') { if (!MINES || !game.units.some(e => e.side !== u.side && alive(e) && dist(e, u) <= 2 * c.move + 2)) continue; }
    else if (c.role === 'sweeper') { if (!MINES || !game.mines.some(m => m.side !== u.side && dist(m, u) <= 2 * c.move + 6)) continue; }
    const w = c.kind === 'gunship' ? 2 : 1; if (w > allowance) continue;
    allowance -= w;
    game.stats.launches = (game.stats.launches || 0) + 1; c.state = 'out'; c.x = u.x; c.y = u.y; c.outAt = game.turn; c.hits = c.hits || 1; c.hp = c.hits; c.home = u; c.side = u.side; c.spent = false; c.turnsOut = 0; RS(game, c, 'launch');
    game.craft.push(c); LOG(game, { t: 'launch', from: u.id, role: c.kind === 'gunship' ? 'gunship' : c.role });
  }
}
function craftMove(game, c) {
  let standoff = null;
  const foes = game.units.filter(e => e.side !== c.side && alive(e));
  const friends = game.units.filter(e => e.side === c.side && alive(e));
  let goal = null;
  if (c.role === 'assault' && c.marine && !c.spent && game.boardT && game.boardT[c.side]) {
    goal = game.boardT[c.side];
  } else if (c.spent || (c.role !== 'swarm' && !c.home) || (c.role === 'assault' && !c.marine)) {
    const carriers = friends.filter(f => f.maxBays > 0);
    goal = c.home && alive(c.home) ? c.home : carriers.sort((a, b) => dist(a, c) - dist(b, c))[0];
  } else if (c.role === 'layer') {   // minelayers fly for the nearest enemy ship, to drop on it
    goal = foes.map(e => ({ ...predict(e), e })).sort((a, b) => dist(a, c) - dist(b, c))[0];
    if (goal) { const e = goal.e; goal = { x: goal.x, y: goal.y, state: 'pt' }; if (dist(e, c) <= 2) goal = null; }
  } else if (c.role === 'sweeper') {   // minesweepers go for the enemy mine nearest a friendly ship
    const m = game.mines.filter(q => q.side !== c.side).sort((a, b) => Math.min(...friends.map(f => dist(f, a))) - Math.min(...friends.map(f => dist(f, b))))[0];
    goal = m ? { x: m.x, y: m.y, state: 'pt' } : friends.sort((a, b) => b.pts - a.pts)[0];
  } else if (['interceptor', 'decoy', 'repair', 'ew'].includes(c.role)) {
    // stay with the most valuable friendly ship; interceptors go for enemy craft that come close
    const eCraft = game.craft.filter(k => k.side !== c.side && k.state === 'out');
    const close = c.role === 'interceptor' && eCraft.filter(k => friends.some(f => dist(f, k) < 14)).sort((a, b) => dist(a, c) - dist(b, c))[0];
    goal = close || (c.role === 'repair' ? friends.filter(f => f.sections.some(s => Object.keys(s.crits).length)).sort((a, b) => b.pts - a.pts)[0] : null) || friends.sort((a, b) => b.pts - a.pts)[0];
    // interceptors with nothing to intercept (no enemy craft out, none left aboard enemy carriers, no missile ships) join the strike
    if (c.role === 'interceptor' && !close && CRAFT_AI !== 'old' && !OFF.has('icptstrike') && !eCraft.length
        && !foes.some(e => e.hangar.some(k => k.state === 'aboard' && k.strike) || e.sections.some(x => x.groups.some(gr => LAUNCHERS.includes(gr.type)))))
      { goal = (game.strikeT && game.strikeT[c.side]) || foes.sort((a, b) => dist(a, c) - dist(b, c))[0]; }
  } else if (c.role === 'recon') {
    goal = foes.sort((a, b) => dist(a, c) - dist(b, c))[0];
    if (goal) { const d = dist(goal, c); if (d < 10) goal = null; }
  } else if (c.strike) {
    goal = foes.sort((a, b) => (dist(a, c) / 18 - a.pts / 200) - (dist(b, c) / 18 - b.pts / 200))[0];
    if (CRAFT_AI !== 'old' && game.strikeT && game.strikeT[c.side]) {
      goal = game.strikeT[c.side];
      // wait one turn for the next wave if more strike flights are aboard and ready
      const pending = friends.some(f => f.hangar.some(k => k.state === 'aboard' && k.ready && k.strike && k.role !== 'swarm'));
      if (pending && game.turn - (c.outAt || 0) < 1) { c.target = null; return; }
      // close to attack only when most of the strike force can reach the target this turn; otherwise hold outside 8 inches
      const force = game.craft.filter(k => k.side === c.side && k.state === 'out' && k.strike && !k.spent && k.role !== 'swarm');
      const ready = force.filter(k => dist(k, goal) <= k.move + 2).length;
      if (ready < Math.ceil(force.length * 0.6)) standoff = 8;
    }
  }
  if (!goal) return;
  const d = dist(c, goal), step = Math.min(c.move, Math.max(0, d - (standoff !== null ? standoff : goal.state ? 0 : 1)));
  if (d > 0) { c.x += (goal.x - c.x) / d * step; c.y += (goal.y - c.y) / d * step; }
  c.target = goal.state ? null : goal;
}
function boardTarget(game, side) {
  const boats = game.craft.filter(c => c.side === side && c.state === 'out' && c.role === 'assault' && c.marine && !c.spent);
  if (!boats.length) return null;
  const cx = boats.reduce((a, c) => a + c.x, 0) / boats.length, cy = boats.reduce((a, c) => a + c.y, 0) / boats.length;
  let best = null, bv = -Infinity;
  for (const t of game.units.filter(e => e.side !== side && alive(e))) {
    const s = boardSection(t); if (!s || !s.rows) continue;
    const d = Math.hypot(t.x - cx, t.y - cy), reach = boats.filter(b => Math.hypot(t.x - b.x, t.y - b.y) <= b.move + 2).length;
    const v = boardGain(game, side, t, s, Math.max(1, reach)) - d * 0.5;
    if (v > bv) { bv = v; best = t; }
  }
  return best;
}
function strikeTarget(game, side) {
  // one target for the whole strike force: valuable, close to the craft, and lightly defended against craft
  const mine = game.craft.filter(c => c.side === side && c.state === 'out' && c.strike && !c.spent && c.role !== 'swarm');
  const foes = game.units.filter(e => e.side !== side && alive(e));
  if (!mine.length || !foes.length) return null;
  const cx = mine.reduce((a, c) => a + c.x, 0) / mine.length, cy = mine.reduce((a, c) => a + c.y, 0) / mine.length;
  const pdOf = u => u.sections.reduce((a, s) => a + (s.dead ? 0 : s.pd || 0) + s.groups.filter(g => g.type === 'flak').reduce((q, g) => q + g.af, 0), 0);
  const cover = t => (PD_CRAFT === 'self' ? pdOf(t) : 0) + foes.filter(f => (PD_CRAFT === 'self' ? f !== t : true) && dist(f, t) <= 6).reduce((a, f) => a + (PD_CRAFT === 'self' ? f.sections.reduce((q, s) => q + s.groups.filter(g => g.type === 'flak').reduce((z, g) => z + g.af, 0), 0) : pdOf(f)), 0);
  const score = t => Math.hypot(t.x - cx, t.y - cy) / 18 - t.pts / 200 + cover(t) / 8;
  return foes.sort((a, b) => score(a) - score(b))[0];
}
function pdPool(game, defender, attackerKinds) {
  // point defence that may fire for defender: its own and friends within 6 inches, not yet used this turn
  return game.units.filter(f => f.side === defender.side && alive(f) && dist(f, defender) <= 6);
}
function pdFire(f, k, keep) {   // firepower of f's point defence at the Int row (x3), k = 0.5 for half; keep: don't use it up
  let tot = 0;
  for (const s of f.sections) if (!s.dead && (keep || !s.pdUsed) && s.pd) { tot += Math.floor(s.pd * boxesLeft(f, s) / s.S) * 3; if (!keep) s.pdUsed = true; }
  return Math.floor(tot * k);
}
function interceptSalvo(game, sv) {
  const t = sv.t; let af = sv.af;
  const src = game.units.find(u => u.id === sv.from), per = src && src.doc === 'missile' ? 2 : 3;
  if (!sv.smart) {
    // PD of the target and friends within 6 inches, pooled
    let fp = 0;
    for (const f of pdPool(game, t)) fp += pdFire(f, 1);
    if (fp >= 2) af -= per * chart(Math.floor(fp / 2), d6());
    // flak batteries within 6 inches of the target
    for (const f of game.units) if (f.side === t.side && alive(f) && dist(f, t) <= 6)
      for (const s of f.sections) for (const g of s.groups) if (g.type === 'flak' && !s.dead) { const ffp = Math.floor(g.af * boxesLeft(f, s) / s.S) * 3; if (ffp >= 2) af -= per * chart(Math.floor(ffp / 2), d6()); }
    // escorting craft give up their attack to intercept
    for (const c of game.craft) if (c.side === t.side && c.state === 'out' && c.icpt && !c.acted && dist(c, t) <= 6 && af > 0 && c.role !== 'decoy') { RS(game, c, 'icptAF', Math.min(af, c.icpt)); af -= c.icpt; c.acted = true; }
  }
  // decoy drones within 2 inches, and decoy launchers (once a turn, half PD) work on smart missiles too
  for (const c of game.craft) if (c.side === t.side && c.state === 'out' && c.role === 'decoy' && !c.acted && dist(c, t) <= 2 && af > 0) { af -= 6; c.acted = true; }
  if (sv.smart && t.sys.decoy && !t.decoyUsed) { t.decoyUsed = true; const fp = pdFire(t, 0.5, !oldAI(t.side)); if (fp >= 2) af -= per * chart(Math.floor(fp / 2), d6()); }
  return af;
}
function ordnance(game) {
  // dogfights
  const out = () => game.craft.filter(c => c.state === 'out');
  for (const c of out()) c.acted = false;
  for (const side of [0, 1]) {
    for (const c of out().filter(k => k.side === side && k.dog && !k.acted)) {
      const r = c.role === 'interceptor' ? 6 : 2;
      const foe = out().find(k => k.side !== side && dist(k, c) <= r);
      if (!foe || (c.role !== 'interceptor' && c.strike && c.target)) continue;
      const fp = c.dog * 3, col = Math.floor(fp / foe.def);
      if (col >= 1) { const h = chart(col, d6()); foe.loss = (foe.loss || 0) + h; RS(game, c, 'dogHits', h); if (h) game.stats.dogHits = (game.stats.dogHits || 0) + 1; }   // both sides roll before losses come off
      c.acted = true;
    }
  }
  for (const c of out()) if (c.loss) { c.hp -= c.loss; c.loss = 0; if (c.hp <= 0) { c.state = 'lost'; RS(game, c, 'lost'); } }
  // point defence and flak against craft about to strike. A group is the craft of one type attacking one ship;
  // each roll removes that many hits from the group.
  const G = [];
  const boarding = k => BOARD && k.role === 'assault' && k.marine && !k.spent;
  for (const k of out().filter(k => (k.strike || (BOARD_PD && boarding(k))) && !k.spent && k.target && alive(k.target) && dist(k, k.target) <= 2)) {
    const type = k.kind === 'gunship' ? 'g' + k.size : k.role + (k.weight || '');
    let g = G.find(x => x.t === k.target && x.type === type);
    if (!g) G.push(g = { t: k.target, type, craft: [], def: k.def + (k.home && alive(k.home) && k.home.doc === 'carrier' && dist(k, k.home) <= 12 ? 1 : 0), torp: k.role === 'torpedo', threat: 0 });
    g.craft.push(k); g.threat += k.strike || 2;
  }
  const live = g => g.craft.some(k => k.state !== 'lost');
  const shoot = (g, fp, src) => {
    const col = Math.floor(fp / g.def) + (g.torp ? 1 : 0); if (col < 1) return;
    for (let n = chart(col, d6()); n > 0; n--) {
      const v = g.craft.filter(k => k.state !== 'lost').sort((a, b) => a.hp - b.hp)[0]; if (!v) break;
      if (--v.hp <= 0) { v.state = 'lost'; RS(game, v, 'lost'); game.stats[src] = (game.stats[src] || 0) + 1; }
    }
  };
  if (G.length) {
    for (const f of game.units.filter(u => alive(u))) {
      const cand = G.filter(g => g.t.side === f.side && live(g) && (PD_CRAFT === 'self' ? g.t === f : g.craft.some(k => k.state !== 'lost' && dist(k, f) <= 6)));
      if (!cand.length || !f.sections.some(x => !x.dead && !x.pdUsed && x.pd)) continue;
      const fp = pdFire(f, PD_VS_CRAFT);
      if (fp) shoot(cand.sort((a, b) => b.threat - a.threat)[0], fp, 'pdKills');
    }
    // flak: every battery rolls separately against each group attacking a friendly ship within 6 inches of it
    for (const f of game.units.filter(u => alive(u))) for (const s of f.sections) if (!s.dead) for (const fg of s.groups) if (fg.type === 'flak') {
      const ffp = Math.floor(fg.af * boxesLeft(f, s) / s.S) * 3;
      for (const g of G) if (g.t.side === f.side && live(g) && dist(g.t, f) <= 6) shoot(g, ffp, 'flakKills');
    }
  }
  // salvos and swarms that struck this turn
  for (const sv of game.salvos) {
    if (!alive(sv.t)) continue;
    const af = interceptSalvo(game, sv);
    if (af <= 0) continue;
    const jam = game.craft.some(c => c.side === sv.t.side && c.state === 'out' && c.role === 'ew' && dist(c, sv.t) <= 6);
    const recon = sv.smart && game.craft.some(c => c.side !== sv.t.side && c.state === 'out' && c.role === 'recon' && dist(c, sv.t) <= 12);
    attack(sv.t, null, af * (sv.smart ? 2 : sv.nuke ? 3 : 3), sv.smart ? 'smart' : 'salvo', game, { jam, colBonus: recon ? 1 : 0, src: sv.from });
    if (sv.nuke) for (const o of game.units) if (o !== sv.t && alive(o) && dist(o, sv.t) <= 2) attack(o, null, Math.floor(af / 2) * 3, 'salvo', game);
  }
  game.salvos = [];
  mineStep(game);
  // assault boats put their teams aboard; a marine gunship may board instead of attacking when that is worth more
  if (BOARD) for (const c of out().filter(k => !k.spent && k.marine && k.target && alive(k.target) && dist(k, k.target) <= 2)) {
    const t = c.target, sx = boardSection(t, c); if (!sx || !sx.rows) continue;
    if (c.role === 'assault') { putAboard(game, c.side, t, sx, 1, 'boatBoard'); c.spent = true; c.marine = false; continue; }
    if (c.kind === 'gunship' && c.strike && !BOFF.has('gunship')) {
      const strikeV = expBoxes(c.strike * 3, defence(t, sx, 'craft', null, game)) * valuePerBox(t);
      if (boardGain(game, c.side, t, sx, 1) > strikeV) { putAboard(game, c.side, t, sx, 1, 'gunshipBoard'); c.marine = false; c.acted = true; }
    }
  }
  // craft attacks: pool per target, at most one craft per structure box left
  const pools = new Map();
  for (const c of out().filter(k => k.strike && !k.spent && !k.acted && k.target && alive(k.target) && dist(k, k.target) <= 2)) {
    if (!pools.has(c.target)) pools.set(c.target, []);
    pools.get(c.target).push(c);
  }
  for (const [t, cs0] of pools) {
    let cs = cs0;
    if (!oldAI(t.side) && !OFF.has('decoy') && t.sys.decoy && !t.decoyUsed && cs.some(c => c.role === 'bomber' || c.role === 'torpedo')) {
      t.decoyUsed = true;
      const fp = pdFire(t, 0.5, true), grp = cs.filter(c => c.role === 'bomber' || c.role === 'torpedo');
      const col = Math.floor(fp / grp[0].def) + (grp[0].role === 'torpedo' ? 1 : 0);
      if (col >= 1) for (let n = chart(col, d6()); n > 0; n--) { const v = grp.filter(k => k.state !== 'lost').sort((a, b) => a.hp - b.hp)[0]; if (!v) break; if (--v.hp <= 0) { v.state = 'lost'; game.stats.decoyKills = (game.stats.decoyKills || 0) + 1; } }
      cs = cs.filter(c => c.state !== 'lost');
    }
    let room = remaining(t), af = 0, bombers = true;
    for (const c of cs) { const w = c.kind === 'gunship' ? 2 : 1; if (room < w) break; room -= w; af += c.strike; RS(game, c, 'strikeAF', c.strike); if (c.role !== 'bomber') bombers = false; if (c.op === 'Strike') c.spent = true; }
    for (const d of out()) if (d.side === t.side && d.role === 'decoy' && !d.acted && dist(d, t) <= 2) { af -= 6; d.acted = true; break; }
    if (af <= 0) continue;
    const jam = game.craft.some(c => c.side === t.side && c.state === 'out' && c.role === 'ew' && dist(c, t) <= 6);
    game.stats.craftStrikes = (game.stats.craftStrikes || 0) + 1; game.stats.craftFP = (game.stats.craftFP || 0) + af * 3;
    attack(t, null, af * 3, bombers ? 'bomber' : 'craft', game, { jam, src: 'craft:' + cs[0].side });
  }
}

// ---------- ship fire ----------
function fireUnit(u, game, pool) {   // pool: a fire-direction centre group's combined attacks (target -> type -> fp)
  const foes = game.units.filter(e => e.side !== u.side && alive(e) && !(game.ew && e.hidden) && (!u.routing || (u.hitBy && u.hitBy.has(e.id))) && (u.duel == null || e.id === u.duel));
  u.fired = true;
  if (u.dark || !foes.length) return;
  // Planetary assault: a ship placed to bombard this turn holds its fire
  if (game.scen === 'assault' && u.side === game.attacker && !u.bombarded && !u.escort && ['Cruiser', 'Capital'].includes(u.group)) { const pl = planetOf(game); if (pl && dist(u, pl) <= pl.r + 6 && u.v <= 4) return; }
  const targets = new Set(); const plan = new Map();   // target -> {type -> fp}
  const ew = game.craft.filter(c => c.side === u.side && c.state === 'out' && c.role === 'ew');
  const groups = [];
  for (const s of u.sections) for (const g of s.groups) groups.push([s, g]);
  // overcharge: once a turn, the biggest group fires at 1.5x
  let over = u.sys.overcharge ? groups.filter(([s, g]) => !LAUNCHERS.includes(g.type)).sort((a, b) => b[1].af - a[1].af)[0] : null;
  groups.sort((a, b) => b[1].af - a[1].af);
  const fcMax = Math.max(1, u.escort ? shipsLeft(u) : u.FC);
  for (const [s, g] of groups) {
    if (['flak', 'mine'].includes(g.type)) continue;
    let best = null, bv = 0;
    for (const t of foes) {
      if (!targets.has(t) && targets.size >= fcMax) continue;
      if (!bears(u, s, g, t)) continue;
      let r = dist(u, t);
      if (ew.some(c => dist(c, t) <= 12) && r > 24 && r <= 36 && !LAUNCHERS.includes(g.type)) r = 24;
      let fp = groupFP(u, s, g, r);
      if (!fp) continue;
      if (over && over[1] === g && (oldAI(u.side) || OFF.has('ocharge'))) fp = Math.floor(fp * 1.5);
      const ts = sectionFacing(t, u);
      const kind = LAUNCHERS.includes(g.type) ? (g.type === 'smart' ? 'smart' : 'salvo') : g.type;
      const mult = LAUNCHERS.includes(g.type) ? (g.type === 'smart' ? 2 : 3) * 0.75 : 1;
      let e = expBoxes(fp * mult, defence(t, ts, kind, LAUNCHERS.includes(g.type) ? null : u, game), LAUNCHERS.includes(g.type) ? 0 : colShift(u, r, u.fast));
      const left = remaining(t);
      let v = Math.min(e, left) * valuePerBox(t) * (t.fired ? 1 : 1.3) * (e >= left ? 1.4 : 1);
      if (pool && pool.has(t)) v *= 1.3;   // a fire-direction centre group concentrates on one target
      if (game.scen === 'breakthrough' && u.side !== game.attacker) v *= 1 + Math.max(0, 36 - Math.abs(defEdgeY(game) - t.y)) / 18 * (t.pts / Math.max(1, valuePerBox(t) * S(t)));   // stop the runners nearest the line
      if (v > bv) { bv = v; best = { t, fp, r, e, d: defence(t, ts, kind, LAUNCHERS.includes(g.type) ? null : u, game), mult }; }
    }
    if (game.stats) {   // how often a group with an enemy in reach also had one in arc, by arc type
      const key = g.spinal && g.spinal !== 'none' ? 'sp' : 'a' + g.arcs.length;
      if (foes.some(t => groupFP(u, s, g, dist(u, t)) > 0)) { const A = game.stats.arc = game.stats.arc || {}; A[key] = A[key] || [0, 0]; A[key][0]++; if (best) A[key][1]++; }
    }
    if (!best) continue;
    targets.add(best.t);
    if (!plan.has(best.t)) plan.set(best.t, []);
    // reactor overcharge (AI 'range'): only when the extra half earns more than the risk of a power surge costs
    if (over && over[1] === g && !oldAI(u.side) && !OFF.has('ocharge')) {
      const extra = Math.min(expBoxes(Math.floor(best.fp * 1.5) * best.mult, best.d), remaining(best.t)) - Math.min(best.e, remaining(best.t));
      if (extra * valuePerBox(best.t) > (2 / 6) * valuePerBox(u)) { best.fp = Math.floor(best.fp * 1.5); u.overNow = true; game.stats.overUses = (game.stats.overUses || 0) + 1; }
    }
    plan.get(best.t).push({ s, g, fp: best.fp, r: best.r, v: bv });
  }
  if (BOARD && !oldAI(u.side)) boardActions(u, game, foes, plan);
  if (game.tractor) {   // the computer holds the most valuable ship it can, giving up its least useful attack
    const tt = tractorTargets(u, game).map(id => game.units.find(x => x.id === id)).sort((a, b) => b.pts - a.pts)[0];
    if (tt && 0.5 * valuePerBox(tt) * (tt.fast || tt.mfast ? 2 : 1) > cheapest(plan)) { dropCheapest(plan); doTractor(u, tt.id, game); }
  }
  if (over && plan.size && (oldAI(u.side) || OFF.has('ocharge') || u.overNow)) { u.overNow = false; if (d6() === 1) { LOG(game, { t: 'surge', u: u.id }); hullHit(u, over[0], d3(), game); } }
  resolveFire(u, game, plan, pool, foes);
}
// a player's fire orders: [{ sec, grp, target, af }] (section and group indexes, target unit id) and the group to
// overcharge, if any ({ sec, grp }). Groups that cannot bear or reach are skipped; fire control is enforced.
// Splitting fire: several orders for one group, each with af, the share of the group's current AF it fires at that
// target; every target must lie in the same arc, and each portion is a separate attack using one fire control.
// extra.pool: a fire-direction centre group's shared pool (see playSteps). extra.board: boarding actions, each instead
// of one weapon group: { marines: { target, n }, torp: { target } }.
const curAF = (u, s, g) => Math.floor(g.af * boxesLeft(u, s) / s.S);
const arcKey = (u, g, t) => g.spinal && g.spinal !== 'none' ? 'spinal' : arcOf(u, t);
function fireOrders(u, game, orders, over, extra = {}) {
  const foes = game.units.filter(e => e.side !== u.side && alive(e) && !(game.ew && e.hidden));
  u.fired = true;
  if (u.dark) return;
  const plan = new Map(), targets = new Set(), fcMax = Math.max(1, u.escort ? shipsLeft(u) : u.FC);
  const byGroup = new Map();
  for (const o of orders || []) { const k = o.sec + ':' + o.grp; if (!byGroup.has(k)) byGroup.set(k, []); byGroup.get(k).push(o); }
  // boarding actions each take the place of one weapon group: fire at most (groups - actions) groups
  const bd = BOARD ? (extra.board || {}) : {};
  const nGroups = u.sections.reduce((a, s) => a + (s.dead ? 0 : s.groups.filter(g => !['flak', 'mine'].includes(g.type)).length), 0);
  let slots = nGroups - (bd.marines ? 1 : 0) - (bd.torp ? 1 : 0) - (extra.tractor != null ? 1 : 0);
  for (const [k, list] of byGroup) {
    const [sec, grp] = k.split(':').map(Number), s = u.sections[sec], g = s && s.groups[grp];
    if (!s || !g || s.dead || ['flak', 'mine'].includes(g.type)) continue;
    if (slots <= 0) break;
    const split = list.length > 1 || list[0].af != null, af0 = curAF(u, s, g);
    let arc = null, afLeft = af0, any = false;
    for (const o of list) {
      const t = foes.find(e => e.id === o.target); if (!t) continue;
      if (!targets.has(t) && targets.size >= fcMax) continue;
      const pv = fireView(u, sec, grp, t, game); if (!pv.ok) continue;
      if (split) { const a = arcKey(u, g, t); if (arc && a !== arc) continue; arc = a; }
      let fp = pv.fp, saf = null;
      if (split) {
        const share = Math.max(0, Math.min(afLeft, Math.round(o.af != null ? o.af : afLeft)));
        if (!share || !af0) continue;
        afLeft -= share; fp = Math.floor(pv.fp * share / af0); saf = share;
        if (!fp) continue;
      }
      if (over && over.sec === sec && over.grp === grp && u.sys.overcharge && !LAUNCHERS.includes(g.type)) { fp = Math.floor(fp * 1.5); u.overNow = true; }
      targets.add(t); any = true;
      if (!plan.has(t)) plan.set(t, []);
      plan.get(t).push({ s, g, fp, r: pv.r, v: 0, saf, grav: o.grav });
    }
    if (any) slots--;
  }
  if (u.overNow && plan.size) { u.overNow = false; const s = over && u.sections[over.sec]; if (d6() === 1) { LOG(game, { t: 'surge', u: u.id }); hullHit(u, s || u.sections[0], d3(), game); } }
  if (extra.tractor != null && tractorTargets(u, game).includes(extra.tractor)) doTractor(u, extra.tractor, game);
  if (bd.marines) {   // send teams across to an enemy ship within 2 inches
    const t = foes.find(e => e.id === bd.marines.target), mh = marinesHome(u);
    if (t && mh > 0 && dist(u, t) <= 2) {
      const sx = boardSection(t, u);
      if (sx && sx.rows) {
        let n = Math.max(1, Math.min(mh, bd.marines.n || mh)), left = n;
        for (const x of u.sections) if (x.rows && !x.dead) for (const r of x.rows) { const k = Math.min(r.m, left); r.m -= k; left -= k; }
        putAboard(game, u.side, t, sx, n, 'marinesSent');
      }
    }
  }
  if (bd.torp) {   // a boarding torpedo at an enemy ship within 12 inches, any arc, one fire control
    const t = foes.find(e => e.id === bd.torp.target), ts = u.sections.find(x => !x.dead && x.btorp > 0);
    if (t && ts && dist(u, t) <= 12 && (targets.has(t) || targets.size < fcMax)) {
      const sx = boardSection(t, u);
      if (sx && sx.rows) {
        targets.add(t); ts.btorp--;
        game.stats.torpLaunched = (game.stats.torpLaunched || 0) + 1;
        let stopped = false;
        for (const f of [t, ...pdPool(game, t).filter(x => x !== t)]) {
          const fp = pdFire(f, 1); if (!fp) continue;
          const c = Math.floor(fp / 2);
          if (c >= 1 && chart(c, d6()) > 0) { stopped = true; game.stats.torpStopped = (game.stats.torpStopped || 0) + 1; LOG(game, { t: 'torpstop', u: t.id, by: f.id }); break; }
        }
        if (!stopped) putAboard(game, u.side, t, sx, 1, 'torpBoard');
      }
    }
  }
  resolveFire(u, game, plan, extra.pool || null, foes);
}
// fire-direction centre: the unfired centre ship (not shut down by a Targeting critical) that the unit is, or is within
// 6 inches of, and every unfired friendly ship within 6 inches of that centre
function fdcCentre(u, game) {
  const ok = f => f.side === u.side && alive(f) && !f.fired && f.sys.fdc && !f.sections.some(x => x.crits.targeting && x.sys.fdc);
  if (ok(u)) return u;
  return game.units.find(f => ok(f) && dist(f, u) <= 6) || null;
}
const fdcMembers = (c, game) => game.units.filter(f => f.side === c.side && alive(f) && !f.fired && dist(f, c) <= 6);
// Line discipline: covered ships within 3 inches of each other combine fire as one squadron (the unit and every unfired
// covered ship within 3 inches of it)
const lineMembers = (u, game) => u.doc === 'line' && !u.fired ? game.units.filter(f => f.side === u.side && alive(f) && !f.fired && f.doc === 'line' && dist(f, u) <= 3) : [];
// Duelling code: a covered ship may challenge an enemy ship within 12 inches in its fore arc at the start of the Fire phase
const duelTargets = (u, game) => u.doc === 'duel' && alive(u) && !u.dark ? game.units.filter(t => t.side !== u.side && alive(t) && !(game.ew && t.hidden) && dist(u, t) <= 12 && arcOf(u, t) === 'fore').map(t => t.id) : [];
const boardOptions = (u, game) => {   // what boarding actions a unit can take now
  const foes = game.units.filter(e => e.side !== u.side && alive(e) && !(game.ew && e.hidden));
  const mh = BOARD ? marinesHome(u) : 0, torps = BOARD ? u.sections.reduce((a, x) => a + (x.dead ? 0 : x.btorp || 0), 0) : 0;
  const ok = t => { const sx = boardSection(t, u); return sx && sx.rows; };
  return { marines: mh, torps, inMarines: mh ? foes.filter(t => dist(u, t) <= 2 && ok(t)).map(t => t.id) : [], inTorp: torps ? foes.filter(t => dist(u, t) <= 12 && ok(t)).map(t => t.id) : [] };
};
// what one group can do against one target right now: does it bear, the range, firepower, defence and column
function fireView(u, sec, grp, t, game) {
  const s = u.sections[sec], g = s && s.groups[grp];
  if (!s || !g || s.dead || !alive(t)) return { ok: false, why: 'gone' };
  if (['flak', 'mine'].includes(g.type)) return { ok: false, why: 'Fires only at ordnance' };
  if (game.ew && t.hidden) return { ok: false, why: 'An unscanned blip' };
  if (u.duel != null && t.id !== u.duel) return { ok: false, why: 'Duelling code: fires only at the ship it challenged' };
  if (u.dark) return { ok: false, why: 'Running dark: no fire this turn' };
  if (u.routing && !(u.hitBy && u.hitBy.has(t.id))) return { ok: false, why: 'Withdrawing: fires only at ships that attacked it this turn' };
  if (game.terrain && game.terrain.length) { const L = lof(game, u, t); if (L.blocked && !['flak', 'mine'].includes(g.type)) return { ok: false, why: 'No line of fire: ' + L.blocked + ' in the way' }; }
  if (!bears(u, s, g, t)) return { ok: false, why: 'Out of arc' };
  let r = dist(u, t);
  const ew = game.craft.filter(c => c.side === u.side && c.state === 'out' && c.role === 'ew');
  if (ew.some(c => dist(c, t) <= 12) && r > 24 && r <= 36 && !LAUNCHERS.includes(g.type)) r = 24;
  const fp = groupFP(u, s, g, r);
  if (!fp) return { ok: false, why: u.noFire ? 'A ram this turn: no fire' : u.doc === 'carrier' && u.launched ? 'Carrier doctrine: no fire the turn it launches' : LAUNCHERS.includes(g.type) && u.doc === 'missile' && r <= 12 ? 'Missile doctrine: no salvos within 12"' : g.cd > 0 ? 'Recharging' : 'Out of range', r };
  const kind = LAUNCHERS.includes(g.type) ? (g.type === 'smart' ? 'smart' : 'salvo') : g.type;
  const d = defence(t, sectionFacing(t, u), kind, LAUNCHERS.includes(g.type) ? null : u, game);
  return { ok: true, r, fp, def: d, col: LAUNCHERS.includes(g.type) ? null : Math.max(0, Math.floor(fp / d) + colShift(u, r, u.fast)), launcher: LAUNCHERS.includes(g.type) };
}
function resolveFire(u, game, plan, pool, foes) {
  for (const [t, list] of plan) {
    const byType = {};
    for (const it of list) {
      const g = it.g;
      if (LAUNCHERS.includes(g.type)) {
        const af = (it.saf != null ? it.saf : Math.floor(g.af * boxesLeft(u, it.s) / it.s.S)) * (g.type === 'nuclear' ? 2 : 1);
        if (af > 0) { game.next.push({ t, af, smart: g.type === 'smart', nuke: g.type === 'nuclear', from: u.id, x: u.x, y: u.y }); LOG(game, { t: 'salvo', from: u.id, u: t.id, af, kind: g.type }); }
        g.shots++;
        continue;
      }
      if (g.type === 'torpedo' && g.cd === 1 && u.doc === 'torpedo') u.torpHalf = true;   // the half shot: recharge as before
      else if (g.spinal === 'charged' || g.type === 'torpedo' || g.type === 'swarm') g.cd = 2;
      g.shots++;
      // same type combines; siege, torpedo and nuclear never combine. In a fire-direction centre group, the
      // combinable types join the group's pool and fire together after every member has chosen its targets
      if (pool && !['siege', 'torpedo', 'swarm'].includes(g.type)) {
        if (!pool.has(t)) pool.set(t, {});
        const pt = pool.get(t); pt[g.type] = pt[g.type] || { fp: 0, from: u, grav: it.grav }; pt[g.type].fp += it.fp;
        continue;
      }
      const key = ['siege', 'torpedo'].includes(g.type) ? g.type + Math.random() : g.type;
      byType[key] = byType[key] || { type: g.type, fp: 0, grav: it.grav };
      byType[key].fp += it.fp;
    }
    for (const a of Object.values(byType)) {
      if (!alive(t)) break;
      if (a.type === 'swarm') {
        let fp = a.fp, pd = 0; for (const f of pdPool(game, t)) pd += pdFire(f, 0.5);
        if (pd >= 2) fp -= 9 * chart(Math.floor(pd / 2), d6());
        if (fp > 0) attack(t, u, fp, 'swarm', game);
        continue;
      }
      const lrs = a.type === 'siege' && u.sys.lrs && dist(u, t) <= 36 ? 1 : 0;
      const recon = a.type === 'siege' && game.craft.some(c => c.side === u.side && c.state === 'out' && c.role === 'recon' && dist(c, t) <= 12) ? 1 : 0;
      const out = {};
      attack(t, u, a.fp, a.type, game, { colBonus: lrs + recon, out });
      if (a.type === 'graviton' && out.dmg > 0) gravity(u, t, game, a.grav);
      if (a.type === 'siege') for (const o of game.units) if (o !== t && alive(o) && dist(o, t) <= 2 && !(u.doc === 'siege' && o.side === u.side)) attack(o, u, Math.floor(a.fp / 2), 'siege', game);
    }
  }
  // point defence against ships within 6 inches, if it has not fired this turn
  for (const s of u.sections) {
    if (s.dead || s.pdUsed || !s.pd) continue;
    const t = foes.filter(e => alive(e) && dist(u, e) <= 6).sort((a, b) => b.pts - a.pts)[0];
    if (!t) continue;
    const fp = Math.floor(s.pd * boxesLeft(u, s) / s.S); s.pdUsed = true;
    if (fp) { attack(t, u, fp, 'pd', game); u.shot = true; }
  }
  if (plan.size) u.shot = true;
  u.fired = true;
}

// boarding in the ship fire step: send marines across to an enemy ship within 2 inches, or launch a boarding torpedo
// at one within 12 inches, each instead of firing one weapon group (the AI gives up its least useful planned attack)
function dropCheapest(plan) {
  let best = null;
  for (const [t, list] of plan) for (const it of list) if (!best || it.v < best.it.v) best = { t, it };
  if (!best) return 0;
  const list = plan.get(best.t); list.splice(list.indexOf(best.it), 1); if (!list.length) plan.delete(best.t);
  return best.it.v;
}
const cheapest = plan => { let v = Infinity, n = 0; for (const list of plan.values()) for (const it of list) { n++; v = Math.min(v, it.v); } return n ? v : 0; };
const pdKillP = fp => { const c = Math.floor(fp / 2); if (c < 1) return 0; let k = 0; for (let d = 1; d <= 6; d++) if (chart(c, d) > 0) k++; return k / 6; };
function boardActions(u, game, foes, plan) {
  if (u.dark) return;
  const mh = marinesHome(u);
  if (mh > 0 && !BOFF.has('ships')) {
    let best = null, bv = 0;
    for (const t of foes) { if (!alive(t) || dist(u, t) > 2) continue; const s = boardSection(t, u); if (!s || !s.rows) continue; const g = boardGain(game, u.side, t, s, mh); if (g > bv) { bv = g; best = { t, s }; } }
    if (best && bv > cheapest(plan)) {
      dropCheapest(plan);
      for (const sx of u.sections) if (sx.rows && !sx.dead) for (const r of sx.rows) r.m = 0;
      putAboard(game, u.side, best.t, best.s, mh, 'marinesSent');
    }
  }
  const ts = u.sections.find(x => !x.dead && x.btorp > 0);
  if (ts && !BOFF.has('torp')) {
    let best = null, bv = 0;
    for (const t of foes) {
      if (!alive(t) || dist(u, t) > 12) continue; const s = boardSection(t, u); if (!s || !s.rows) continue;
      const pk = pdKillP(pdFire(t, 1, true));
      const g = boardGain(game, u.side, t, s, 1) * (1 - pk);
      if (g > bv) { bv = g; best = { t, s }; }
    }
    if (best && bv > cheapest(plan)) {
      dropCheapest(plan); ts.btorp--;
      game.stats.torpLaunched = (game.stats.torpLaunched || 0) + 1;
      // the target and friends within 6 inches may fire point defence at it as if it were a salvo
      for (const f of [best.t, ...pdPool(game, best.t).filter(x => x !== best.t)]) {
        const fp = pdFire(f, 1); if (!fp) continue;
        const c = Math.floor(fp / 2);
        if (c >= 1 && chart(c, d6()) > 0) { game.stats.torpStopped = (game.stats.torpStopped || 0) + 1; return; }
      }
      putAboard(game, u.side, best.t, best.s, 1, 'torpBoard');
    }
  }
}

// ---------- electronic warfare ----------
const reach = u => Math.max(0, ...u.sections.flatMap(s => s.groups.filter(g => !['flak', 'mine'].includes(g.type)).map(g => MAXR(g.type))));
function stealthy(u, scanner, game) {
  if (u.sys.stealth) return true;
  if (scanner.sys.lrs) return false;   // long-range sensors ignore projector stealth
  return game.units.some(p => p !== u && p.side === u.side && alive(p) && p.sys.sfp && !p.sections.some(x => x.crits.shields) && dist(p, u) <= 6);
}
function scanNumber(t, scanner, game) {
  const r = dist(t, scanner);
  let n = 2 + Math.floor(Math.max(0, r - 12) / 12) - (scanner.sys.sensors ? 1 : 0);
  const st = stealthy(t, scanner, game);
  if (t.dark) n += st ? 4 : 2; else if (game.ew.lit && st) n += 2;
  if (game.docSide && game.docSide[t.side] === 'stealth') n += 1;          // Stealth doctrine: scans against your units need 1 more
  if (game.docSide && game.docSide[scanner.side] === 'stealth') n += 1;    // and your own scans need 1 more
  return n;
}
function decideDark(game, u, m) {
  // plotted with the move. Running dark gives up firing, launching and shields for the turn.
  if (!game.ew || !alive(u)) return false;
  const pose = m ? m.pose : u;
  const foes = game.units.filter(e => e.side !== u.side && alive(e));
  const near = foes.reduce((a, e) => Math.min(a, dist(pose, predict(e))), 99);
  if (u.hidden) {
    // a blip with nothing in reach keeps its head down
    const R = reach(u) + (u.hangar.some(c => c.state === 'aboard' && c.ready) ? 24 : 0);
    return near > R;
  }
  if (game.ew.fade && u.sys.stealth && near > 24) {
    // a revealed stealth ship slips back into the dark when the trade at range is poor or it is hurt
    const { off, def } = poseThreat(u, pose, m ? m.st : 'cruise', foes, game);
    return off < game.ai.caution * def || crippled(u);
  }
  return false;
}
// the scans a player's unit can make now: how many, and each blip in range with the roll it needs
const OLD_SCANS = process.env.OLD_SCANS === '1';   // escort squadrons scanning once per ship, as before 13 December 2026
function scanOptions(u, game) {
  const range = u.sys.lrs ? 84 : 72;
  // one scan a unit: an escort squadron scans once, from its lead ship (Riley, 13 December 2026), and a scan reveals
  // a whole squadron or none of it
  return { n: u.dark ? 0 : 1, cand: [...game.units.filter(t => t.side !== u.side && alive(t) && t.hidden), ...liveDecoys(game, 1 - u.side)].filter(t => dist(t, u) <= range).map(t => ({ t: t.id, need: scanNumber(t, u, game), r: Math.round(dist(t, u)) })) };
}
const OLD_DUMMY = process.env.OLD_DUMMY === '1';
const liveDecoys = (game, side) => (game.decoys || []).filter(d => !d.gone && d.entered && (side == null || d.side === side));
// after each Move phase the dummy blips follow their units (the k-th dummy shadows the k-th unit still on the table)
function decoyMove(game) {
  for (const d of game.decoys || []) {
    if (d.gone) continue;
    const us = game.units.filter(u => u.side === d.side && alive(u) && !u.platform && u.entered);
    if (!us.length) continue;
    const L = us[d.k % us.length], c = Math.cos(rad(L.hd)), s = Math.sin(rad(L.hd));
    let tx = L.x + d.ox * s + d.oy * c, ty = L.y - d.ox * c + d.oy * s;
    tx = Math.max(2, Math.min(W - 2, tx)); ty = Math.max(2, Math.min(H - 2, ty));
    const dd = Math.hypot(tx - d.x, ty - d.y), step = d.entered ? Math.min(1, 12 / Math.max(dd, 1e-9)) : 1;
    d.x = snap(d.x + (tx - d.x) * step); d.y = snap(d.y + (ty - d.y) * step); d.hd = L.hd; d.v = L.v; d.entered = true;
  }
  game.dummies = [0, 1].map(x => (game.decoys || []).filter(d => d.side === x && !d.gone).length);
}
function scanPhase(game, picks) {   // picks: a player's scans by side, { unitId: [targetId, ...] }
  const ew = game.ew;
  // recon flights reveal every enemy blip within 12 inches
  for (const c of game.craft) if (c.state === 'out' && c.role === 'recon')
    { for (const t of game.units) if (t.side !== c.side && alive(t) && t.hidden && dist(c, t) <= 12) t.hidden = false;
      for (const d of liveDecoys(game, 1 - c.side)) if (dist(c, d) <= 12) { d.gone = true; LOG(game, { t: 'scan', from: null, u: d.id, ok: true, dummy: true, recon: true }); } }
  for (const side of [0, 1]) {
    if (picks && picks[side]) {   // the player's own scans
      for (const u of game.units.filter(x => x.side === side && alive(x) && !x.dark)) {
        const o = scanOptions(u, game), list = (picks[side][u.id] || []).slice(0, o.n);
        for (const tid of list) {
          const t = game.units.find(x => x.id === tid) || liveDecoys(game, 1 - side).find(x => x.id === tid), c = o.cand.find(x => x.t === tid);
          if (!t || !c || (!t.decoy && !t.hidden)) continue;
          if (t.decoy) { const roll = d6(), ok = c.need <= 1 || (c.need <= 6 && roll >= c.need); game.stats.scans = (game.stats.scans || 0) + 1; LOG(game, { t: 'scan', from: u.id, u: t.id, need: c.need, roll, ok, dummy: true }); if (ok) t.gone = true; continue; }
          const roll = d6(), ok = c.need <= 1 || (c.need <= 6 && roll >= c.need);
          game.stats.scans = (game.stats.scans || 0) + 1;
          LOG(game, { t: 'scan', from: u.id, u: t.id, need: c.need, roll, ok });
          if (ok) t.hidden = false;
        }
      }
      continue;
    }
    for (const u of game.units.filter(x => x.side === side && alive(x))) {
      const scans = OLD_SCANS ? (u.escort ? shipsLeft(u) : 1) : 1, range = u.sys.lrs ? 84 : 72;
      for (let k = 0; k < scans; k++) {
        // the computer can't tell a dummy from a real blip: each counts as the average hidden enemy unit
        const hid = game.units.filter(t => t.side !== side && alive(t) && t.hidden), avg = hid.length ? hid.reduce((a, t) => a + t.pts, 0) / hid.length : 100;
        const cand = [...hid, ...(OLD_DUMMY ? [] : liveDecoys(game, 1 - side))].filter(t => dist(t, u) <= range && !t.scannedNow)
          .map(t => { const n = scanNumber(t, u, game); return { t, p: n <= 1 ? 1 : n > 6 ? 0 : (7 - n) / 6 }; })
          .filter(c => c.p > 0).sort((a, b) => b.p * (b.t.decoy ? avg : b.t.pts) - a.p * (a.t.decoy ? avg : a.t.pts));
        if (!cand.length) break;
        game.stats.scans = (game.stats.scans || 0) + 1;
        if (OLD_DUMMY) { const dummies = game.dummies[1 - side], all = hid.length; if (dummies && rng() < dummies / (dummies + all)) { if (d6() >= 4) game.dummies[1 - side]--; continue; } }   // a dummy blip soaks the scan
        if (!OLD_DUMMY && cand[0].t.decoy) { const d = cand[0].t; if (rng() < cand[0].p) { d.gone = true; LOG(game, { t: 'scan', from: u.id, u: d.id, ok: true, dummy: true }); } continue; }
        const { t, p } = cand[0];
        if (rng() < p) { t.hidden = false; LOG(game, { t: 'scan', from: u.id, u: t.id, ok: true }); }
      }
    }
  }
}

// ---------- End phase ----------
function endPhase(game) {
  if (BOARD) boardingFights(game);
  for (const u of game.units) {
    if (!alive(u)) continue;
    for (const s of u.sections) {
      if (s.dead) continue;
      if (s.crits.fire) { hullHit(u, s, 1, game); game.stats.fireBoxes = (game.stats.fireBoxes || 0) + 1; }
      let teams = crewTeams(s);
      if (game.craft.some(c => c.side === u.side && c.state === 'out' && c.role === 'repair' && dist(c, u) <= 2)) teams++;
      if (OLD_DC) { for (const k of Object.keys(s.crits)) if (d6() + teams >= 6) delete s.crits[k]; }
      else {   // each team works on one critical hit a turn: the most urgent first, up to 5 teams on one (6 or more always works)
        let left = teams;
        for (const k of Object.keys(s.crits).sort((a, b) => DC_ORDER.indexOf(a) - DC_ORDER.indexOf(b))) {
          if (left <= 0) break; const n = Math.min(left, 5); left -= n;
          const need = u.doc === 'damage' || (u.doc === 'fortress' && u.platform) ? 5 : (k === 'shields' && u.doc === 'shield') ? 4 : 6;
          if (d6() + n >= need) delete s.crits[k];
        }
      }
      for (const g of s.groups) if (g.cd > 0) g.cd--;
      s.pdUsed = false;
    }
    if (u.stun) { const h = game.stats.stunHist || (game.stats.stunHist = {}); h[u.stun] = (h[u.stun] || 0) + 1; game.stats.stunBoxes = (game.stats.stunBoxes || 0) + u.sections.reduce((a, s) => a + s.S, 0); }
    if (game.ew) {
      if (u.sys.stealth) { game.stats.stealthTurns = (game.stats.stealthTurns || 0) + 1; if (u.hidden) game.stats.stealthHidden = (game.stats.stealthHidden || 0) + 1; if (u.dark) game.stats.stealthDark = (game.stats.stealthDark || 0) + 1; }
      if (game.ew.fade && u.sys.stealth && u.dark && !u.hidden && game.units.every(e => e.side === u.side || !alive(e) || dist(e, u) > 24)) { u.hidden = true; game.stats.fades = (game.stats.fades || 0) + 1; }
    }
    u.noFire = false; u.duel = null;
    u.attacks = 0; u.stun = 0; u.fired = false; u.decoyUsed = false; u.dark = false; u.shot = false; u.launched = false; u.torpHalf = false;
  }
  for (const u of game.units) if (alive(u) && u.sys.tender) {
    const w = game.units.filter(f => f !== u && f.side === u.side && alive(f) && dist(f, u) <= 3).map(f => [f, f.sections.find(s => !s.dead && s.dmg > 0)]).filter(x => x[1]).sort((a, b) => b[1].dmg - a[1].dmg)[0];
    if (w) {
      const [f, sx] = w, j = f.escort ? Math.floor((sx.dmg - 1) / f.shipS) : 0, box = sx.dmg - (f.escort ? j * f.shipS : 0);
      sx.dmg--;
      if (sx.rows) { const r = sx.rows[j]; if ((r.S - box) % 4 === 0) r.crew++; }   // a crew icon in the restored box returns to service
    }
  }
  // craft: swarms expire, spent craft land and rearm
  for (const c of game.craft) {
    if (c.state !== 'out') continue;
    c.turnsOut++; RS(game, c, 'turnsOut');
    if (c.role === 'swarm' && c.turnsOut >= 3) { c.state = 'lost'; continue; }
    if (c.spent && c.home && alive(c.home) && dist(c, c.home) <= 2) { c.state = 'aboard'; c.spent = false; c.ready = !!c.home.sys.rearm; c.rearmAt = game.turn + 1; }
  }
  for (const u of game.units) for (const c of u.hangar) if (c.state === 'aboard' && !c.ready && game.turn >= c.rearmAt) c.ready = true;
  // spare flights (test only): a spare is readied into a bay whose flight was destroyed, ready to launch next turn
  for (const u of game.units) if (alive(u) && u.spares > 0 && u.spareTpl)
    for (const c of u.hangar) if (c.state === 'lost' && !c.replaced && c.kind !== 'gunship' && u.spares > 0) {
      c.replaced = true; u.spares--; u.hangar.push({ ...u.spareTpl, state: 'aboard', ready: true }); game.stats.sparesUsed = (game.stats.sparesUsed || 0) + 1;
    }
  // carrier wing record: share of each carrier's flights destroyed by the end of each turn (carriers still in play)
  for (const u of game.units) if (alive(u) && u.maxBays > 0) {
    const fl = u.hangar.filter(c => c.role !== 'swarm' && c.kind !== 'gunship' && !['assault', 'layer', 'sweeper', 'repair'].includes(c.role));
    if (!fl.length) continue;
    const lostN = fl.filter(c => c.state === 'lost' && !c.replaced).length;
    const W = game.stats.wing || (game.stats.wing = {});
    const t = game.turn, rec = W[t] || (W[t] = { carriers: 0, lostShare: 0, wiped: 0, idleBays: 0 });
    const bays = u.maxBays, filled = u.hangar.filter(c => c.state !== 'lost').reduce((a, c) => a + (c.kind === 'gunship' ? 2 : 1), 0);
    rec.carriers++; rec.lostShare += Math.min(1, lostN / Math.max(1, bays)); rec.idleBays += Math.max(0, bays - filled) / bays;
    if (filled === 0) rec.wiped++;
  }
  game.craft = game.craft.filter(c => c.state === 'out');
}

// ---------- victory points ----------
// graviton projectors: an attack that does damage pushes the target up to 2 inches or turns it up to 45 degrees,
// chosen by the firing player. A player may order 'away' (push 2" straight away from the firer), 'edge' (2" towards
// the nearest table edge), 'left'/'right' (turn 45), or 'auto', which the computer uses: push off the table if it can,
// otherwise the turn or push that leaves the target's guns bearing least on the firer. Titans and platforms only turn.
// A target pushed into another ship stops there and both suffer an attack: AF half the other's starting structure,
// range multiplier 3, armour only. One pushed off the table has left it. GRAV=0 turns pushes off (the old simulator).
const GRAV = process.env.GRAV !== '0';
const baseR = u => u.titan ? 1.57 : u.escort ? 0.63 : u.group === 'Capital' ? 1.18 : 0.79;   // base radius in inches (32/40/60/80 mm)
function bearOn(t, pose, f) { let b = 0; for (const s of t.sections) for (const g of s.groups) if (!['flak', 'mine'].includes(g.type) && !s.dead && bears({ ...t, ...pose }, s, g, f)) b += g.af; return b; }
function gravity(f, t, game, choice) {
  if (!GRAV || !alive(t)) return;
  const fixed = t.titan || t.platform, away = Math.atan2(t.y - f.y, t.x - f.x);
  const edges = [[t.x, Math.PI], [W - t.x, 0], [t.y, -Math.PI / 2], [H - t.y, Math.PI / 2]].sort((a, b) => a[0] - b[0]);
  const opts = [];
  if (!fixed) { opts.push({ k: 'away', dir: away }); opts.push({ k: 'edge', dir: edges[0][1] }); }
  opts.push({ k: 'left', rot: 45 }, { k: 'right', rot: -45 });
  let pick = opts.find(o => o.k === choice);
  if (!pick) {   // auto
    if (!fixed && edges[0][0] <= 2) pick = opts.find(o => o.k === 'edge');
    else {
      let best = null, bv = Infinity;
      for (const o of opts) { const pose = o.rot ? { hd: norm(t.hd + o.rot) } : { x: t.x + 2 * Math.cos(o.dir), y: t.y + 2 * Math.sin(o.dir) }; const v = bearOn(t, pose, f) + (o.rot ? 0 : 0.5); if (v < bv) { bv = v; best = o; } }
      pick = best;
    }
  }
  if (pick.rot) { t.hd = norm(t.hd + pick.rot); LOG(game, { t: 'grav', u: t.id, from: f.id, rot: pick.rot }); return; }
  // push in small steps, stopping at another ship's base
  const x0 = t.x, y0 = t.y; let hit = null;
  for (let d = 0.25; d <= 2 + 1e-9; d += 0.25) {
    const nx = x0 + d * Math.cos(pick.dir), ny = y0 + d * Math.sin(pick.dir);
    hit = game.units.find(o => o !== t && alive(o) && Math.hypot(o.x - nx, o.y - ny) < baseR(o) + baseR(t));
    if (hit) break;
    t.x = nx; t.y = ny;
  }
  t.x = snap(t.x); t.y = snap(t.y);
  LOG(game, { t: 'grav', u: t.id, from: f.id, push: +(Math.hypot(t.x - x0, t.y - y0)).toFixed(1), into: hit ? hit.id : null });
  if (offTable(t)) { t.withdrawn = true; LOG(game, { t: 'offtable', u: t.id }); return; }
  if (hit) { attack(t, hit, Math.floor(S(hit) / 2) * 3, 'ram', game); attack(hit, t, Math.floor(S(t) / 2) * 3, 'ram', game); }
}
const DOC_PLAYED = new Set(['duel', 'line', 'carrier', 'raider', 'missile', 'boarding', 'gunnery', 'assault', 'screen', 'shield', 'damage', 'siege', 'torpedo', 'fortress', 'stealth']);
const WEAPON_KINDS = new Set(['beam', 'kinetic', 'massdriver', 'lance', 'plasma', 'ion', 'thermal', 'scatter', 'disruptor', 'graviton', 'siege', 'torpedo', 'swarm']);
// Line discipline: another covered friendly ship within 3 inches
const lineMate = (u, game) => u.doc === 'line' && game.units.some(f => f !== u && f.side === u.side && alive(f) && f.doc === 'line' && dist(f, u) <= 3);
// ---------- ramming (optional rule) ----------
// declared when a ship activates, naming an enemy ship its move passes within 1 inch of. The target evades on a d6 of 4+
// (3+ if its engine rating is higher; platforms never evade). Otherwise each ship suffers one attack with AF equal to the
// other ship's starting structure x the rammer's speed / 4, multiplier 3, armour only, and neither may fire this turn.
// Before the target rolls, the rammer takes a morale test (Green 4+, Regular 3+, Veteran 2+): on a failure its crew lose
// their nerve, the ram is called off, and the ship finishes its move and fires as normal (OLD_RAM=1 skips the test).
const OLD_RAM = process.env.OLD_RAM === '1';
const ramNerve = u => OLD_RAM ? 1 : (7 - (QUAL_PASS[u.q] || 3)) / 6;
const pathNear = (path, t, r) => { for (let i = 1; i < path.length; i++) { const [ax, ay] = path[i - 1], [bx, by] = path[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, k = L ? Math.max(0, Math.min(1, ((t.x - ax) * dx + (t.y - ay) * dy) / L)) : 0; if (Math.hypot(ax + dx * k - t.x, ay + dy * k - t.y) <= r) return true; } return path.length === 1 && Math.hypot(path[0][0] - t.x, path[0][1] - t.y) <= r; };
function ramTargets(u, path, game) { if (!game.ram || u.platform || !path) return []; return game.units.filter(t => t.side !== u.side && alive(t) && pathNear(path, t, 1 + baseR(t))).map(t => t.id); }
const ramS = u => u.escort ? u.shipS : S(u);   // a squadron rams with one ship (its lead), and is hit as one ship
function doRam(u, t, game) {
  if (!alive(u) || !alive(t)) return;
  if (!OLD_RAM) { let nr = d6(); const nn = QUAL_PASS[u.q] || 3;
    if (nr < nn && game.rrRam === u.id) { const A = admReady(game, u.side); if (A) { A.used = true; const r0 = nr; nr = altDice(game, u.id, 'ram')[0]; LOG(game, { t: 'reroll', u: u.id, what: 'ram', from: r0, to: nr }); } }
    if (nr < nn) { LOG(game, { t: 'ram', u: u.id, tgt: t.id, nerve: nr, nneed: nn, balk: true }); return; } u.ramNerve = nr; }
  const evadeOn = t.platform ? 7 : t.E > u.E ? 3 : 4, roll = d6(), evaded = roll >= evadeOn;
  LOG(game, { t: 'ram', u: u.id, tgt: t.id, roll, need: evadeOn, evaded, ...(OLD_RAM ? {} : { nerve: u.ramNerve, nneed: QUAL_PASS[u.q] || 3 }) });
  if (evaded) return;
  const v = u.v;
  attack(t, u, Math.floor(ramS(u) * v / 4) * 3, 'ram', game);
  attack(u, t, Math.floor(ramS(t) * v / 4) * 3, 'ram', game);
  u.noFire = true; t.noFire = true;
}
// the computer rams only when the trade (with the chance the target evades) beats the fire it gives up
function aiRam(u, path, game) {
  let best = null, bv = 0;
  for (const id of ramTargets(u, path, game)) {
    const t = game.units.find(x => x.id === id), pHit = ramNerve(u) * (t.platform ? 1 : t.E > u.E ? 1 / 3 : 1 / 2);
    const dealt = Math.min(expBoxes(Math.floor(ramS(u) * u.v / 4) * 3, Math.max(1, t.sections[0].A || 0)), remaining(t)) * valuePerBox(t);
    const taken = Math.min(expBoxes(Math.floor(ramS(t) * u.v / 4) * 3, Math.max(1, u.sections[0].A || 0)), remaining(u)) * valuePerBox(u);
    // a ram that lands stops both ships firing this turn: the rammer loses its own fire and denies the target's
    const mine = poseThreat(u, u, moveState(u.v), game.units.filter(e => e.side !== u.side && alive(e)), game, { noPredict: true }).off;
    const theirs = poseThreat(t, t, moveState(t.v), game.units.filter(e => e.side === u.side && alive(e)), game, { noPredict: true }).off;
    const v = pHit * (dealt - taken + theirs - mine);
    if (v > bv) { bv = v; best = t; }
  }
  return best;
}
// ---------- tractor beams (optional rule) ----------
// in the ship fire step, instead of firing one weapon group, lock on to an enemy ship of lower mass (not a platform) or a
// small craft within 6 inches: on a 4+ the ship must move at speed 0 next turn and counts as stationary; a craft is captured
function tractorTargets(u, game) {
  if (!u.sys.tractor || u.dark || u.noFire) return [];
  return game.units.filter(t => t.side !== u.side && alive(t) && !t.platform && !(game.ew && t.hidden) && (t.design.mass | 0) < (u.design.mass | 0) && dist(u, t) <= 6).map(t => t.id);
}
function doTractor(u, tid, game) {
  const t = game.units.find(x => x.id === tid); if (!t) return;
  const roll = d6(), ok = roll >= 4;
  LOG(game, { t: 'tractor', u: u.id, tgt: t.id, roll, ok });
  if (ok) t.held = game.turn + 1;
}
// ---------- FTL arrivals and escapes (optional rule) ----------
// an arrival point must be on the table, at least 24 inches from every enemy ship, and not within 36 inches of an
// interdiction field (either side's); the computer arrives about 26 inches from the enemy, behind their facing
const interdicted = (p, game) => game.units.some(f => alive(f) && f.sys.interdictor && dist(f, p) <= 36);
function arrivalOK(u, p, game) {
  if (p.x < 1 || p.x > W - 1 || p.y < 1 || p.y > H - 1) return false;
  if (game.units.some(e => e.side !== u.side && alive(e) && dist(e, p) < 24)) return false;
  return !interdicted(p, game);
}
function arrivalSpot(u, game) {
  const foes = game.units.filter(e => e.side !== u.side && alive(e));
  let best = null, bv = -Infinity;
  for (let x = 2; x <= W - 2; x += 2) for (let y = 2; y <= H - 2; y += 2) {
    const p = { x, y }; if (!arrivalOK(u, p, game)) continue;
    const near = foes.length ? Math.min(...foes.map(e => dist(e, p))) : 30;
    const behind = foes.reduce((a, e) => a + (arcOf(e, p) === 'aft' ? e.pts : 0), 0) / 100;
    const v = process.env.ARR !== 'old' ? -Math.abs(near - 24.5) * 0.5 + behind * 2 + foes.reduce((a, e) => a + (dist(e, p) <= 36 ? e.pts / 100 : 0), 0) * 0.5 : -Math.abs(near - 26) + behind;
    if (v > bv) { bv = v; best = p; }
  }
  if (!best) return null;
  const tgt = foes.length ? foes.reduce((a, e) => (dist(e, best) < dist(a, best) ? e : a)) : { x: W / 2, y: H / 2 };
  return { x: best.x, y: best.y, hd: norm(bearing(best, tgt)), v: Math.min(4 * u.E, Math.max(0, Math.round(2 * u.E))) };
}
// Raider tactics: before its first move the computer tries its usual entry point and points on the short edges (0, 6 and
// 12 inches from its own edge), and enters wherever its move scores best (OLD_RAIDER=1: usual entry point only)
const OLD_RAIDER = process.env.OLD_RAIDER === '1';
function raiderPick(u, pick, game) {
  const home = { x: u.x, y: u.y, hd: u.hd }, cands = [home];
  for (const sg of entrySegs(game, u.side, u).filter(g => g.short)) for (const t of [0, 6, 12]) { const p = segPoint(sg, t); cands.push({ x: p.x, y: p.y, hd: sg.hd }); }
  let best = null, at = home;
  for (const c of cands) { Object.assign(u, c); game.xcache = new Map(); const m = pick(u); if (m && (!best || m.sc > best.sc + (c === home ? 0 : 1e-9))) { best = m; at = c; } }
  Object.assign(u, at); game.xcache = new Map();
  if (at !== home) LOG(game, { t: 'raid', u: u.id });
  return best;
}
// the computer's FTL reserves (AI_RES picks a test strategy: none, one, fast, quarter, half)
function aiReserves(x, game) {
  const m = process.env.AI_RES_SIDE != null && +process.env.AI_RES_SIDE !== x ? 'none' : process.env.AI_RES || 'one', mine = game.units.filter(u => u.side === x && !u.platform && !u.reinf);
  const cap = Math.floor(game.units.filter(u => u.side === x).length / 2);
  const byFast = mine.slice().sort((a, b) => b.E - a.E || b.pts - a.pts);
  if (m === 'one') return byFast.slice(0, Math.min(1, cap));
  if (m === 'fast') return byFast.filter(u => u.E >= 4).slice(0, Math.min(cap, Math.max(1, Math.floor(mine.length / 4))));
  if (m === 'quarter') return byFast.slice(0, Math.min(cap, Math.max(1, Math.floor(mine.length / 4))));
  if (m === 'half') return byFast.slice(0, cap);
  return [];
}
// escape: a unit that started the turn at half its top speed or more may jump out instead of firing; it is removed in the
// End phase and counts as withdrawn
const canJump = (u, game) => game.ftl && alive(u) && !u.platform && (u.vStart || 0) * 2 >= 4 * u.E && !interdicted(u, game);
// a Raider tactics entry point on a short edge: 'left'/'right' as the player sees it, d inches (0 to 12) from their own edge
function raiderEntry(side, edge, d) {
  const dd = Math.max(0, Math.min(12, +d || 0)), leftX = side === 0 ? 0 : W, x = edge === 'left' ? leftX : W - leftX;
  return { x, y: side === 0 ? dd : H - dd, hd: x === 0 ? 0 : 180 };
}
// ---------- mines ----------
// a mine layer group drops one marker on the path its ship just moved, with the group's current AF; an escort squadron
// lays one a turn. Each group keeps at most 3 on the table (the oldest goes). A player picks the point ('start', 'mid',
// 'end', a fraction 0 to 1 along the path, or 'none'); the computer lays where its enemies are expected to be.
function layMines(u, game, path, choice) {
  if (!MINES || !alive(u) || u.dark || choice === 'none') return;
  if (!path || !path.length) path = [[u.x, u.y]];
  const at = f => { // a point a fraction f of the way along the path
    const seg = []; let L = 0; for (let i = 1; i < path.length; i++) { const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); seg.push(d); L += d; }
    let want = f * L; for (let i = 1; i < path.length; i++) { if (want <= seg[i - 1] || i === path.length - 1) { const k = seg[i - 1] ? Math.min(1, want / seg[i - 1]) : 0; return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * k, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * k]; } want -= seg[i - 1]; }
    return path[path.length - 1];
  };
  let f;
  if (choice === 'start') f = 0; else if (choice === 'mid') f = 0.5; else if (choice === 'end') f = 1; else if (typeof choice === 'number') f = Math.max(0, Math.min(1, choice));
  else {   // the computer: the point nearest where enemy ships will be next
    const foes = game.units.filter(e => e.side !== u.side && alive(e) && !e.platform);
    let bv = -1; f = 1;
    for (let k = 0; k <= 10; k++) { const [x, y] = at(k / 10); const v = foes.reduce((a, e) => { const p = predict(e), d = Math.hypot(p.x - x, p.y - y); return a + (d < 8 ? (8 - d) * e.pts : 0); }, 0); if (v > bv) { bv = v; f = k / 10; } }
  }
  let laid = 0;
  for (const s of u.sections) {
    if (s.dead) continue;
    for (const l of s.layers) {
      if (u.escort && laid) break;
      const af = Math.floor(l.af * boxesLeft(u, s) / s.S); if (af <= 0) continue;
      const [x, y] = at(f), m = { id: ++MID, side: u.side, x: snap(x), y: snap(y), af, by: u.id };
      game.mines.push(m); l.marks.push(m.id); laid++;
      if (l.marks.length > 3) { const old = l.marks.shift(); game.mines = game.mines.filter(q => q.id !== old); }
      LOG(game, { t: 'mine', u: u.id, x: m.x, y: m.y, af });
    }
  }
}
// in the ordnance step: minesweepers and point defence or flak clear enemy mines, minelayer flights drop theirs, then
// every mine attacks the nearest enemy ship within 2 inches (a player's mines on one ship pool) and is removed
function mineStep(game) {
  if (!MINES) return;
  const out = game.craft.filter(c => c.state === 'out');
  for (const c of out) if (c.role === 'layer' && !c.spent && game.units.some(e => e.side !== c.side && alive(e) && dist(e, c) <= 2)) {
    const af = c.weight === 'light' ? 4 : 6; game.mines.push({ id: ++MID, side: c.side, x: snap(c.x), y: snap(c.y), af, by: null });
    c.spent = true; LOG(game, { t: 'mine', craft: true, side: c.side, x: c.x, y: c.y, af });
  }
  if (!game.mines.length) return;
  const hit = (m, boxes, by) => { if (boxes > 0) { m.af = Math.max(0, m.af - boxes); LOG(game, { t: 'sweep', by, af: boxes, left: m.af, side: m.side }); } };
  for (const c of out) if (c.role === 'sweeper' && !c.spent) { const m = game.mines.filter(q => q.side !== c.side && q.af > 0 && dist(q, c) <= 2).sort((a, b) => b.af - a.af)[0]; if (m) hit(m, 6, 'sweeper'); }
  for (const f of game.units) {
    if (!alive(f)) continue;
    const near = game.mines.filter(q => q.side !== f.side && q.af > 0 && dist(q, f) <= 6).sort((a, b) => dist(a, f) - dist(b, f));
    if (!near.length) continue;
    // flak always sweeps; point defence only against a mine that would go off on this ship (within 2 inches)
    for (const s of f.sections) if (!s.dead) for (const g of s.groups) if (g.type === 'flak') { const m = near.find(q => q.af > 0); if (!m) break; const fp = Math.floor(g.af * boxesLeft(f, s) / s.S) * 3; if (fp >= 2) hit(m, 3 * chart(Math.floor(fp / 2), d6()), f.id); }
    const close = near.find(q => q.af > 0 && dist(q, f) <= 2);
    if (close) { const fp = pdFire(f, 1); if (fp >= 2) hit(close, 3 * chart(Math.floor(fp / 2), d6()), f.id); }
  }
  game.mines = game.mines.filter(m => m.af > 0);
  const pools = new Map();
  for (const m of game.mines) {
    const t = game.units.filter(e => e.side !== m.side && alive(e) && dist(e, m) <= 2).sort((a, b) => dist(a, m) - dist(b, m))[0];
    if (!t) continue;
    const k = m.side + '>' + t.id; if (!pools.has(k)) pools.set(k, { t, side: m.side, af: 0, ids: [] });
    const p = pools.get(k); p.af += m.af; p.ids.push(m.id);
  }
  for (const p of pools.values()) { game.mines = game.mines.filter(m => !p.ids.includes(m.id)); if (alive(p.t)) attack(p.t, null, p.af * 3, 'mine', game, { src: 'mine:' + p.side }); }
}
// morale: the nerve test target by crew quality, and whether a unit has lost half its structure
const QUAL_PASS = { green: 4, regular: 3, veteran: 2 };
function halfLost(u) {
  if (u.sectioned) return u.sections.reduce((a, s) => a + s.dmg, 0) * 2 >= S(u);
  const s = u.sections[0]; return s.dmg * 2 >= s.S;
}
// an admiral who can still act: unused, the flagship on the table and its Command not knocked out
function admReady(game, side) {
  const A = game.adm && game.adm[side];
  if (!A || A.used || !A.flag || !alive(A.flag) || A.flag.sections.some(x => x.crits.command)) return null;
  return A;
}
// a withdrawing unit: full speed (as fast as its engine allows) for the nearest table edge, leaving it if it can
function routeMove(u) {
  if (u.platform) return null;
  const goals = [[u.x, 'x0'], [W - u.x, 'xW'], [u.y, 'y0'], [H - u.y, 'yH']].sort((a, b) => a[0] - b[0]), g = goals[0][1];
  const left = p => g === 'x0' ? p.x : g === 'xW' ? W - p.x : g === 'y0' ? p.y : H - p.y;
  let best = null, bs = Infinity;
  for (const p of plans(u)) {
    const pose = simulateMove(u, p), off = pose.path.some(offTable);
    const sc = (off ? -100 : left(pose)) - p.v * 0.01;
    if (sc < bs) { bs = sc; best = { p, pose, st: p.rot != null ? 'stat' : moveState(p.v) }; }
  }
  return best;
}
function crippled(u) {
  if (u.sectioned) return u.sections.reduce((a, s) => a + s.dmg, 0) * 2 >= S(u) || u.sections.every(s => s.dead || crossed(s) >= s.S);
  const s = u.sections[0];
  return s.dmg * 2 >= s.S || crossed(s) >= s.S;
}
function vpOf(u) {
  if (u.broke) return 0;   // broke through: scored for its own side instead
  const half = u.doc === 'raider' ? x => Math.ceil(x * 0.75) : x => Math.ceil(x / 2);
  if (!u.escort) {
    if (u.dead) return u.sys.pods && !u.captured ? Math.floor(u.pts * 0.75 + 0.5) : u.pts;
    if (u.withdrawn || u.routing) return half(u.pts);
    return crippled(u) ? half(u.pts) : 0;
  }
  const s = u.sections[0], lost = u.n - shipsLeft(u); let v = 0;
  for (let k = 0; k < u.n; k++) {
    if (k < lost) v += u.shipVals[k];
    else if (u.withdrawn || u.routing) v += half(u.shipVals[k]);
    else if (k === lost && !u.dead) { const d = s.dmg - lost * u.shipS; if (d * 2 >= u.shipS || crossed(s) >= s.S) v += half(u.shipVals[k]); }
  }
  return v;
}

// ---------- a game ----------
const DEFAULT_AI = { caution: 0.7, approach: 1, field: 1, lookahead: +(process.env.LA || 0.8), hold: +(process.env.HOLD || 0.5), cohesion: +(process.env.COH || 1) };
const OLD_DEPLOY = process.env.OLD_DEPLOY === '1';
// x positions along the edge for each unit (index order): given ones (a human's opening orders) or the AI's line
function entrySlots(us, given, len = W) {
  if (given) return us.map((u, i) => given[i] != null ? given[i] : len / 2);
  const order = us.map((u, i) => i).sort((a, b) => us[b].pts - us[a].pts), out = new Array(us.length);
  const gap = 5, mid = len / 2;
  order.forEach((idx, k) => { const step = Math.ceil(k / 2) * gap * (k % 2 ? -1 : 1); out[idx] = Math.max(Math.min(4, len / 2), Math.min(len - Math.min(4, len / 2), mid + step)); });
  return out;
}
// ---------- scenarios ----------
// Caught at anchor: a defender's unit starts within 24 inches of its short edge, on the table, clear of the starbase,
// other units (2 inches) and planets
function anchorOK(u, p, game) {
  const d = 1 - game.attacker, sx0 = shortX(d), x = +p.x, y = +p.y;
  if (!(x >= 1 && x <= W - 1 && y >= 1 && y <= H - 1) || Math.abs(x - sx0) > 24) return false;
  if (game.units.some(f => f !== u && f.side === d && !f.reserve && Math.hypot(f.x - x, f.y - y) < 2)) return false;
  return !(game.terrain || []).some(k => k.type === 'planet' && Math.hypot(k.x - x, k.y - y) < k.r + 1);
}
// a freighter heads for the far short edge at full speed, leaving the table there if it can. The six move as one
// squadron (one activation): the lead's move is copied by the rest, each from its own position (OLD_CONVOY=1: six
// separate activations, as before)
const OLD_CONVOY = process.env.OLD_CONVOY === '1';
const convoyLead = (game, side) => game.units.find(f => f.freighter && f.side === side && alive(f) && !f.movedNow);
function convoyMove(u, game) {
  const goal = shortX(1 - game.attacker) === 0 ? W : 0;
  let best = null, bs = -Infinity;
  for (const p of plans(u)) {
    const pose = simulateMove(u, p), off = pose.path.some(offTable), out = pose.path.some(q => goal === W ? q[0] > W : q[0] < 0);
    if (off && !out) continue;
    const sc = (out ? 1000 : -Math.abs(goal - pose.x)) - (game.terrain && game.terrain.length ? terrainHazard(game, u, pose.path, false) * 50 : 0) - Math.abs(pose.y - H / 2) * 0.05;
    if (sc > bs) { bs = sc; best = { p, pose, st: moveState(p.v) }; }
  }
  return best;
}
const SCEN_KEYS = ['pitched', 'meeting', 'breakthrough', 'assault', 'anchor', 'convoy'];
const SCEN_INFO = { pitched: { turns: 8, name: 'Pitched battle' }, meeting: { turns: 8, name: 'Meeting engagement' }, breakthrough: { turns: 8, roles: true, name: 'Breakthrough' },
  assault: { turns: 8, roles: true, name: 'Planetary assault' }, anchor: { turns: 8, roles: true, name: 'Caught at anchor' }, convoy: { turns: 10, roles: true, name: 'Convoy raid' } };
// the free units some scenarios give the defender: the convoy's freighters and the starbase (a Bulwark gun platform)
const FREIGHTER = { id: 'scenario-freighter', name: 'Freighter', faction: 'Convoy', type: 'Freighter', mass: 24, hull: { S: 6, A: 3, prow: false, Sh: 0, E: 2, fcx: 0, agile: false, pd: 2, weapons: [], craft: [], sys: {}, marines: 0, abl: 0, btorp: 0 }, tech: 0, sectioned: false };
const BULWARK = { id: 'official-bulwark', name: 'Starbase (Bulwark)', faction: 'Defence platforms', type: 'Gun platform', mass: 38, platform: true, hull: { S: 8, A: 4, prow: false, Sh: 1, E: 0, fcx: 0, agile: false, pd: 4, weapons: [{ type: 'massdriver', af: 8, spinal: 'none', arcs: ['fore', 'port'] }, { type: 'massdriver', af: 8, spinal: 'none', arcs: ['stbd', 'aft'] }, { type: 'beam', af: 6, spinal: 'none', arcs: ['fore', 'port', 'stbd', 'aft'] }], craft: [], sys: {}, marines: 0, abl: 0, btorp: 0 }, tech: 0, sectioned: false };
const shortX = side => side === 0 ? 0 : W;   // a side's short edge in Caught at anchor and Convoy raid
const shortSeg = x => x === 0 ? { ax: 0, ay: H, bx: 0, by: 0, hd: 0 } : { ax: W, ay: 0, bx: W, by: H, hd: 180 };
const planetOf = game => game.terrain && game.terrain.find(k => k.scen);
// where a side's units may enter: a list of edge segments, each with the heading that points into the table. A segment
// runs from the side's left to its right as it looks across the table, so a distance along it reads the same for both
function entrySegs(game, side, u) {
  const sc = game.scen; let out;
  if (sc === 'meeting') out = side === 0 ? [{ ax: 0, ay: 0, bx: W / 2, by: 0, hd: 90 }] : [{ ax: W, ay: H, bx: W / 2, by: H, hd: -90 }];
  else if (sc === 'anchor') out = [shortSeg(shortX(side === game.attacker ? game.attacker : 1 - game.attacker))];
  else if (sc === 'convoy') {
    const d = 1 - game.attacker;
    if (side === d) out = [shortSeg(shortX(d))];
    else { const [x0, x1] = shortX(d) === 0 ? [48, W] : [0, W - 48]; out = [{ ax: x0, ay: 0, bx: x1, by: 0, hd: 90 }, { ax: x1, ay: H, bx: x0, by: H, hd: -90 }]; }
  }
  else out = side === 0 ? [{ ax: 0, ay: 0, bx: W, by: 0, hd: 90 }] : [{ ax: W, ay: H, bx: 0, by: H, hd: -90 }];
  // Raider tactics: either short edge, within 12 inches of the side's own long edge
  if (u && u.doc === 'raider' && out[0].ay === out[0].by) {
    if (side === 0) out = out.concat([{ ax: 0, ay: 0, bx: 0, by: 12, hd: 0, short: true }, { ax: W, ay: 0, bx: W, by: 12, hd: 180, short: true }]);
    else out = out.concat([{ ax: W, ay: H, bx: W, by: H - 12, hd: 180, short: true }, { ax: 0, ay: H, bx: 0, by: H - 12, hd: 0, short: true }]);
  }
  return out;
}
const segLen = sg => Math.hypot(sg.bx - sg.ax, sg.by - sg.ay);
function segPoint(sg, t) { const L = segLen(sg), k = L ? Math.max(0, Math.min(1, t / L)) : 0; return { x: snap(sg.ax + (sg.bx - sg.ax) * k), y: snap(sg.ay + (sg.by - sg.ay) * k), hd: sg.hd }; }
// the nearest entry point to p: segment index and distance along it
function snapEntry(game, side, u, p) {
  let best = null;
  entrySegs(game, side, u).forEach((sg, i) => { const L = segLen(sg), dx = sg.bx - sg.ax, dy = sg.by - sg.ay, k = L ? Math.max(0, Math.min(1, ((p.x - sg.ax) * dx + (p.y - sg.ay) * dy) / (L * L))) : 0, x = sg.ax + dx * k, y = sg.ay + dy * k, d = Math.hypot(p.x - x, p.y - y); if (!best || d < best.d) best = { seg: i, t: Math.round(k * L), d }; });
  return best;
}
// a breakthrough attacker leaving by the defender's edge has broken through
// a unit that breaks through scores half its points, a quarter if crippled, rounded up (BREAK_FULL=1: full, half if crippled)
const BREAK_FULL = process.env.BREAK_FULL === '1', BREAK_K = BREAK_FULL ? 1 : 0.5;
const breakVP = u => Math.ceil(u.pts * BREAK_K / (crippled(u) ? 2 : 1));
const defEdgeY = game => game.attacker === 0 ? H : 0;   // the defender's long edge (the attacker crosses the table towards it)
function exitThrough(game, u, path) {
  if (game.scen !== 'breakthrough' || u.side !== game.attacker) return false;
  const last = path[path.length - 1]; return game.attacker === 0 ? last[1] > H : last[1] < 0;
}
// scoring at the end of each turn
function scenEndTurn(game) {
  const L = game.limit, inR = (x, p, r) => game.units.filter(u => u.side === x && alive(u) && !crippled(u) && dist(u, p) <= r).reduce((a, u) => a + u.pts, 0);
  if (game.scen === 'meeting' && game.turn >= 3) {   // the beacon: 5% to the side with more points within 12 inches of the centre
    const h = [0, 1].map(x => inR(x, { x: W / 2, y: H / 2 }, 12));
    if (h[0] !== h[1]) { const x = h[0] > h[1] ? 0 : 1, v = Math.round(L * 0.05); game.objVP[x] += v; LOG(game, { t: 'score', side: x, vp: v, why: 'beacon' }); }
  }
  if (game.scen === 'assault' && game.turn >= 3) {   // orbital control: 5% to the defender with more points within 12 inches of the planet
    const pl = planetOf(game), d = 1 - game.attacker, near = x => game.units.filter(u => u.side === x && alive(u) && !crippled(u) && dist(u, pl) <= pl.r + 12).reduce((a, u) => a + u.pts, 0);
    if (pl && near(d) > near(game.attacker)) { const v = Math.round(L * 0.05); game.objVP[d] += v; LOG(game, { t: 'score', side: d, vp: v, why: 'orbit' }); }
  }
  if (game.scen === 'breakthrough' && game.turn >= 3) {   // hold the line: 5% to the defender with more points within 12 inches of its edge
    const d = 1 - game.attacker, ey = defEdgeY(game), near = x => game.units.filter(u => u.side === x && alive(u) && !crippled(u) && Math.abs(u.y - ey) <= 12).reduce((a, u) => a + u.pts, 0);
    if (near(d) > near(game.attacker)) { const v = Math.round(L * 0.05); game.objVP[d] += v; LOG(game, { t: 'score', side: d, vp: v, why: 'line' }); }
  }
}
function play(fleetA, fleetB, opts = {}) {
  const g = playSteps(fleetA, fleetB, opts); let r;
  while (!(r = g.next()).done);
  return r.value;
}
// the same game, one step at a time: yields { phase, game, unit? } after deployment, movement, ordnance, each unit's
// fire and the End phase, then returns the result as play() does
function* playSteps(fleetA, fleetB, opts = {}) {
  // unit ids count up across games in one run; a replayed game (the Battle page's undo and resume) starts them from 0
  // so saved decisions name the same units
  if (opts.resetIds) UID = 0;
  SIDE_AI = opts.ai && opts.ai.sides ? opts.ai.sides : null;
  const game = { ew: opts.ew !== undefined ? (typeof opts.ew === 'string' ? EW_VARIANTS[opts.ew] : opts.ew) : EW, turn: 0, turns: opts.turns || 8, units: [], craft: [], salvos: [], next: [], asp: [], ai: { ...DEFAULT_AI, ...(opts.ai || {}) }, stats: { attacks: 0, ionPlaced: 0, ionWasted: 0, stunnedShots: 0, stunLost: 0 }, limit: opts.limit || 1500,
    ionCap: opts.ionCap != null ? opts.ionCap : (process.env.ION_CAP ? +process.env.ION_CAP : 3) };   // rules 1.6: at most 3 ion markers on a unit
  game.scen = SCEN_INFO[opts.scenario] ? opts.scenario : 'pitched';
  game.attacker = SCEN_INFO[game.scen].roles ? (opts.attacker === 0 ? 0 : 1) : null;
  if (!opts.turns) game.turns = SCEN_INFO[game.scen].turns;
  game.objVP = [0, 0];
  [fleetA, fleetB].forEach((fl, side) => {
    const us = fl.map(e => { const u = makeUnitFull(e.design, e.n || 1, side); u.q = QUAL_PASS[e.q] ? e.q : 'regular'; u.flag = !!e.flag; return u; });
    // entry points: a concentrated line (13 December 2026), the most valuable units in the centre and the rest
    // alternating outwards, 5 inches apart (OLD_DEPLOY=1: spread evenly along the whole edge, 2 inches in)
    const seg = entrySegs(game, side)[0], len = Math.hypot(seg.bx - seg.ax, seg.by - seg.ay);
    const slots = entrySlots(us, opts.entry && opts.entry[side] && opts.entry[side].x, len);
    us.forEach((u, i) => {
      const fx = OLD_DEPLOY ? 8 + (W - 16) * (us.length === 1 ? 0.5 : i / (us.length - 1)) : slots[i];
      const pt = segPoint(seg, fx);   // along the side's entry edge (for a pitched battle: 180-degree symmetry)
      u.x = pt.x; u.y = OLD_DEPLOY ? (side === 0 ? 2 : H - 2) : pt.y; u.hd = seg.hd;
      if (SCEN === 'deep') { const fy = 6 + (H - 12) * (us.length === 1 ? 0.5 : i / (us.length - 1)); u.x = side === 0 ? 2 : W - 2; u.y = side === 0 ? fy : H - fy; u.hd = side === 0 ? 0 : 180; }
      u.v = Math.min(4 * u.E, Math.max(0, Math.round(2 * u.E)));
      const ord = opts.entry && opts.entry[side];
      if (ord && ord.v && ord.v[i] != null) u.v = Math.max(0, Math.min(4 * u.E, ord.v[i] | 0));
      if (u.platform) { u.v = 0; u.y = side === 0 ? 10 : H - 10; }
    });
    game.units.push(...us);
  });
  game.log = opts.log ? [] : null;
  for (const u of game.units) u._game = game;
  // a player's opening orders: entry point along their edge (inches from their left corner) and starting speed
  for (const side of [0, 1]) if (opts.human && opts.human[side] && (opts.move || MOVE) !== 'alt') {   // plotted rules only: entry is part of the first move now
    const dec = (yield { phase: 'deploy', need: 'entry', side, game }) || {};
    for (const u of game.units) if (u.side === side && !u.platform) {
      const x = (dec.x || {})[u.id], v = (dec.v || {})[u.id];
      if (x != null) { const fx = Math.max(0, Math.min(W, +x)); u.x = side === 0 ? fx : W - fx; }
      if (v != null) u.v = Math.max(0, Math.min(4 * u.E, v | 0));
    }
  }
  // optional rules from the fleets (Battle page): morale and withdrawal for the whole game, an admiral per side
  game.morale = !!opts.morale;
  game.mines = [];
  game.terrain = []; game.wrecks = opts.terrain ? [] : null;
  if (game.attacker != null) {
    const a = game.attacker, d = 1 - a, mk = (des, side) => { const u = makeUnitFull(des, 1, side); u.q = 'regular'; u._game = game; game.units.push(u); return u; };
    if (game.scen === 'assault') {   // the planet, 6 inches across, 12 inches from the defender's edge; platforms within 12 of it
      const pl = { type: 'planet', r: 3, x: W / 2, y: d === 0 ? 12 : H - 12, scen: true }; game.terrain.push(pl);
      const plats = game.units.filter(u => u.side === d && u.platform);
      plats.forEach((u, i) => { const ang = (d === 0 ? 90 : -90) + (i - (plats.length - 1) / 2) * 40; u.x = snap(pl.x + 8 * Math.cos(rad(ang))); u.y = snap(pl.y + 8 * Math.sin(rad(ang))); u.hd = d === 0 ? 90 : -90; });
    }
    if (game.scen === 'anchor') {   // the starbase 6 inches from the defender's edge; the defender's fleet within 24 inches, drives cold
      const sx0 = shortX(d), dir = sx0 === 0 ? 1 : -1, sb = mk(BULWARK, d);
      sb.x = sx0 + dir * 6; sb.y = H / 2; sb.hd = dir > 0 ? 0 : 180; sb.v = 0; sb.pts = 0; sb.aiPts = Math.round(game.limit * 0.1); sb.starbase = true; sb.entered = true;
      const plats = game.units.filter(u => u.side === d && u.platform && !u.starbase), ships = game.units.filter(u => u.side === d && !u.platform);
      plats.forEach((u, i) => { const ang = (i + 1) * 360 / (plats.length + 1); u.x = snap(sb.x + dir * 4 + 8 * Math.cos(rad(ang)) * 0.6); u.y = snap(sb.y + 8 * Math.sin(rad(ang))); u.hd = sb.hd; });
      ships.forEach((u, i) => { const col = Math.floor(i / 6), row = i % 6; u.x = sx0 + dir * (12 + col * 6); u.y = 6 + row * 7.2; u.hd = dir > 0 ? 0 : 180; u.v = 0; u.entered = true; });
      // a player defending places its own ships and platforms (dec.place: id -> {x, y, hd}); anything left out or not
      // allowed keeps the standard layout
      if ((opts.human || [])[d]) {
        const mine = [...plats, ...ships], def = new Map(mine.map(u => [u, [u.x, u.y, u.hd]]));
        const dec = (yield { phase: 'deploy', need: 'anchor', side: d, game }) || {};
        for (const u of mine) [u.x, u.y, u.hd] = def.get(u);
        for (const u of mine) { const q = (dec.place || {})[u.id]; if (q && anchorOK(u, q, game)) { u.x = snap(+q.x); u.y = snap(+q.y); if (q.hd != null) u.hd = norm(+q.hd); } }
      }
    }
    if (game.scen === 'convoy') {   // six freighters that cost nothing, entering with the defender from its short edge
      const sg = shortSeg(shortX(d));
      for (let i = 0; i < 6; i++) { const f = mk(FREIGHTER, d); f.pts = 0; f.aiPts = Math.round(game.limit * 0.1); f.freighter = true; const pt = segPoint(sg, H / 2 - 7.5 + i * 3); f.x = pt.x; f.y = pt.y; f.hd = sg.hd; f.v = 8; }
    }
  }
  if (Array.isArray(opts.terrain)) for (const k of opts.terrain) game.terrain.push({ type: k.type, r: TERRAIN_R[k.type] || 4, x: +k.x, y: +k.y });
  else if (opts.terrain === 'random') randomTerrain(game);
  game.precision = !!opts.precision; game.precPick = [null, null];
  game.ram = !!opts.ram; game.tractor = opts.tractor !== false;
  // fleet doctrines: each unit the fleet's doctrine covers carries it as u.doc (Duelling code and Stealth doctrine are
  // not played yet); game.docSide for the "your" drawbacks that reach the whole fleet
  game.docSide = [0, 1].map(x => (opts.doctrine && opts.doctrine[x] && B.DOCTRINES[opts.doctrine[x]] && DOC_PLAYED.has(opts.doctrine[x])) ? opts.doctrine[x] : null);
  for (const u of game.units) { const k = game.docSide[u.side]; u.doc = k && B.DOCTRINES[k].covers(B.analyse(u.design, u.n), u.design) ? k : null; }
  game.startPts = [0, 1].map(x => game.units.filter(u => u.side === x).reduce((a, u) => a + u.pts, 0));
  game.adm = [0, 1].map(x => { const a = opts.admiral && opts.admiral[x]; if (!a) return null; const f = game.units.find(u => u.side === x && u.flag) || null; return { flag: f, used: false, cost: B.admiralCost(game.limit) }; });
  game.asp = game.units.filter(u => u.sys.asp);
  game.dummies = [fleetA, fleetB].map((fl, x) => game.ew ? Math.floor(fleetPoints(fl) / (game.docSide && game.docSide[x] === 'stealth' ? 250 : 500)) : 0);
  // dummy blips on the table (OLD_DUMMY=1: counted only, as before): each shadows one of its fleet's units at an
  // offset, at most 12 inches a turn, and is removed when an enemy scan or recon flight finds it
  game.decoys = [];
  if (game.ew && !OLD_DUMMY) for (const x of [0, 1]) for (let k = 0; k < game.dummies[x]; k++) {
    const seg = entrySegs(game, x)[0], p = segPoint(seg, segLen(seg) * (0.15 + 0.7 * rng()));
    game.decoys.push({ id: 9000 + x * 100 + k, side: x, decoy: true, x: p.x, y: p.y, hd: seg.hd, v: 6, k, ox: (rng() - 0.5) * 14, oy: (rng() - 0.5) * 6, entered: false, gone: false, sys: {}, sections: [] });
  }
  if (!game.ew) for (const u of game.units) u.hidden = false;
  else for (const u of game.units) if (u.sys.stealth) u.dark = true;   // a stealth ship starts the game running dark
  // terrain placed by the players: taking turns, two pieces each, the computer at random (a player is asked for theirs)
  if (opts.terrain === 'place') {
    const firstT = d6() > 3 ? 0 : 1;
    for (let n = 0; n < 4; n++) {
      const x = (firstT + n) % 2;
      if ((opts.human || [])[x]) {
        const dec = (yield { phase: 'deploy', need: 'terrain', side: x, game, n: Math.floor(n / 2) + 1 }) || {};
        const k = { type: TERRAIN_R[dec.type] ? dec.type : 'gas', x: +dec.x, y: +dec.y }; k.r = TERRAIN_R[k.type];
        LOG(game, { t: 'place', side: x, type: k.type, ok: terrainOK(game, k) });
        if (terrainOK(game, k)) { game.terrain.push(k); continue; }
      }
      const before = game.terrain.length; const save = game.terrain.slice(); randomTerrain(game); game.terrain = save.concat(game.terrain.slice(save.length, save.length + 1));
      if (game.terrain.length === before) continue;
    }
    LOG(game, { t: 'terrain', n: game.terrain.length });
  }
  // Meeting engagement: each side's vanguard (up to half its points) arrives on turn 1; a player chooses theirs, the computer
  // sends its fastest units. The rest roll to arrive from turn 2 (4+, then 3+, then automatically on turn 4)
  if (game.scen === 'meeting') for (const x of [0, 1]) {
    const mine = game.units.filter(u => u.side === x), cap = Math.floor(mine.reduce((a, u) => a + u.pts, 0) / 2);
    let van = [];
    if ((opts.human || [])[x]) { const dec = (yield { phase: 'deploy', need: 'vanguard', side: x, game, cap }) || {}; let tot = 0; for (const id of dec.vanguard || []) { const u = mine.find(q => q.id === id); if (u && tot + u.pts <= cap) { van.push(u); tot += u.pts; } } }
    else { let tot = 0; for (const u of mine.slice().sort((a, b) => b.E - a.E || b.pts - a.pts)) if (tot + u.pts <= cap) { van.push(u); tot += u.pts; } }
    if (!van.length) van = [mine.slice().sort((a, b) => a.pts - b.pts)[0]];
    for (const u of mine) if (!van.includes(u)) { u.reserve = true; u.reinf = true; }
  }
  // FTL arrivals (optional rule): each player may hold up to half their units in reserve. A player is asked; the computer
  // holds none
  game.ftl = !!opts.ftl;
  if (game.ftl) for (const x of [0, 1]) if ((opts.human || [])[x]) {
    const mine = game.units.filter(u => u.side === x && !u.platform);
    const dec = (yield { phase: 'deploy', need: 'reserves', side: x, game, max: Math.floor(game.units.filter(u => u.side === x).length / 2) }) || {};
    const ids = (dec.reserve || []).filter(id => mine.some(u => u.id === id)).slice(0, Math.floor(game.units.filter(u => u.side === x).length / 2));
    for (const u of mine) if (ids.includes(u.id)) { u.reserve = true; u.entered = true; }
  } else if (aiReserves(x, game).length) for (const u of aiReserves(x, game)) { u.reserve = true; u.entered = true; }
  yield { phase: 'deploy', game };
  for (game.turn = 1; game.turn <= game.turns; game.turn++) {
    // initiative: each side rolls a d6, high roll wins. A tie goes to the player with fewer units left (not destroyed,
    // captured or withdrawn); with equal numbers, reroll. INIT=coin restores the old even toss
    let first;
    if (INIT === 'coin') first = d6() > 3 ? 0 : 1;
    else for (;;) {
      const r0 = d6(), r1 = d6();
      if (r0 !== r1) { first = r0 > r1 ? 0 : 1; break; }
      const n0 = game.units.filter(u => u.side === 0 && !u.dead && !u.withdrawn).length,
        n1 = game.units.filter(u => u.side === 1 && !u.dead && !u.withdrawn).length;
      if (n0 !== n1) { first = n0 < n1 ? 0 : 1; game.initTie = (game.initTie || 0) + 1; break; }
    }
    if (game.scen === 'anchor' && game.turn === 1) { first = game.attacker; for (const u of game.units) if (u.side !== game.attacker && !u.platform) { u.Ecold = u.E; u.E = Math.floor(u.E / 2); } }   // cold drives
    for (const u of game.units) u.hitBy = null;
    // admiral: once a game, seize the initiative after the roll. The computer does it the first turn the fleets are
    // within 36 inches of each other; a player is asked
    { const lo = 1 - first, A = admReady(game, lo);
      if (A) {
        let take = false;
        if ((opts.human || [])[lo]) { const dec = (yield { phase: 'move', need: 'seize', side: lo, game }) || {}; take = !!dec.seize; }
        else take = game.turn >= 2 && Math.min(99, ...game.units.filter(u => u.side === lo && alive(u)).flatMap(u => game.units.filter(e => e.side !== lo && alive(e)).map(e => dist(u, e)))) <= 36;
        if (take) { A.used = true; first = lo; LOG(game, { t: 'seize', side: lo }); }
      } }
    game.first = first;
    // Move phase: launch, plot simultaneously, move
    const plansNow = new Map();
    game.xcache = new Map();
    const foesOf = u => game.units.filter(e => e.side !== u.side && alive(e));
    const human = opts.human || [false, false], launchOK = new Set(), strikeOverride = [null, null];
    const alt = (opts.move || MOVE) === 'alt';
    // a player's orders: the generator pauses and the caller sends them back with next(orders)
    for (const side of [0, 1]) if (!alt && human[side] && game.units.some(u => u.side === side && alive(u))) {
      const dec = (yield { phase: 'plot', need: 'plot', side, game }) || {};
      for (const u of game.units) if (u.side === side && alive(u)) {
        const pl = (dec.plots || {})[u.id] || { dv: 0, turns: [] }, c = checkPlot(u, pl);
        const ok = !c.errors.length && !(game.turn === 1 && !OLD_DEPLOY && !u.platform && c.v < 1);
        const m = ok ? { p: { v: c.v, k: c.turns.length, dir: 0, turns: c.turns, at: c.at, spare: c.spare }, pose: c.pose, st: c.st, thr: c.thr } : null;
        plansNow.set(u, m);
        if ((dec.launch || {})[u.id]) launchOK.add(u.id);
      }
      if (dec.strike != null) strikeOverride[side] = dec.strike;
      if (dec.prec) game.precPick[side] = dec.prec;
    }
    for (const u of game.units) u.vStart = u.v;   // for escapes: speed at the start of the turn
    if (game.turn >= 2) for (const u of game.units) if (u.reserve && u.reinf && !u.dead) {   // Meeting engagement reinforcements
      const need = game.turn === 2 ? 4 : game.turn === 3 ? 3 : 1, r = need > 1 ? d6() : 6;
      LOG(game, { t: 'arrive', u: u.id, roll: r, need, ok: r >= need, reinf: true });
      if (r >= need) u.reserve = false;   // enters from its edge this turn as its move
    }
    if (game.ftl && game.turn >= 2) {   // reserves roll to arrive: 4+ on turn 2, 3+ on turn 3, 2+ later
      const need = game.turn === 2 ? 4 : game.turn === 3 ? 3 : 2;
      for (const u of game.units) if (u.reserve && !u.reinf && !u.dead) {
        const r = d6(), ok = r >= need && arrivalSpot(u, game);
        LOG(game, { t: 'arrive', u: u.id, roll: r, need, ok: !!ok });
        if (ok) { u.reserve = false; u.arriving = game.turn; const sp = arrivalSpot(u, game); Object.assign(u, sp); }
      }
    }
    if (alt) {
      for (const u of game.units) u.movedNow = false;
      const pick = (u, extra) => oldAI(u.side) || OFF.has('move') ? chooseMove(u, foesOf(u), game) : chooseMoveRange(u, foesOf(u), game, extra);
      const launchNow = u => { if (!u.dark && (u.entered || OLD_DEPLOY)) { const n = game.craft.length; launchCraft(game, u); if (game.craft.length > n) u.launched = true; } };
      const finish = (u, m, mine, ram) => {
        const path = m && m.pose && m.pose.path;
        const tgt = ram === undefined ? (game.ram && !u.routing ? aiRam({ ...u, x: m ? m.pose.x : u.x, y: m ? m.pose.y : u.y, hd: m ? m.pose.hd : u.hd, v: m && m.p ? m.p.v : u.v }, path, game) : null) : (ram != null && ramTargets(u, path, game).includes(ram) ? game.units.find(x => x.id === ram) : null);
        if (u.freighter && !OLD_CONVOY) for (const f of game.units.filter(q => q !== u && q.freighter && alive(q) && !q.movedNow)) {
          const pose = m && m.p ? simulateMove(f, m.p) : null, goal = shortX(1 - game.attacker) === 0 ? W : 0;
          const ok = pose && !pose.path.some(q => offTable(q) && !(goal === W ? q[0] > W : q[0] < 0));
          applyMove(f, ok ? { p: m.p, pose, st: m.st || moveState(m.p.v), thr: m.thr } : convoyMove(f, game)); f.movedNow = true;
        }
        applyMove(u, m); layMines(u, game, path, mine);
        if (tgt) doRam(u, tgt, game);
        u.movedNow = true; game.stats.activations = (game.stats.activations || 0) + 1;
      };
      const activate = u => { game.xcache = new Map(); const m = u.freighter ? convoyMove(u, game) : u.routing ? routeMove(u) : u.doc === 'raider' && !u.entered && !OLD_DEPLOY && !OLD_RAIDER ? raiderPick(u, pick, game) : pick(u); u.dark = u.routing ? false : decideDark(game, u, m); if (!u.routing) launchNow(u); finish(u, m, undefined, (human[u.side] || !game.ram) ? null : undefined); };
      // the player's own activation: a unit and its move (speed change, turns, combat thrusters), launch, strike target
      const humanMove = function* (s, ready, bonus) {
        const dec = (yield { phase: 'move', need: 'move', side: s, game, ready: ready.map(u => u.id), bonus }) || {};
        if (bonus && dec.pass) return null;
        const u = ready.find(x => x.id === dec.unit) || ready[0];
        // entering the table: anywhere on the player's edge, at a starting speed of 1 inch to top speed, in place of a speed change
        if (u.arriving === game.turn && dec.ax != null && dec.ay != null) {   // the player's own arrival point, facing and speed
          const p = { x: +dec.ax, y: +dec.ay };
          if (arrivalOK(u, p, game)) { u.x = snap(p.x); u.y = snap(p.y); if (dec.ahd != null) u.hd = norm(+dec.ahd); if (dec.av != null) u.v = Math.max(0, Math.min(4 * u.E, dec.av | 0)); }
        }
        const entering = !u.entered && !OLD_DEPLOY && !u.platform;
        if (entering && dec.eseg != null && dec.et != null) { const sg = entrySegs(game, s, u)[dec.eseg]; if (sg) { const p = segPoint(sg, +dec.et); u.x = p.x; u.y = p.y; u.hd = sg.hd; } }
        // Raider tactics: a covered unit may enter along either short edge, within 12 inches of its own edge
        if (dec.eseg != null) { /* placed above */ }
        else if (entering && u.doc === 'raider' && (dec.edge === 'left' || dec.edge === 'right')) { const p = raiderEntry(s, dec.edge, dec.x); u.x = p.x; u.y = p.y; u.hd = p.hd; }
        else if (entering && dec.x != null) { const fx = Math.max(0, Math.min(W, +dec.x)); u.x = s === 0 ? fx : W - fx; }
        if (entering && dec.v != null) u.v = Math.max(1, Math.min(4 * u.E, dec.v | 0));
        const c = checkPlot(u, entering ? { ...(dec.plot || {}), dv: 0, turns: (dec.plot || {}).turns || [] } : (dec.plot || { dv: 0, turns: [] }));
        const ok = !c.errors.length && !(entering && c.v < 1);
        game.xcache = new Map();
        const m = ok ? { p: { v: c.v, k: c.turns.length, dir: 0, turns: c.turns, at: c.at, spare: c.spare }, pose: c.pose, st: c.st, thr: c.thr } : pick(u);
        u.dark = !!game.ew && !!dec.dark;   // running dark: no firing, launching or shields this turn
        if (dec.launch && !u.dark) launchNow(u);
        if (dec.strike != null) strikeOverride[s] = dec.strike;
        if (dec.prec) game.precPick[s] = dec.prec;
        game.rrRam = dec.reroll === 'ram' ? u.id : null;
        finish(u, m, dec.mine, dec.ram != null ? dec.ram : null);
        game.rrRam = null;
        return u;
      };
      for (const u of game.units) if (alive(u) && u.platform && !human[u.side]) activate(u);   // computer platforms only turn: they count as moved
      const pending = x => game.units.filter(u => u.side === x && alive(u) && !u.movedNow);
      const nextOf = x => {
        const P = pending(x);
        if (MOVE_ORDER === 'far') { const near = u => Math.min(99, ...foesOf(u).map(e => dist(u, e))); return P.sort((a, b) => near(b) - near(a))[0]; }
        return P.sort((a, b) => a.pts - b.pts)[0];
      };
      const bridgeOf = x => game.units.filter(b => b.side === x && alive(b) && b.sys.bridge && !b.sections.some(y => y.crits.command && y.sys.bridge));
      const bridgeUsed = [false, false];
      // the initiative winner chooses who moves first: the computer always makes the other player go first
      let s = 1 - first;
      if (human[first]) { const dec = (yield { phase: 'move', need: 'first', side: first, game }) || {}; s = dec.first === 'me' ? first : 1 - first; }
      game.moveFirst = s;
      while (pending(0).length || pending(1).length) {
        if (!pending(s).length) s = 1 - s;
        let u;
        // a withdrawing unit moves itself (full speed for the nearest edge): a player's go once they have no other
        const mayOrder = x => !x.routing && (!x.freighter || (!OLD_CONVOY && x === convoyLead(game, s)));
        if (human[s] && pending(s).some(mayOrder)) u = yield* humanMove(s, pending(s).filter(mayOrder), false);
        else if (human[s]) { u = pending(s)[0]; activate(u); }
        else { u = nextOf(s); activate(u); }
        if (opts.log || human[0] || human[1]) yield { phase: 'move', game, unit: u };
        // command bridge: once a turn, straight after a unit within 12 inches of a bridge ship moves, a second one may
        if (!bridgeUsed[s] && !oldAI(s) && !OFF.has('bridge')) {
          const br = bridgeOf(s);
          const near = f => br.some(b => dist(b, f) <= 12);
          const cand = br.length && near(u) ? pending(s).filter(f => near(f) && !f.routing && (!f.freighter || f === convoyLead(game, s))) : [];
          if (cand.length) {
            let v = null;
            if (human[s]) v = yield* humanMove(s, cand, true);
            else { v = cand.sort((a, b) => a.pts - b.pts)[0]; activate(v); }
            if (v) { bridgeUsed[s] = true; game.stats.bridgeDouble = (game.stats.bridgeDouble || 0) + 1; if (opts.log || human[0] || human[1]) yield { phase: 'move', game, unit: v }; }
          }
        }
        s = 1 - s;
      }
      for (const u of game.units) u.movedNow = false;
    }
    if (!alt) for (const u of game.units) if (alive(u) && !human[u.side]) plansNow.set(u, oldAI(u.side) || OFF.has('move') ? chooseMove(u, foesOf(u), game) : chooseMoveRange(u, foesOf(u), game));
    // command bridge: each side names one unit within 12 inches of a bridge ship; it waits, then replots and moves
    // last, seeing where everything else went (the initiative winner's moves last of all)
    const waiting = [];
    for (const side of [1 - first, first]) {
      if (alt || oldAI(side) || OFF.has('bridge') || human[side]) continue;
      const br = game.units.filter(b => b.side === side && alive(b) && b.sys.bridge && !b.sections.some(x => x.crits.command && x.sys.bridge));
      if (!br.length) continue;
      const cand = game.units.filter(f => f.side === side && alive(f) && !f.platform && br.some(b => dist(b, f) <= 12)).sort((a, b) => b.pts - a.pts)[0];
      if (cand) { waiting.push(cand); plansNow.delete(cand); }
    }
    for (const [u, m] of plansNow) u.dark = decideDark(game, u, m);
    for (const u of game.units) if (!alt && !u.dark && !waiting.includes(u) && (!human[u.side] || launchOK.has(u.id)) && !(game.turn === 1 && !OLD_DEPLOY)) {   // a carrier cannot launch on the turn it arrives
      const n = game.craft.length; launchCraft(game, u); if (game.craft.length > n) u.launched = true; }
    for (const [u, m] of plansNow) applyMove(u, m);
    for (const u of waiting) {
      game.xcache = new Map();
      const m = chooseMoveRange(u, foesOf(u), game, { noPredict: true });
      u.dark = decideDark(game, u, m);
      if (!u.dark) { const n = game.craft.length; launchCraft(game, u); if (game.craft.length > n) u.launched = true; }
      applyMove(u, m);
    }
    for (const c of game.craft) if (c.state === 'out' && c.cx == null) { c.cx = c.x; c.cy = c.y; }
    if (opts.onTurn) opts.onTurn(game);
    if (opts.trace) for (const side of [0, 1]) {   // mean range to the nearest enemy this turn, and the turn of first contact
      const us = game.units.filter(u => u.side === side && alive(u)), them = game.units.filter(u => u.side !== side && alive(u));
      if (us.length && them.length) { const k = 'd' + side + 't' + game.turn; game.stats[k] = us.reduce((a, u) => a + Math.min(...them.map(e => dist(u, e))), 0) / us.length; }
    }
    game.strikeT = [0, 1].map(side => strikeTarget(game, side));
    for (const side of [0, 1]) if (strikeOverride[side] != null) { const t = game.units.find(e => e.id === strikeOverride[side] && alive(e)); if (t) game.strikeT[side] = t; }
    game.boardT = BOARD ? [0, 1].map(side => boardTarget(game, side)) : null;
    for (const c of game.craft) if (c.state === 'out') craftMove(game, c);
    if (game.decoys && game.decoys.length) decoyMove(game);
    yield { phase: 'move', game };
    for (const u of game.units) if (u.Ecold != null) { u.E = u.Ecold; u.Ecold = null; }   // drives warm after turn 1
    // Fire phase
    game.salvos = game.next; game.next = [];
    // Duelling code challenges: a player is asked; the computer challenges the most valuable ship it can when most of its
    // firepower bears on it
    for (const x of [0, 1]) {
      const cs = game.units.filter(u => u.side === x && duelTargets(u, game).length);
      if (!cs.length) continue;
      if ((opts.human || [])[x]) {
        const dec = (yield { phase: 'fire', need: 'duel', side: x, game }) || {};
        for (const u of cs) { const tid = (dec.duels || {})[u.id]; if (tid != null && duelTargets(u, game).includes(tid)) { u.duel = tid; LOG(game, { t: 'duel', u: u.id, tgt: tid }); } }
      } else for (const u of cs) {
        const ts = duelTargets(u, game).map(id => game.units.find(q => q.id === id)).sort((a, b) => b.pts - a.pts), t = ts[0];
        let all = 0, on = 0; for (const s2 of u.sections) for (const g of s2.groups) { const fp = groupFP(u, s2, g, dist(u, t)); all += fp; if (fp && bears(u, s2, g, t)) on += fp; }
        if (all && on >= 0.6 * all) { u.duel = t.id; LOG(game, { t: 'duel', u: u.id, tgt: t.id }); }
      }
    }
    if (game.ew) {
      const picks = [null, null];
      for (const x of [0, 1]) if ((opts.human || [])[x] && game.units.some(u => u.side === x && alive(u) && !u.dark) && (game.units.some(t => t.side !== x && alive(t) && t.hidden) || liveDecoys(game, 1 - x).length)) {
        const dec = (yield { phase: 'scan', need: 'scan', side: x, game }) || {};
        picks[x] = dec.scans || {};
      }
      scanPhase(game, picks);
    }
    ordnance(game);
    yield { phase: 'ordnance', game };
    for (const u of game.units) if (u.freighter) u.fired = true;   // freighters carry no weapons and give no fire orders
    let s = first; const owe = [0, 0];
    for (;;) {
      const ready = x => game.units.filter(u => u.side === x && alive(u) && !u.fired);
      if (!ready(0).length && !ready(1).length) break;
      if (!ready(s).length) s = 1 - s;
      if (human[s]) {   // the player picks a unit and gives its orders
        const dec = (yield { phase: 'fire', need: 'fire', side: s, game, ready: ready(s).map(u => u.id) }) || {};
        const u = ready(s).find(x => x.id === dec.unit) || ready(s)[0];
        const fdcC = dec.fdc && !dec.auto ? fdcCentre(u, game) : null, lineM = dec.fdc && !dec.auto && !fdcC ? lineMembers(u, game) : [];
        const centre = fdcC || (lineM.length > 1 ? u : null);
        game.rr = { side: s, n: dec.reroll != null ? +dec.reroll : -1, i: 0 };   // numbers the attacks these orders make (rri)
        if (dec.jump && canJump(u, game)) { u.fired = true; u.jump = true; LOG(game, { t: 'jump', u: u.id }); yield { phase: 'fire', game, unit: u }; if (owe[s] > 0) { owe[s]--; continue; } s = 1 - s; continue; }
        if (centre) {   // the player's fire-direction centre group: every member's orders pool by target and type
          const members = fdcC ? fdcMembers(centre, game) : lineM, pool = new Map(), fired = [u];
          fireOrders(u, game, dec.orders, dec.over, { pool, board: dec.board });
          for (const m of dec.fdc) { const mu = members.find(x => x.id === m.unit && x !== u); if (mu && !mu.fired) { fireOrders(mu, game, m.orders, m.over, { pool, board: m.board }); fired.push(mu); } }
          for (const [t, types] of pool) for (const [type, a] of Object.entries(types)) { if (!alive(t)) continue; const out = {}; attack(t, a.from, a.fp, type, game, { out }); if (type === 'graviton' && out.dmg > 0) gravity(a.from, t, game, a.grav); }
          game.stats.fdcGroups = (game.stats.fdcGroups || 0) + 1;
          owe[1 - s] += fired.length - 1; game.rr = null;
          yield { phase: 'fire', game, unit: u, group: fired };
        } else {
          if (dec.auto) fireUnit(u, game); else fireOrders(u, game, dec.orders, dec.over, { board: dec.board, tractor: dec.tractor });
          game.rr = null;
          yield { phase: 'fire', game, unit: u };
        }
        if (owe[s] > 0) { owe[s]--; continue; }
        s = 1 - s; continue;
      }
      // FTL escapes: the computer jumps out a badly hurt unit that can't take another round
      if (game.ftl) for (const u of ready(s)) if (canJump(u, game) && crippled(u) && remaining(u) <= 3) { u.fired = true; u.jump = true; LOG(game, { t: 'jump', u: u.id }); }
      if (!ready(s).length) continue;
      // fire the unit with the most expected damage first
      const pick = ready(s).map(u => [u, u.pts * (u.stun ? 0.5 : 1)]).sort((a, b) => b[1] - a[1])[0][0];
      // fire-direction centre: every unfired friendly ship within 6 inches of an unfired centre ship (the picked
      // unit's own, or one it is near) fires with it as one squadron; the other player may then fire as many units
      // in a row
      let fdc = oldAI(s) || OFF.has('fdc') ? null : game.units.find(f => f.side === s && alive(f) && !f.fired && f.sys.fdc && !f.sections.some(x => x.crits.targeting && x.sys.fdc) && dist(f, pick) <= 6);
      const lineG = !fdc ? lineMembers(pick, game) : [];
      if (!fdc && lineG.length > 1) fdc = pick;
      if (fdc) {
        const grp = lineG.length > 1 ? lineG : game.units.filter(f => f.side === s && alive(f) && !f.fired && dist(f, fdc) <= 6);
        const pool = new Map();
        for (const m of [fdc, ...grp.filter(f => f !== fdc)]) fireUnit(m, game, pool);
        for (const [t, types] of pool) for (const [type, a] of Object.entries(types)) { if (!alive(t)) continue; const out = {}; attack(t, a.from, a.fp, type, game, { out }); if (type === 'graviton' && out.dmg > 0) gravity(a.from, t, game, a.grav); }
        game.stats.fdcGroups = (game.stats.fdcGroups || 0) + 1;
        owe[1 - s] += grp.length - 1;
        yield { phase: 'fire', game, unit: fdc, group: grp };
      } else { fireUnit(pick, game); yield { phase: 'fire', game, unit: pick }; }
      if (owe[s] > 0) { owe[s]--; continue; }
      s = 1 - s;
    }
    if (game.ew && game.ew.fireReveals) for (const u of game.units) if (alive(u) && (u.shot || u.launched)) u.hidden = false;
    if (game.scen === 'assault') {   // bombardment: attacker cruisers and capitals within 6 inches of the planet, slow, not firing
      const pl = planetOf(game);
      for (const u of game.units) if (pl && u.side === game.attacker && alive(u) && !u.escort && ['Cruiser', 'Capital'].includes(u.group) && !u.bombarded && dist(u, pl) <= pl.r + 6 && u.v <= 4 && !u.shot) {
        u.bombarded = true; const v = Math.ceil(u.pts / 2); game.objVP[u.side] += v; LOG(game, { t: 'bombard', u: u.id, vp: v });
      }
    }
    endPhase(game);
    for (const u of game.units) if (u.jump && alive(u)) { u.withdrawn = true; u.jump = false; LOG(game, { t: 'offtable', u: u.id, jump: true }); }
    if (game.morale) {
      // nerve tests: every unit that has lost at least half its structure rolls a d6 (Green 4+, Regular 3+, Veteran 2+);
      // on a failure it withdraws. An admiral may re-roll one failed test (the computer saves its most valuable units)
      for (const u of game.units) {
        if (!alive(u) || u.platform || u.routing || !halfLost(u)) continue;
        let r = d6(); const need = QUAL_PASS[u.q] || 3;
        if (r < need) {
          const A = admReady(game, u.side);
          if (A) {
            let again = false;
            if ((opts.human || [])[u.side]) { const dec = (yield { phase: 'end', need: 'reroll', side: u.side, game, unit: u.id, roll: r, pass: need }) || {}; again = !!dec.reroll; }
            else again = u.pts >= 0.15 * game.startPts[u.side];
            if (again) { A.used = true; const r0 = r; r = d6(); LOG(game, { t: 'reroll', u: u.id, from: r0, to: r }); }
          }
        }
        LOG(game, { t: 'nerve', u: u.id, roll: r, pass: need, ok: r >= need });
        if (r < need) { u.routing = true; game.stats.routed = (game.stats.routed || 0) + 1; }
      }
      // fleet break: a fleet that has lost half its starting points to destruction or withdrawal ends the battle
      const lost = [0, 1].map(x => game.units.filter(u => u.side === x && (u.dead || u.withdrawn)).reduce((a, u) => a + u.pts, 0));
      game.broken = [0, 1].filter(x => lost[x] * 2 >= game.startPts[x]);
      for (const x of game.broken) LOG(game, { t: 'break', side: x });
    }
    yield { phase: 'end', game };
    if (game.broken && game.broken.length) break;
    scenEndTurn(game);
    if (SCEN === 'obj' && game.turn >= 3) for (const o of OBJS()) {
      const h = [0, 1].map(x => game.units.filter(u => u.side === x && alive(u) && !crippled(u) && dist(u, o) <= 6).reduce((a, u) => a + u.pts, 0));
      if (h[0] !== h[1]) { game.objVP = game.objVP || [0, 0]; game.objVP[h[0] > h[1] ? 0 : 1] += Math.round(game.limit * 0.02); }
    }
    if ([0, 1].some(x => !game.units.some(u => u.side === x && alive(u)))) break;
  }
  const vp = [0, 0];
  for (const u of game.units) vp[1 - u.side] += vpOf(u);
  for (const x of [0, 1]) { const A = game.adm && game.adm[x]; if (A && A.flag && A.flag.dead) vp[1 - x] += A.cost; }
  if (game.scen === 'anchor') { const sb = game.units.find(u => u.starbase), v = Math.round(game.limit * 0.1); if (sb) { if (sb.dead) game.objVP[game.attacker] += v; else game.objVP[1 - game.attacker] += v; } }
  if (game.scen === 'convoy') for (const f of game.units.filter(u => u.freighter && !u.escaped)) { if (f.dead) game.objVP[game.attacker] += Math.round(game.limit * 0.1); else if (crippled(f)) game.objVP[game.attacker] += Math.round(game.limit * 0.05); }
  if (game.objVP) { vp[0] += game.objVP[0]; vp[1] += game.objVP[1]; }
  // hold the field: more points of uncrippled units within 18 inches of the centre scores 10%
  const held = [0, 1].map(x => game.units.filter(u => u.side === x && alive(u) && !crippled(u) && dist(u, { x: W / 2, y: H / 2 }) <= 18).reduce((a, u) => a + u.pts, 0));
  const share = Math.floor(game.limit * 0.1 + 0.5);
  if (game.scen === 'pitched') { if (held[0] > held[1]) vp[0] += share; else if (held[1] > held[0]) vp[1] += share; }
  const margin = Math.floor(game.limit * 0.1 + 0.5);
  return { vp, result: vp[0] - vp[1] >= margin ? 0 : vp[1] - vp[0] >= margin ? 1 : -1, turns: game.turn - 1, attacks: game.stats.attacks, stats: game.stats };
}

// ---------- loading fleets ----------
function packFleet(pack, fleetIndex = 0) {
  return pack.fleets[fleetIndex].units.map(u => ({ design: pack.designs.find(d => d.id === u.design), n: u.n }));
}
const fleetPoints = fl => fl.reduce((a, e) => a + B.analyse(e.design, e.n || 1).pts, 0);

module.exports = { anchorOK, exchange: (...a) => exchange(...a), prefRange: (...a) => prefRange(...a), play, playSteps, SCEN_INFO, entrySegs, segPoint, snapEntry, lof, terrainOK, TERRAIN_R, raiderEntry, lineMembers, duelTargets, arrivalOK, arrivalSpot, canJump, ramTargets, tractorTargets, layMines, gravity, scanOptions, scanNumber, QUAL_PASS, halfLost, admReady, checkPlot, fireView, fdcCentre, fdcMembers, boardOptions, arcKey, curAF, marinesHome, entrySlots, moveState, LAUNCHERS, MAXR, arcOf, vpOf, crippled, boxesLeft, shipsLeft, setSeed, setEW, EW_VARIANTS, packFleet, fleetPoints, makeUnit, B, W, H };
