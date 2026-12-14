/* ================================================================ BATTLE (stage 1: AI against AI, step by step)
   Plays two fleets with the battle simulator (tools/sim/sim.js, inlined as BFCSIM) and shows the game on a table,
   phase by phase. Tokens are top-down renders (tokens/), tinted per side at run time. */
const TOKENS = /*TOKENS*/null;
const BCOL = [['Blue', '#2F6BFF'], ['Red', '#E5483B'], ['Green', '#2FB85A'], ['Gold', '#E0A82E'], ['Purple', '#9B5CE6'], ['Orange', '#F07A2A'], ['Teal', '#22B5B0'], ['Grey', '#9AA3AD']];
const bt = {
  cfg: { a: null, b: null, col: ['#2F6BFF', '#E5483B'], seed: 1, scen: 'pitched', mode: 'play', morale: null, precision: false, ew: false, ram: false, ftl: false, terrain: 'none' },
  arcOn: true, arcHide: new Set(), tdeg: 45,
  plots: {}, launch: {}, strike: null, ent: {}, mine: {}, dark: {}, ram: {}, fsel: null, forders: {}, fover: null, psel: null,
  rep: null, i: 0, sel: null, zoom: 1, panX: 0, panY: 0, playing: null, tween: null, full: false,
};
const BTW = 72, BTH = 48;
window.__bfcBattle = () => bt;   // for automated tests
window.__bfcCloud = () => ({ cloud: typeof cloud !== 'undefined' ? cloud : null, bcloud, renderBattle, ON, onlinePull, stateChk, bview, sx, sy });   // for automated tests
const CRAFT_TOKEN = { fbomber: 'fighter-bomber', repair: 'shuttle', layer: 'minelayer' };
const PHASE_NAME = { anchor: 'Before turn 1: your fleet at anchor', vanguard: 'Before turn 1: vanguard', terrain: 'Before turn 1: terrain', duel: 'Fire phase: challenges', reserves: 'Before turn 1: reserves', scan: 'Fire phase: scans', seize: 'Move phase: initiative', reroll: 'End phase: nerve test', entry: 'Opening orders', plot: 'Plot phase', activate: 'Move phase: your move', first: 'Move phase: who moves first', deploy: 'Deployment', move: 'Move phase', ordnance: 'Fire phase: small craft and salvos', fire: 'Fire phase: ship fire', end: 'End phase' };
const KIND_NAME = { mine: 'mines', ram: 'collision', salvo: 'missile salvo', smart: 'smart missiles', craft: 'small craft strike', bomber: 'bomber strike', pd: 'point defence', massdriver: 'mass driver', ion: 'ion cannon', siege: 'siege cannon', swarm: 'swarm rockets', plasma: 'plasma cannon', kinetic: 'kinetic battery', thermal: 'thermal cannon', scatter: 'scatter cannon', graviton: 'graviton projector' };

/* ---------- fleets that can play ---------- */
function battleFleets() {
  const out = [];
  for (const f of store.fleets) out.push({ key: 'my:' + f.id, name: f.name || 'Untitled fleet', group: 'Your fleets', limit: f.limit || 1500, morale: !!f.morale, admiral: !!f.admiral && f.units.some(u => u.flag), doctrine: f.doctrine || null,
    units: () => f.units.map(u => ({ design: byId(u.design), n: u.n || 1, q: f.morale ? (u.q || 'regular') : 'regular', flag: !!(f.admiral && u.flag) })).filter(u => u.design) });
  for (const p of officialPacks()) (p.fleets || []).forEach((f, i) => out.push({ key: 'off:' + p.id + ':' + i, name: f.name, group: 'Official sample fleets', limit: f.limit || 1500,
    units: () => f.units.map(u => ({ design: normDesign(clone(p.designs.find(d => d.id === u.design))), n: u.n || 1 })).filter(u => u.design) }));
  return out;
}
const bfleet = k => battleFleets().find(f => f.key === k);

/* ---------- tokens ---------- */
const tokImg = new Map(), tokTint = new Map();
function designToken(d) {
  if (!TOKENS || !d) return null;
  const m = String(d.id || '').match(/official-([a-z0-9-]+)$/);
  const key = m && TOKENS.ships[m[1]] ? m[1] : slug(d.name);
  return TOKENS.ships[key] ? TOKENS.ships[key] : null;
}
function craftToken(pack, role) { const c = TOKENS && TOKENS.craft[pack]; return c ? c[CRAFT_TOKEN[role] || role] || c.fighter : null; }
function packOf(d) { const t = designToken(d); if (t) return t.pack; const f = (d.faction || '').toLowerCase(); return Object.keys((TOKENS || {}).craft || {}).find(k => f && k.startsWith(slug(f).split('-')[0])) || 'meridian-directorate'; }
function loadImg(file) {
  if (tokImg.has(file)) return tokImg.get(file);
  const im = new Image(); im.onload = () => { tokTint.clear(); drawBattle(); }; im.src = 'tokens/' + file; tokImg.set(file, im); return im;
}
function tinted(file, col) {
  const k = file + col; if (tokTint.has(k)) return tokTint.get(k);
  const im = loadImg(file); if (!im.complete || !im.naturalWidth) return null;
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const x = c.getContext('2d');
  x.drawImage(im, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'screen'; x.globalAlpha = 0.42; x.drawImage(im, 0, 0); x.globalAlpha = 1;
  x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0);
  tokTint.set(k, c); return c;
}
const lengthMM = mass => Math.round(31.25 * Math.pow(mass / 8, 0.495) * 2) / 2;
function baseMM(d, r) {
  if (r.platform) return d.mass > 38 ? 80 : d.mass > 16 ? 60 : 40;
  const g = r.cls ? r.cls.group : 'Cruiser', name = r.cls ? r.cls.name : '';
  return g === 'Titan' || /^Super/i.test(name) ? 80 : g === 'Capital' ? 60 : g === 'Cruiser' ? 40 : 32;
}

/* ---------- running a battle ---------- */
// Every battle gets fresh dice from the browser's secure random generator. The seed is never shown; it is kept only
// inside the battle's save record so autosave, save files and undo can rebuild the game exactly.
function freshSeed() {
  const c = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 4294967296);
  return (c >>> 0) || 1;
}
// Planetary assault and Caught at anchor: the defender may spend up to 25% of its points on defence platforms
// the share of a fleet's points in defence platforms
const platShare = (units, side) => { const us = units.map(u => BFCSIM.makeUnit(u.design, u.n || 1, side)), tot = us.reduce((a, u) => a + u.pts, 0); return tot ? us.filter(u => u.platform).reduce((a, u) => a + u.pts, 0) / tot : 0; };
function platformLimit(A, fa, Bf, fb) {
  const sc = bt.cfg.scen || 'pitched'; if (!['assault', 'anchor'].includes(sc)) return null;
  const dSide = bt.cfg.role === 'attack' ? 1 : 0, f = dSide ? Bf : A, us = (dSide ? fb : fa).map(u => BFCSIM.makeUnit(u.design, u.n || 1, dSide));
  const tot = us.reduce((a, u) => a + u.pts, 0), pl = us.filter(u => u.platform).reduce((a, u) => a + u.pts, 0);
  if (!tot || pl <= tot * 0.25) return null;
  return `${dSide ? 'The opponent' : 'Your fleet'} (${f.name}) puts ${Math.round(100 * pl / tot)}% of its points into defence platforms. The defender in ${BFCSIM.SCEN_INFO[sc].name} may spend up to 25%.`;
}
function runBattle() {
  const A = bfleet(bt.cfg.a), Bf = bfleet(bt.cfg.b);
  if (!A || !Bf) { toast('Choose both fleets first.'); return; }
  const fa = A.units(), fb = Bf.units();
  if (!fa.length || !fb.length) { toast('A fleet has no designs in your library.'); return; }
  { const bad = platformLimit(A, fa, Bf, fb); if (bad) { toast(bad); return; } }
  bt.cfg.seed = freshSeed();
  BFCSIM.setSeed(bt.cfg.seed);
  const limit = Math.max(A.limit, Bf.limit);
  if (bt.cfg.mode === 'play') {
    startLive({ v: 1, names: [A.name, Bf.name], col: bt.cfg.col.slice(), seed: bt.cfg.seed, limit, fa: clone(fa), fb: clone(fb), rules: gameRules(A, Bf), decs: [] });
    bt.i = 0; bt.sel = null; bt.zoom = 1; bt.panX = bt.panY = 0;
    renderBattle(); return;
  }
  const gen = BFCSIM.playSteps(fa, fb, { log: true, limit, ...gameRules(A, Bf) });
  const frames = []; let meta = null, r, li = 0;
  while (!(r = gen.next()).done) {
    const st = r.value, g = st.game;
    if (!meta) meta = battleMeta(g);
    frames.push(battleSnap(st, g, g.log.slice(li))); li = g.log.length;
  }
  bt.rep = { meta, frames, result: r.value, names: [A.name, Bf.name], limit, seed: bt.cfg.seed, col: bt.cfg.col.slice(), scen: bt.cfg.scen || 'pitched' };
  bt.i = 0; bt.sel = null; bt.zoom = 1; bt.panX = bt.panY = 0; stopPlay();
  renderBattle();
}
/* ---------- saving, resuming and undo ----------
   A game against the computer is its fleets, its dice seed and the player's decisions in order: replaying the
   decisions rebuilds every frame exactly, so the same record gives autosave, save files and undo. */
const BSAVE = 'bfc-battle-v1';
const SCEN_LIST = [['pitched', 'Pitched battle (8 turns)', 1], ['meeting', 'Meeting engagement (8 turns)', 1], ['breakthrough', 'Breakthrough (8 turns)', 1], ['assault', 'Planetary assault (8 turns)', 1], ['anchor', 'Caught at anchor (8 turns)', 1], ['convoy', 'Convoy raid (10 turns)', 1]];
const SCEN_RULE = {
  pitched: ['Pitched battle', 'Both fleets enter on turn 1 from their own long edges. At the end, the side with more points of uncrippled units within 18" of the centre scores 10% of the game size (hold the field).'],
  meeting: ['Meeting engagement', 'Each side enters only on the left half of its own edge. Up to half the fleet by points is the vanguard, arriving on turn 1; the rest roll to arrive from turn 2 (4+, then 3+, then automatically on turn 4). From turn 3, at the end of each turn, the side with more points of uncrippled units within 12" of the central beacon scores 5% of the game size.'],
  assault: ['Planetary assault', 'A planet 6" across sits 12" from the defender\'s edge; the defender\'s platforms start within 12" of it. In the End phase each attacker\'s cruiser or capital within 6" of the planet\'s edge that moved 4" or less and fired no weapons bombards it, scoring half its points (once per ship). From turn 3 the defender scores 5% a turn with more points of uncrippled units than the attacker within 12" of the planet\'s edge.'],
  anchor: ['Caught at anchor', 'The fleets use the short edges. The defender starts on the table within 24" of its edge at speed 0, beside a free starbase (a Bulwark gun platform) 6" from its edge. Cold drives: on turn 1 the defender\'s units spend only half their engine points, and the attacker has the initiative. The attacker scores 10% of the game size if the starbase is destroyed; the defender 10% if it is still there at the end.'],
  convoy: ['Convoy raid', 'The defender and six free freighters enter from the defender\'s short edge; the freighters run for the far short edge at full speed (they move themselves). The attacker enters from either long edge at least 48" from the defender\'s short edge. 10 turns. The attacker scores 10% of the game size for each freighter destroyed, 5% for each crippled at the end; the defender 10% for each that escapes.'],
  breakthrough: ['Breakthrough', 'The attacker must break through the defender\'s edge. An attacker\'s unit that leaves by the defender\'s edge scores half its points for the attacker (a quarter if crippled), rounded up, and does not count as withdrawn. From turn 3, at the end of each turn, the defender scores 5% of the game size if it has more points of uncrippled units than the attacker within 12" of its edge.'],
};
// optional rules for this game: morale (the setup switch, on by default when either fleet uses it) and each fleet's admiral
const moraleDefault = (A, Bf) => !!((A && A.morale) || (Bf && Bf.morale));
function gameRules(A, Bf, c = bt.cfg) { return { morale: c.morale != null ? c.morale : moraleDefault(A, Bf), admiral: [!!(A && A.admiral), !!(Bf && Bf.admiral)], precision: !!c.precision, ew: c.ew ? 'rules' : null, ram: !!c.ram, ftl: !!c.ftl, scenario: c.scen || 'pitched', attacker: (BFCSIM.SCEN_INFO[c.scen] || {}).roles ? (c.role === 'attack' ? 0 : 1) : null, terrain: c.terrain && c.terrain !== 'none' ? c.terrain : null, doctrine: [A && A.doctrine || null, Bf && Bf.doctrine || null] }; }
function startLive(sv) {
  stopPlay();
  bt.prec = null;
  BFCSIM.setSeed(sv.seed);
  const gen = BFCSIM.playSteps(clone(sv.fa), clone(sv.fb), { log: true, limit: sv.limit, human: sv.online ? [true, true] : [true, false], resetIds: true, ...(sv.rules || {}) });
  bt.rep = { me: sv.online ? sv.online.me : 0, online: sv.online || null, meta: null, frames: [], live: true, gen, game: null, need: null, li: 0, result: null, names: sv.names, limit: sv.limit, seed: sv.seed, col: sv.col.slice(), scen: (sv.rules || {}).scenario || 'pitched', save: { ...sv, decs: [] } };
  bt.replaying = true;
  try {
    liveAdvance(undefined, true);
    for (const d of sv.decs || []) { if (!bt.rep.need || bt.rep.need.need !== d.need) break; liveAdvance(d.dec, true); }
  } finally { bt.replaying = false; }
  if (bt.rep.need && myNeed()) prepDecision();
  bt.i = btTotal() - 1;
  autosave();
}
const saveRecord = R => ({ ...R.save, saved: new Date().toISOString(), turn: R.game ? R.game.turn : 0, done: !!R.result, vp: R.result ? R.result.vp : (R.frames.length ? R.frames[R.frames.length - 1].vp : [0, 0]) });
function autosave() {
  const R = bt.rep; if (!R || !R.live || !R.save) return;
  try { localStorage.setItem(BSAVE, JSON.stringify(saveRecord(R))); } catch (e) { /* storage full or blocked: the game goes on unsaved */ }
  // a game saved to the player's account keeps its cloud copy up to date, a few seconds after the last order
  if (R.save.cloudId && cloudOK() && !bt.replaying) { clearTimeout(bcloud.timer); bcloud.timer = setTimeout(() => cloudPush().catch(e => { bcloud.err = cloudBattleErr(e); }), 3000); }
}
/* saved battles in the player's account (Supabase table battles, private to them): the same record as a save file */
const bcloud = { list: null, err: '', loading: false, timer: null };
const cloudOK = () => typeof cloud !== 'undefined' && !!cloud.sb && !!cloud.user;
const cloudBattleErr = e => { const m = (e && e.message) || String(e); return /relation|schema cache|does not exist/i.test(m) ? 'Saved battles in your account are not switched on yet. Your game is still saved in this browser.' : cloudErr(e); };
async function cloudPush() {
  const R = bt.rep; if (!R || !R.save || !cloudOK()) return false;
  const rec = saveRecord(R); delete rec.cloudId;
  const row = { name: `${rec.names[0]} vs ${rec.names[1]}, ${rec.done ? 'finished' : 'turn ' + Math.max(1, rec.turn)}`.slice(0, 200), data: rec };
  if (R.save.cloudId) { const d = must(await cloud.sb.from('battles').update(row).eq('id', R.save.cloudId).select('id')); if (d.length) return true; }
  const d = must(await cloud.sb.from('battles').insert(row).select('id').single());
  R.save.cloudId = d.id; bcloud.list = null; autosave(); return true;
}
function cloudSaveNow() {
  if (!cloudOK()) { signInDialog(); return; }
  const first = !bt.rep.save.cloudId;
  work_('Saving to your account...', async () => { try { await cloudPush(); } catch (e) { throw new Error(cloudBattleErr(e)); } toast(first ? 'Saved to your account. It now updates after every order.' : 'Saved to your account'); renderBattle(); });
}
async function cloudList() {
  if (!cloudOK() || bcloud.loading) return; bcloud.loading = true; bcloud.err = '';
  try { bcloud.list = must(await cloud.sb.from('battles').select('id,name,updated_at').order('updated_at', { ascending: false }).limit(50)); }
  catch (e) { bcloud.list = []; bcloud.err = cloudBattleErr(e); }
  bcloud.loading = false; if (bt.setup || !bt.rep) renderBattle();
}
function cloudOpen(id) {
  work_('Opening...', async () => {
    const r = must(await cloud.sb.from('battles').select('data').eq('id', id).single()), sv = r && r.data;
    if (!sv || sv.v !== 1 || !Array.isArray(sv.decs)) { toast('That saved battle could not be read.'); return; }
    bt.setup = false; bt.zoom = 1; bt.panX = bt.panY = 0; bt.sel = null; startLive({ ...sv, cloudId: id }); renderBattle();
  });
}
function cloudDelete(id) {
  confirmBox('Delete this saved battle from your account?', 'It cannot be brought back. A copy saved in this browser or to a file is not affected.', 'Delete', () => work_('Deleting...', async () => {
    must(await cloud.sb.from('battles').delete().eq('id', id)); if (bt.rep && bt.rep.save && bt.rep.save.cloudId === id) delete bt.rep.save.cloudId;
    bcloud.list = null; toast('Deleted from your account'); renderBattle(); }));
}
function loadSave() { try { const s = JSON.parse(localStorage.getItem(BSAVE) || 'null'); return s && s.v === 1 && Array.isArray(s.decs) ? s : null; } catch (e) { return null; } }
// undo: take back your last move while the move phase it was made in is still going (no dice rolled since)
function canUndo() {
  const R = bt.rep; if (!R || !R.live || !R.save || R.result || !R.need || R.online) return false;
  const d = R.save.decs[R.save.decs.length - 1];
  return !!d && ['move', 'first'].includes(d.need) && R.need.need === 'move' && R.game.turn === d.turn;
}
function undoLast() {
  const R = bt.rep, sv = { ...R.save, decs: R.save.decs.slice(0, -1) }, keep = { sel: bt.sel, zoom: bt.zoom, panX: bt.panX, panY: bt.panY, tdeg: bt.tdeg };
  startLive(sv); Object.assign(bt, keep);
  if (bt.rep.need && bt.rep.need.need === 'move' && bt.rep.need.ready.includes(R.save.decs[R.save.decs.length - 1].dec.unit)) { bt.psel = R.save.decs[R.save.decs.length - 1].dec.unit; bt.sel = bt.psel; }
  battleUpdate(); toast('Move taken back');
}
function saveFile() {
  const R = bt.rep; if (!R || !R.save) return;
  const blob = new Blob([JSON.stringify({ ...R.save, saved: new Date().toISOString(), app: 'Battlefleet Commander Shipyard battle' })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `Battle ${R.names[0]} vs ${R.names[1]} turn ${R.game ? R.game.turn : 0}.json`.replace(/[^\w .-]+/g, ' ').replace(/ +/g, ' ');
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function openSaveFile(file) {
  const fr = new FileReader();
  fr.onload = () => {
    let sv = null; try { sv = JSON.parse(fr.result); } catch (e) { /* handled below */ }
    if (!sv || sv.v !== 1 || !Array.isArray(sv.decs) || !sv.fa || !sv.fb) { toast('That file is not a saved battle.'); return; }
    bt.setup = false; bt.zoom = 1; bt.panX = bt.panY = 0; bt.sel = null; startLive(sv); renderBattle();
    if (bt.rep.save.decs.length < sv.decs.length) toast('The save was made with an older version: it resumes where the two stop agreeing.');
  };
  fr.readAsText(file);
}
function battleMeta(g) {
  const m = {};
  const seen = {}, count = {};
  for (const u of g.units) { const k = u.side + '|' + u.name + '|' + u.n; count[k] = (count[k] || 0) + 1; }
  for (const u of g.units) {
    const r = B.analyse(u.design, u.n), tk = designToken(u.design), k = u.side + '|' + u.name + '|' + u.n;
    seen[k] = (seen[k] || 0) + 1;
    m[u.id] = { id: u.id, side: u.side, name: u.name, design: u.design, n: u.n, escort: u.escort, pts: u.pts, type: u.design.type || (r.cls && r.cls.name) || '',
      base: baseMM(u.design, r) / 25.4, len: ((tk && tk.mm) || lengthMM(u.design.mass)) / 25.4, tok: tk, pack: packOf(u.design), shipS: u.shipS, tag: count[k] > 1 ? seen[k] : 0,
      arm: u.sections.map(s => ({ pd: s.pd || 0, groups: s.groups.map(g => ({ type: g.type, af: g.af, arcs: g.arcs || [], spinal: g.spinal })) })) };
  }
  return m;
}
function battleSnap(st, g, events) {
  const units = g.units.map(u => ({ id: u.id, x: u.x, y: u.y, hd: u.hd, v: u.v, dead: u.dead, wd: u.withdrawn, res: g.turn <= 1 && !u.platform && !u.entered, rout: !!u.routing, doc: u.doc || null, hid: !!(g.ew && u.hidden), dark: !!(g.ew && u.dark), held: !!(u.held && u.held >= g.turn), noFire: !!u.noFire, rsv: !!u.reserve, reinf: !!u.reinf, broke: !!u.broke, jump: !!u.jump, duel: u.duel != null ? u.duel : null, q: g.morale && !u.platform ? u.q : null, flag: !!(g.adm && g.adm[u.side] && g.adm[u.side].flag === u), cap: u.captured, stun: u.stun,
    st: u.stat ? 'stationary' : u.slow ? 'slow' : u.fast ? 'very fast' : u.mfast ? 'fast' : 'cruising',
    ships: BFCSIM.shipsLeft(u), crip: !u.dead && BFCSIM.crippled(u),
    sec: u.sections.map(s => ({ arc: s.arc, S: s.S, dmg: s.dmg, wh: s.wh, abl: s.abl, ablMax: s.ablMax, dead: s.dead, crits: Object.keys(s.crits), boarders: s.boarders, bSide: s.bSide })),
    craft: u.hangar.filter(c => c.state === 'aboard').length }));
  const craft = g.craft.filter(c => c.state === 'out').map(c => ({ side: c.side, x: c.x, y: c.y, label: c.label, role: c.kind === 'gunship' ? gunshipKey(c) : c.role, home: c.home ? c.home.id : null }));
  const vp = [0, 0]; for (const u of g.units) vp[1 - u.side] += BFCSIM.vpOf(u);
  if (g.objVP) { vp[0] += g.objVP[0]; vp[1] += g.objVP[1]; }   // scenario points scored so far
  const decoys = (g.decoys || []).filter(d => !d.gone).map(d => ({ id: d.id, side: d.side, x: d.x, y: d.y, hd: d.hd, res: !d.entered }));
  return { decoys, scen: g.scen, att: g.attacker, terrain: (g.terrain || []).map(k => ({ ...k })), wrecks: (g.wrecks || []).map(w => ({ x: w.x, y: w.y, r: w.r })), mines: (g.mines || []).map(m => ({ x: m.x, y: m.y, af: m.af, side: m.side })), ew: !!g.ew, phase: st.phase, turn: g.turn, unit: st.unit ? st.unit.id : null, group: st.group ? st.group.map(x => x.id) : null, first: g.first, units, craft, vp, events };
}
function gunshipKey(c) {
  const l = (c.label || '').toLowerCase();
  return l.includes('interdictor') ? 'gunship-interdictor' : l.includes('missile') ? 'gunship-missile' : l.includes('point-defence') ? 'gunship-pd' : l.startsWith('light') ? 'gunship-light' : l.startsWith('heavy') ? 'gunship-heavy' : 'gunship';
}

/* ---------- playing a side yourself ---------- */
// frames played so far, plus a live frame for the decision the game is waiting on
const btTotal = () => bt.rep.frames.length + (bt.rep.need ? 1 : 0);
const btFrame = i => { const R = bt.rep; return i < R.frames.length ? R.frames[i] : R.now; };
const btLive = () => bt.rep.live && bt.rep.need && bt.i === btTotal() - 1 && !bt.playing;
const myNeed = () => { const R = bt.rep; return !!(R && R.need && (!R.online || R.need.side === meSide())); };
function liveAdvance(dec, first, remote) {
  const R = bt.rep, start = R.frames.length;
  // online: the player's own orders go to the friend's browser (with a check of the game as it stands)
  if (R.online && dec !== undefined && R.need && !bt.replaying && !remote) onlineSend({ match_id: R.online.id, seq: R.save.decs.length, side: R.need.side, need: R.need.need, turn: R.game.turn, dec: clone(dec), chk: stateChk(R.game) });
  // arrival previews move the live unit: put them back so the simulator only ever sees the order itself
  if (bt.arr && !bt.replaying) for (const [id, o] of Object.entries(bt.arr)) { const u = R.game && R.game.units.find(q => q.id === +id); if (u) Object.assign(u, { x: o.x0, y: o.y0, hd: o.hd0, v: o.v0 }); }
  if (dec !== undefined && R.need && R.save) { R.save.decs.push({ need: R.need.need, turn: R.game.turn, dec: clone(dec) }); R.decLi = R.game.log.length; }
  let r = R.gen.next(dec);
  while (!r.done) {
    const st = r.value, g = st.game; R.game = g;
    if (!R.meta) { R.meta = battleMeta(g); R.dIds = (g.decoys || []).filter(d => d.side !== meSide()).map(d => d.id); }
    if (st.need) { R.need = st; R.now = battleSnap({ phase: st.need === 'entry' ? 'entry' : st.need === 'plot' ? 'plot' : st.need === 'move' ? 'activate' : st.need === 'first' ? 'first' : st.need === 'seize' ? 'seize' : st.need === 'reroll' ? 'reroll' : st.need === 'scan' ? 'scan' : st.need === 'reserves' ? 'reserves' : st.need === 'duel' ? 'duel' : st.need === 'terrain' ? 'terrain' : st.need === 'vanguard' ? 'vanguard' : st.need === 'anchor' ? 'anchor' : 'fire' }, g, g.log.slice(R.li)); R.now.need = st.need; break; }
    R.frames.push(battleSnap(st, g, g.log.slice(R.li))); R.li = g.log.length;
    r = R.gen.next();
  }
  if (r.done) { R.result = r.value; R.need = null; R.now = null; }
  if (bt.replaying) return;   // rebuilding a saved game: no decisions to prepare or frames to show until the end
  autosave();
  if (R.need && myNeed()) prepDecision();
  if (R.online) onlineAfter();
  // show what happened since the last decision, then the new decision
  if (!first && R.frames.length > start) { bt.i = start; bt.playing = setTimeout(playStep, 250); battleUpdate(); }
  else { bt.i = btTotal() - 1; if ($('#bcv')) battleUpdate(); }
}
function prepDecision() {
  const R = bt.rep, n = R.need, g = R.game, mine = g.units.filter(u => u.side === n.side && !u.dead && !u.withdrawn);
  if (n.need === 'entry') {
    bt.ent = {}; mine.forEach(u => { bt.ent[u.id] = { x: Math.round(n.side === 0 ? u.x : BTW - u.x), v: u.v }; });
    bt.psel = mine[0] ? mine[0].id : null;
  } else if (n.need === 'plot') {
    bt.plots = {}; bt.launch = {};
    for (const u of mine) { bt.plots[u.id] = { dv: 0, turns: [], thr: false }; if (u.hangar.some(c => c.state === 'aboard' && c.ready)) bt.launch[u.id] = g.turn > 1; }
    if (!bt.psel || !mine.some(u => u.id === bt.psel)) bt.psel = mine[0] ? mine[0].id : null;
    if (bt.strike != null && !g.units.some(e => e.id === bt.strike && !e.dead && !e.withdrawn)) bt.strike = null;
  } else if (n.need === 'move') {
    bt.plots = {}; bt.launch = {}; bt.ent = {};
    for (const id of n.ready) {
      const u = liveUnit(id); bt.plots[id] = { dv: 0, turns: [], thr: false };
      if (u.hangar.some(c => c.state === 'aboard' && c.ready)) bt.launch[id] = g.turn > 1;
      if (entering(u)) bt.ent[id] = entDefault(u, n.side, Math.max(1, u.v));
    }
    if (!n.ready.includes(bt.psel)) bt.psel = n.ready[0];
    if (bt.strike != null && !g.units.some(e => e.id === bt.strike && !e.dead && !e.withdrawn)) bt.strike = null;
  } else if (n.need === 'fire') {
    if (!n.ready.includes(bt.fsel)) bt.fsel = n.ready[0];
    autoOrders();
  } else if (n.need === 'scan') {   // suggested scans: each unit takes the easiest blip not already being scanned
    bt.scans = {}; const taken = new Set();
    for (const u of mine) {
      const o = BFCSIM.scanOptions(u, g); if (!o.n || !o.cand.length) continue;
      const order = o.cand.filter(c => c.need <= 6).sort((a, b) => (taken.has(a.t) - taken.has(b.t)) || a.need - b.need);
      bt.scans[u.id] = order.slice(0, o.n).map(c => c.t); bt.scans[u.id].forEach(t => taken.add(t));
    }
  }
  if (n.need === 'reserves') bt.rsv = [];
  if (n.need === 'anchor') bt.anc = { sel: (g.units.find(u => u.side === n.side && !u.starbase) || {}).id, pos: {} };
  if (n.need === 'vanguard') { bt.van = []; let tot = 0; for (const u of g.units.filter(q => q.side === n.side).sort((a, b) => b.E - a.E || b.pts - a.pts)) if (tot + u.pts <= n.cap) { bt.van.push(u.id); tot += u.pts; } }
  if (n.need === 'duel') bt.duels = {};
  if (n.need === 'terrain') bt.tplace = { type: (bt.tplace && bt.tplace.type) || 'gas', x: null, y: null };
  if (n.need === 'move') { bt.arr = {}; for (const id of n.ready) { const u = liveUnit(id); if (u && u.arriving === g.turn) bt.arr[id] = { x: Math.round(u.x), y: Math.round(u.y), hd: Math.round(((u.hd % 360) + 360) % 360), v: u.v, x0: u.x, y0: u.y, hd0: u.hd, v0: u.v }; } }
  if (n.need === 'fire') bt.fjump = false;
  if (n.need === 'move') { bt.mine = {}; bt.ram = {}; bt.dark = {}; bt.prec = g.precPick && g.precPick[n.side] || bt.prec; if (g.ew && g.turn === 1) for (const id of n.ready) { const u = liveUnit(id); if (u && u.sys.stealth) bt.dark[id] = true; } }
  // the ship panel and its arcs follow the unit you are giving orders to
  if (['move', 'plot', 'entry'].includes(n.need) && bt.psel != null) bt.sel = bt.psel;
  if (n.need === 'fire' && bt.fsel != null) bt.sel = bt.fsel;
}
const liveUnit = id => bt.rep.game.units.find(u => u.id === id);
// a unit entering the table on turn 1: it picks its point on the edge and its starting speed as part of its move
const entering = u => !u.entered && !u.platform;
// entry: a segment of the side's entry edges and a distance along it (from the player's left end)
const entPoint = (u, e, side) => { const sg = BFCSIM.entrySegs(bt.rep.game, side, u)[e.seg] || BFCSIM.entrySegs(bt.rep.game, side, u)[0]; return BFCSIM.segPoint(sg, e.t); };
const entDefault = (u, side, v) => { const sn = BFCSIM.snapEntry(bt.rep.game, side, u, { x: u.x, y: u.y }); return { seg: sn.seg, t: sn.t, v }; };
// the move the player has set up for a unit, checked against the rules (an entering unit at its chosen point and speed)
function previewMove(u) {
  const pl = bt.plots[u.id], e = bt.ent[u.id];
  if (!e) return BFCSIM.checkPlot(u, pl);
  const ox = u.x, oy = u.y, ohd = u.hd, ov = u.v, side = bt.rep.need.side;
  const pt = entPoint(u, e, side); u.x = pt.x; u.y = pt.y; u.hd = pt.hd;
  u.v = e.v;
  const c = BFCSIM.checkPlot(u, { ...pl, dv: 0 });
  u.x = ox; u.y = oy; u.hd = ohd; u.v = ov; return c;
}
const enemiesOf = side => bt.rep.game.units.filter(e => e.side !== side && !e.dead && !e.withdrawn && !(bt.rep.live && bt.rep.game.ew && e.hidden));
// electronic warfare: in a game against the computer, an enemy unit not yet scanned is a blip to the player: no name,
// facing, token or arcs. Blips carry a fixed letter so the scan orders can name them
const unknown = (u, f) => !!(bt.rep && bt.rep.live && u && u.hid && bt.rep.meta[u.id] && bt.rep.meta[u.id].side !== meSide());
// letters go to the opponent's units and dummy blips in a shuffled order fixed by the game's seed, so a letter says
// nothing about which counters are dummies
const blipLetter = id => {
  const R = bt.rep, key = k => (Math.imul(k + 1, 2654435761) ^ Math.imul((R.seed | 0) + 7, 40503)) >>> 0;
  const ids = Object.keys(R.meta).map(Number).filter(k => R.meta[k].side !== meSide()).concat(R.dIds || []).sort((a, b) => key(a) - key(b) || a - b), i = ids.indexOf(id);
  return i < 0 ? '?' : (i < 26 ? String.fromCharCode(65 + i) : 'Z' + (i - 25));
};
const WNAME = t => (B.WEAPONS[t] && B.WEAPONS[t].name) || t;
// starting orders for the selected unit: each group at the target it does most to, within fire control
function autoOrdersFor(u) {
  const R = bt.rep, out = {}; if (!u) return out;
  const fc = Math.max(1, u.escort ? BFCSIM.shipsLeft(u) : u.FC), used = new Set();
  const opts = [];
  u.sections.forEach((s, si) => s.groups.forEach((g, gi) => {
    for (const e of enemiesOf(u.side)) { const v = BFCSIM.fireView(u, si, gi, e, R.game); if (v.ok) opts.push({ key: si + ':' + gi, e: e.id, score: (v.launcher ? v.fp / 4 : v.col) * (e.pts / 100 + 1) }); }
  }));
  opts.sort((a, b) => b.score - a.score);
  for (const o of opts) { if (out[o.key] !== undefined) continue; if (!used.has(o.e) && used.size >= fc) continue; out[o.key] = o.e; used.add(o.e); }
  return out;
}
function autoOrders() {
  bt.forders = autoOrdersFor(liveUnit(bt.fsel)); bt.fover = null;
  bt.fsplit = {}; bt.fboard = { marines: null, torp: null }; bt.fdcOn = false; bt.gord = {}; bt.fgrav = {}; bt.ftractor = null;
}
// fire-direction centre group the unit being fired can fire with (members other than itself), or null
function fdcGroup(u) {
  const R = bt.rep; if (!u) return null;
  const c = BFCSIM.fdcCentre(u, R.game);
  if (!c) { const lm = BFCSIM.lineMembers(u, R.game).filter(m => m !== u && R.need.ready.includes(m.id)); return lm.length ? { centre: u, members: lm, line: true } : null; }
  const mem = BFCSIM.fdcMembers(c, R.game).filter(m => m !== u && R.need.ready.includes(m.id));
  return mem.length ? { centre: c, members: mem } : null;
}
// targets the unit engages with its orders (fire control), and how many groups fire
function fireUse(u, ord, split, board) {
  const used = new Set(); let groups = 0;
  for (const [k, t] of Object.entries(ord || {})) if (t != null && !(split && split[k])) { used.add(t); groups++; }
  for (const list of Object.values(split || {})) { let any = false; for (const p of list) if (p.t != null && p.af > 0) { used.add(p.t); any = true; } if (any) groups++; }
  if (board && board.torp) used.add(board.torp.target);
  return { used, groups };
}
function ordersOf(ord, split, grav) {
  const out = [], gv = k => grav && grav[k] && grav[k] !== 'auto' ? { grav: grav[k] } : {};
  for (const [k, t] of Object.entries(ord || {})) { if (t == null || (split && split[k])) continue; const [sec, grp] = k.split(':').map(Number); out.push({ sec, grp, target: t, ...gv(k) }); }
  for (const [k, list] of Object.entries(split || {})) { const [sec, grp] = k.split(':').map(Number); for (const p of list) if (p.t != null && p.af > 0) out.push({ sec, grp, target: p.t, af: p.af, ...gv(k) }); }
  return out;
}
// the site header wraps to two rows on narrow screens: the pinned battle table sits just below it
// the battle page in portrait pins the table to the top of the screen and lets the site header scroll away;
// --pinh (the pinned height) keeps focused controls from scrolling in under it
(() => {
  const set = () => {
    document.body.classList.toggle('rbattle', route() === 'battle');
    const t = document.querySelector('.btable'), pinned = t && getComputedStyle(t).position === 'sticky';
    document.documentElement.style.setProperty('--pinh', pinned ? t.offsetHeight + 'px' : '0px');
  };
  window.addEventListener('resize', set); window.addEventListener('hashchange', () => setTimeout(set, 0)); setTimeout(set, 0);
  bt.pinSet = set;
})();
/* ---------- rule reminders: hover, focus or tap a dotted term ---------- */
const RULE = {
  engine: ['Engine rating', 'The engine points a ship can spend each turn, on speed changes (1 point an inch) and turns. Top speed is 4 inches per point.'],
  state: ['Movement state', 'Set by how far the ship moves this turn. Stationary (0") defence -2, slow (1 to 4") -1, cruising (5 to 7") none, fast (8 to 11") +1, very fast (12" or more) +2.'],
  turncost: ['Turn cost', 'Each turn is up to 45 degrees and costs the same, whatever its size: 1/2 point stationary or slow, 1 cruising or fast, 2 very fast.'],
  handling: ['Handling limit', 'The most turns a ship can make in one move, whatever its engine points: escorts 4, cruisers 3, capitals 2, titans 1, each one more when stationary or slow.'],
  legs: ['Where turns happen', 'A moving ship turns only after moving at least a quarter of its speed (rounded up) since the start of its move or its last turn, and must move that far again after its last turn. Ships with agile thrusters may make their last turn at the very end. A stationary ship turns in place.'],
  agile: ['Agile thrusters', 'A ship with agile thrusters gains +1 defence for the turn if it ends its move with at least one whole engine point unspent. It may also make its last turn at the very end of its move.'],
  thrusters: ['Combat thrusters', 'Once a game, 2 extra engine points in one move, for speed or turns. They cannot take the ship past its top speed or its handling limit.'],
  entry: ['Entering the table', 'A unit enters as its first move: anywhere on its own edge, at a starting speed from 1 inch to its top speed, in place of a speed change.'],
  launch: ['Launching small craft', 'When it activates, before it moves, a carrier may launch up to half its loaded bays, rounding up. A gunship uses two bays of that. Not on the turn it arrives.'],
  initiative: ['Initiative', 'Each player rolls a d6 at the start of the turn; a tie goes to the player with fewer units left (reroll if equal). The winner chooses who moves first, and fires first in the ship fire step.'],
  bridge: ['Command bridge', 'After the flagship\'s unit or a unit within 12" of it moves, another unit within 12" of the bridge may move straight away.'],
  fc: ['Fire control', 'The number of different targets a ship can engage in one turn. An escort squadron engages up to one target per ship left.'],
  column: ['Column', 'Firepower divided by the target\'s defence, rounded down, picks the column of the damage chart. Column 0 does nothing.'],
  defence: ['Defence', 'Armour plus shields, adjusted by the target\'s movement state, agile thrusters and strain. Some weapons ignore shields or lower armour.'],
  firepower: ['Firepower', 'A group\'s AF times its range multiplier: 3 at short range, 2 at medium, 1 at long.'],
  overcharge: ['Reactor overcharge', 'One group fires at 1.5 times its AF. On a 1 the reactor surges and damages the ship.'],
  pd: ['Point defence', 'An all-round group that intercepts salvos and craft and can fire at ships within 6 inches at multiplier 1.'],
  spinal: ['Spinal mount', 'Fires only into a 45-degree cone dead ahead.'],
  salvo: ['Missile salvo', 'Launchers place a salvo marker that strikes the target in the next ordnance step. Point defence can intercept it.'],
  ion: ['Ion marker', 'Moves a unit\'s weapons one column right until the End phase; at most 3 on a unit.'],
  crippled: ['Crippled', 'A unit that has lost at least half its structure, or every weapons box. It gives up half its points as VP even if it survives.'],
  terrain: ['Terrain', 'Gas cloud: +1 defence per 3" of cloud the line of fire crosses. Dust cloud: +1 defence per inch crossed; a d6 for each 3" moved inside, a 1 costs a structure box. Asteroid field: blocks a line of fire passing right through, +2 defence for a target inside; moving as dust. Planet: blocks lines of fire; a ship that touches it is destroyed. Wrecks: +1 defence per wreck base crossed; a d6 per wreck moved through, a 1 costs a box.'],
  ftl: ['FTL arrivals and escapes', 'Before deployment, hold up to half your units in reserve. From turn 2 each rolls to arrive (4+ on turn 2, 3+ on turn 3, 2+ later) anywhere at least 24" from every enemy ship, facing any way, at any speed up to its maximum; its shields count as 0 until the End phase. A unit that starts the turn at half its top speed or more may jump out instead of firing: it is removed in the End phase and counts as withdrawn. No ship may arrive or jump out within 36" of an interdiction field.'],
  ram: ['Ramming', 'Declare a ram when the ship activates, naming an enemy ship its move passes within 1 inch of. The rammer first takes a morale test (Green 4+, Regular 3+, Veteran 2+): if it fails, the crew lose their nerve, the ram is called off, and the ship finishes its move and fires as normal. Then the target evades on a d6 of 4+, or 3+ if its engine rating is higher. Otherwise each ship takes one attack: AF = the other ship\'s starting structure x the rammer\'s speed / 4, multiplier 3, armour only. Neither ship may fire that turn.'],
  tractor: ['Tractor beam', 'Instead of firing one weapon group, lock on to an enemy ship of lower mass (or a small craft) within 6 inches. On a 4+ the ship must move at speed 0 next turn and counts as stationary.'],
  mines: ['Mines', 'A mine layer group drops one marker on the path its ship moved, with its current AF (an escort squadron one a turn); each group keeps up to 3. In the ordnance step point defence and flak may sweep enemy mines within 6" and minesweepers within 2"; then each mine attacks the nearest enemy ship within 2" at multiplier 3 and is removed.'],
  ew: ['Electronic warfare', 'Units start as blips. At the start of the Fire phase each unit may scan one enemy blip within 72" (an escort squadron scans once, from its lead ship): a d6 of the scan number or more identifies it. Only identified ships can be fired at. A blip that fires or launches is revealed at the end of the Fire phase. Recon flights reveal every blip within 12".'],
  dark: ['Running dark', 'A unit that runs dark when it activates can\'t fire, launch or use shields that turn, and scans against it need 2 more (4 with stealth). A stealth ship that ran dark and is more than 24" from every enemy becomes a blip again in the End phase.'],
  gravity: ['Graviton projector', 'If the attack does damage, the firing player pushes the target up to 2 inches in any direction or turns it up to 45 degrees. A ship pushed into another stops, and each takes an attack of half the other\'s starting structure at multiplier 3, armour only. Pushed off the table, it has left. Titans and platforms can only be turned.'],
  precision: ['Precision strikes', 'When an attack made only by small craft scores a critical hit, the attacker may choose Command or Shields instead of rolling. The computer picks Shields while they are up, otherwise Command. You choose for your own craft when you move.'],
  nerve: ['Morale and withdrawal', 'In the End phase every unit that has lost at least half its structure rolls a d6: Green passes on 4+, Regular 3+, Veteran 2+. On a failure it withdraws: full speed for the nearest edge, firing only at ships that attacked it that turn, and it scores as withdrawn. A fleet that has lost half its starting points to destruction or withdrawal breaks, and the battle ends.'],
  admiral: ['Admiral', 'Once a game, the admiral may re-roll one roll for the fleet or seize the initiative after it is rolled. A Command critical on the flagship stops the admiral until repaired; if the flagship is destroyed or captured, the enemy scores the admiral\'s cost.'],
  split: ['Splitting fire', 'A group may divide its firepower between several targets in the same arc. Each target uses one fire control, and each portion is a separate attack.'],
  fdc: ['Fire-direction centre', 'Every friendly ship within 6 inches of the centre ship may combine fire with it and each other as if one squadron. Each ship still uses one fire control on a target. The group fires as one turn of the fire step; the other player may then fire that many units in a row.'],
  boarding: ['Boarding', 'Instead of firing one weapon group, a ship within 2 inches of an enemy ship may send marine teams across, or launch a boarding torpedo at one within 12 inches (one fire control; point defence may shoot it down). Teams fight in the End phase.'],
  weapbox: ['Weapons box', 'A box on the damage track; each takes two hits before it is crossed out. Each box crossed out cuts the unit\'s AF.'],
};
const ruleOf = key => { if (key && key.startsWith('scen:')) return SCEN_RULE[key.slice(5)] || null; if (key && key.startsWith('doc:')) { const D = B.DOCTRINES[key.slice(4)]; return D ? [D.name, `Covers ${D.units}. ${D.benefit} Drawback: ${D.drawback}`] : null; } return RULE[key]; };
const rt = (key, text) => ruleOf(key) ? `<span class="brule" tabindex="0" data-rule="${key}">${text}</span>` : text;
function ruleTip(el) {
  let tip = $('#brtip');
  if (!el) { if (tip) tip.hidden = true; return; }
  const r = ruleOf(el.dataset.rule); if (!r) return;
  if (!tip) { tip = document.createElement('div'); tip.id = 'brtip'; tip.className = 'brtip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
  tip.innerHTML = `<b>${esc(r[0])}</b>${esc(r[1])}`; tip.hidden = false;
  const b = el.getBoundingClientRect(), w = Math.min(300, window.innerWidth - 16);
  tip.style.width = w + 'px';
  tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, b.left + b.width / 2 - w / 2)) + 'px';
  const h = tip.offsetHeight, below = b.bottom + 8 + h < window.innerHeight;
  tip.style.top = (window.scrollY + (below ? b.bottom + 8 : b.top - h - 8)) + 'px';
}
document.addEventListener('mouseover', e => { const t = e.target.closest && e.target.closest('.brule'); if (t) ruleTip(t); });
document.addEventListener('mouseout', e => { const t = e.target.closest && e.target.closest('.brule'); if (t && !t.contains(e.relatedTarget)) ruleTip(null); });
document.addEventListener('focusin', e => { const t = e.target.closest && e.target.closest('.brule'); ruleTip(t || null); });
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('.brule'); if (t) { e.preventDefault(); ruleTip(t); } else ruleTip(null); }, true);
window.addEventListener('scroll', () => ruleTip(null), { passive: true });
// the admiral's re-roll, offered for the player's last orders: one of the attacks it just made, or a failed ram test.
// Taking it rebuilds the game with the re-roll added to those orders (only the chosen dice change)
function rerollOffer() {
  const R = bt.rep; if (!R || !R.live || !R.save || R.result || !R.need || R.online || R.decLi == null || bt.i !== btTotal() - 1) return null;
  const d = R.save.decs[R.save.decs.length - 1], g = R.game; if (!d || d.dec.reroll != null || !BFCSIM.admReady(g, 0)) return null;
  const evs = g.log.slice(R.decLi), mine = id => R.meta[id] && R.meta[id].side === meSide();
  if (d.need === 'fire') { const at = evs.filter(e => e.t === 'attack' && e.rri && mine(e.from)); return at.length ? { kind: 'attack', list: at } : null; }
  if (d.need === 'move') { const b = evs.find(e => e.t === 'ram' && e.balk && mine(e.u)); return b ? { kind: 'ram', ev: b } : null; }
  return null;
}
function takeReroll(n) {
  const R = bt.rep, decs = R.save.decs.map(x => clone(x)); decs[decs.length - 1].dec.reroll = n;
  const keep = { sel: bt.sel, zoom: bt.zoom, panX: bt.panX, panY: bt.panY, tdeg: bt.tdeg };
  startLive({ ...R.save, decs }); Object.assign(bt, keep); battleUpdate(); toast('The admiral re-rolls');
}
function renderDecision() {
  renderDecision0();
  { const o = rerollOffer(), el = $('#bdec'), R = bt.rep, nm = id => esc(unitLabel(R.meta[id]));
    if (o && el && !el.hidden) el.insertAdjacentHTML('afterbegin', `<div class="brr"><b>${rt('admiral', 'Admiral')}: re-roll?</b> Once a game, after any roll for your fleet. ${o.kind === 'ram'
      ? `<div><button class="btn sm" data-b="rr" data-n="ram">Re-roll ${nm(o.ev.u)}'s ram morale test (rolled ${o.ev.nerve}, needed ${o.ev.nneed}+)</button></div>`
      : `<div class="brrl">${o.list.map((e, k) => `<button class="btn sm" data-b="rr" data-n="${e.rri}">${nm(e.from)} at ${nm(e.u)}: ${e.dice.map(p => p.join(' and ')).join(', ')} (${e.hull + e.weap ? `${e.hull + e.weap} damage` : 'no damage'})</button>`).join('')}</div>`}</div>`); }
  const el = $('#bdec'); if (el && !el.hidden && btLive() && canUndo()) el.insertAdjacentHTML('afterbegin', `<div class="bundo"><button class="btn sm" data-b="undo" title="Take back your last move. The computer's moves since then are taken back too.">Undo my last move</button></div>`);
}
function renderDecision0() {
  const R = bt.rep, el = $('#bdec'); if (!el) return;
  if (!R.live) { el.hidden = true; return; }
  el.hidden = false;
  if (R.result) { el.innerHTML = `<h2>Game over</h2><p class="muted" style="margin:0">Step back through the battle with the controls, or start a new one.</p>`; return; }
  if (!btLive()) { el.innerHTML = bt.playing ? `<p class="muted" style="margin:0">Showing what happened...</p><button class="btn sm" data-b="skip">Skip to my orders</button>` : `<p class="muted" style="margin:0">You are looking back at an earlier step.</p><button class="btn sm pri" data-b="now">Back to my orders</button>`; return; }
  const n = R.need, g = R.game;
  if (R.online && n.side !== meSide()) { el.innerHTML = onlineWaitHtml(n); return; }
  if (n.need === 'entry') {
    const mine = g.units.filter(u => u.side === n.side && !u.platform);
    el.innerHTML = `<h2>Opening orders</h2><p class="muted bhelp">Choose where each unit crosses your table edge (inches from your left corner) and its starting speed. Tap a unit, then tap the table to place it.</p>
      <div class="bord">${mine.map(u => { const m = R.meta[u.id], o = bt.ent[u.id]; return `<div class="borow${bt.psel === u.id ? ' on' : ''}" data-b="psel" data-id="${u.id}"><b>${esc(unitLabel(m))}</b>
        <label>Entry <input type="number" min="0" max="72" step="1" value="${o.x}" data-ent="x" data-id="${u.id}" aria-label="${esc(m.name)} entry point">"</label>
        <label>Speed <input type="number" min="0" max="${4 * u.E}" step="1" value="${o.v}" data-ent="v" data-id="${u.id}" aria-label="${esc(m.name)} starting speed">" <small class="muted">(top ${4 * u.E})</small></label></div>`; }).join('')}</div>
      <button class="btn pri" data-b="go-entry">Start the battle</button>`;
    return;
  }
  if (n.need === 'vanguard') {
    const mine = g.units.filter(u => u.side === n.side), tot = mine.filter(u => bt.van.includes(u.id)).reduce((a, u) => a + u.pts, 0);
    el.innerHTML = `<h2>Your vanguard</h2><p class="muted bhelp">Up to half your fleet by points (${n.cap}) arrives on turn 1, on the left half of your edge. The rest roll to arrive from turn 2: 4+ on turn 2, 3+ on turn 3, automatically on turn 4. ${rt('scen:meeting', 'Meeting engagement')}</p>
      <div class="bplot">${mine.map(u => { const on = bt.van.includes(u.id), dis = !on && tot + u.pts > n.cap; return `<label class="chk sm"><input type="checkbox" data-van="${u.id}"${on ? ' checked' : ''}${dis ? ' disabled' : ''}><span>${esc(unitLabel(R.meta[u.id]))} <span class="muted">${u.pts} pts, top speed ${4 * u.E}"</span></span></label>`; }).join('')}
      <p class="muted" style="margin:6px 0 0">${tot} of ${n.cap} points</p></div>
      <div class="row" style="margin-top:10px"><button class="btn pri" data-b="go-van"${bt.van.length ? '' : ' disabled'}>Send this vanguard</button></div>`;
    return;
  }
  if (n.need === 'anchor') {
    const A = bt.anc, mine = g.units.filter(u => u.side === n.side && !u.starbase), sel = liveUnit(A.sel), H8 = [[0, 'Up the table'], [45, 'Up and away'], [90, 'Away from your edge'], [135, 'Down and away'], [180, 'Down the table']];
    const away = g.attacker === 0 ? 1 : 0, fx = d => away ? (d === 90 ? 180 : d === 45 ? 135 : d === 135 ? 225 : d === 0 ? 90 : 270) : (d === 90 ? 0 : d === 45 ? 45 : d === 135 ? -45 : d === 0 ? 90 : -90);
    el.innerHTML = `<h2>Your fleet at anchor</h2><p class="muted bhelp">${rt('scen:anchor', 'Caught at anchor')}: place each unit within 24" of your edge (shaded), at least 2" from your other units. Pick a unit, then tap the table. Units you don't move keep the standard layout.</p>
      <div class="bulist">${mine.map(u => `<button type="button" class="btn sm${u.id === A.sel ? ' pri' : ''}" data-b="anc-sel" data-id="${u.id}">${esc(unitLabel(R.meta[u.id]))}${A.pos[u.id] ? ' ✓' : ''}</button>`).join(' ')}</div>
      ${sel && !sel.platform ? `<label class="lab2">Facing<select data-ahd="1">${H8.map(([d, t]) => `<option value="${fx(d)}"${((((A.pos[sel.id] && A.pos[sel.id].hd != null ? A.pos[sel.id].hd : sel.hd) - fx(d)) % 360) + 360) % 360 === 0 ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
      ${A.bad ? '<div class="bcrit">Not there: keep within 24" of your edge, on the table, and at least 2" from your other units.</div>' : ''}
      <div class="row" style="margin-top:10px"><button class="btn pri" data-b="go-anc">Done placing</button></div>`;
    return;
  }
  if (n.need === 'terrain') {
    const T = bt.tplace, ok = T.x != null && BFCSIM.terrainOK(g, { type: T.type, r: BFCSIM.TERRAIN_R[T.type], x: T.x, y: T.y });
    el.innerHTML = `<h2>Place terrain (${n.n} of 2)</h2><p class="muted bhelp">Players take turns placing a piece; keep it at least 12" from the long edges where the fleets enter (shaded) and clear of other pieces. Pick a piece, then tap the table.</p>
      <label class="lab2">Piece<select data-ttype="1">${['gas', 'dust', 'asteroid', 'planet'].map(k => `<option value="${k}"${T.type === k ? ' selected' : ''}>${TCOL[k][1]} (${BFCSIM.TERRAIN_R[k] * 2}" across)</option>`).join('')}</select></label>
      <p class="muted" style="font-size:13px;margin:6px 0">${rt('terrain', 'What each piece does')}</p>
      ${T.x != null && !ok ? '<div class="bcrit">Too close to an entry edge or another piece.</div>' : ''}
      <div class="row" style="margin-top:10px"><button class="btn pri" data-b="go-terr"${ok ? '' : ' disabled'}>Place it</button></div>`;
    return;
  }
  if (n.need === 'duel') {
    const cs = g.units.filter(u => u.side === n.side && BFCSIM.duelTargets(u, g).length);
    el.innerHTML = `<h2>Turn ${g.turn}: challenges</h2><p class="muted bhelp">Under the ${rt('doc:duel', 'Duelling code')} each of these ships may challenge one enemy ship within 12" in its fore arc. Its weapon groups then fire only at that ship, with +1 column; that ship's weapon groups also gain +1 column against it, and marines aboard it fight on 4+.</p>
      <div class="bplot">${cs.map(u => `<div class="bgrp"><label class="lab2"><b>${esc(unitLabel(R.meta[u.id]))}</b><select data-duel="${u.id}"><option value="">No challenge</option>${BFCSIM.duelTargets(u, g).map(id => `<option value="${id}"${bt.duels[u.id] === id ? ' selected' : ''}>${esc(unitLabel(R.meta[id]))} (${Math.round(Math.hypot(liveUnit(id).x - u.x, liveUnit(id).y - u.y))}")</option>`).join('')}</select></label></div>`).join('')}</div>
      <div class="row" style="margin-top:10px"><button class="btn pri" data-b="go-duel">${Object.values(bt.duels).some(x => x != null) ? 'Issue challenges' : 'No challenges'}</button></div>`;
    return;
  }
  if (n.need === 'reserves') {
    const mine = g.units.filter(u => u.side === n.side && !u.platform);
    el.innerHTML = `<h2>FTL reserves</h2><p class="muted bhelp">Hold up to ${n.max} unit${n.max === 1 ? '' : 's'} back in ${rt('ftl', 'reserve')}. From turn 2 each rolls to arrive (4+ on turn 2, 3+ on turn 3, 2+ later) anywhere at least 24" from every enemy ship, then moves; its shields count as 0 that turn.</p>
      <div class="bplot">${mine.map(u => `<label class="chk sm"><input type="checkbox" data-rsv="${u.id}"${(bt.rsv || []).includes(u.id) ? ' checked' : ''}${!(bt.rsv || []).includes(u.id) && (bt.rsv || []).length >= n.max ? ' disabled' : ''}><span>${esc(unitLabel(R.meta[u.id]))} <span class="muted">${R.meta[u.id].pts} pts</span></span></label>`).join('')}</div>
      <div class="row" style="margin-top:10px"><button class="btn pri" data-b="go-rsv">${(bt.rsv || []).length ? `Hold ${(bt.rsv || []).length} in reserve` : 'No reserves'}</button></div>`;
    return;
  }
  if (n.need === 'scan') {
    const mine = g.units.filter(u => u.side === n.side && !u.dead && !u.withdrawn);
    let rows = '';
    for (const u of mine) {
      const o = BFCSIM.scanOptions(u, g); if (!o.n || !o.cand.length) continue;
      const cur = bt.scans[u.id] || [];
      rows += `<div class="bgrp"><div><b>${esc(unitLabel(R.meta[u.id]))}</b> <span class="muted">${R.meta[u.id].escort ? 'one scan, from the lead ship' : '1 scan'}${u.sys.sensors ? ', enhanced sensors' : ''}${u.sys.lrs ? ', long-range sensors' : ''}</span></div>
        ${Array.from({ length: o.n }, (_, k) => `<select data-scan="${u.id}|${k}" aria-label="Scan ${k + 1}"><option value="">No scan</option>${o.cand.slice().sort((a, b) => a.need - b.need).map(c => `<option value="${c.t}"${cur[k] === c.t ? ' selected' : ''}${c.need > 6 ? ' disabled' : ''}>Blip ${blipLetter(c.t)} at ${c.r}": ${c.need <= 1 ? 'certain' : c.need > 6 ? 'out of reach' : `needs ${c.need}+`}</option>`).join('')}</select>`).join('')}</div>`;
    }
    el.innerHTML = `<h2>Turn ${g.turn}: scans</h2><p class="muted bhelp">Each unit may ${rt('ew', 'scan')} one enemy blip; an escort squadron scans once, from its lead ship, and a scan reveals a whole squadron. Roll a d6: the scan number starts at 2, +1 for each full 12" beyond the first 12", +2 if the blip runs dark or has stealth (+4 for both). An identified ship can be fired at.</p>
      <div class="bplot">${rows || '<p class="muted">None of your units can reach a blip.</p>'}</div>
      <div class="row" style="margin-top:10px"><button class="btn pri" data-b="go-scan">Scan</button></div>`;
    return;
  }
  if (n.need === 'seize') {
    const A = g.adm[n.side], fl = A && A.flag;
    el.innerHTML = `<h2>Turn ${g.turn}: ${esc(oppName())} won the initiative</h2><p class="muted bhelp">Your ${rt('admiral', 'admiral')} aboard ${fl ? esc(unitLabel(R.meta[fl.id])) : 'the flagship'} can seize it for this turn, as if you had won the roll. Once a game: it can't then re-roll a nerve test.</p>
      <div class="row"><button class="btn pri" data-b="seize-yes">Seize the initiative</button><button class="btn" data-b="seize-no">Not now</button></div>`;
    return;
  }
  if (n.need === 'reroll') {
    const m = R.meta[n.unit];
    el.innerHTML = `<h2>${esc(unitLabel(m))} fails its nerve test</h2><p class="muted bhelp">It rolled ${n.roll} and needed ${n.pass} or more. On a failure it ${rt('nerve', 'withdraws')}: full speed for the nearest edge, firing only at ships that attacked it that turn, and it scores as withdrawn. Your ${rt('admiral', 'admiral')} can re-roll it, once a game.</p>
      <div class="row"><button class="btn pri" data-b="reroll-yes">Re-roll</button><button class="btn" data-b="reroll-no">Let it withdraw</button></div>`;
    return;
  }
  if (n.need === 'first') {
    el.innerHTML = `<h2>Turn ${g.turn}: you have the initiative</h2><p class="muted bhelp">You won the ${rt('initiative', 'initiative')} roll. Choose who moves first. Moving second lets you see where the enemy's first unit goes before you commit; the player with more units left moves the last few with everything else already in place.</p>
      <div class="row"><button class="btn pri" data-b="first-them">Computer moves first</button><button class="btn" data-b="first-me">I move first</button></div>`;
    return;
  }
  if (n.need === 'move') {
    const u = liveUnit(bt.psel), m = u && R.meta[u.id];
    let det = '';
    if (u) {
      const pl = bt.plots[u.id], c = previewMove(u), ent = bt.ent[u.id], stName = { stat: 'stationary', slow: 'slow', cruise: c.v >= 8 ? 'fast' : 'cruising', fast: 'very fast' }[c.st];
      const def = { stat: '-2', slow: '-1', cruise: c.v >= 8 ? '+1' : '0', fast: '+2' }[c.st];
      det = `<div class="bplot"><div class="buh"><h3 style="--c:${R.col[n.side]}">${esc(unitLabel(m))}</h3><span class="muted">${rt('engine', `engine ${u.E}, top speed ${4 * u.E}"`)}</span></div>
        ${u.platform ? `<p class="muted bhelp">A platform may turn up to 45 degrees.</p>${turnControls(pl, true)}` : `
        ${bt.arr && bt.arr[u.id] ? (() => { const o = bt.arr[u.id], ok = BFCSIM.arrivalOK(u, o, g); return `<p class="muted bhelp">${rt('ftl', 'Arriving from FTL')}: tap the table to place it at least 24" from every enemy ship (and outside any interdiction field), then set its facing and speed.</p>
          <div class="bord"><div class="borow on"><label>x <input type="number" min="0" max="72" value="${o.x}" data-arr="x" style="width:4.5em"></label><label>y <input type="number" min="0" max="48" value="${o.y}" data-arr="y" style="width:4.5em"></label><label>Facing <input type="number" min="0" max="359" step="15" value="${o.hd}" data-arr="hd" style="width:4.5em">&deg;</label><label>Speed <input type="number" min="0" max="${4 * u.E}" value="${o.v}" data-arr="v" style="width:4em">"</label></div></div>${ok ? '' : '<div class="bcrit">Too close to an enemy ship or inside an interdiction field: the standard spot will be used.</div>'}`; })() : ''}
        ${ent ? `<p class="muted bhelp">${rt('entry', 'Entering the table')}: pick a point on your edge (tap the table) and a starting speed, then add any turns.</p>
          ${(() => { const segs = BFCSIM.entrySegs(g, n.side, u), sg = segs[ent.seg] || segs[0], L = Math.round(Math.hypot(sg.bx - sg.ax, sg.by - sg.ay)); return `<div class="bord"><div class="borow on">${segs.length > 1 ? `<label>Edge <select data-ent="edge" data-id="${u.id}">${segs.map((q, i) => `<option value="${i}"${ent.seg === i ? ' selected' : ''}>${q.short ? (i === 1 ? 'Left short edge (raider)' : 'Right short edge (raider)') : 'Your edge'}</option>`).join('')}</select></label>` : ''}<label>${sg.short ? 'Inches from your edge' : 'Inches from the left end'} <input type="number" min="0" max="${L}" step="1" value="${ent.t}" data-ent="x" data-id="${u.id}" aria-label="Entry point"> <small class="muted">(0 to ${L})</small></label>`; })()}
          <label>Starting speed <input type="number" min="1" max="${4 * u.E}" step="1" value="${ent.v}" data-ent="v" data-id="${u.id}" aria-label="Starting speed">" <small class="muted">(1 to ${4 * u.E})</small></label></div></div>`
        : `<div class="bspd"><span>Speed</span><button class="btn sm" data-b="dv" data-d="-1" aria-label="Slower">&minus;</button><b>${u.v}" &rarr; ${c.v}"</b><button class="btn sm" data-b="dv" data-d="1" aria-label="Faster">+</button></div>`}
        ${turnControls(pl, false, c)}
        <div class="bpinfo">${rt('legs', c.v + '"')} · ${rt('state', `${stName} (defence ${def})`)} · ${ent ? '' : `${rt('turncost', `engine ${c.cost} of ${c.E}`)} · `}${rt('handling', `turns ${pl.turns.length} of ${c.lim}`)}${c.spare >= 1 && u.agileThr ? ' · ' + rt('agile', 'agile +1') : ''}</div>
        ${u.sys.thrusters && !u.thrUsed ? `<label class="chk sm"><input type="checkbox" data-b="thr"${pl.thr ? ' checked' : ''}><span>Fire ${rt('thrusters', 'combat thrusters')} (+2 engine points, once a game)</span></label>` : ''}`}
        ${u.sections.some(sc => !sc.dead && (sc.layers || []).length) ? `<label class="lab2">${rt('mines', 'Lay a mine')} on this move<select data-mine="${u.id}">${MINE_OPTS.map(([k, l]) => `<option value="${k}"${(bt.mine[u.id] || 'auto') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
        ${g.ram && !u.platform ? (() => { const rts = BFCSIM.ramTargets(u, c.pose.path, g).filter(id => enemiesOf(n.side).some(e => e.id === id)); return rts.length ? `<label class="lab2">${rt('ram', 'Ram')} an enemy this move passes within 1" of (morale test ${BFCSIM.QUAL_PASS[u.q] || 3}+ first)<select data-ram="${u.id}"><option value="">No ram</option>${rts.map(id => `<option value="${id}"${bt.ram[u.id] === id ? ' selected' : ''}>${esc(unitLabel(R.meta[id]))}</option>`).join('')}</select></label>` : ''; })() : ''}
        ${g.ew ? `<label class="chk sm"><input type="checkbox" data-dark="${u.id}"${bt.dark && bt.dark[u.id] ? ' checked' : ''}><span>${rt('dark', 'Run dark')} this turn: harder to scan, but no firing, launching or shields${u.sys.stealth ? ' (stealth)' : ''}</span></label>` : ''}
        ${bt.launch[u.id] !== undefined ? `<label class="chk sm"><input type="checkbox" data-b="lnch"${bt.launch[u.id] ? ' checked' : ''}${g.turn === 1 ? ' disabled' : ''}><span>${rt('launch', 'Launch small craft')}${g.turn === 1 ? ' (not on the turn it arrives)' : ` (${u.hangar.filter(k => k.state === 'aboard' && k.ready).length} ready)`}</span></label>` : ''}
        ${c.errors.map(e => `<div class="bcrit">${esc(e)}</div>`).join('')}${c.off ? `<div class="bcrit">This move leaves the table: the unit withdraws.</div>` : ''}</div>`;
    }
    const mine = g.units.filter(x => x.side === n.side && !x.dead && !x.withdrawn);
    const strikers = g.craft.some(k => k.side === n.side && k.state === 'out' && k.strike) || mine.some(x => x.hangar.some(k => k.strike));
    el.innerHTML = `<h2>${n.bonus ? 'Command bridge: move another unit now?' : `Turn ${g.turn}: your move`}</h2><p class="muted bhelp">${n.bonus ? `Your ${rt('bridge', 'command bridge')} lets one more unit within 12" of it move straight away, before ${esc(oppName())} moves again.` : `Pick one unit to move. Players take turns, one unit each. Moving first this turn (${rt('initiative', 'initiative')}): <b style="color:${R.col[g.moveFirst]}">${esc(R.names[g.moveFirst])}</b>.`}</p>
      <div class="bulist">${n.ready.map(id => { const x = liveUnit(id), c = previewMove(x); return `<button type="button" class="bud${bt.psel === id ? ' on' : ''}${c.errors.length ? ' bad' : ''}" data-b="psel" data-id="${id}">${esc(unitLabel(R.meta[id]))}<small>${c.errors.length ? 'needs a change' : c.v + '"'}</small></button>`; }).join('')}</div>
      ${det}
      ${strikers ? `<label class="lab" for="bstk" style="margin-top:8px;display:block">Strike craft target</label><select id="bstk"><option value="">Let the flight leaders choose</option>${enemiesOf(n.side).map(e => `<option value="${e.id}"${bt.strike === e.id ? ' selected' : ''}>${esc(unitLabel(R.meta[e.id]))}</option>`).join('')}</select>${g.precision ? `<label class="lab" for="bprc" style="margin-top:8px;display:block">${rt('precision', 'Precision strikes')}: critical hits from your small craft</label><select id="bprc">${[['auto', 'Shields while up, then Command'], ['command', 'Command'], ['shields', 'Shields (Command if it has none)'], ['roll', 'Roll as normal']].map(([k, t]) => `<option value="${k}"${(bt.prec || 'auto') === k ? ' selected' : ''}>${t}</option>`).join('')}</select>` : ''}` : ''}
      <div class="row" style="margin-top:10px"><button class="btn pri" data-b="go-move">Move this unit</button>${n.bonus ? '<button class="btn" data-b="go-pass">No, carry on</button>' : ''}</div>`;
    return;
  }
  if (n.need === 'plot') {
    const mine = g.units.filter(u => u.side === n.side && !u.dead && !u.withdrawn);
    const u = liveUnit(bt.psel), m = u && R.meta[u.id];
    let det = '';
    if (u) {
      const pl = bt.plots[u.id], c = BFCSIM.checkPlot(u, pl), stName = { stat: 'stationary', slow: 'slow', cruise: c.v >= 8 ? 'fast' : 'cruising', fast: 'very fast' }[c.st];
      const def = { stat: '-2', slow: '-1', cruise: c.v >= 8 ? '+1' : '0', fast: '+2' }[c.st];
      const enterErr = g.turn === 1 && !u.platform && c.v < 1 ? ['Entering units must move at least 1 inch.'] : [];
      const seq = []; const at = c.at || pl.turns.map((_, i) => Math.max(0, c.v) * (i + 1) / (pl.turns.length + 1));
      for (let i = 0, done = 0; i <= pl.turns.length; i++) { const L = (i < pl.turns.length ? at[i] : Math.max(0, c.v)) - done; done += L; if (L > 1e-9 || i < pl.turns.length) seq.push(fmtIn(L)); if (i < pl.turns.length) seq.push(turnLabel(pl.turns[i])); }
      det = `<div class="bplot"><div class="buh"><h3 style="--c:${R.col[n.side]}">${esc(unitLabel(m))}</h3><span class="muted">engine ${u.E}, top speed ${4 * u.E}"</span></div>
        ${u.platform ? `<p class="muted bhelp">A platform may turn up to 45 degrees.</p>${turnControls(pl, true)}` : `
        <div class="bspd"><span>Speed</span><button class="btn sm" data-b="dv" data-d="-1" aria-label="Slower">&minus;</button><b>${u.v}" &rarr; ${c.v}"</b><button class="btn sm" data-b="dv" data-d="1" aria-label="Faster">+</button></div>
        ${turnControls(pl, false, c)}
        <div class="bpinfo"><code>${pl.dv >= 0 ? '+' : ''}${pl.dv}, ${seq.join(' ')}</code> · ${stName} (defence ${def}) · engine ${c.cost} of ${c.E}${c.spare >= 1 && u.agileThr ? ' · agile +1' : ''} · turns ${pl.turns.length} of ${c.lim}</div>
        ${u.sys.thrusters && !u.thrUsed ? `<label class="chk sm"><input type="checkbox" data-b="thr"${pl.thr ? ' checked' : ''}><span>Fire ${rt('thrusters', 'combat thrusters')} (+2 engine points, once a game)</span></label>` : ''}`}
        ${bt.launch[u.id] !== undefined ? `<label class="chk sm"><input type="checkbox" data-b="lnch"${bt.launch[u.id] ? ' checked' : ''}${g.turn === 1 ? ' disabled' : ''}><span>${rt('launch', 'Launch small craft')}${g.turn === 1 ? ' (not on the turn it arrives)' : ` (${u.hangar.filter(k => k.state === 'aboard' && k.ready).length} ready)`}</span></label>` : ''}
        ${[...c.errors, ...enterErr].map(e => `<div class="bcrit">${esc(e)}</div>`).join('')}${c.off ? `<div class="bcrit">This move leaves the table: the unit withdraws.</div>` : ''}</div>`;
    }
    const strikers = g.craft.some(k => k.side === n.side && k.state === 'out' && k.strike) || mine.some(x => x.hangar.some(k => k.strike));
    el.innerHTML = `<h2>Turn ${g.turn}: plot your moves</h2><p class="muted bhelp">Initiative: <b style="color:${R.col[g.first]}">${esc(R.names[g.first])}</b>. Units you don't change keep their speed and heading.</p>
      <div class="bulist">${mine.map(x => { const c = BFCSIM.checkPlot(x, bt.plots[x.id]); const bad = c.errors.length || (g.turn === 1 && !x.platform && c.v < 1); return `<button type="button" class="bud${bt.psel === x.id ? ' on' : ''}${bad ? ' bad' : ''}" data-b="psel" data-id="${x.id}">${esc(unitLabel(R.meta[x.id]))}<small>${bad ? 'needs a change' : c.off ? 'leaves the table' : c.v + '"' + (bt.plots[x.id].turns.length ? ', ' + bt.plots[x.id].turns.length + ' turn' + (bt.plots[x.id].turns.length > 1 ? 's' : '') : '')}</small></button>`; }).join('')}</div>
      ${det}
      ${strikers ? `<label class="lab" for="bstk" style="margin-top:8px;display:block">Strike craft target</label><select id="bstk"><option value="">Let the flight leaders choose</option>${enemiesOf(n.side).map(e => `<option value="${e.id}"${bt.strike === e.id ? ' selected' : ''}>${esc(unitLabel(R.meta[e.id]))}</option>`).join('')}</select>${g.precision ? `<label class="lab" for="bprc" style="margin-top:8px;display:block">${rt('precision', 'Precision strikes')}: critical hits from your small craft</label><select id="bprc">${[['auto', 'Shields while up, then Command'], ['command', 'Command'], ['shields', 'Shields (Command if it has none)'], ['roll', 'Roll as normal']].map(([k, t]) => `<option value="${k}"${(bt.prec || 'auto') === k ? ' selected' : ''}>${t}</option>`).join('')}</select>` : ''}` : ''}
      <button class="btn pri" data-b="go-plot" style="margin-top:10px">Move</button>`;
    return;
  }
  if (n.need === 'fire') {
    const u = liveUnit(bt.fsel), m = R.meta[bt.fsel];
    const foes = enemiesOf(n.side), fc = fcOf(u), use = fireUse(u, bt.forders, bt.fsplit, bt.fboard);
    const fg = fdcGroup(u), bo = BFCSIM.boardOptions(u, R.game), tts = BFCSIM.tractorTargets(u, R.game), nb = (bt.fboard.marines ? 1 : 0) + (bt.fboard.torp ? 1 : 0) + (bt.ftractor != null ? 1 : 0);
    const nGroups = u.sections.reduce((a, s) => a + (s.dead ? 0 : s.groups.filter(g => !['flak', 'mine'].includes(g.type)).length), 0);
    const tooMany = nb && use.groups > nGroups - nb;
    const opt = (e, v, sel, dis) => `<option value="${e.id}"${sel ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(unitLabel(R.meta[e.id]))}: ${v.launcher ? `salvo ${v.fp} AF, strikes next turn` : `firepower ${v.fp} vs defence ${v.def}, column ${v.col}`} (${Math.round(v.r)}")${dis ? ', fire control is full' : ''}</option>`;
    const boardHtml = (bo.inMarines.length || bo.inTorp.length) ? `<div class="bgrp bboard"><div><b>${rt('boarding', 'Boarding')}</b> <span class="muted">each action takes the place of one weapon group</span></div>
      ${bo.inMarines.length ? `<label class="lab2">Send marines across (${bo.marines} team${bo.marines > 1 ? 's' : ''} aboard)<select data-bm="t"><option value="">No</option>${bo.inMarines.map(id => `<option value="${id}"${bt.fboard.marines && bt.fboard.marines.target === id ? ' selected' : ''}>${esc(unitLabel(R.meta[id]))}</option>`).join('')}</select></label>${bt.fboard.marines ? `<label class="lab2">Teams <input type="number" min="1" max="${bo.marines}" value="${bt.fboard.marines.n}" data-bm="n" style="width:4em"></label>` : ''}` : ''}
      ${bo.inTorp.length ? `<label class="lab2">Launch a boarding torpedo (${bo.torps} left)<select data-btp="1"><option value="">No</option>${bo.inTorp.map(id => { const dis = !use.used.has(id) && use.used.size >= fc && !(bt.fboard.torp && bt.fboard.torp.target === id); return `<option value="${id}"${bt.fboard.torp && bt.fboard.torp.target === id ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(unitLabel(R.meta[id]))}${dis ? ', fire control is full' : ''}</option>`; }).join('')}</select></label>` : ''}
      ${tooMany ? `<div class="bcrit">Set ${use.groups - (nGroups - nb)} weapon group${use.groups - (nGroups - nb) > 1 ? 's' : ''} to Hold fire to make room for boarding.</div>` : ''}</div>` : '';
    const jumpHtml = BFCSIM.canJump(u, R.game) ? `<label class="chk sm bfdc"><input type="checkbox" data-jump="1"${bt.fjump ? ' checked' : ''}><span>${rt('ftl', 'Jump out')} instead of firing: it leaves the table in the End phase and counts as withdrawn</span></label>` : '';
    const tractorHtml = tts.length ? `<div class="bgrp"><label class="lab2"><span><b>${rt('tractor', 'Tractor beam')}</b> <span class="muted">instead of one weapon group; holds on a 4+</span></span><select data-tractor="1"><option value="">Don't use it</option>${tts.map(id => `<option value="${id}"${bt.ftractor === id ? ' selected' : ''}>${esc(unitLabel(R.meta[id]))}</option>`).join('')}</select></label>${tooMany && !boardHtml ? `<div class="bcrit">Set a weapon group to Hold fire to make room for the tractor beam.</div>` : ''}</div>` : '';
    let mem = '';
    if (fg) {
      mem = `<label class="chk sm bfdc"><input type="checkbox" data-fdc="1"${bt.fdcOn ? ' checked' : ''}><span>Fire as ${fg.line ? `a ${rt('doc:line', 'Line discipline')} squadron` : `a ${rt('fdc', 'fire-direction centre')} group`} with ${fg.members.map(x => esc(unitLabel(R.meta[x.id]))).join(', ')}</span></label>`;
      if (bt.fdcOn) for (const x of fg.members) {
        const o = bt.gord[x.id] || {}, uu = fireUse(x, o);
        mem += `<div class="bplot bmem"><div class="buh"><h3 style="--c:${R.col[n.side]}">${esc(unitLabel(R.meta[x.id]))}</h3><span class="muted">${rt('fc', `targets ${uu.used.size} of ${fcOf(x)}`)}</span></div>${fireRows(x, o, null, x.id + '|', fcOf(x), uu.used, foes, opt) || '<p class="muted">No weapon groups can fire.</p>'}</div>`;
      }
    }
    const rows = fireRows(u, bt.forders, bt.fsplit, '', fc, use.used, foes, opt);
    el.innerHTML = `<h2>Turn ${R.game.turn}: your fire</h2><p class="muted bhelp">Pick a unit to fire next. Each group fires once, into one arc; it may ${rt('split', 'split')} its AF between targets in that arc. This unit can engage ${rt('fc', `${fc} target${fc > 1 ? 's' : ''}`)}. ${rt('firepower', 'Firepower')} divided by ${rt('defence', 'defence')} gives the ${rt('column', 'column')}. ${rt('pd', 'Point defence')} fires on its own at ships within 6".</p>
      <div class="bulist">${n.ready.map(id => `<button type="button" class="bud${bt.fsel === id ? ' on' : ''}" data-b="fsel" data-id="${id}">${esc(unitLabel(R.meta[id]))}</button>`).join('')}</div>
      <div class="bplot"><div class="buh"><h3 style="--c:${R.col[n.side]}">${esc(unitLabel(m))}</h3><span class="muted">${rt('fc', `targets ${use.used.size} of ${fc}`)}</span></div>${rows || '<p class="muted">No weapon groups can fire.</p>'}${boardHtml}${tractorHtml}${whyNot(u, foes)}</div>${jumpHtml}
      ${mem}
      <div class="row" style="margin-top:10px"><button class="btn pri" data-b="go-fire"${tooMany ? ' disabled' : ''}>${bt.fdcOn && fg ? `Fire all ${fg.members.length + 1}` : 'Fire'}</button><button class="btn" data-b="go-auto" title="Let the computer choose this unit's targets">Choose for me</button></div>`;
  }
}
const fcOf = u => Math.max(1, u.escort ? BFCSIM.shipsLeft(u) : u.FC);
// one row per weapon group: a target select (or, split, a target and AF per portion), overcharge for the unit fired
function fireRows(u, ord, split, tag, fc, used, foes, opt) {
  const R = bt.rep; let rows = '';
  u.sections.forEach((s, si) => s.groups.forEach((gp, gi) => {
    if (['flak', 'mine'].includes(gp.type)) return;
    const key = si + ':' + gi, cur = ord[key], sp = split && split[key], af = BFCSIM.curAF(u, s, gp);
    const opts = foes.map(e => [e, BFCSIM.fireView(u, si, gi, e, R.game)]).filter(x => x[1].ok);
    const head = `<div><b>${esc(WNAME(gp.type))}</b> <span class="muted">${af} AF${u.sections.length > 1 ? ', ' + esc(s.arc) + ' section' : ''}, ${gp.spinal && gp.spinal !== 'none' ? rt('spinal', 'spinal') : esc((gp.arcs || []).join(', '))}</span></div>`;
    let body;
    if (!opts.length) body = `<div class="muted" style="font-size:13px">${esc(foes.length ? (BFCSIM.fireView(u, si, gi, foes.slice().sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0], R.game).why || 'No target') : 'No target')}</div>`;
    else if (sp) {
      const arc = sp[0] && sp[0].t != null ? BFCSIM.arcKey(u, gp, foes.find(e => e.id === sp[0].t) || {}) : null, left = af - sp.reduce((a, p) => a + p.af, 0);
      body = `<div class="bsplit">${sp.map((p, i) => `<div class="bsp"><select data-fs="${key}|${i}" aria-label="Target ${i + 1}"><option value="">Choose a target</option>${opts.filter(([e]) => i === 0 || !arc || BFCSIM.arcKey(u, gp, e) === arc).map(([e, v]) => opt(e, v, p.t === e.id, p.t !== e.id && !used.has(e.id) && used.size >= fc)).join('')}</select><label><input type="number" min="0" max="${af}" value="${p.af}" data-fsa="${key}|${i}" aria-label="AF at target ${i + 1}"> AF</label><button type="button" class="btn sm" data-b="fsrm" data-k="${key}" data-i="${i}" aria-label="Remove this target">&times;</button></div>`).join('')}
        <div class="row"><button type="button" class="btn sm" data-b="fsadd" data-k="${key}">Add a target</button><button type="button" class="btn sm" data-b="funsplit" data-k="${key}">One target</button><span class="muted" style="font-size:12px">${left > 0 ? left + ' AF unused' : 'all AF assigned'}${arc ? ' · targets in the ' + (arc === 'spinal' ? 'spinal cone' : arc === 'stbd' ? 'starboard' : arc) + ' arc' : ''}</span></div></div>`;
    } else {
      body = `<div class="bsel"><select data-fo="${tag}${key}" aria-label="Target for ${esc(WNAME(gp.type))}"><option value="">Hold fire</option>${opts.map(([e, v]) => opt(e, v, cur === e.id, cur !== e.id && !used.has(e.id) && used.size >= fc)).join('')}</select>${!tag && split && opts.length >= 2 && af >= 2 && fc >= 2 ? `<button type="button" class="btn sm" data-b="fsplit" data-k="${key}" title="Divide this group's AF between targets in the same arc">Split</button>` : ''}</div>`;
    }
    const grav = !tag && gp.type === 'graviton' && opts.length ? `<label class="lab2">${rt('gravity', 'Gravity')} if it does damage<select data-fgrav="${key}">${[['auto', 'Best for me (push off the table if it can, or break its arcs on this ship)'], ['away', 'Push 2" away from this ship'], ['edge', 'Push 2" towards the nearest edge'], ['left', 'Turn it 45 degrees left'], ['right', 'Turn it 45 degrees right']].map(([v, l]) => `<option value="${v}"${(bt.fgrav[key] || 'auto') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : '';
    rows += `<div class="bgrp">${head}${body}${grav}${!tag && u.sys.overcharge && !BFCSIM.LAUNCHERS.includes(gp.type) && opts.length ? `<label class="chk sm"><input type="checkbox" data-fov="${key}"${bt.fover === key ? ' checked' : ''}><span>${rt('overcharge', 'Overcharge')} (x1.5, power surge on a 1)</span></label>` : ''}</div>`;
  }));
  return rows;
}
// enemy units no group of this unit can fire at, and why (out of arc, out of range, no line of fire...)
function whyNot(u, foes) {
  const R = bt.rep, out = [];
  for (const e of foes) {
    if (bt.rep.game.ew && e.hidden) continue;
    const views = []; u.sections.forEach((s, si) => s.groups.forEach((gp, gi) => { if (!['flak', 'mine'].includes(gp.type)) views.push([gp, BFCSIM.fireView(u, si, gi, e, R.game)]); }));
    if (!views.length || views.some(v => v[1].ok)) continue;
    const by = new Map(); for (const [gp, v] of views) { const k = (v.why || 'cannot reach it').toLowerCase(), l = by.get(k) || []; const nm = WNAME(gp.type).toLowerCase(); if (!l.includes(nm)) l.push(nm); by.set(k, l); }
    const why = [...by].map(([k, l]) => (by.size > 1 ? l.join(', ') + ' ' : '') + k).join('; ');
    out.push([e, Math.hypot(e.x - u.x, e.y - u.y), why]);
  }
  if (!out.length) return '';
  out.sort((a, b) => a[1] - b[1]);
  return `<details class="bwhy"><summary>Can't be targeted (${out.length})</summary><ul>${out.map(([e, r, w]) => `<li><b>${esc(unitLabel(R.meta[e.id]))}</b> ${Math.round(r)}": ${esc(w)}</li>`).join('')}</ul></details>`;
}
// turns are kept as a share of 45 degrees: +1 is 45 left, -0.5 is 22.5 right
const turnDeg = t => Math.round(Math.abs(t) * 45);
const turnLabel = t => (t > 0 ? 'L' : 'R') + (turnDeg(t) === 45 ? '' : turnDeg(t));
function turnControls(pl, platform, c) {
  const deg = bt.tdeg || 45;
  return `<div class="bturn"><label>Turn size <input type="number" min="1" max="45" step="1" value="${deg}" data-tdeg="1" aria-label="Size of the next turn in degrees">&deg;</label>
    <button class="btn sm" data-b="turn" data-d="1">${platform ? 'Turn' : 'Add'} left</button><button class="btn sm" data-b="turn" data-d="-1">${platform ? 'Turn' : 'Add'} right</button>${pl.turns.length ? '<button class="btn sm" data-b="clr">Clear</button>' : ''}</div>
    ${pl.turns.length ? `<div class="btl" aria-label="Turns in order">${pl.turns.map((t, i) => `<span class="btc"><b>${i + 1}. ${t > 0 ? 'Left' : 'Right'}</b><input type="number" min="1" max="45" step="1" value="${turnDeg(t)}" data-tdi="${i}" aria-label="Turn ${i + 1} in degrees">&deg;${!platform && c && c.at ? ` after <input type="number" min="0" max="${Math.max(0, c.v)}" step="1" value="${+c.at[i].toFixed(1)}" data-tat="${i}" aria-label="Turn ${i + 1}: inches from the start of the move" style="width:3.6em">"` : ''}<button type="button" data-b="trm" data-i="${i}" aria-label="Remove turn ${i + 1}">&times;</button></span>`).join('')}</div>` : ''}`;
}
const MINE_OPTS = [['auto', 'Where the enemy will be (computer\'s choice)'], ['start', 'Where the move starts'], ['mid', 'Halfway along'], ['end', 'Where the move ends'], ['none', 'Don\'t lay one']];
// show the player's arrival point on the table (the live unit itself moves; the simulator sets it again from the order)
// Caught at anchor: show a placed unit where the player put it (the simulator applies the placements when they are sent)
function placeAnchor(u, q) {
  u.x = q.x; u.y = q.y; if (q.hd != null) u.hd = q.hd;
  const f = bt.rep.now; if (f) { const fu = f.units.find(k => k.id === u.id); if (fu) { fu.x = u.x; fu.y = u.y; fu.hd = u.hd; } }
  renderDecision(); drawBattle();
}
function applyArrival() {
  const o = bt.arr && bt.arr[bt.psel], u = o && liveUnit(bt.psel); if (!u) return;
  if (BFCSIM.arrivalOK(u, o, bt.rep.game)) { u.x = o.x; u.y = o.y; u.hd = o.hd > 180 ? o.hd - 360 : o.hd; u.v = o.v; } else { u.x = o.x0; u.y = o.y0; u.hd = o.hd0; u.v = o.v0; }
  const f = bt.rep.now; if (f) { const fu = f.units.find(q => q.id === u.id); if (fu) { fu.x = u.x; fu.y = u.y; fu.hd = u.hd; fu.v = u.v; } }
  renderDecision(); drawBattle();
}
function pathAt(path, f) {
  let L = 0; const seg = []; for (let i = 1; i < path.length; i++) { const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); seg.push(d); L += d; }
  let want = f * L; for (let i = 1; i < path.length; i++) { if (want <= seg[i - 1] || i === path.length - 1) { const k = seg[i - 1] ? Math.min(1, want / seg[i - 1]) : 0; return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * k, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * k]; } want -= seg[i - 1]; }
  return path[path.length - 1];
}
const fmtIn = v => (Math.round(v * 2) / 2).toString().replace(/\.5$/, '½');

/* ---------- page ---------- */
/* ---------- online play against a friend (Supabase tables matches and match_moves) ----------
   The host makes a match with a join code, its fleet and the rules; the friend joins with the code and their own
   fleet. Both browsers run the same game from the same dice seed; each sends only its player's orders, numbered in
   order (seq), and plays the friend's as they arrive. The host is side 0, the guest side 1 (its view turned round).
   A check of the game as it stood (chk) rides with each order, so two games that drift apart are noticed. */
const ON = { lobby: null, join: null, list: null, listErr: '', listLoading: false, chan: null, poll: null, queue: [], sending: false, pulling: false, err: '' };
const JOIN_KEY = 'bfc-join', CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(6)), n => CODE_CH[n % CODE_CH.length]).join('');
const onlineErr = e => { const m = (e && e.message) || String(e); return /relation|schema cache|does not exist|Could not find the function/i.test(m) ? 'Online games are not switched on yet.' : cloudErr(e); };
const oppName = () => { const R = bt.rep; return R && R.online ? (R.online.players[1 - meSide()] || 'your friend') : 'the computer'; };
const joinLink = code => `${location.origin}${location.pathname}?join=${code}#battle`;
// a fleet as it travels: everything needed to rebuild it in the other browser
const fleetRec = f => ({ name: f.name, limit: f.limit || 1500, morale: !!f.morale, admiral: !!f.admiral, doctrine: f.doctrine || null, units: clone(f.units()) });
// a short check of the game as it stands: turn, events so far, every unit's place and damage
function stateChk(g) {
  let h = 2166136261 >>> 0; const add = v => { const t = String(v); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0; };
  add(g.turn); add(g.log ? g.log.length : 0);
  for (const u of g.units) { add(u.id); add(Math.round(u.x * 100)); add(Math.round(u.y * 100)); add(u.dead ? 1 : 0); for (const q of u.sections) add(q.dmg); }
  return h.toString(36);
}
function onlineSave(m, me) {
  const S = m.setup, A = S.host, Bf = m.guest_fleet || {};
  return { v: 1, online: { id: m.id, code: m.code, me, players: [m.host_name, m.guest_name || 'Friend'] }, names: [`${m.host_name}: ${A.name}`, `${m.guest_name || 'Friend'}: ${Bf.name}`],
    col: [S.col[0], Bf.col || S.col[1]], seed: S.seed, limit: Math.max(A.limit || 1500, Bf.limit || 1500), fa: clone(A.units), fb: clone(Bf.units || []), rules: gameRules(A, Bf, S.cfg), decs: [] };
}
// host: make the match from the setup screen
function onlineCreate() {
  if (!cloudOK()) { signInDialog(); return; }
  const A = bfleet(bt.cfg.a); if (!A || !A.units().length) { toast('Choose your fleet first.'); return; }
  if (['assault', 'anchor'].includes(bt.cfg.scen) && bt.cfg.role !== 'attack' && platShare(A.units(), 0) > 0.25) { toast(`Your fleet puts ${Math.round(100 * platShare(A.units(), 0))}% of its points into defence platforms. The defender in ${BFCSIM.SCEN_INFO[bt.cfg.scen].name} may spend up to 25%.`); return; }
  const c = bt.cfg, setup = { v: 1, seed: freshSeed(), col: c.col.slice(), host: fleetRec(A), cfg: { morale: c.morale, precision: !!c.precision, ew: !!c.ew, ram: !!c.ram, ftl: !!c.ftl, scen: c.scen || 'pitched', role: c.role || 'defend', terrain: c.terrain || 'none' } };
  work_('Making the game...', async () => {
    let m = null;
    for (let k = 0; k < 5 && !m; k++) { const r = await cloud.sb.from('matches').insert({ code: newCode(), host_name: (cloud.name || 'Commander').slice(0, 120), setup }).select('*').single(); if (!r.error) m = r.data; else if (!/duplicate|unique/i.test(r.error.message)) throw new Error(onlineErr(r.error)); }
    if (!m) throw new Error('Could not make a game code. Try again.');
    ON.lobby = m; ON.list = null; bt.setup = true; renderBattle(); onlineWatchLobby();
  });
}
function onlineWatchLobby() {
  onlineStopListening();
  const id = ON.lobby && ON.lobby.id; if (!id) return;
  const check = async () => {
    if (!ON.lobby || ON.lobby.id !== id) return;
    const r = await cloud.sb.from('matches').select('*').eq('id', id).maybeSingle();
    if (r.error || !r.data) return;
    if (r.data.status === 'playing') { ON.lobby = null; onlineOpen(id); }
  };
  try { ON.chan = cloud.sb.channel('lobby-' + id).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'matches', filter: 'id=eq.' + id }, check).subscribe(); } catch (e) { ON.chan = null; }
  ON.poll = setInterval(check, 4000);
}
function onlineStopListening() {
  if (ON.chan) { try { cloud.sb.removeChannel(ON.chan); } catch (e) { /* already gone */ } ON.chan = null; }
  if (ON.poll) { clearInterval(ON.poll); ON.poll = null; }
}
// guest: look at a game by its code, then join with a fleet
function onlineJoinView(code) {
  code = String(code || '').trim().toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) { toast('A game code is 6 letters and numbers.'); return; }
  if (!cloudOK()) { try { localStorage.setItem(JOIN_KEY, code); } catch (e) { /* no storage */ } signInDialog(); return; }
  work_('Looking for the game...', async () => {
    let rows; try { rows = must(await cloud.sb.rpc('match_peek', { p_code: code })); } catch (e) { throw new Error(onlineErr(e)); }
    try { localStorage.removeItem(JOIN_KEY); } catch (e) { /* no storage */ }
    const m = rows && rows[0]; if (!m) { toast('No open game has that code.'); return; }
    if (m.mine && m.status !== 'open') { await onlineOpenNow(m.id); return; }
    if (m.mine) { toast('This is your own game. Send the code to a friend.'); return; }
    ON.join = { code, m, col: m.setup.col[1] === m.setup.col[0] ? BCOL[1][1] : m.setup.col[1] }; bt.setup = true; renderBattle();
  });
}
function onlineJoin() {
  const J = ON.join, f = bfleet(bt.cfg.b); if (!J || !f || !f.units().length) { toast('Choose your fleet first.'); return; }
  const sc = J.m.setup.cfg.scen; if (['assault', 'anchor'].includes(sc) && J.m.setup.cfg.role === 'attack' && platShare(f.units(), 1) > 0.25) { toast(`Your fleet puts ${Math.round(100 * platShare(f.units(), 1))}% of its points into defence platforms. The defender in ${BFCSIM.SCEN_INFO[sc].name} may spend up to 25%.`); return; }
  const rec = { ...fleetRec(f), col: J.col };
  work_('Joining...', async () => {
    let id; try { id = must(await cloud.sb.rpc('match_join', { p_code: J.code, p_name: (cloud.name || 'Friend').slice(0, 120), p_fleet: rec })); } catch (e) { throw new Error(onlineErr(e)); }
    ON.join = null; await onlineOpenNow(id);
  });
}
// open (or rejoin) a match being played: fetch it and every order so far, and rebuild the game
function onlineOpen(id) { work_('Opening the game...', () => onlineOpenNow(id)); }
async function onlineOpenNow(id) {
  {
    const m = must(await cloud.sb.from('matches').select('*').eq('id', id).single());
    if (m.status === 'open') { ON.lobby = m; bt.setup = true; renderBattle(); onlineWatchLobby(); return; }
    const me = m.host === cloud.user.id ? 0 : 1;
    const moves = must(await cloud.sb.from('match_moves').select('seq,side,need,turn,dec').eq('match_id', id).order('seq'));
    const sv = onlineSave(m, me); sv.decs = moves.map(r => ({ need: r.need, turn: r.turn, dec: r.dec }));
    ON.queue = []; ON.err = ''; onlineStopListening();
    bt.setup = false; bt.zoom = 1; bt.panX = bt.panY = 0; bt.sel = null; ON.lobby = null; ON.join = null;
    startLive(sv); bt.rep.online.status = m.status;
    if (bt.rep.save.decs.length < moves.length) ON.err = 'Your game and your friend\'s no longer match from order ' + (bt.rep.save.decs.length + 1) + '.';
    renderBattle(); onlineListen();
  }
}
function onlineListen() {
  onlineStopListening();
  const R = bt.rep; if (!R || !R.online) return;
  const id = R.online.id;
  try { ON.chan = cloud.sb.channel('match-' + id).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'match_moves', filter: 'match_id=eq.' + id }, () => onlinePull()).subscribe(); } catch (e) { ON.chan = null; }
  ON.poll = setInterval(() => { if (document.visibilityState !== 'hidden') onlinePull(); }, 4000);
}
// the friend's orders: apply every new one in order, checking each is the decision this game is waiting for
async function onlinePull() {
  const R = bt.rep; if (!R || !R.online || ON.pulling || R.result) return;
  ON.pulling = true;
  try {
    const r = await cloud.sb.from('match_moves').select('seq,side,need,turn,dec,chk').eq('match_id', R.online.id).gte('seq', R.save.decs.length).order('seq');
    if (r.error || bt.rep !== R) return;
    let n = 0;
    for (const row of r.data) {
      if (row.seq !== R.save.decs.length) break;
      if (!R.need || R.need.side !== row.side || R.need.need !== row.need) { ON.err = 'Your game and your friend\'s no longer match. Reopen the game to rebuild it.'; break; }
      if (row.chk && row.chk !== stateChk(R.game)) ON.err = 'Your game and your friend\'s may have drifted apart. Reopening the game rebuilds it from the orders.';
      liveAdvance(row.dec, false, true); n++;
    }
    if (n || ON.err) renderDecision();
  } catch (e) { /* try again on the next poll */ } finally { ON.pulling = false; }
}
// the player's own orders: queued and sent in order, retried until they arrive
function onlineSend(row) { ON.queue.push(row); onlineFlush(); }
async function onlineFlush() {
  if (ON.sending || !ON.queue.length) return;
  ON.sending = true;
  try {
    while (ON.queue.length) {
      const row = ON.queue[0], r = await cloud.sb.from('match_moves').insert(row);
      if (r.error && !/duplicate|unique/i.test(r.error.message)) { ON.err = 'Could not send your orders: ' + onlineErr(r.error) + ' Trying again...'; renderDecision(); await new Promise(res => setTimeout(res, 4000)); continue; }
      ON.queue.shift(); if (ON.err && /send your orders/.test(ON.err)) { ON.err = ''; renderDecision(); }
    }
  } finally { ON.sending = false; }
  if (ON.doneAfter && !ON.queue.length) { ON.doneAfter = false; onlineAfter(); }
}
// after any step: mark the match finished when the game ends
function onlineAfter() {
  const R = bt.rep; if (!R || !R.online || !R.result || R.online.status === 'done') return;
  if (ON.queue.length || ON.sending) { ON.doneAfter = true; return; }   // the last orders go first: a finished match takes no more
  R.online.status = 'done'; cloud.sb.from('matches').update({ status: 'done' }).eq('id', R.online.id).then(() => {}, () => {});
  onlineStopListening();
}
function onlineWaitHtml(n) {
  const R = bt.rep, who = esc(oppName()), what = { first: 'choose who moves first', move: 'move', plot: 'plot their moves', entry: 'give their opening orders', fire: 'fire', scan: 'scan', duel: 'make their challenges', seize: 'decide on seizing the initiative', reroll: 'decide on a re-roll', reserves: 'choose their reserves', vanguard: 'choose their vanguard', terrain: 'place terrain', anchor: 'place their fleet' }[n.need] || 'decide';
  return `<h2>Waiting for ${who}</h2><p class="muted bhelp">${who} is about to ${what}. Their orders appear here as soon as they are sent.</p>${onlineStatusHtml()}`;
}
function onlineStatusHtml() {
  const R = bt.rep; if (!R || !R.online) return '';
  return `${ON.err ? `<div class="bcrit">${esc(ON.err)}</div>` : ''}<p class="muted" style="font-size:13px;margin:8px 0 0">Online game ${esc(R.online.code)} · you are ${esc(R.online.players[meSide()])}${ON.queue.length ? ' · sending your orders...' : ''}</p>`;
}
async function onlineList() {
  if (!cloudOK() || ON.listLoading) return; ON.listLoading = true; ON.listErr = '';
  try { ON.list = must(await cloud.sb.from('matches').select('id,code,host,host_name,guest_name,status,updated_at,setup').in('status', ['open', 'playing']).order('updated_at', { ascending: false }).limit(20)); }
  catch (e) { ON.list = []; ON.listErr = onlineErr(e); }
  ON.listLoading = false; if (bt.setup || !bt.rep) renderBattle();
}
function onlineLeave(id, host) {
  confirmBox(host ? 'Delete this online game?' : 'Leave this online game?', host ? 'It is removed for both of you and cannot be brought back.' : 'Your friend will see that you left. It cannot be rejoined.', host ? 'Delete' : 'Leave', () => work_('', async () => {
    if (host) must(await cloud.sb.from('matches').delete().eq('id', id)); else must(await cloud.sb.from('matches').update({ status: 'abandoned' }).eq('id', id));
    if (ON.lobby && ON.lobby.id === id) { ON.lobby = null; onlineStopListening(); }
    ON.list = null; renderBattle(); }));
}
const scenLine = c => `${(BFCSIM.SCEN_INFO[c.scen] || BFCSIM.SCEN_INFO.pitched).name}${[c.ew && 'electronic warfare', c.ram && 'ramming', c.ftl && 'FTL', c.precision && 'precision strikes', c.terrain && c.terrain !== 'none' && (c.terrain === 'random' ? 'random terrain' : 'terrain placed by each side'), c.morale && 'morale'].filter(Boolean).map(t => ', ' + t).join('')}`;
// the setup screen's online parts: the lobby, the join view, the code box and the list of games to rejoin
function onlinePanelsHtml() {
  if (ON.lobby) {
    const m = ON.lobby, link = joinLink(m.code);
    return `<section class="panel bonline"><h2>Online game ${esc(m.code)}</h2><p style="margin:4px 0 10px">Send your friend this link, or the code. They sign in, pick their fleet and join, and the game starts here for both of you.</p>
      <div class="row"><input id="blink" type="text" readonly value="${esc(link)}" style="flex:1 1 320px"><button class="btn pri" data-b="on-copy">Copy link</button></div>
      <p class="muted" style="margin:10px 0 0">${esc(scenLine(m.setup.cfg))} · your fleet: ${esc(m.setup.host.name)}. Waiting for your friend to join...</p>
      <div class="row" style="margin-top:10px"><button class="btn" data-b="on-leave" data-id="${esc(m.id)}" data-host="1">Cancel this game</button></div></section>`;
  }
  if (ON.join) {
    const J = ON.join, S = J.m.setup, roles = (BFCSIM.SCEN_INFO[S.cfg.scen] || {}).roles, fl = battleFleets();
    const opts = sel => { let o = '', grp = ''; for (const f of fl) { if (f.group !== grp) { o += (grp ? '</optgroup>' : '') + `<optgroup label="${esc(f.group)}">`; grp = f.group; } o += `<option value="${esc(f.key)}"${f.key === sel ? ' selected' : ''}>${esc(f.name)}</option>`; } return o + (grp ? '</optgroup>' : ''); };
    return `<section class="panel bonline"><h2>Join ${esc(J.m.host_name)}'s game</h2>
      <p style="margin:4px 0 10px">${esc(scenLine(S.cfg))}${roles ? `. You ${S.cfg.role === 'attack' ? 'defend' : 'attack'}` : ''}. Their fleet: ${esc(S.host.name)} (${S.host.limit} points).</p>
      <label class="lab" for="bfb">Your fleet</label><br><select id="bfb" aria-label="Your fleet">${opts(bt.cfg.b)}</select>
      <div class="bsw" role="radiogroup" aria-label="Your colour" style="margin-top:8px">${BCOL.map(([n, c]) => `<button type="button" class="bswc${J.col === c ? ' on' : ''}" style="--c:${c}" data-b="on-col" data-c="${c}" title="${n}" aria-label="${n}"></button>`).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="btn pri" data-b="on-join">Join the game</button><button class="btn" data-b="on-cancel">Not now</button></div></section>`;
  }
  let h = `<section class="panel bonline"><div class="row" style="align-items:flex-end"><div style="flex:1 1 220px"><label class="lab" for="bcode">Join a friend's game</label><br><input id="bcode" type="text" maxlength="6" placeholder="Game code" autocomplete="off" value="${(() => { try { return esc(localStorage.getItem(JOIN_KEY) || ''); } catch (e) { return ''; } })()}" style="text-transform:uppercase;width:10em"></div><button class="btn" data-b="on-code">Join</button></div>`;
  if (cloudOK()) {
    if (ON.list == null) { setTimeout(onlineList, 0); h += '<div class="bcl muted">Looking for your online games...</div>'; }
    else if (ON.listErr) h += `<div class="bcl muted">${esc(ON.listErr)}</div>`;
    else if (ON.list.length) h += `<div class="bcl"><b>Your online games</b>${ON.list.map(m => { const host = m.host === cloud.user.id; return `<div class="bclr"><span>${esc(m.code)}: ${m.status === 'open' ? 'waiting for a friend to join' : `${esc(host ? m.guest_name || 'Friend' : m.host_name)}, ${esc((BFCSIM.SCEN_INFO[m.setup.cfg.scen] || {}).name || '')}`} <small class="muted">${esc(new Date(m.updated_at).toLocaleString())}</small></span><span class="row"><button class="btn sm" data-b="on-open" data-id="${esc(m.id)}">${m.status === 'open' ? 'Show code' : 'Rejoin'}</button><button class="btn sm" data-b="on-leave" data-id="${esc(m.id)}"${host ? ' data-host="1"' : ''}>${host ? 'Delete' : 'Leave'}</button></span></div>`; }).join('')}</div>`;
  } else { let pend = null; try { pend = localStorage.getItem(JOIN_KEY); } catch (e) { /* no storage */ } h += pend ? `<div class="bcl">To join game <b>${esc(pend)}</b>, sign in first. <button class="btn sm pri" data-acct="in">Sign in</button></div>` : '<div class="bcl muted">Sign in to play a friend online.</div>'; }
  return h + '</section>';
}
// arriving from a join link, or back from signing in with one waiting
function onlineCheckLink() {
  let code = null;
  try { const q = new URLSearchParams(location.search).get('join'); if (q) { code = q; history.replaceState(null, '', location.pathname + '#battle'); } else code = localStorage.getItem(JOIN_KEY); } catch (e) { /* no storage */ }
  if (code && cloudOK()) onlineJoinView(code);
  else if (code) { try { localStorage.setItem(JOIN_KEY, code.toUpperCase()); } catch (e) { /* no storage */ } if (route() === 'battle' && (!bt.rep || bt.setup)) { bt.cfg.mode = 'online'; renderBattle(); } }
}
function cloudBattlesHtml() {
  if (!cloudOK()) return '';
  if (bcloud.list == null) { setTimeout(cloudList, 0); return '<div class="bcl muted">Looking for battles saved in your account...</div>'; }
  if (bcloud.err) return `<div class="bcl muted">${esc(bcloud.err)}</div>`;
  if (!bcloud.list.length) return '<div class="bcl muted">No battles saved in your account yet. Use Save to my account during a game to carry it on from any device.</div>';
  return `<div class="bcl"><b>Saved in your account</b>${bcloud.list.map(b => `<div class="bclr"><span>${esc(b.name)} <small class="muted">${esc(new Date(b.updated_at).toLocaleString())}</small></span><span class="row"><button class="btn sm" data-b="bc-open" data-id="${esc(b.id)}">Open</button><button class="btn sm" data-b="bc-del" data-id="${esc(b.id)}">Delete</button></span></div>`).join('')}</div>`;
}
function renderBattle() {
  const fl = battleFleets();
  if (!bt.cfg.a || !bfleet(bt.cfg.a)) bt.cfg.a = (fl.find(f => f.key.startsWith('my:')) || fl[0] || {}).key || null;
  if (!bt.cfg.b || !bfleet(bt.cfg.b)) bt.cfg.b = (fl.find(f => f.key !== bt.cfg.a && f.key.startsWith('off:')) || fl[1] || {}).key || null;
  const opts = sel => { let o = '', grp = ''; for (const f of fl) { if (f.group !== grp) { o += (grp ? '</optgroup>' : '') + `<optgroup label="${esc(f.group)}">`; grp = f.group; } o += `<option value="${esc(f.key)}"${f.key === sel ? ' selected' : ''}>${esc(f.name)}</option>`; } return o + (grp ? '</optgroup>' : ''); };
  const sw = side => `<div class="bsw" role="radiogroup" aria-label="${side ? 'Opponent' : 'Your'} colour">${BCOL.map(([n, c]) => `<button type="button" class="bswc${bt.cfg.col[side] === c ? ' on' : ''}" style="--c:${c}" data-b="col" data-side="${side}" data-c="${c}" role="radio" aria-checked="${bt.cfg.col[side] === c}" title="${n}" aria-label="${n}"></button>`).join('')}</div>`;
  const R = bt.rep;
  if (!ON.linkSeen) { ON.linkSeen = true; setTimeout(onlineCheckLink, 0); }
  const onl = bt.cfg.mode === 'online', foe = onl ? 'your friend' : 'the computer';
  let o = `<div class="row" style="justify-content:space-between"><h1>Battle</h1>${R && R.online ? (bt.setup ? '' : `<div class="row"><button class="btn" data-b="setup">Back to setup</button></div>`) : R ? `<div class="row">${R.live && typeof cloud !== 'undefined' && cloud.sb ? `<button class="btn" data-b="cloudsave" title="Keep this game in your account, so you can carry on from any device">${R.save && R.save.cloudId && cloudOK() ? 'Saved to my account' : 'Save to my account'}</button>` : ''}${R.live ? '<button class="btn" data-b="savefile" title="Download this game to carry on later or on another device">Save to a file</button>' : ''}<button class="btn" data-b="again">${R.live ? 'Restart, new dice' : 'Same fleets, new dice'}</button><button class="btn" data-b="setup">${R.live ? 'New battle' : 'Change fleets'}</button></div>` : ''}</div>`;
  if ((!R || bt.setup) && (ON.lobby || ON.join)) { view.innerHTML = o + onlinePanelsHtml(); return; }
  if (!R || bt.setup) {
    o += `<p class="muted" style="margin:6px 0 12px">Pick two fleets. Play yours against the computer turn by turn, watch the computer play both, or play a friend online.</p>
    ${(() => { const sv = loadSave(); return `<section class="panel bresume">${sv ? `<div><b>${sv.done ? 'Last game' : 'Game in progress'}:</b> ${esc(sv.names[0])} against ${esc(sv.names[1])}, ${sv.done ? 'finished' : 'turn ' + Math.max(1, sv.turn)}, ${sv.vp ? sv.vp[0] + ' to ' + sv.vp[1] + ' VP, ' : ''}saved ${esc(new Date(sv.saved).toLocaleString())}.</div>
      <div class="row"><button class="btn pri" data-b="resume">${sv.done ? 'Open it' : 'Resume'}</button><button class="btn" data-b="discard">Discard</button>` : '<div class="muted">Your game is saved in this browser after every order. You can also save it to a file and open it here on any device.</div><div class="row">'}<label class="btn">Open a save file<input type="file" id="bopen" accept=".json,application/json" hidden></label></div>${cloudBattlesHtml()}</section>${onlinePanelsHtml()}`; })()}
    <section class="panel bsetup">
      <div class="bside"><h2 style="--c:${bt.cfg.col[0]}">Your fleet</h2><select id="bfa" aria-label="Your fleet">${opts(bt.cfg.a)}</select>${sw(0)}</div>
      <div class="bvs" aria-hidden="true">vs</div>
      ${onl ? `<div class="bside"><h2 style="--c:${bt.cfg.col[1]}">Your friend</h2><p class="muted" style="margin:6px 0 0">Your friend picks their own fleet and colour when they join with the game code.</p></div>` : `<div class="bside"><h2 style="--c:${bt.cfg.col[1]}">Opponent (computer)</h2><select id="bfb" aria-label="Opponent fleet">${opts(bt.cfg.b)}</select>${sw(1)}</div>`}
      <div class="bopts">
        <div class="bmode" role="radiogroup" aria-label="Who plays"><label class="chk"><input type="radio" name="bmode" value="play"${bt.cfg.mode === 'play' ? ' checked' : ''}><span>Play your fleet against the computer</span></label><label class="chk"><input type="radio" name="bmode" value="watch"${bt.cfg.mode === 'watch' ? ' checked' : ''}><span>Watch the computer play both fleets</span></label><label class="chk"><input type="radio" name="bmode" value="online"${onl ? ' checked' : ''}><span>Play a friend online</span></label></div>
        <div><label class="lab" for="bsc">${rt('scen:' + (bt.cfg.scen || 'pitched'), 'Scenario')}</label><br><select id="bsc">${SCEN_LIST.map(([k, l, on]) => `<option value="${k}"${(bt.cfg.scen || 'pitched') === k ? ' selected' : ''}${on ? '' : ' disabled'}>${l}${on ? '' : ' (coming)'}</option>`).join('')}</select>
          ${(BFCSIM.SCEN_INFO[bt.cfg.scen] || {}).roles ? `<br><select id="brole" aria-label="Your role" style="margin-top:6px"><option value="defend"${bt.cfg.role !== 'attack' ? ' selected' : ''}>You defend, ${foe} attacks</option><option value="attack"${bt.cfg.role === 'attack' ? ' selected' : ''}>You attack, ${foe} defends</option></select>` : ''}</div>
        <div><label class="lab" for="bterr">${rt('terrain', 'Terrain')}</label><br><select id="bterr">${[['none', 'None'], ['random', 'Four random pieces'], ['place', 'Each side places two']].map(([k, l]) => `<option value="${k}"${(bt.cfg.terrain || 'none') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div style="align-self:flex-end"><button class="btn pri" data-b="run">${onl ? 'Create online game' : 'Start battle'}</button></div>
      </div>
      ${(() => { const A = bfleet(bt.cfg.a), Bf = onl ? null : bfleet(bt.cfg.b), mor = bt.cfg.morale != null ? bt.cfg.morale : moraleDefault(A, Bf), adm = [A, Bf].map((f, i) => f && f.admiral ? (i ? 'the opponent' : 'you') : null).filter(Boolean), doc = [A, Bf].filter(f => f && f.doctrine);
        return `<div class="bopt"><label class="chk"><input type="checkbox" id="bmor"${mor ? ' checked' : ''}><span>${rt('nerve', 'Morale and withdrawal')}: crew quality, nerve tests and fleet break${A && A.morale || Bf && Bf.morale ? '' : ' (every unit Regular)'}</span></label>
        <label class="chk"><input type="checkbox" id="bew"${bt.cfg.ew ? ' checked' : ''}><span>${rt('ew', 'Electronic warfare')}: blips, scans, running dark and stealth</span></label>
        <label class="chk"><input type="checkbox" id="bftl"${bt.cfg.ftl ? ' checked' : ''}><span>${rt('ftl', 'FTL arrivals and escapes')}: reserves, jumping out, interdiction fields</span></label>
        <label class="chk"><input type="checkbox" id="bram"${bt.cfg.ram ? ' checked' : ''}><span>${rt('ram', 'Ramming')}: ships may ram an enemy their move passes within 1" of</span></label>
        <label class="chk"><input type="checkbox" id="bprec"${bt.cfg.precision ? ' checked' : ''}><span>${rt('precision', 'Precision strikes')}: small craft criticals hit Shields or Command</span></label>
        <span class="muted">${adm.length ? `Admirals: ${adm.join(' and ')} (from the fleet). ` : ''}${doc.map(f => { const D = B.DOCTRINES[f.doctrine]; return D ? `${f === A ? 'Your' : 'The opponent\'s'} doctrine: ${rt('doc:' + f.doctrine, D.name)}${f.doctrine === 'stealth' && !bt.cfg.ew ? ' (needs electronic warfare)' : ''}. ` : ''; }).join('')}</span></div>`; })()}
      <p class="muted bnote">Terrain pieces are round (gas 12" across, dust and asteroids 8", planets 6"); the rules give no sizes. Your dummy blips move with your fleet on their own.</p>
    </section>`;
    view.innerHTML = o; return;
  }
  o += `<div class="bmain">
    <div class="btable"><div class="bbar">
      <div class="bctl" role="group" aria-label="Replay controls">
        <button class="btn sm" data-b="first" aria-label="Start" title="Start">|&#9664;</button>
        <button class="btn sm" data-b="pturn" title="Previous turn">&#9664;&#9664; Turn</button>
        <button class="btn sm" data-b="prev" aria-label="Previous step" title="Previous step (left arrow)">&#9664;</button>
        <button class="btn sm pri" data-b="play" id="bplay">${bt.playing ? 'Pause' : 'Play'}</button>
        <button class="btn sm" data-b="next" aria-label="Next step" title="Next step (right arrow)">&#9654;</button>
        <button class="btn sm" data-b="nturn" title="Next turn">Turn &#9654;&#9654;</button>
        <button class="btn sm" data-b="last" aria-label="End" title="End">&#9654;|</button>
      </div>
      <div class="bstep" id="bstep"></div>
      <div class="bzoom"><button class="btn sm${bt.measure ? ' pri' : ''}" data-b="measure" aria-pressed="${!!bt.measure}" title="Measure: drag across the table">Measure</button><button class="btn sm" data-b="zin" aria-label="Zoom in">+</button><button class="btn sm" data-b="zout" aria-label="Zoom out">&minus;</button><button class="btn sm" data-b="zfit">Fit</button></div>
    </div>
    <div class="btray" id="btray${1 - meSide()}" hidden></div>
    <div class="bcanvas"><canvas id="bcv" aria-label="Battle table"></canvas></div>
    <div class="btray" id="btray${meSide()}" hidden></div>
    <input type="range" id="bscrub" min="0" max="${Math.max(0, btTotal() - 1)}" value="${bt.i}" aria-label="Step" class="bscrub"></div>
    <div class="broster" id="broster"></div>
    <aside class="bside2"><div id="bdec" class="bdec"${R.live ? '' : ' hidden'}></div><div id="bvp" class="bvp"></div><div id="bunit" class="bunit"></div><div class="blogh"><h2>What happened</h2><label class="chk sm"><input type="checkbox" id="bfull"${bt.full ? ' checked' : ''}><span>Whole game so far</span></label></div><div id="blog" class="blog" aria-live="polite"></div></aside>
  </div>`;
  view.innerHTML = o;
  battleUpdate();
  const cv = $('#bcv'); new ResizeObserver(() => drawBattle()).observe(cv.parentElement);
  new ResizeObserver(() => bt.pinSet && bt.pinSet()).observe($('.btable'));
}
function battleUpdate() {
  const R = bt.rep; if (!R || !$('#bcv')) return;
  const f = btFrame(bt.i), last = bt.i === btTotal() - 1;
  const whoU = f.unit != null ? f.units.find(q => q.id === f.unit) : null, who = whoU && !unknown(whoU) ? R.meta[f.unit] : null;
  $('#bstep').innerHTML = `<b>${f.phase === 'deploy' ? 'Deployment' : f.phase === 'entry' ? 'Before turn 1' : 'Turn ' + f.turn + '</b> · ' + esc(R.online && R.live && bt.i === btTotal() - 1 && R.need && R.need.side !== meSide() ? `Waiting for ${oppName()}` : PHASE_NAME[f.phase]) + '<b>'}</b>${who ? ` · <span style="color:${R.col[who.side]}">${esc(unitLabel(who))}</span>${f.group && f.group.length > 1 ? ` with ${f.group.length - 1} more (fire-direction centre)` : ''}` : ''}${f.phase === 'move' ? ` · initiative: <span style="color:${R.col[f.first]}">${esc(R.names[f.first])}</span>` : ''}`;
  $('#bscrub').max = Math.max(0, btTotal() - 1); $('#bscrub').value = bt.i;
  const res = R.result, done = last && !!res;
  const vp = done ? res.vp : f.vp;
  $('#bvp').innerHTML = `<div class="bvpr"><span style="--c:${R.col[0]}">${esc(R.names[0])}</span><b>${vp[0]}</b></div><div class="bvpr"><span style="--c:${R.col[1]}">${esc(R.names[1])}</span><b>${vp[1]}</b></div>
    <div class="muted" style="font-size:12px">${done ? (res.result === -1 ? 'Draw (within 10% of the game size)' : `${esc(R.names[res.result])} wins`) + (R.scen === 'pitched' || !R.scen ? ' · includes holding the field' : ' · includes scenario points') : 'Victory points so far'}</div>`;
  renderUnitPanel(); renderRoster(); renderTray(f); renderLog(); renderDecision(); renderTape(); drawBattle();
  const bp = $('#bplay'); if (bp) bp.textContent = bt.playing ? 'Pause' : 'Play';
}
const unitLabel = m => (m.escort && m.n > 1 ? `${m.name} x${m.n}` : m.name) + (m.tag ? ` (${m.tag})` : '');
// units that have not entered yet wait beyond their own edge: the computer's above the table, the player's below
// the tape's reading: length, and when it starts on a unit, which of its arcs the far end lies in
function tapeInfo() {
  const T = bt.tape; if (!T) return null;
  const d = Math.hypot(T.b.x - T.a.x, T.b.y - T.a.y), f = btFrame(bt.i), R = bt.rep;
  let arc = '';
  const from = T.a.id != null ? f.units.find(u => u.id === T.a.id) : null;
  if (from && d > 0.05) {
    const rel = ((Math.atan2(T.b.y - T.a.y, T.b.x - T.a.x) * 180 / Math.PI - from.hd) % 360 + 540) % 360 - 180;
    arc = (Math.abs(rel) <= 45 ? 'fore' : Math.abs(rel) >= 135 ? 'aft' : rel > 0 ? 'port' : 'starboard') + ' arc' + (Math.abs(rel) <= 22.5 ? ', in the spinal cone' : '');
    arc = `${unitLabel(R.meta[from.id])}'s ${arc}`;
  }
  const to = T.b.id != null && T.b.id !== T.a.id ? unitLabel(R.meta[T.b.id]) : '';
  return { d, arc, to };
}
function renderTape() {
  let el = $('#btape'); const info = bt.measure ? tapeInfo() : null;
  if (!bt.measure) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'btape'; el.className = 'btape'; el.setAttribute('aria-live', 'polite'); const c = $('.bcanvas'); if (!c) return; c.appendChild(el); }
  el.innerHTML = info ? `<b>${(Math.round(info.d * 10) / 10).toFixed(1)}"</b>${info.to ? ' to ' + esc(info.to) : ''}${info.arc ? ` · ${esc(info.arc)}` : ''}` : 'Drag across the table to measure. Ends snap to a ship\'s centre.';
}
// terrain: gas clouds, dust clouds, asteroid fields and planets, then the wreck bases of lost escorts
const TCOL = { gas: ['rgba(80,200,190,', 'Gas cloud'], dust: ['rgba(190,140,90,', 'Dust cloud'], asteroid: ['rgba(160,160,170,', 'Asteroid field'], planet: ['rgba(90,120,200,', 'Planet'] };
function drawScenario(x, v, f) {
  const R = bt.rep;
  if (f.scen === 'meeting') {
    const cx = sx(v, BTW / 2), cy = sy(v, BTH / 2);
    x.save(); x.strokeStyle = 'rgba(255,216,77,0.55)'; x.setLineDash([6, 5]); x.beginPath(); x.arc(cx, cy, 12 * v.ppi, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
    x.fillStyle = '#FFD84D'; x.beginPath(); x.moveTo(cx, cy - 8); x.lineTo(cx + 8, cy); x.lineTo(cx, cy + 8); x.lineTo(cx - 8, cy); x.closePath(); x.fill();
    x.font = '600 11px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText('Beacon (12")', cx, cy + 22); x.restore();
  }
  if (f.scen === 'assault') {
    const pl = (f.terrain || []).find(k => k.scen); if (pl) { const cx = sx(v, pl.x), cy = sy(v, pl.y); x.save(); x.setLineDash([5, 5]); x.strokeStyle = 'rgba(255,216,77,0.6)'; x.beginPath(); x.arc(cx, cy, (pl.r + 6) * v.ppi, 0, Math.PI * 2); x.stroke(); x.strokeStyle = R.col[1 - f.att] + '99'; x.beginPath(); x.arc(cx, cy, (pl.r + 12) * v.ppi, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); x.fillStyle = 'rgba(230,236,245,0.75)'; x.font = '600 11px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText('bombard within 6" · orbit within 12"', cx, cy - (pl.r + 12) * v.ppi - 6); x.restore(); }
  }
  if (f.scen === 'convoy') {
    const gx = f.att === 1 ? BTW : 0, x0 = sx(v, gx); x.save(); x.strokeStyle = '#FFD84D'; x.lineWidth = 3; x.setLineDash([8, 6]); x.beginPath(); x.moveTo(x0, sy(v, 0)); x.lineTo(x0, sy(v, BTH)); x.stroke(); x.setLineDash([]);
    x.fillStyle = 'rgba(230,236,245,0.8)'; x.font = '600 11px Figtree, sans-serif'; const rt_ = x0 > (sx(v, 0) + sx(v, BTW)) / 2; x.textAlign = rt_ ? 'right' : 'left'; x.fillText('Convoy escapes here', x0 + (rt_ ? -6 : 6), Math.min(sy(v, 0), sy(v, BTH)) + 14); x.restore();
  }
  if (f.scen === 'breakthrough') {
    const d = 1 - f.att, ey = f.att === 0 ? BTH : 0, y0 = sy(v, ey), y1 = sy(v, f.att === 0 ? BTH - 12 : 12);
    x.save(); x.fillStyle = R.col[d] + '14'; x.fillRect(...trect(v, 0, ey, BTW, f.att === 0 ? BTH - 12 : 12));
    x.strokeStyle = R.col[d]; x.lineWidth = 3; x.beginPath(); x.moveTo(sx(v, 0), y0); x.lineTo(sx(v, BTW), y0); x.stroke();
    x.fillStyle = 'rgba(230,236,245,0.75)'; x.font = '600 11px Figtree, sans-serif'; x.textAlign = 'left'; x.fillText('Defender\'s edge: break through here · the line (12")', Math.min(sx(v, 0), sx(v, BTW)) + 6, (y0 + y1) / 2 + 4); x.restore();
  }
  // where the player's waiting units may enter
  if (R.live && R.need && R.need.need === 'move' && bt.ent && bt.ent[bt.psel]) {
    const u = liveUnit(bt.psel); if (u) for (const sg of BFCSIM.entrySegs(R.game, R.need.side, u)) { x.save(); x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 5; x.beginPath(); x.moveTo(sx(v, sg.ax), sy(v, sg.ay)); x.lineTo(sx(v, sg.bx), sy(v, sg.by)); x.stroke(); x.restore(); }
  }
}
function drawTerrain(x, v, f) {
  drawScenario(x, v, f);
  for (const k of f.terrain || []) {
    const cx = sx(v, k.x), cy = sy(v, k.y), r = k.r * v.ppi, c = TCOL[k.type] || TCOL.gas;
    x.save();
    if (k.type === 'planet') { const gr = x.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r); gr.addColorStop(0, 'rgba(150,180,240,1)'); gr.addColorStop(1, 'rgba(30,45,90,1)'); x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
    else {
      const gr = x.createRadialGradient(cx, cy, r * 0.2, cx, cy, r); gr.addColorStop(0, c[0] + '0.32)'); gr.addColorStop(1, c[0] + '0.08)'); x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
      x.strokeStyle = c[0] + '0.55)'; x.setLineDash([5, 4]); x.stroke(); x.setLineDash([]);
      if (k.type === 'asteroid') { x.fillStyle = 'rgba(190,190,200,0.75)'; for (let i = 0; i < 26; i++) { const a = i * 2.39996, d = Math.sqrt((i + 0.5) / 26) * r * 0.9; x.beginPath(); x.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.2 + (i % 3), 0, Math.PI * 2); x.fill(); } }
    }
    x.fillStyle = 'rgba(230,236,245,0.7)'; x.font = '600 11px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText(c[1], cx, cy + r + 12);
    x.restore();
  }
  for (const w of f.wrecks || []) { const cx = sx(v, w.x), cy = sy(v, w.y); x.save(); x.strokeStyle = 'rgba(150,150,160,0.55)'; x.fillStyle = 'rgba(110,110,120,0.18)'; x.setLineDash([2, 3]); x.beginPath(); x.arc(cx, cy, w.r * v.ppi, 0, Math.PI * 2); x.fill(); x.stroke(); x.restore(); }
  // placing terrain: the entry bands where none may go, and the piece under the pointer
  if (btLive() && bt.rep.need && bt.rep.need.need === 'anchor') {
    const ex = bt.rep.game.attacker === 0 ? BTW : 0, x0 = sx(v, ex), x1 = sx(v, ex === 0 ? 24 : BTW - 24);
    x.save(); x.fillStyle = 'rgba(255,255,255,0.07)'; x.fillRect(...trect(v, ex, 0, ex === 0 ? 24 : BTW - 24, BTH)); x.restore();
  }
  if (btLive() && bt.rep.need && bt.rep.need.need === 'terrain') {
    x.fillStyle = 'rgba(229,72,59,0.08)'; x.fillRect(...trect(v, 0, 0, BTW, 12)); x.fillRect(...trect(v, 0, BTH - 12, BTW, BTH));
    const T = bt.tplace; if (T && T.x != null) { const r = (BFCSIM.TERRAIN_R[T.type] || 4) * v.ppi, ok = BFCSIM.terrainOK(bt.rep.game, { type: T.type, r: BFCSIM.TERRAIN_R[T.type], x: T.x, y: T.y }); x.strokeStyle = ok ? '#FFFFFF' : '#FF6B6B'; x.lineWidth = 2; x.setLineDash([6, 4]); x.beginPath(); x.arc(sx(v, T.x), sy(v, T.y), r, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); }
  }
}
function drawTape(x, v) {
  const T = bt.tape; if (!bt.measure || !T) return;
  const ax = sx(v, T.a.x), ay = sy(v, T.a.y), bx = sx(v, T.b.x), by = sy(v, T.b.y), d = Math.hypot(T.b.x - T.a.x, T.b.y - T.a.y);
  x.save(); x.strokeStyle = '#FFD84D'; x.lineWidth = 2; x.setLineDash([]); x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
  // inch ticks along the tape, longer every 6"
  const ux = (T.b.x - T.a.x) / (d || 1), uy = (T.b.y - T.a.y) / (d || 1);
  for (let i = 1; i < d; i++) { const px = sx(v, T.a.x + ux * i), py = sy(v, T.a.y + uy * i), L = i % 6 ? 3 : 7; x.beginPath(); x.moveTo(px - uy * L, py - ux * L); x.lineTo(px + uy * L, py + ux * L); x.stroke(); }
  x.fillStyle = '#FFD84D'; for (const [px, py] of [[ax, ay], [bx, by]]) { x.beginPath(); x.arc(px, py, 4, 0, 7); x.fill(); }
  if (d > 0.3) { x.font = '700 13px Figtree, sans-serif'; x.textAlign = 'center'; const tx = (ax + bx) / 2, ty = (ay + by) / 2 - 10, txt = (Math.round(d * 10) / 10).toFixed(1) + '"', w = x.measureText(txt).width + 10; x.fillStyle = 'rgba(5,7,12,0.85)'; x.fillRect(tx - w / 2, ty - 14, w, 19); x.fillStyle = '#FFD84D'; x.fillText(txt, tx, ty); }
  x.restore();
}
function renderTray(f) {
  const R = bt.rep;
  for (const side of [0, 1]) {
    const el = $('#btray' + side); if (!el) continue;
    const list = f.units.filter(u => (u.res || u.rsv) && !u.dead && R.meta[u.id].side === side), dw = (f.decoys || []).filter(d => d.side === side && d.res).length;
    el.hidden = !list.length && !dw; if (!list.length && !dw) { el.innerHTML = ''; continue; }
    const mine = R.live && side === meSide();   // the player's own side (side 0 against the computer)
    if (!mine && (list.some(u => unknown(u)) || (R.live && dw))) { const k = list.length + dw; el.innerHTML = `<span class="btl2">${k} blip${k > 1 ? 's' : ''} waiting to enter</span>`; continue; }
    el.innerHTML = `<span class="btl2">${mine ? 'Your units waiting to enter' : esc(R.names[side]) + ', waiting to enter'}</span>` + list.map(u => {
      if (u.rsv) return `<button class="btc2" data-b="tray" data-id="${u.id}" style="--c:${R.col[side]};border-style:dashed" title="${u.reinf ? 'Arrives later' : 'In FTL reserve'}">${esc(unitLabel(R.meta[u.id]))} (${u.reinf ? 'arrives later' : 'reserve'})</button>`;
      const m = R.meta[u.id], on = bt.sel === u.id;
      return `<button class="btc2${on ? ' on' : ''}" data-b="tray" data-id="${u.id}" style="--c:${R.col[side]}" title="${esc(m.type)} · ${m.pts} pts">${esc(unitLabel(m))}</button>`;
    }).join('');
  }
}
function renderRoster() {
  const R = bt.rep, f = btFrame(bt.i);
  $('#broster').innerHTML = [0, 1].map(side => `<div class="brs"><h3 style="--c:${R.col[side]}">${esc(R.names[side])}</h3>${(() => { const dq = (f.decoys || []).filter(d => d.side === side), n = f.units.filter(u => R.meta[u.id].side === side && unknown(u) && !u.dead && !u.wd).length + (R.live && side !== meSide() ? dq.length : 0); return (n ? `<p class="muted" style="margin:4px 0">${n} unidentified blip${n > 1 ? 's' : ''}</p>` : '') + ((!R.live || side === meSide()) && dq.length ? `<p class="muted" style="margin:4px 0">${dq.length} dummy blip${dq.length > 1 ? 's' : ''}</p>` : ''); })()}${f.units.filter(u => R.meta[u.id].side === side && !unknown(u)).map(u => {
    const m = R.meta[u.id], st = u.dead ? (u.cap ? 'captured' : 'destroyed') : u.wd ? 'left the table' : u.crip ? 'crippled' : '';
    const S = u.sec.reduce((a, s) => a + s.S, 0), d = u.sec.reduce((a, s) => a + Math.min(s.S, s.dmg), 0);
    return `<button type="button" class="bru${bt.sel === u.id ? ' on' : ''}${u.dead || u.wd ? ' gone' : ''}" data-b="sel" data-id="${u.id}"><span>${esc(unitLabel(m))}${m.escort && u.ships < m.n && !u.dead ? ` <small>(${u.ships} left)</small>` : ''}</span><span class="bhp"><i style="width:${S ? Math.round(100 * (S - d) / S) : 0}%"></i></span>${st ? `<small class="bst">${st}</small>` : ''}</button>`;
  }).join('')}</div>`).join('');
}
function renderUnitPanel() {
  const R = bt.rep, f = btFrame(bt.i), el = $('#bunit');
  if (bt.sel == null) { el.innerHTML = `<p class="muted" style="margin:0">Tap a ship on the table or in the lists below to see its state.</p>`; return; }
  const dq = (f.decoys || []).find(d => d.id === bt.sel);
  if (dq) { el.innerHTML = R.live && dq.side !== meSide() ? `<div class="buh"><h2 style="--c:${R.col[dq.side]}">Blip ${blipLetter(dq.id)}</h2></div><p class="muted" style="margin:4px 0 0">An unknown contact: a ship, a squadron or a dummy. Scan it in the Fire phase to identify it; until then it can't be fired at. ${rt('ew', 'How scanning works')}</p>`
    : `<div class="buh"><h2 style="--c:${R.col[dq.side]}">Dummy blip</h2></div><p class="muted" style="margin:4px 0 0">A decoy counter. It moves with its fleet and is removed when an enemy scan or recon flight finds it. ${rt('ew', 'Electronic warfare')}</p>`; return; }
  const u = f.units.find(x => x.id === bt.sel), m = R.meta[bt.sel];
  if (!u || !m) { el.innerHTML = ''; return; }
  if (unknown(u)) { el.innerHTML = `<div class="buh"><h2 style="--c:${R.col[m.side]}">Blip ${blipLetter(u.id)}</h2></div><p class="muted" style="margin:4px 0 0">An unknown contact: a ship, a squadron or a dummy. Scan it in the Fire phase to identify it; until then it can't be fired at. ${rt('ew', 'How scanning works')}</p>`; return; }
  const boxes = s => { let h = ''; const crossedW = Math.min(s.S, Math.floor(s.wh / 2)); for (let b = 0; b < s.S; b++) h += `<i class="${b < s.dmg ? 'x' : ''}"></i>`; return `<div class="bbox" title="Structure">${h}</div><div class="muted" style="font-size:12px">${s.S - Math.min(s.S, s.dmg)} of ${s.S} structure left${s.ablMax ? ` · ablative ${s.abl}/${s.ablMax}` : ''} · ${rt('weapbox', `${crossedW} weapons box${crossedW === 1 ? '' : 'es'} crossed out`)}</div>${s.crits.length ? `<div class="bcrit">Critical hits: ${s.crits.map(esc).join(', ')}</div>` : ''}${s.boarders ? `<div class="bcrit">${s.boarders} enemy team${s.boarders > 1 ? 's' : ''} aboard</div>` : ''}`; };
  const state = u.dead ? (u.cap ? 'Captured' : 'Destroyed') : u.wd ? 'Left the table' : `${u.v}" a turn, ${rt('state', u.st)}${u.q ? ' · ' + rt('nerve', { green: 'Green', regular: 'Regular', veteran: 'Veteran' }[u.q]) : ''}${u.flag ? ' · ' + rt('admiral', 'flagship') : ''}${u.doc ? ' · ' + rt('doc:' + u.doc, B.DOCTRINES[u.doc].name) : ''}${u.rout ? ' · ' + rt('nerve', 'withdrawing') : ''}${u.crip ? ' · ' + rt('crippled', 'crippled') : ''}${u.stun ? ' · ' + rt('ion', `${u.stun} ion marker${u.stun > 1 ? 's' : ''}`) : ''}`;
  el.innerHTML = `<div class="buh"><h2 style="--c:${R.col[m.side]}">${esc(unitLabel(m))}</h2><span class="muted">${esc(m.type)} · ${m.pts} pts</span></div>
    <div class="muted" style="margin:2px 0 8px">${state}${m.escort ? ` · ${u.ships} of ${m.n} ships` : ''}${u.craft ? ` · ${u.craft} flight${u.craft > 1 ? 's' : ''} aboard` : ''}</div>
    ${u.sec.map(s => `${u.sec.length > 1 ? `<div class="lab" style="margin-top:6px">${esc(s.arc)} section${s.dead ? ' (destroyed)' : ''}</div>` : ''}${boxes(s)}`).join('')}
    <button class="btn sm" data-b="ssd" style="margin-top:8px">Show display</button>${arcPanel(m, u)}`;
}
/* ---------- weapon arcs and ranges overlay ---------- */
const ARC_COL = ['#FFD166', '#4CC9F0', '#06D6A0', '#F78C6B', '#C77DFF', '#E9FF70', '#FF70A6', '#8AC926', '#7FDBFF', '#FFA94D'];
const ARC_ANG = { fore: [-45, 45], port: [45, 135], stbd: [-135, -45], aft: [135, 225] };
// every weapon group of a unit, with its current AF (weapons boxes lost and ion markers count) and range bands
function armOf(m, fu) {
  const out = []; let ci = 0;
  m.arm.forEach((sa, si) => {
    const fs = fu && fu.sec[si], S = fs ? fs.S : 1;
    let left = fs ? S - Math.min(S, Math.floor(fs.wh / 2)) : S; if (fu && fu.stun && left > 0) left = Math.max(1, left - fu.stun);
    const half = fs && fs.crits.includes('targeting'), dead = fs && fs.dead, sec = m.arm.length > 1 ? fs ? fs.arc : '' : '';
    sa.groups.forEach((g, gi) => {
      if (g.type === 'mine') return;
      const af = dead ? 0 : Math.floor(g.af * left / S) * (g.spinal === 'charged' ? 2 : 1);
      out.push({ key: m.id + ':' + si + ':' + gi, type: g.type, name: WNAME(g.type) + (sec ? ` (${sec})` : ''), af, half, arcs: g.type === 'flak' ? ['all'] : g.spinal && g.spinal !== 'none' ? ['spinal'] : g.arcs, col: ARC_COL[ci++ % ARC_COL.length] });
    });
    if (sa.pd) out.push({ key: m.id + ':' + si + ':pd', type: 'pd', name: 'Point defence' + (sec ? ` (${sec})` : ''), af: dead ? 0 : Math.floor(sa.pd * left / S), half: false, arcs: ['all'], col: ARC_COL[ci++ % ARC_COL.length] });
  });
  return out;
}
function bandsOf(type) {
  const W = B.WEAPONS[type] || {};
  return B.bands(type).map(b => {
    if (b.band === 'AF') return { band: '', mult: 1, lo: 0, hi: parseInt(W.range, 10) || 0 };
    const mm = String(b.reach).match(/(\d+)(?:-(\d+))?/); if (!mm) return null;
    return { band: b.band === 'All' ? '' : b.band, mult: b.mult, lo: mm[2] ? +mm[1] : 0, hi: mm[2] ? +mm[2] : +mm[1] };
  }).filter(Boolean).filter(b => !(type === 'pd' && b.band === 'Int'));
}
function arcPanel(m, fu) {
  if (!m.arm || fu.dead || fu.wd) return '';
  const gs = armOf(m, fu);
  if (!gs.length) return '';
  const moving = btLive() && bt.plots && bt.plots[m.id] && ['move', 'plot'].includes(bt.rep.need.need);
  return `<div class="barcs"><div class="row" style="justify-content:space-between"><label class="chk sm"><input type="checkbox" id="barcon"${bt.arcOn ? ' checked' : ''}><span><b>Arcs and ranges on the table</b></span></label>
    <span class="row"><button class="btn sm" data-b="arcall">All</button><button class="btn sm" data-b="arcnone">None</button></span></div>
    ${moving ? '<p class="muted bhelp" style="margin:2px 0 4px">Shown where this move ends.</p>' : ''}
    ${gs.map(g => `<label class="chk sm barc"><input type="checkbox" data-arc="${g.key}"${bt.arcHide.has(g.key) ? '' : ' checked'}><i style="background:${g.col}"></i><span>${esc(g.name)} <span class="muted">${g.af} AF${g.half ? ', halved (targeting)' : ''} · ${g.arcs[0] === 'all' ? 'all round' : g.arcs[0] === 'spinal' ? 'spinal' : esc(g.arcs.join(', '))} · ${bandsOf(g.type).map(b => `${b.band ? b.band + ' ' : ''}${b.lo ? b.lo + '-' : ''}${b.hi}"`).join(', ')}</span></span></label>`).join('')}</div>`;
}
// the pose to draw a unit's arcs at: where its planned move ends while you move it, otherwise where it is
function arcPose(id, f) {
  const R = bt.rep;
  if (btLive() && bt.plots && bt.plots[id] && ['move', 'plot'].includes(R.need.need)) {
    const lu = liveUnit(id); if (lu) { const c = R.need.need === 'move' ? previewMove(lu) : BFCSIM.checkPlot(lu, bt.plots[id]); return { x: c.pose.x, y: c.pose.y, hd: c.pose.hd }; }
  }
  return f.units.find(q => q.id === id);
}
function drawArcs(x, v, R, f, posFn) {
  if (!bt.arcOn || bt.sel == null) return;
  const m = R.meta[bt.sel], fu = f.units.find(q => q.id === bt.sel);
  if (!m || !m.arm || !fu || fu.dead || fu.wd) return;
  const p0 = arcPose(bt.sel, f), p = p0 === fu ? posFn(fu) : p0;
  if (p0 === fu && fu.res) return;   // waiting to enter: no arcs until it has a planned entry
  if (unknown(fu)) return;
  const pt = (a, r) => [sx(v, p.x + r * Math.cos(a * Math.PI / 180)), sy(v, p.y + r * Math.sin(a * Math.PI / 180))];
  const wedge = (a0, a1, r0, r1) => {
    x.beginPath(); const st = Math.max(2, (a1 - a0) / 30);
    for (let a = a0; a <= a1 + 1e-6; a += st) { const [X, Y] = pt(a, r1); a === a0 ? x.moveTo(X, Y) : x.lineTo(X, Y); }
    if (r0 > 0) for (let a = a1; a >= a0 - 1e-6; a -= st) { const [X, Y] = pt(a, r0); x.lineTo(X, Y); } else { const [X, Y] = pt(0, 0); x.lineTo(X, Y); }
    x.closePath();
  };
  const labels = [];
  for (const g of armOf(m, fu)) {
    if (bt.arcHide.has(g.key) || !g.af) continue;
    const spans = g.arcs.map(a => a === 'all' ? [-180, 180] : a === 'spinal' ? [-22.5, 22.5] : ARC_ANG[a]).filter(Boolean).map(([a, b]) => [p.hd + a, p.hd + b]);
    const bands = bandsOf(g.type);
    bands.forEach((b, bi) => {
      const r0 = bi && !b.lo ? bands[bi - 1].hi : b.lo, fp = Math.floor(g.af * b.mult / (g.half ? 2 : 1));
      for (const [a0, a1] of spans) {
        wedge(a0, a1, r0, b.hi);
        x.fillStyle = g.col; x.globalAlpha = 0.13 - bi * 0.035; x.fill();
        x.globalAlpha = 0.85; x.strokeStyle = g.col; x.lineWidth = 1.2; x.stroke(); x.globalAlpha = 1;
        const mid = (a0 + a1) / 2 + (spans.length > 1 || g.arcs[0] === 'all' ? 0 : 0);
        labels.push({ at: pt(mid, (r0 + b.hi) / 2), text: `${b.band ? b.band + ' ' : ''}${fp}`, col: g.col, small: true });
      }
    });
    const first = spans[0], last = bands[bands.length - 1];
    if (first && last) labels.push({ at: pt((first[0] + first[1]) / 2, last.hi + 1.2), text: `${g.name.replace(/ \(.*\)$/, '')} ${g.af} AF`, col: g.col });
  }
  // labels last so wedges never cover them; nudge overlapping ones apart
  const placed = [];
  for (const l of labels) {
    let [X, Y] = l.at; while (placed.some(([px, py]) => Math.abs(px - X) < 46 && Math.abs(py - Y) < 13)) Y += 13;
    placed.push([X, Y]);
    x.font = `${l.small ? 600 : 700} ${l.small ? 11 : 12}px Figtree, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 3; x.strokeStyle = 'rgba(5,7,12,0.85)'; x.strokeText(l.text, X, Y); x.fillStyle = l.col; x.fillText(l.text, X, Y);
  }
  x.textBaseline = 'alphabetic';
}
function evText(e, R) {
  const fr = R.frames && btFrame(bt.i);
  const nm = id => { const m = R.meta[id]; if (!m) return 'a unit'; const fu = fr && fr.units.find(q => q.id === id); return fu && unknown(fu) ? `<span style="color:${R.col[m.side]}">blip ${blipLetter(id)}</span>` : `<span style="color:${R.col[m.side]}">${esc(unitLabel(m))}</span>`; };
  const kind = k => KIND_NAME[k] || k;
  if (e.t === 'attack') {
    const by = e.from != null ? nm(e.from) : typeof e.src === 'number' ? `${nm(e.src)}'s ${kind(e.kind)}` : typeof e.src === 'string' && e.src.startsWith('craft:') ? `<span style="color:${R.col[+e.src.slice(6)]}">${e.kind === 'bomber' ? 'Bombers' : 'Small craft'}</span>` : kind(e.kind);
    const res = !e.col ? 'no effect' : (e.hull || e.weap ? [e.hull ? `${e.hull} structure` : '', e.weap ? `${e.weap} weapons` : ''].filter(Boolean).join(', ') : 'no damage');
    const verb = e.from != null ? ` fires ${kind(e.kind)} at` : typeof e.src === 'string' ? ' strike' : ' strikes';
    return `${by}${verb} ${nm(e.u)}${e.sec ? ` (${esc(e.sec)} section)` : ''}: firepower ${e.fp} against defence ${e.def}, column ${e.col}${e.dice.length ? `, rolled ${e.dice.map(d => d.join(' and ')).join('; ')}` : ''}: <b>${res}</b>.`;
  }
  if (e.t === 'crit') return `Critical hit on ${nm(e.u)}: ${esc(e.k)}.`;
  if (e.t === 'destroyed') return `<b>${nm(e.u)} is destroyed.</b>`;
  if (e.t === 'section') return `${nm(e.u)} loses its ${esc(e.sec)} section.`;
  if (e.t === 'salvo') return `${nm(e.from)} launches ${kind(e.kind === 'nuclear' ? 'nuclear missiles' : e.kind === 'smart' ? 'smart' : 'salvo')} (${e.af} AF) at ${nm(e.u)}; it strikes next turn.`;
  if (e.t === 'launch') return `${nm(e.from)} launches ${esc(e.role === 'gunship' ? 'a gunship' : (B.craftStats({ role: e.role, weight: 'medium' }).label || e.role).replace(/^Medium /, 'a ').toLowerCase())}.`;
  if (e.t === 'offtable') return e.jump ? `${nm(e.u)} jumps out.` : `${nm(e.u)} leaves the table.`;
  if (e.t === 'board') return `${e.n} boarding team${e.n > 1 ? 's' : ''} go aboard ${nm(e.u)}${e.how === 'torpBoard' ? ' by boarding torpedo' : e.how === 'marinesSent' ? ' from a ship alongside' : ''}.`;
  if (e.t === 'score') return `<b>${esc(bt.rep.names[e.side])} scores ${e.vp} VP</b> ${e.why === 'beacon' ? 'for holding the beacon' : e.why === 'line' ? 'for holding the line' : e.why === 'orbit' ? 'for orbital control' : ''}.`;
  if (e.t === 'bombard') return `<b>${nm(e.u)} bombards the planet</b>: ${e.vp} VP.`;
  if (e.t === 'escape') return `<b>${nm(e.u)} escapes</b>: ${e.vp} VP.`;
  if (e.t === 'broke') return `<b>${nm(e.u)} breaks through</b>: ${e.vp} VP.`;
  if (e.t === 'hazard') return `${nm(e.u)} rolls ${e.rolls} hazard d6${e.rolls > 1 ? 's' : ''} for terrain it moved through${e.lost ? `: <b>loses ${e.lost} structure</b>` : ', no damage'}.`;
  if (e.t === 'planet') return `<b>${nm(e.u)} hits a planet and is destroyed.</b>`;
  if (e.t === 'place') return `${esc(bt.rep.names[e.side])} places ${(TCOL[e.type] || ['', e.type])[1].toLowerCase()}${e.ok ? '' : ' (not allowed there: placed at random instead)'}.`;
  if (e.t === 'duel') return `<b>${nm(e.u)} challenges ${nm(e.tgt)}</b> under the Duelling code.`;
  if (e.t === 'arrive' && e.reinf) return e.ok ? `${nm(e.u)} arrives this turn${e.need > 1 ? ` (rolled ${e.roll}, needed ${e.need}+)` : ''}.` : `${nm(e.u)} is delayed (rolled ${e.roll}, needed ${e.need}+).`;
  if (e.t === 'raid') return `${nm(e.u)} enters from a short edge (${rt('doc:raider', 'Raider tactics')}).`;
  if (e.t === 'arrive') return e.ok ? `<b>${nm(e.u)} arrives from FTL</b> (rolled ${e.roll}, needed ${e.need}+).` : `${nm(e.u)} stays in reserve (rolled ${e.roll}, needed ${e.need}+).`;
  if (e.t === 'jump') return `${nm(e.u)} spools its drive to jump out.`;
  if (e.t === 'ram' && e.balk) return `${nm(e.u)} tries to ram ${nm(e.tgt)}, but <b>the crew lose their nerve</b> (morale test ${e.nerve}, needed ${e.nneed}+). The ram is called off.`;
  if (e.t === 'ram') return `${nm(e.u)} rams ${nm(e.tgt)}${e.nerve != null ? ` (morale test ${e.nerve}, needed ${e.nneed}+)` : ''}: ${e.evaded ? `evaded (${e.roll}, needed ${e.need}+)` : `<b>it hits</b> (evade roll ${e.roll}, needed ${e.need}+); neither ship fires this turn`}.`;
  if (e.t === 'tractor') return `${nm(e.u)}'s tractor beam ${e.ok ? `<b>holds ${nm(e.tgt)}</b>: speed 0 next turn` : `misses ${nm(e.tgt)}`} (rolled ${e.roll}).`;
  if (e.t === 'mine') return e.craft ? `A minelayer flight drops a ${e.af} AF mine.` : `${nm(e.u)} lays a ${e.af} AF mine.`;
  if (e.t === 'sweep') return `${e.by === 'sweeper' ? 'A minesweeper' : nm(e.by)} clears ${e.af} AF from a mine${e.left ? ` (${e.left} left)` : ', removing it'}.`;
  if (e.t === 'scan' && e.dummy) { const dside = e.u < 9100 ? 0 : 1, lab = !R.live ? 'a dummy blip' : dside === meSide() ? 'your dummy blip' : `blip ${blipLetter(e.u)}`;
    if (e.recon) return `A recon flight finds ${lab}: <b>a dummy</b>, removed.`;
    return e.need != null ? `${nm(e.from)} scans ${lab}: needs ${e.need}+, rolls ${e.roll}${e.ok ? ', <b>it was a dummy</b>, removed' : ', no contact'}.` : `${nm(e.from)} finds ${lab}: <b>a dummy</b>, removed.`; }
  if (e.t === 'scan') return e.need != null ? `${nm(e.from)} scans blip ${blipLetter(e.u)}: needs ${e.need}+, rolls ${e.roll}${e.ok ? `, <b>identified as ${nm(e.u)}</b>` : ', no contact'}.` : `${nm(e.from)} identifies ${nm(e.u)}.`;
  if (e.t === 'grav') return e.rot ? `Gravity from ${nm(e.from)} turns ${nm(e.u)} ${Math.abs(e.rot)} degrees ${e.rot > 0 ? 'left' : 'right'}.` : `Gravity from ${nm(e.from)} pushes ${nm(e.u)} ${e.push}"${e.into != null ? ` into ${nm(e.into)}: both ships take a collision attack` : ''}.`;
  if (e.t === 'nerve') return `${nm(e.u)} takes a nerve test: ${e.roll} against ${e.pass}+, ${e.ok ? 'it holds' : '<b>it withdraws</b>'}.`;
  if (e.t === 'reroll' && e.what === 'attack') return `The admiral re-rolls ${nm(e.u)}'s attack on ${nm(e.tgt)}: ${e.from.join(' and ')} become ${e.to.join(' and ')}.`;
  if (e.t === 'reroll' && e.what === 'ram') return `The admiral re-rolls ${nm(e.u)}'s ram morale test: ${e.from} becomes ${e.to}.`;
  if (e.t === 'reroll') return `The admiral re-rolls ${nm(e.u)}'s nerve test: ${e.from} becomes ${e.to}.`;
  if (e.t === 'seize') return `<b>${esc(bt.rep.names[e.side])}'s admiral seizes the initiative.</b>`;
  if (e.t === 'break') return `<b>${esc(bt.rep.names[e.side])} has lost half its fleet and breaks. The battle ends.</b>`;
  if (e.t === 'torpstop') return `Point defence from ${nm(e.by)} destroys a boarding torpedo aimed at ${nm(e.u)}.`;
  if (e.t === 'capture') return `<b>${nm(e.u)} is captured.</b>`;
  return '';
}
function renderLog() {
  const R = bt.rep; let evs = [];
  if (bt.full) { for (let k = 0; k <= bt.i; k++) evs = evs.concat(btFrame(k).events); } else evs = btFrame(bt.i).events;
  const f = btFrame(bt.i);
  const lines = evs.map(e => evText(e, R)).filter(Boolean);
  if (!lines.length) lines.push(f.phase === 'move' ? (f.unit != null ? 'This unit has moved. The dashed line shows where it came from.' : 'Small craft move.') : f.phase === 'activate' ? 'Your turn to move a unit.' : f.phase === 'first' ? 'You won the initiative.' : f.phase === 'deploy' ? ({ meeting: 'Each fleet sends its vanguard in from its half of its long edge.', breakthrough: 'Both fleets enter from opposite long edges. The attacker must break through the defender\'s edge.', assault: 'Both fleets enter from opposite long edges; the planet and the defender\'s platforms are already in place.', anchor: 'The defender is at anchor by its short edge; the attacker enters from the far short edge.', convoy: 'The convoy and its escort enter from the defender\'s short edge; the attacker from a long edge.' }[f.scen] || 'Both fleets enter from opposite long edges.') : f.phase === 'end' ? 'Fires burn, crews repair, craft land and rearm.' : f.phase === 'entry' ? 'Your fleet waits beyond your table edge (the bottom). The opponent\'s fleet enters from the top.' : f.phase === 'plot' ? 'Both sides plot in secret, then every ship moves at once.' : f.phase === 'fire' && f.need ? 'Your turn to fire a unit.' : 'Nothing to report.');
  $('#blog').innerHTML = `<ol>${(bt.full ? lines.slice(-200) : lines).map(l => `<li>${l}</li>`).join('')}</ol>`;
  if (bt.full) $('#blog').scrollTop = 1e6;
}

/* ---------- drawing ---------- */
function bview() {
  const cv = $('#bcv'); if (!cv) return null;
  const wrap = cv.parentElement, W = wrap.clientWidth, H = Math.round(W * BTH / BTW);
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px'; }
  const ppi = W / BTW * bt.zoom; FLIP = meSide() === 1;
  return { cv, W, H, dpr, ppi, ox: W / 2 - (BTW / 2 + bt.panX) * ppi, oy: H / 2 - (BTH / 2 + bt.panY) * ppi };
}
// table inches to screen: the player's edge (side 0, which deploys at y = 0 in the simulator) is at the bottom
// In an online game the guest plays side 1: its view is turned round so its own edge is at the bottom too (FLIP)
let FLIP = false;
const meSide = () => (bt.rep && bt.rep.me) || 0;
const sx = (v, x) => v.ox + (FLIP ? BTW - x : x) * v.ppi, sy = (v, y) => v.oy + (FLIP ? y : BTH - y) * v.ppi;
// a table rectangle (corners in table inches) as a screen rectangle, whichever way the view is turned
const trect = (v, ax, ay, bx, by) => { const X0 = sx(v, ax), X1 = sx(v, bx), Y0 = sy(v, ay), Y1 = sy(v, by); return [Math.min(X0, X1), Math.min(Y0, Y1), Math.abs(X1 - X0), Math.abs(Y1 - Y0)]; };
const STAR = Array.from({ length: 260 }, (_, i) => [((i * 7919) % 7200) / 100, ((i * 104729) % 4800) / 100, (i % 7) / 7]);
function drawBattle() {
  const R = bt.rep, v = bview(); if (!R || !v) return;
  const x = v.cv.getContext('2d'); x.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  x.fillStyle = '#05070C'; x.fillRect(0, 0, v.W, v.H);
  // table
  x.fillStyle = '#0B1220'; x.fillRect(...trect(v, 0, 0, BTW, BTH));
  for (const [a, b, k] of STAR) { x.fillStyle = `rgba(255,255,255,${0.15 + k * 0.35})`; x.fillRect(sx(v, a), sy(v, b), 1 + k, 1 + k); }
  x.strokeStyle = 'rgba(140,170,220,0.10)'; x.lineWidth = 1; x.beginPath();
  for (let g = 6; g < BTW; g += 6) { x.moveTo(sx(v, g), sy(v, 0)); x.lineTo(sx(v, g), sy(v, BTH)); }
  for (let g = 6; g < BTH; g += 6) { x.moveTo(sx(v, 0), sy(v, g)); x.lineTo(sx(v, BTW), sy(v, g)); }
  x.stroke();
  x.setLineDash([4, 6]); x.strokeStyle = 'rgba(200,210,230,0.25)'; x.beginPath(); x.arc(sx(v, 36), sy(v, 24), 18 * v.ppi, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
  x.strokeStyle = 'rgba(200,210,230,0.35)'; x.strokeRect(...trect(v, 0, 0, BTW, BTH));
  const f = btFrame(bt.i);
  drawTerrain(x, v, f);
  const f_ = f, prev = bt.i > 0 && !['entry', 'plot', 'activate', 'first'].includes(f.phase) ? btFrame(bt.i - 1) : null;
  const tw = bt.tween && bt.tween.i === bt.i ? Math.min(1, (performance.now() - bt.tween.t0) / 650) : 1;
  const pos = u => {
    if (tw >= 1 || !prev) return u;
    const p = prev.units.find(q => q.id === u.id); if (!p || p.res) return u;
    let dh = ((u.hd - p.hd + 540) % 360) - 180, e = tw < 0.5 ? 2 * tw * tw : 1 - Math.pow(-2 * tw + 2, 2) / 2;
    return { ...u, x: p.x + (u.x - p.x) * e, y: p.y + (u.y - p.y) * e, hd: p.hd + dh * e };
  };
  // movement trails this turn
  if (f.phase === 'move' && prev) for (const u of f.units) {
    const p = prev.units.find(q => q.id === u.id); if (!p || u.dead || p.dead || p.res || u.res) continue;
    x.strokeStyle = R.col[R.meta[u.id].side] + '66'; x.lineWidth = 1.5; x.setLineDash([3, 4]); x.beginPath(); x.moveTo(sx(v, p.x), sy(v, p.y)); x.lineTo(sx(v, u.x), sy(v, u.y)); x.stroke(); x.setLineDash([]);
  }
  drawArcs(x, v, R, f, pos);
  // mines: a diamond in the layer's colour with its AF, and a faint 2" ring (the reach at which it goes off)
  for (const m of f.mines || []) {
    const cx = sx(v, m.x), cy = sy(v, m.y), r = Math.max(5, 0.35 * v.ppi);
    x.save(); x.strokeStyle = R.col[m.side] + '55'; x.setLineDash([2, 4]); x.beginPath(); x.arc(cx, cy, 2 * v.ppi, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
    x.fillStyle = R.col[m.side]; x.strokeStyle = '#FFFFFF'; x.lineWidth = 1; x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r, cy); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#FFFFFF'; x.font = '700 10px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText(m.af, cx, cy - r - 3); x.restore();
  }
  // wrecks, then units
  for (const u of f.units) if (u.dead && !u.wd) drawUnit(x, v, R, pos(u), true);
  for (const u of f.units) if (!u.dead && !u.wd && !u.res && !u.rsv) drawUnit(x, v, R, pos(u), false);
  for (const d of f.decoys || []) if (!d.res) drawDecoy(x, v, R, d);   // units still to enter, or in FTL reserve, wait in the tray
  // craft
  for (const c of f.craft) {
    const cx = sx(v, c.x), cy = sy(v, c.y), r = 12.5 / 25.4 * v.ppi, file = craftToken(R.meta[Object.keys(R.meta).find(k => R.meta[k].side === c.side)].pack, c.role);
    const img = file && tinted(file, R.col[c.side]);
    if (img) x.drawImage(img, cx - r, cy - r, 2 * r, 2 * r); else { x.fillStyle = R.col[c.side]; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); }
  }
  // this step's attacks
  for (const e of f.events) if (e.t === 'attack' || e.t === 'salvo') {
    const fromId = e.from != null ? e.from : typeof e.src === 'number' ? e.src : null;
    const a = fromId != null ? f.units.find(u => u.id === fromId) : null, b = f.units.find(u => u.id === e.u); if (!b) continue;
    const side = a ? R.meta[a.id].side : 1 - R.meta[b.id].side;
    if (a) {
      x.strokeStyle = R.col[side]; x.globalAlpha = 0.85; x.lineWidth = e.t === 'salvo' ? 1.5 : 1 + Math.min(4, (e.hull || 0) + (e.weap || 0) * 0.5);
      if (e.t === 'salvo' || e.kind === 'salvo' || e.kind === 'smart') x.setLineDash([6, 5]);
      x.beginPath(); x.moveTo(sx(v, a.x), sy(v, a.y)); x.lineTo(sx(v, b.x), sy(v, b.y)); x.stroke(); x.setLineDash([]); x.globalAlpha = 1;
    }
    if (e.t === 'attack' && (e.hull || e.weap)) {
      x.font = '700 12px Figtree, sans-serif'; x.fillStyle = '#FFE08A'; x.textAlign = 'center';
      x.fillText(`-${e.hull}${e.weap ? ' / ' + e.weap + 'w' : ''}`, sx(v, b.x), sy(v, b.y) - R.meta[b.id].base * v.ppi * 0.6 - 4);
    }
  }
  if (btLive()) drawDecision(x, v, R, f);
  drawTape(x, v);
  if (tw < 1) requestAnimationFrame(drawBattle);
}
// the player's plans on the table: ghost moves while plotting, target lines while firing, entry points
function drawDecision(x, v, R, f) {
  const n = R.need;
  if (n.need === 'plot' || n.need === 'move') for (const id of Object.keys(bt.plots)) {
    const u = liveUnit(+id); if (!u || (n.need === 'move' && bt.psel !== +id)) continue;
    const c = n.need === 'move' ? previewMove(u) : BFCSIM.checkPlot(u, bt.plots[id]), bad = c.errors.length || c.off || (R.game.turn === 1 && !u.platform && c.v < 1), sel = bt.psel === +id;
    x.strokeStyle = bad ? '#FF6B6B' : '#FFFFFF'; x.globalAlpha = sel ? 0.95 : 0.45; x.lineWidth = sel ? 2 : 1.2; x.setLineDash(bad ? [4, 4] : []);
    x.beginPath(); c.pose.path.forEach(([px, py], k) => k ? x.lineTo(sx(v, px), sy(v, py)) : x.moveTo(sx(v, px), sy(v, py))); x.stroke(); x.setLineDash([]); x.globalAlpha = 1;
    const mk = bt.mine && bt.mine[id], lu = liveUnit(+id);
    if (n.need === 'move' && sel && lu && lu.sections.some(sc => (sc.layers || []).length) && mk && mk !== 'auto' && mk !== 'none') {
      const [mx, my] = pathAt(c.pose.path, mk === 'start' ? 0 : mk === 'mid' ? 0.5 : 1), px = sx(v, mx), py = sy(v, my), r = 6;
      x.fillStyle = R.col[n.side]; x.strokeStyle = '#FFFFFF'; x.beginPath(); x.moveTo(px, py - r); x.lineTo(px + r, py); x.lineTo(px, py + r); x.lineTo(px - r, py); x.closePath(); x.fill(); x.stroke();
    }
    const ghost = { ...f.units.find(q => q.id === +id), x: c.pose.x, y: c.pose.y, hd: c.pose.hd };
    x.save(); x.globalAlpha = sel ? 0.6 : 0.35; drawUnit(x, v, R, ghost, false, true); x.restore();
  }
  if (n.need === 'fire') {
    const u = liveUnit(bt.fsel); if (!u) return;
    x.strokeStyle = '#FFFFFF'; x.lineWidth = 2; x.beginPath(); x.arc(sx(v, u.x), sy(v, u.y), R.meta[u.id].base / 2 * v.ppi + 8, 0, Math.PI * 2); x.stroke();
    // a line from each firing ship to each target it engages, labelled with the column of each attack (split
    // portions at their share of the group's firepower); fire-direction centre members and boarding too
    const per = {}, add = (from, tid, label) => { const k = from.id + '>' + tid; (per[k] = per[k] || { from, tid, labels: [] }).labels.push(label); };
    const plan = (sh, ord, split) => {
      for (const [key, tid] of Object.entries(ord || {})) if (tid != null && !(split && split[key])) { const [si, gi] = key.split(':').map(Number), fv = BFCSIM.fireView(sh, si, gi, liveUnit(tid), R.game); if (fv.ok) add(sh, tid, fv.launcher ? 'salvo' : 'col ' + fv.col); }
      for (const [key, list] of Object.entries(split || {})) { const [si, gi] = key.split(':').map(Number), af = BFCSIM.curAF(sh, sh.sections[si], sh.sections[si].groups[gi]); for (const p of list) { if (p.t == null || !p.af) continue; const fv = BFCSIM.fireView(sh, si, gi, liveUnit(p.t), R.game); if (fv.ok) add(sh, p.t, fv.launcher ? 'salvo ' + p.af : 'col ' + Math.floor(Math.floor(fv.fp * p.af / af) / fv.def)); } }
    };
    plan(u, bt.forders, bt.fsplit);
    if (bt.fboard && bt.fboard.marines) add(u, bt.fboard.marines.target, 'marines ' + bt.fboard.marines.n);
    if (bt.fboard && bt.fboard.torp) add(u, bt.fboard.torp.target, 'boarding torpedo');
    const fg = bt.fdcOn && fdcGroup(u);
    if (fg) for (const m of fg.members) { plan(m, bt.gord[m.id]); x.strokeStyle = '#FFFFFF'; x.lineWidth = 1.5; x.setLineDash([3, 3]); x.beginPath(); x.arc(sx(v, m.x), sy(v, m.y), R.meta[m.id].base / 2 * v.ppi + 6, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); }
    const labels = {};
    for (const { from, tid, labels: l } of Object.values(per)) {
      const t = liveUnit(+tid); if (!t) continue;
      x.strokeStyle = R.col[n.side]; x.lineWidth = from === u ? 2.5 : 1.5; x.setLineDash([8, 5]); x.beginPath(); x.moveTo(sx(v, from.x), sy(v, from.y)); x.lineTo(sx(v, t.x), sy(v, t.y)); x.stroke(); x.setLineDash([]);
      (labels[tid] = labels[tid] || []).push(...l);
    }
    for (const [tid, l] of Object.entries(labels)) {
      const t = liveUnit(+tid); x.font = '700 12px Figtree, sans-serif'; x.fillStyle = '#FFFFFF'; x.textAlign = 'center';
      x.fillText(l.join(' + '), sx(v, t.x), sy(v, t.y) - R.meta[t.id].base * v.ppi * 0.6 - 6);
    }
  }
}
// a dummy blip: the opponent's look exactly like their real blips; your own (and both sides' when watching) are marked
function drawDecoy(x, v, R, d) {
  const cx = sx(v, d.x), cy = sy(v, d.y), r = 0.75 * v.ppi, col = R.col[d.side], hidden = R.live && d.side !== meSide();
  x.save(); x.fillStyle = col + (hidden ? '30' : '14'); x.strokeStyle = col; x.lineWidth = bt.sel === d.id ? 2.5 : 1.5; x.setLineDash(hidden ? [4, 3] : [2, 3]);
  x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); x.stroke(); x.setLineDash([]);
  x.fillStyle = hidden ? '#FFFFFF' : 'rgba(230,236,245,0.7)'; x.font = `700 ${Math.max(10, Math.round(r * (hidden ? 0.9 : 0.7)))}px Figtree, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(hidden ? blipLetter(d.id) : 'D', cx, cy); x.textBaseline = 'alphabetic';
  if (bt.sel === d.id) { x.strokeStyle = '#FFFFFF'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, r + 5, 0, Math.PI * 2); x.stroke(); }
  x.restore();
}
function drawUnit(x, v, R, u, wreck, ghost) {
  const m = R.meta[u.id], col = wreck ? '#6B7280' : R.col[m.side];
  if (!wreck && !ghost && unknown(u)) {   // a blip: a plain counter with its letter
    const cx = sx(v, u.x), cy = sy(v, u.y), r = 0.75 * v.ppi;
    x.save(); x.fillStyle = col + '30'; x.strokeStyle = col; x.lineWidth = bt.sel === u.id ? 2.5 : 1.5; x.setLineDash([4, 3]);
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); x.stroke(); x.setLineDash([]);
    x.fillStyle = '#FFFFFF'; x.font = `700 ${Math.max(10, Math.round(r * 0.9))}px Figtree, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(blipLetter(u.id), cx, cy); x.textBaseline = 'alphabetic';
    if (bt.sel === u.id) { x.strokeStyle = '#FFFFFF'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, r + 5, 0, Math.PI * 2); x.stroke(); }
    x.restore(); return;
  }
  const n = m.escort ? (wreck ? m.n : Math.max(1, u.ships)) : 1;
  // escorts fly in a small arrow formation behind the lead ship
  const OFF = [[0, 0], [-1.25, -1.1], [1.25, -1.1], [-2.5, -2.2], [2.5, -2.2], [0, -2.2]];
  const a = u.hd * Math.PI / 180, fx = Math.cos(a), fy = Math.sin(a), lx = -fy, ly = fx;
  for (let k = 0; k < n; k++) {
    const [ox, oy] = OFF[k] || [0, -1.1 * k];
    const px = u.x + lx * ox + fx * oy, py = u.y + ly * ox + fy * oy;
    const cx = sx(v, px), cy = sy(v, py), br = m.base / 2 * v.ppi;
    x.save(); x.globalAlpha = wreck ? 0.4 : 1;
    x.fillStyle = col + (wreck ? '18' : '22'); x.strokeStyle = col; x.lineWidth = bt.sel === u.id ? 2.5 : 1.2;
    x.beginPath(); x.arc(cx, cy, br, 0, Math.PI * 2); x.fill(); x.stroke();
    // bow marker on the base edge
    const sa = FLIP ? Math.atan2(fy, -fx) : Math.atan2(-fy, fx);
    x.fillStyle = col; x.beginPath(); x.moveTo(cx + Math.cos(sa) * (br + 4), cy + Math.sin(sa) * (br + 4)); x.lineTo(cx + Math.cos(sa + 0.25) * (br - 1), cy + Math.sin(sa + 0.25) * (br - 1)); x.lineTo(cx + Math.cos(sa - 0.25) * (br - 1), cy + Math.sin(sa - 0.25) * (br - 1)); x.fill();
    x.translate(cx, cy); x.rotate(sa + Math.PI / 2);
    const img = m.tok && tinted(m.tok.file, col), L = m.len * v.ppi;
    if (img) { const w = L * img.width / img.height; x.drawImage(img, -w / 2, -L / 2, w, L); }
    else { x.fillStyle = col; x.beginPath(); x.moveTo(0, -L / 2); x.lineTo(L * 0.18, L * 0.3); x.lineTo(0, L / 2); x.lineTo(-L * 0.18, L * 0.3); x.closePath(); x.fill(); }
    x.restore();
    if (bt.sel === u.id && !ghost) { x.strokeStyle = '#FFFFFF'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, br + 5, 0, Math.PI * 2); x.stroke(); }
  }
  if (!wreck && !ghost) {   // structure bar under the lead ship
    const S = u.sec.reduce((a, s) => a + s.S, 0), d = u.sec.reduce((a, s) => a + Math.min(s.S, s.dmg), 0), fr = S ? (S - d) / S : 0;
    const w = Math.max(18, m.base * v.ppi), cx = sx(v, u.x), cy = sy(v, u.y) + m.base / 2 * v.ppi + 5;
    x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(cx - w / 2, cy, w, 4);
    x.fillStyle = fr > 0.5 ? '#46C26B' : fr > 0.25 ? '#E0A82E' : '#E5483B'; x.fillRect(cx - w / 2, cy, w * fr, 4);
    if (u.stun) { x.fillStyle = '#7FD8FF'; x.font = '700 10px Figtree, sans-serif'; x.textAlign = 'left'; x.fillText('ion ' + u.stun, cx + w / 2 + 3, cy + 5); }
    if (u.duel != null) { x.fillStyle = '#FFD84D'; x.font = '700 10px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText('duel', cx, cy - m.base / 2 * v.ppi - (u.held ? 26 : 14)); }
    if (u.held) { x.fillStyle = '#C8A2FF'; x.font = '700 10px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText('held', cx, cy - m.base / 2 * v.ppi - 14); }
    if (u.hid || u.dark) { x.fillStyle = '#B9C3D6'; x.font = '600 10px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText([u.hid ? 'blip' : '', u.dark ? 'dark' : ''].filter(Boolean).join(', '), cx, cy + (u.rout ? 26 : 15)); }
    if (u.rout) { x.fillStyle = '#FFB86B'; x.font = '700 10px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText('withdrawing', cx, cy + 15); }
    if (u.flag) { x.fillStyle = '#FFE08A'; x.font = '700 11px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText('★', cx, sy(v, u.y) - m.base / 2 * v.ppi - 4); }
  }
}

/* ---------- controls ---------- */
function bgo(i, animate) {
  const R = bt.rep; if (!R) return;
  i = Math.max(0, Math.min(btTotal() - 1, i));
  bt.tween = animate && i === bt.i + 1 && btFrame(i).phase === 'move' ? { i, t0: performance.now() } : null;
  bt.i = i; battleUpdate();
}
function stopPlay() { if (bt.playing) clearTimeout(bt.playing); bt.playing = null; const b = $('#bplay'); if (b) b.textContent = 'Play'; }
function playStep() {
  const R = bt.rep; if (!R || bt.i >= btTotal() - 1) { stopPlay(); battleUpdate(); return; }
  bt.playing = 1; bgo(bt.i + 1, true);
  if (bt.i >= btTotal() - 1) { stopPlay(); battleUpdate(); return; }
  const f = btFrame(bt.i);
  bt.playing = setTimeout(playStep, f.phase === 'move' ? 1100 : f.events.length ? 900 : 350);
}
function turnStart(dir) {
  const R = bt.rep, all = Array.from({ length: btTotal() }, (_, k) => btFrame(k)), t = all[bt.i].turn;
  if (dir > 0) { const k = all.findIndex((f, j) => j > bt.i && f.turn > t); return k < 0 ? all.length - 1 : k; }
  const cur = all.findIndex(f => f.turn === t);
  if (cur < bt.i) return cur;
  return Math.max(0, all.findIndex(f => f.turn === t - 1));
}
view.addEventListener('click', e => {
  if (route() !== 'battle') return;
  const t = e.target.closest('[data-b]'); if (!t) return;
  const a = t.dataset.b;
  if (a === 'col') { const s = +t.dataset.side; bt.cfg.col[s] = t.dataset.c; if (bt.cfg.col[1 - s] === t.dataset.c) bt.cfg.col[1 - s] = BCOL.find(([, c]) => c !== t.dataset.c)[1]; renderBattle(); }
  else if (a === 'run') { readBattleCfg(); const m = $('input[name="bmode"]:checked'); if (m) bt.cfg.mode = m.value; if (bt.cfg.mode === 'online') { onlineCreate(); return; } bt.setup = false; runBattle(); }
  else if (a === 'on-copy') { const i = $('#blink'); try { navigator.clipboard.writeText(i.value).then(() => toast('Link copied'), () => { i.select(); toast('Select the link and copy it'); }); } catch (e2) { i.select(); } }
  else if (a === 'on-leave') onlineLeave(t.dataset.id, !!t.dataset.host);
  else if (a === 'on-code') onlineJoinView(($('#bcode') || {}).value);
  else if (a === 'on-open') onlineOpen(t.dataset.id);
  else if (a === 'on-join') { readBattleCfg(); onlineJoin(); }
  else if (a === 'on-cancel') { ON.join = null; renderBattle(); }
  else if (a === 'on-col') { if (ON.join) { ON.join.col = t.dataset.c; renderBattle(); } }
  else if (a === 'again') runBattle();
  else if (a === 'setup') { stopPlay(); if (bt.rep && bt.rep.online) { onlineStopListening(); ON.list = null; } bt.setup = true; renderBattle(); }
  else if (a === 'undo') { if (canUndo()) undoLast(); }
  else if (a === 'measure') { bt.measure = !bt.measure; if (!bt.measure) bt.tape = null; t.classList.toggle('pri', bt.measure); t.setAttribute('aria-pressed', bt.measure); renderTape(); drawBattle(); }
  else if (a === 'savefile') saveFile();
  else if (a === 'cloudsave') cloudSaveNow();
  else if (a === 'bc-open') cloudOpen(t.dataset.id);
  else if (a === 'bc-del') cloudDelete(t.dataset.id);
  else if (a === 'resume') { const sv = loadSave(); if (sv && sv.online) { if (cloudOK()) onlineOpen(sv.online.id); else signInDialog(); return; } if (sv) { bt.setup = false; bt.zoom = 1; bt.panX = bt.panY = 0; bt.sel = null; startLive(sv); renderBattle(); } }
  else if (a === 'discard') confirmBox('Discard the saved game?', 'It cannot be brought back unless you saved it to a file.', 'Discard', () => { localStorage.removeItem(BSAVE); renderBattle(); });
  else if (a === 'first') { stopPlay(); bgo(0); }
  else if (a === 'last') { stopPlay(); bgo(1e9); }
  else if (a === 'prev') { stopPlay(); bgo(bt.i - 1); }
  else if (a === 'next') { stopPlay(); bgo(bt.i + 1, true); }
  else if (a === 'pturn') { stopPlay(); bgo(turnStart(-1)); }
  else if (a === 'nturn') { stopPlay(); bgo(turnStart(1), true); }
  else if (a === 'play') { if (bt.playing) { stopPlay(); battleUpdate(); } else { if (bt.i >= btTotal() - 1) bgo(0); t.textContent = 'Pause'; bt.playing = setTimeout(playStep, 50); } }
  else if (a === 'zin' || a === 'zout') {
    const f = btFrame(bt.i), u = bt.sel != null && f.units.find(q => q.id === bt.sel && !q.wd);
    const p = u ? (arcPose(u.id, f) || u) : null;
    if (u) { const X = FLIP ? BTW - p.x : p.x, Y = FLIP ? BTH - p.y : p.y; bt.panX = X - BTW / 2; bt.panY = BTH / 2 - Y; }
    bt.zoom = Math.max(1, Math.min(6, bt.zoom * (a === 'zin' ? 1.4 : 1 / 1.4))); clampPan(); drawBattle();
  }
  else if (a === 'zfit') { bt.zoom = 1; bt.panX = bt.panY = 0; drawBattle(); }
  else if (a === 'sel') { bt.sel = +t.dataset.id; battleUpdate(); }
  else if (a === 'tray') {
    const id = +t.dataset.id; bt.sel = id;
    if (btLive() && ['move', 'plot', 'entry'].includes(bt.rep.need.need) && bt.plots && bt.plots[id]) bt.psel = id;
    battleUpdate();
  }
  else if (a === 'skip' || a === 'now') { stopPlay(); bgo(btTotal() - 1); }
  else if (a === 'psel') { if (e.target.closest('input')) return; bt.psel = +t.dataset.id; bt.sel = bt.psel; battleUpdate(); }
  else if (a === 'arcall' || a === 'arcnone') { const m = bt.rep.meta[bt.sel]; if (m) for (const g of armOf(m, btFrame(bt.i).units.find(q => q.id === bt.sel))) a === 'arcall' ? bt.arcHide.delete(g.key) : bt.arcHide.add(g.key); bt.arcOn = true; renderUnitPanel(); drawBattle(); }
  else if (a === 'trm') { const pl = bt.plots[bt.psel]; if (pl) { pl.turns.splice(+t.dataset.i, 1); if (pl.at) pl.at.splice(+t.dataset.i, 1); renderDecision(); drawBattle(); } }
  else if (a === 'dv' || a === 'turn' || a === 'untrn' || a === 'clr') {
    const pl = bt.plots[bt.psel]; if (!pl) return;
    if (a === 'dv') pl.dv += +t.dataset.d;
    else if (a === 'turn') { const q = +t.dataset.d * (bt.tdeg || 45) / 45; if (liveUnit(bt.psel).platform) pl.turns = [q]; else pl.turns.push(q); }
    else if (a === 'untrn') { pl.turns.pop(); if (pl.at) pl.at.length = Math.min(pl.at.length, pl.turns.length); }
    else { pl.dv = 0; pl.turns = []; pl.at = []; }
    renderDecision(); drawBattle();
  }
  else if (a === 'go-entry') { const x = {}, v = {}; for (const [id, o] of Object.entries(bt.ent)) { x[id] = o.x; v[id] = o.v; } liveAdvance({ x, v }); }
  else if (a === 'go-plot') {
    const g = bt.rep.game, bad = Object.entries(bt.plots).filter(([id, pl]) => { const u = liveUnit(+id), c = BFCSIM.checkPlot(u, pl); return c.errors.length || (g.turn === 1 && !u.platform && c.v < 1); });
    if (bad.length) { bt.psel = +bad[0][0]; renderDecision(); drawBattle(); toast('Fix the highlighted unit\'s orders first.'); return; }
    liveAdvance({ plots: clone(bt.plots), launch: { ...bt.launch }, strike: bt.strike, ...(bt.prec ? { prec: bt.prec } : {}) });
  }
  else if (a === 'first-me' || a === 'first-them') liveAdvance({ first: a === 'first-me' ? 'me' : 'them' });
  else if (a === 'go-van') liveAdvance({ vanguard: bt.van.slice() });
  else if (a === 'rr') takeReroll(t.dataset.n === 'ram' ? 'ram' : +t.dataset.n);
  else if (a === 'go-anc') liveAdvance({ place: clone(bt.anc.pos) });
  else if (a === 'anc-sel') { bt.anc.sel = +t.dataset.id; bt.anc.bad = false; renderDecision(); drawBattle(); }
  else if (a === 'go-terr') liveAdvance({ type: bt.tplace.type, x: bt.tplace.x, y: bt.tplace.y });
  else if (a === 'go-duel') liveAdvance({ duels: { ...bt.duels } });
  else if (a === 'go-rsv') liveAdvance({ reserve: (bt.rsv || []).slice() });
  else if (a === 'go-scan') liveAdvance({ scans: clone(bt.scans || {}) });
  else if (a === 'seize-yes' || a === 'seize-no') liveAdvance({ seize: a === 'seize-yes' });
  else if (a === 'reroll-yes' || a === 'reroll-no') liveAdvance({ reroll: a === 'reroll-yes' });
  else if (a === 'go-pass') liveAdvance({ pass: true });
  else if (a === 'go-move') {
    const u = liveUnit(bt.psel), c = u && previewMove(u);
    if (!u || c.errors.length) { toast('Fix this unit\'s move first.'); return; }
    const e = bt.ent[u.id];
    liveAdvance({ unit: u.id, plot: clone(bt.plots[u.id]), launch: !!bt.launch[u.id], strike: bt.strike, ...(bt.prec ? { prec: bt.prec } : {}), dark: !!(bt.dark && bt.dark[u.id]), ...(bt.mine[u.id] && bt.mine[u.id] !== 'auto' ? { mine: bt.mine[u.id] } : {}), ...(bt.ram[u.id] != null ? { ram: bt.ram[u.id] } : {}), ...(bt.arr && bt.arr[u.id] ? { ax: bt.arr[u.id].x, ay: bt.arr[u.id].y, ahd: bt.arr[u.id].hd, av: bt.arr[u.id].v } : {}), ...(e ? { eseg: e.seg, et: e.t, v: e.v } : {}) });
  }
  else if (a === 'fsel') { bt.fsel = +t.dataset.id; bt.sel = bt.fsel; autoOrders(); battleUpdate(); }
  else if (a === 'go-fire' || a === 'go-auto') {
    if (a === 'go-auto') { liveAdvance({ unit: bt.fsel, auto: true }); return; }
    const over = bt.fover ? { sec: +bt.fover.split(':')[0], grp: +bt.fover.split(':')[1] } : null;
    if (bt.fjump) { liveAdvance({ unit: bt.fsel, jump: true }); return; }
    const dec = { unit: bt.fsel, orders: ordersOf(bt.forders, bt.fsplit, bt.fgrav), over };
    if (bt.ftractor != null) dec.tractor = bt.ftractor;
    const b = bt.fboard || {}; if (b.marines || b.torp) dec.board = { ...(b.marines ? { marines: b.marines } : {}), ...(b.torp ? { torp: b.torp } : {}) };
    const fg = bt.fdcOn && fdcGroup(liveUnit(bt.fsel));
    if (fg) dec.fdc = fg.members.map(m => ({ unit: m.id, orders: ordersOf(bt.gord[m.id] || {}) }));
    liveAdvance(dec);
  }
  else if (a === 'fsplit') {   // split a group's fire: half its AF at the current target, half at the next in the same arc
    const u = liveUnit(bt.fsel), k = t.dataset.k, [si, gi] = k.split(':').map(Number), g = u.sections[si].groups[gi], af = BFCSIM.curAF(u, u.sections[si], g);
    const opts = enemiesOf(u.side).filter(e => BFCSIM.fireView(u, si, gi, e, bt.rep.game).ok);
    const first = opts.find(e => e.id === bt.forders[k]) || opts[0], same = opts.filter(e => e !== first && BFCSIM.arcKey(u, g, e) === BFCSIM.arcKey(u, g, first));
    bt.fsplit[k] = [{ t: first ? first.id : null, af: Math.ceil(af / 2) }, { t: same[0] ? same[0].id : null, af: Math.floor(af / 2) }];
    renderDecision(); drawBattle();
  }
  else if (a === 'funsplit') { const k = t.dataset.k, l = bt.fsplit[k]; bt.forders[k] = l && l[0] ? l[0].t : null; delete bt.fsplit[k]; renderDecision(); drawBattle(); }
  else if (a === 'fsadd') { bt.fsplit[t.dataset.k].push({ t: null, af: 0 }); renderDecision(); }
  else if (a === 'fsrm') { const l = bt.fsplit[t.dataset.k]; l.splice(+t.dataset.i, 1); if (l.length < 2) { bt.forders[t.dataset.k] = l[0] ? l[0].t : null; delete bt.fsplit[t.dataset.k]; } renderDecision(); drawBattle(); }
  else if (a === 'ssd') { const m = bt.rep.meta[bt.sel]; if (m) showDisplay(m.design, m.escort ? m.n : undefined); }
});
view.addEventListener('change', e => {
  if (route() !== 'battle') return;
  if (e.target.id === 'bopen') { const f = e.target.files && e.target.files[0]; if (f) openSaveFile(f); e.target.value = ''; }
  else if (e.target.id === 'bfull') { bt.full = e.target.checked; renderLog(); }
  else if (e.target.name === 'bmode') { bt.cfg.mode = e.target.value; renderBattle(); }
  else if (e.target.dataset.ent) { const o = bt.ent[e.target.dataset.id], u = liveUnit(+e.target.dataset.id), segs = BFCSIM.entrySegs(bt.rep.game, bt.rep.need.side, u); if (e.target.dataset.ent === 'edge') { o.seg = +e.target.value; o.t = Math.round(Math.hypot(segs[o.seg].bx - segs[o.seg].ax, segs[o.seg].by - segs[o.seg].ay) / 2); } else if (e.target.dataset.ent === 'x') { const sg = segs[o.seg] || segs[0]; o.t = Math.max(0, Math.min(Math.hypot(sg.bx - sg.ax, sg.by - sg.ay), +e.target.value || 0)); } else o.v = Math.max(bt.rep.need.need === 'move' ? 1 : 0, Math.min(4 * u.E, Math.round(+e.target.value || 0))); applyEntry(); }
  else if (e.target.dataset.fo) {
    const v = e.target.value ? +e.target.value : null, k = e.target.dataset.fo;
    if (k.includes('|')) { const [uid, key] = k.split('|'); (bt.gord[uid] = bt.gord[uid] || {})[key] = v; } else bt.forders[k] = v;
    renderDecision(); drawBattle();
  }
  else if (e.target.dataset.fs) { const [k, i] = e.target.dataset.fs.split('|'); bt.fsplit[k][+i].t = e.target.value ? +e.target.value : null; renderDecision(); drawBattle(); }
  else if (e.target.dataset.fsa) {
    const [k, i] = e.target.dataset.fsa.split('|'), u = liveUnit(bt.fsel), [si, gi] = k.split(':').map(Number), af = BFCSIM.curAF(u, u.sections[si], u.sections[si].groups[gi]);
    const l = bt.fsplit[k], others = l.reduce((a, p, j) => a + (j === +i ? 0 : p.af), 0); l[+i].af = Math.max(0, Math.min(af - others, Math.round(+e.target.value || 0)));
    renderDecision(); drawBattle();
  }
  else if (e.target.dataset.fdc) {
    bt.fdcOn = e.target.checked; bt.gord = {};
    if (bt.fdcOn) { const fg = fdcGroup(liveUnit(bt.fsel)); if (fg) for (const m of fg.members) bt.gord[m.id] = autoOrdersFor(m); }
    renderDecision(); drawBattle();
  }
  else if (e.target.dataset.bm) { const v = e.target.value ? +e.target.value : null, b = bt.fboard; if (e.target.dataset.bm === 't') b.marines = v ? { target: v, n: (b.marines && b.marines.n) || BFCSIM.marinesHome(liveUnit(bt.fsel)) } : null; else if (b.marines) b.marines.n = Math.max(1, Math.min(BFCSIM.marinesHome(liveUnit(bt.fsel)), Math.round(+e.target.value || 1))); renderDecision(); drawBattle(); }
  else if (e.target.dataset.btp) { const v = e.target.value ? +e.target.value : null; bt.fboard.torp = v ? { target: v } : null; renderDecision(); drawBattle(); }
  else if (e.target.dataset.fov) { bt.fover = e.target.checked ? e.target.dataset.fov : null; renderDecision(); }
  else if (e.target.id === 'barcon') { bt.arcOn = e.target.checked; drawBattle(); }
  else if (e.target.dataset.arc) { e.target.checked ? bt.arcHide.delete(e.target.dataset.arc) : bt.arcHide.add(e.target.dataset.arc); drawBattle(); }
  else if (e.target.dataset.tdeg) { bt.tdeg = Math.max(1, Math.min(45, Math.round(+e.target.value || 45))); e.target.value = bt.tdeg; }
  else if (e.target.dataset.tat != null) { const pl = bt.plots[bt.psel], i = +e.target.dataset.tat, u = liveUnit(bt.psel); if (pl && u && pl.turns[i] != null) { const c = previewMove(u); pl.at = (c.at || []).slice(); pl.at[i] = Math.max(0, +e.target.value || 0); renderDecision(); drawBattle(); } }
  else if (e.target.dataset.tdi != null) { const pl = bt.plots[bt.psel], i = +e.target.dataset.tdi; if (pl && pl.turns[i] != null) { const d = Math.max(1, Math.min(45, Math.round(+e.target.value || 45))); pl.turns[i] = Math.sign(pl.turns[i]) * d / 45; renderDecision(); drawBattle(); } }
  else if (e.target.id === 'bstk') bt.strike = e.target.value ? +e.target.value : null;
  else if (e.target.id === 'bprc') bt.prec = e.target.value;
  else if (e.target.dataset.b === 'thr') { bt.plots[bt.psel].thr = e.target.checked; renderDecision(); drawBattle(); }
  else if (e.target.dataset.b === 'lnch') bt.launch[bt.psel] = e.target.checked;
  else if (['bfa', 'bfb'].includes(e.target.id)) { readBattleCfg(); bt.cfg.morale = null; renderBattle(); }
  else if (e.target.id === 'bmor') bt.cfg.morale = e.target.checked;
  else if (e.target.id === 'bprec') bt.cfg.precision = e.target.checked;
  else if (e.target.id === 'bew') bt.cfg.ew = e.target.checked;
  else if (e.target.id === 'bram') bt.cfg.ram = e.target.checked;
  else if (e.target.id === 'bftl') bt.cfg.ftl = e.target.checked;
  else if (e.target.id === 'bterr') bt.cfg.terrain = e.target.value;
  else if (e.target.id === 'bsc') { bt.cfg.scen = e.target.value; renderBattle(); }
  else if (e.target.id === 'brole') bt.cfg.role = e.target.value;
  else if (e.target.dataset.van) { const id = +e.target.dataset.van; bt.van = bt.van || []; if (e.target.checked) { if (!bt.van.includes(id)) bt.van.push(id); } else bt.van = bt.van.filter(x => x !== id); renderDecision(); }
  else if (e.target.dataset.ahd) { const u = liveUnit(bt.anc.sel); if (u) { const q = bt.anc.pos[u.id] || (bt.anc.pos[u.id] = { x: u.x, y: u.y }); q.hd = +e.target.value; placeAnchor(u, q); } }
  else if (e.target.dataset.ttype) { bt.tplace.type = e.target.value; renderDecision(); drawBattle(); }
  else if (e.target.dataset.rsv) { const id = +e.target.dataset.rsv; bt.rsv = bt.rsv || []; if (e.target.checked) { if (!bt.rsv.includes(id)) bt.rsv.push(id); } else bt.rsv = bt.rsv.filter(x => x !== id); renderDecision(); }
  else if (e.target.dataset.arr) { const o = bt.arr[bt.psel]; if (o) { const k = e.target.dataset.arr, v = +e.target.value || 0; o[k] = k === 'hd' ? ((v % 360) + 360) % 360 : k === 'v' ? Math.max(0, Math.min(4 * liveUnit(bt.psel).E, Math.round(v))) : Math.max(0, Math.min(k === 'x' ? BTW : BTH, v)); applyArrival(); } }
  else if (e.target.dataset.duel) { bt.duels[e.target.dataset.duel] = e.target.value ? +e.target.value : null; renderDecision(); }
  else if (e.target.dataset.jump) { bt.fjump = e.target.checked; renderDecision(); drawBattle(); }
  else if (e.target.dataset.ram) { bt.ram[e.target.dataset.ram] = e.target.value ? +e.target.value : null; }
  else if (e.target.dataset.tractor) { bt.ftractor = e.target.value ? +e.target.value : null; renderDecision(); drawBattle(); }
  else if (e.target.dataset.mine) { bt.mine[e.target.dataset.mine] = e.target.value; drawBattle(); }
  else if (e.target.dataset.dark) { bt.dark[e.target.dataset.dark] = e.target.checked; renderDecision(); }
  else if (e.target.dataset.scan) { const [uid, k] = e.target.dataset.scan.split('|'); const l = bt.scans[uid] = bt.scans[uid] || []; l[+k] = e.target.value ? +e.target.value : null; bt.scans[uid] = l.filter(x => x != null); renderDecision(); drawBattle(); }
  else if (e.target.dataset.fgrav) { bt.fgrav[e.target.dataset.fgrav] = e.target.value; }
});
view.addEventListener('input', e => { if (route() === 'battle' && e.target.id === 'bscrub') { stopPlay(); bgo(+e.target.value); } });
function applyEntry() {
  const R = bt.rep; if (!R || !R.now || !['entry', 'move'].includes(R.need.need)) return;
  for (const u of R.now.units) { const o = bt.ent[u.id], lu = liveUnit(u.id); if (o && lu) { const p = entPoint(lu, o, R.need.side); u.x = p.x; u.y = p.y; u.hd = p.hd; u.v = o.v; } }
  if (R.need.need === 'move') renderDecision();
  drawBattle(); renderUnitPanel();
}
function readBattleCfg() {
  const a = $('#bfa'), b = $('#bfb');
  if (a) bt.cfg.a = a.value; if (b) bt.cfg.b = b.value;
}
document.addEventListener('keydown', e => {
  if (route() !== 'battle' || !bt.rep || bt.setup || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.id !== 'bscrub') return;
  if (bt.rep.live && btLive() && (e.key === 'ArrowRight' || e.key === ' ')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); stopPlay(); bgo(bt.i + 1, true); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stopPlay(); bgo(bt.i - 1); }
  else if (e.key === ' ' && document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); $('#bplay') && $('#bplay').click(); }
});
function clampPan() { const lim = z => (1 - 1 / z) / 2; bt.panX = Math.max(-BTW * lim(bt.zoom), Math.min(BTW * lim(bt.zoom), bt.panX)); bt.panY = Math.max(-BTH * lim(bt.zoom), Math.min(BTH * lim(bt.zoom), bt.panY)); }
// table: click selects, drag pans, wheel and pinch zoom
(() => {
  let drag = null; const pts = new Map();
  const tableAt = (cv, ev) => { const v = bview(), r = cv.getBoundingClientRect(), X = (ev.clientX - r.left - v.ox) / v.ppi, Y = BTH - (ev.clientY - r.top - v.oy) / v.ppi; return { x: FLIP ? BTW - X : X, y: FLIP ? BTH - Y : Y, v }; };
  // measuring tape: with Measure on, drag from one point to another (ends snap to a unit's centre)
  const snapEnd = p => { const f = btFrame(bt.i); for (const u of f.units) { if (u.wd || u.res || u.dead) continue; if (Math.hypot(u.x - p.x, u.y - p.y) <= Math.max(bt.rep.meta[u.id].base / 2, 0.6)) return { x: u.x, y: u.y, id: u.id }; } return { x: Math.max(0, Math.min(BTW, p.x)), y: Math.max(0, Math.min(BTH, p.y)), id: null }; };
  view.addEventListener('pointerdown', e => {
    if (e.target.id === 'bcv' && bt.measure && bt.rep && !pts.size) { const p = snapEnd(tableAt(e.target, e)); bt.tape = { a: p, b: { ...p }, live: true }; e.target.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); drawBattle(); return; }
  }, true);
  view.addEventListener('pointerdown', e => { if (e.target.id !== 'bcv' || (bt.measure && bt.tape && bt.tape.live)) return; pts.set(e.pointerId, e); drag = { x: e.clientX, y: e.clientY, px: bt.panX, py: bt.panY, moved: false, d0: null, z0: bt.zoom }; e.target.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', e => {
    if (e.target.id === 'bcv' && bt.tape && bt.tape.live) { bt.tape.b = snapEnd(tableAt(e.target, e)); drawBattle(); renderTape(); return; }
    if (!drag || e.target.id !== 'bcv') return; pts.set(e.pointerId, e);
    const v = bview();
    if (pts.size === 2) { const [p, q] = [...pts.values()], d = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); if (!drag.d0) drag.d0 = d; bt.zoom = Math.max(1, Math.min(6, drag.z0 * d / drag.d0)); drag.moved = true; clampPan(); drawBattle(); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved && bt.zoom > 1) { bt.panX = drag.px - dx / v.ppi; bt.panY = drag.py - dy / v.ppi; clampPan(); drawBattle(); }
  });
  view.addEventListener('pointerup', e => {
    if (e.target.id !== 'bcv') return; pts.delete(e.pointerId);
    if (bt.tape && bt.tape.live) { bt.tape.live = false; drawBattle(); renderTape(); return; }
    if (drag && !drag.moved && bt.rep && btLive() && bt.rep.need.need === 'anchor' && bt.anc && bt.anc.sel != null) {
      const p = tableAt(e.target, e), u = liveUnit(bt.anc.sel);
      if (u) { const q = { x: Math.round(p.x), y: Math.round(p.y), hd: bt.anc.pos[u.id] && bt.anc.pos[u.id].hd != null ? bt.anc.pos[u.id].hd : u.hd }; if (BFCSIM.anchorOK(u, q, bt.rep.game)) { bt.anc.pos[u.id] = q; bt.anc.bad = false; placeAnchor(u, q); } else { bt.anc.bad = true; renderDecision(); } }
      if (!pts.size) drag = null; pts.delete(e.pointerId); return;
    }
    if (drag && !drag.moved && bt.rep && btLive() && bt.rep.need.need === 'terrain') {
      const p = tableAt(e.target, e); bt.tplace.x = Math.round(p.x); bt.tplace.y = Math.round(p.y); renderDecision(); drawBattle();
      if (!pts.size) drag = null; pts.delete(e.pointerId); return;
    }
    if (drag && !drag.moved && bt.rep && btLive() && bt.rep.need.need === 'move' && bt.arr && bt.arr[bt.psel] && bt.psel != null) {
      const p = tableAt(e.target, e), o = bt.arr[bt.psel]; o.x = Math.round(Math.max(0, Math.min(BTW, p.x))); o.y = Math.round(Math.max(0, Math.min(BTH, p.y))); applyArrival();
      if (!pts.size) drag = null; pts.delete(e.pointerId); return;
    }
    if (drag && !drag.moved && bt.rep && btLive() && (bt.rep.need.need === 'entry' || (bt.rep.need.need === 'move' && bt.ent[bt.psel])) && bt.psel != null) {
      const p = tableAt(e.target, e), hit = btFrame(bt.i).units.find(u => !u.res && Math.hypot(u.x - p.x, u.y - p.y) < 2 && bt.rep.meta[u.id].side === bt.rep.need.side);
      if (hit && (bt.rep.need.need !== 'move' || bt.plots[hit.id])) { bt.psel = hit.id; bt.sel = hit.id; }
      else if (!hit && bt.ent[bt.psel]) { const o = bt.ent[bt.psel], sn = BFCSIM.snapEntry(bt.rep.game, bt.rep.need.side, liveUnit(bt.psel), p); o.seg = sn.seg; o.t = sn.t; applyEntry(); }
      battleUpdate(); if (!pts.size) drag = null; pts.delete(e.pointerId); return;
    }
    if (drag && !drag.moved && bt.rep) {
      const p = tableAt(e.target, e), f = btFrame(bt.i);
      let best = null, bd = 1e9;
      for (const u of f.units) { if (u.wd || u.res || u.rsv) continue; const d = Math.hypot(u.x - p.x, u.y - p.y), r = Math.max(bt.rep.meta[u.id].base / 2 + 0.3, bt.rep.meta[u.id].escort ? 2.2 : 0); if (d < r && d < bd) { bd = d; best = u; } }
      for (const q of f.decoys || []) { if (q.res) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < 1.05 && d < bd) { bd = d; best = q; } }
      bt.sel = best ? best.id : null;
      if (best && btLive() && (bt.rep.need.need === 'plot' || bt.rep.need.need === 'move') && bt.plots[best.id]) bt.psel = best.id;
      if (best && btLive() && bt.rep.need.need === 'fire' && bt.rep.need.ready.includes(best.id)) { bt.fsel = best.id; autoOrders(); }
      battleUpdate();
    }
    if (!pts.size) drag = null;
  });
  view.addEventListener('wheel', e => {
    if (e.target.id !== 'bcv') return; e.preventDefault();
    const before = tableAt(e.target, e);   // keep the point under the pointer where it is
    bt.zoom = Math.max(1, Math.min(6, bt.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    const after = tableAt(e.target, e); bt.panX += before.x - after.x; bt.panY -= before.y - after.y; clampPan(); drawBattle();
  }, { passive: false });
})();
