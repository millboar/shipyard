/* ================================================================ BATTLE (stage 1: AI against AI, step by step)
   Plays two fleets with the battle simulator (tools/sim/sim.js, inlined as BFCSIM) and shows the game on a table,
   phase by phase. Tokens are top-down renders (tokens/), tinted per side at run time. */
const TOKENS = /*TOKENS*/null;
const BCOL = [['Blue', '#2F6BFF'], ['Red', '#E5483B'], ['Green', '#2FB85A'], ['Gold', '#E0A82E'], ['Purple', '#9B5CE6'], ['Orange', '#F07A2A'], ['Teal', '#22B5B0'], ['Grey', '#9AA3AD']];
const bt = {
  cfg: { a: null, b: null, col: ['#2F6BFF', '#E5483B'], seed: 1 + Math.floor(Math.random() * 99999), scen: 'pitched' },
  rep: null, i: 0, sel: null, zoom: 1, panX: 0, panY: 0, playing: null, tween: null, full: false,
};
const BTW = 72, BTH = 48;
const CRAFT_TOKEN = { fbomber: 'fighter-bomber', repair: 'shuttle', layer: 'minelayer' };
const PHASE_NAME = { deploy: 'Deployment', move: 'Move phase', ordnance: 'Fire phase: small craft and salvos', fire: 'Fire phase: ship fire', end: 'End phase' };
const KIND_NAME = { salvo: 'missile salvo', smart: 'smart missiles', craft: 'small craft strike', bomber: 'bomber strike', pd: 'point defence', massdriver: 'mass driver', ion: 'ion cannon', siege: 'siege cannon', swarm: 'swarm rockets', plasma: 'plasma cannon', kinetic: 'kinetic battery', thermal: 'thermal cannon', scatter: 'scatter cannon', graviton: 'graviton projector' };

/* ---------- fleets that can play ---------- */
function battleFleets() {
  const out = [];
  for (const f of store.fleets) out.push({ key: 'my:' + f.id, name: f.name || 'Untitled fleet', group: 'Your fleets', limit: f.limit || 1500, units: () => f.units.map(u => ({ design: byId(u.design), n: u.n || 1 })).filter(u => u.design) });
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
function runBattle() {
  const A = bfleet(bt.cfg.a), Bf = bfleet(bt.cfg.b);
  if (!A || !Bf) { toast('Choose both fleets first.'); return; }
  const fa = A.units(), fb = Bf.units();
  if (!fa.length || !fb.length) { toast('A fleet has no designs in your library.'); return; }
  BFCSIM.setSeed(bt.cfg.seed);
  const limit = Math.max(A.limit, Bf.limit);
  const gen = BFCSIM.playSteps(fa, fb, { log: true, limit });
  const frames = []; let meta = null, r, li = 0;
  while (!(r = gen.next()).done) {
    const st = r.value, g = st.game;
    if (!meta) meta = battleMeta(g);
    frames.push(battleSnap(st, g, g.log.slice(li))); li = g.log.length;
  }
  bt.rep = { meta, frames, result: r.value, names: [A.name, Bf.name], limit, seed: bt.cfg.seed, col: bt.cfg.col.slice() };
  bt.i = 0; bt.sel = null; bt.zoom = 1; bt.panX = bt.panY = 0; stopPlay();
  renderBattle();
}
function battleMeta(g) {
  const m = {};
  for (const u of g.units) {
    const r = B.analyse(u.design, u.n), tk = designToken(u.design);
    m[u.id] = { id: u.id, side: u.side, name: u.name, design: u.design, n: u.n, escort: u.escort, pts: u.pts, type: u.design.type || (r.cls && r.cls.name) || '',
      base: baseMM(u.design, r) / 25.4, len: ((tk && tk.mm) || lengthMM(u.design.mass)) / 25.4, tok: tk, pack: packOf(u.design), shipS: u.shipS };
  }
  return m;
}
function battleSnap(st, g, events) {
  const units = g.units.map(u => ({ id: u.id, x: u.x, y: u.y, hd: u.hd, v: u.v, dead: u.dead, wd: u.withdrawn, cap: u.captured, stun: u.stun,
    st: u.stat ? 'stationary' : u.slow ? 'slow' : u.fast ? 'very fast' : u.mfast ? 'fast' : 'cruising',
    ships: BFCSIM.shipsLeft(u), crip: !u.dead && BFCSIM.crippled(u),
    sec: u.sections.map(s => ({ arc: s.arc, S: s.S, dmg: s.dmg, wh: s.wh, abl: s.abl, ablMax: s.ablMax, dead: s.dead, crits: Object.keys(s.crits), boarders: s.boarders, bSide: s.bSide })),
    craft: u.hangar.filter(c => c.state === 'aboard').length }));
  const craft = g.craft.filter(c => c.state === 'out').map(c => ({ side: c.side, x: c.x, y: c.y, label: c.label, role: c.kind === 'gunship' ? gunshipKey(c) : c.role, home: c.home ? c.home.id : null }));
  const vp = [0, 0]; for (const u of g.units) vp[1 - u.side] += BFCSIM.vpOf(u);
  return { phase: st.phase, turn: g.turn, unit: st.unit ? st.unit.id : null, group: st.group ? st.group.map(x => x.id) : null, first: g.first, units, craft, vp, events };
}
function gunshipKey(c) {
  const l = (c.label || '').toLowerCase();
  return l.includes('interdictor') ? 'gunship-interdictor' : l.includes('missile') ? 'gunship-missile' : l.includes('point-defence') ? 'gunship-pd' : l.startsWith('light') ? 'gunship-light' : l.startsWith('heavy') ? 'gunship-heavy' : 'gunship';
}

/* ---------- page ---------- */
function renderBattle() {
  const fl = battleFleets();
  if (!bt.cfg.a || !bfleet(bt.cfg.a)) bt.cfg.a = (fl.find(f => f.key.startsWith('my:')) || fl[0] || {}).key || null;
  if (!bt.cfg.b || !bfleet(bt.cfg.b)) bt.cfg.b = (fl.find(f => f.key !== bt.cfg.a && f.key.startsWith('off:')) || fl[1] || {}).key || null;
  const opts = sel => { let o = '', grp = ''; for (const f of fl) { if (f.group !== grp) { o += (grp ? '</optgroup>' : '') + `<optgroup label="${esc(f.group)}">`; grp = f.group; } o += `<option value="${esc(f.key)}"${f.key === sel ? ' selected' : ''}>${esc(f.name)}</option>`; } return o + (grp ? '</optgroup>' : ''); };
  const sw = side => `<div class="bsw" role="radiogroup" aria-label="${side ? 'Opponent' : 'Your'} colour">${BCOL.map(([n, c]) => `<button type="button" class="bswc${bt.cfg.col[side] === c ? ' on' : ''}" style="--c:${c}" data-b="col" data-side="${side}" data-c="${c}" role="radio" aria-checked="${bt.cfg.col[side] === c}" title="${n}" aria-label="${n}"></button>`).join('')}</div>`;
  const R = bt.rep;
  let o = `<div class="row" style="justify-content:space-between"><h1>Battle</h1>${R ? `<div class="row"><button class="btn" data-b="again">Same fleets, new dice</button><button class="btn" data-b="setup">Change fleets</button></div>` : ''}</div>`;
  if (!R || bt.setup) {
    o += `<p class="muted" style="margin:6px 0 12px">Pick two fleets and watch the computer play them against each other, phase by phase. Playing a fleet yourself against the computer comes next.</p>
    <section class="panel bsetup">
      <div class="bside"><h2 style="--c:${bt.cfg.col[0]}">Your fleet</h2><select id="bfa" aria-label="Your fleet">${opts(bt.cfg.a)}</select>${sw(0)}</div>
      <div class="bvs" aria-hidden="true">vs</div>
      <div class="bside"><h2 style="--c:${bt.cfg.col[1]}">Opponent</h2><select id="bfb" aria-label="Opponent fleet">${opts(bt.cfg.b)}</select>${sw(1)}</div>
      <div class="bopts">
        <div><label class="lab" for="bsc">Scenario</label><br><select id="bsc"><option value="pitched" selected>Pitched battle (8 turns)</option>${['Meeting engagement', 'Breakthrough', 'Convoy raid', 'Planetary assault', 'Caught at anchor'].map(n => `<option disabled>${n} (coming)</option>`).join('')}</select></div>
        <div><label class="lab" for="bseed">Dice seed</label><br><input id="bseed" type="number" min="1" max="999999" value="${bt.cfg.seed}" style="width:9em"> <button type="button" class="btn sm" data-b="reseed">New</button></div>
        <div style="align-self:flex-end"><button class="btn pri" data-b="run">Play battle</button></div>
      </div>
      <p class="muted bnote">Not played by the computer yet: scenarios other than Pitched battle, terrain, mines and mine layers, graviton pushes, morale and crew quality, fleet doctrines, admirals and precision strikes. Electronic warfare is off.</p>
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
      <div class="bzoom"><button class="btn sm" data-b="zin" aria-label="Zoom in">+</button><button class="btn sm" data-b="zout" aria-label="Zoom out">&minus;</button><button class="btn sm" data-b="zfit">Fit</button></div>
    </div>
    <div class="bcanvas"><canvas id="bcv" aria-label="Battle table"></canvas></div>
    <input type="range" id="bscrub" min="0" max="${R.frames.length - 1}" value="${bt.i}" aria-label="Step" class="bscrub"></div>
    <div class="broster" id="broster"></div>
    <aside class="bside2"><div id="bvp" class="bvp"></div><div id="bunit" class="bunit"></div><div class="blogh"><h2>What happened</h2><label class="chk sm"><input type="checkbox" id="bfull"${bt.full ? ' checked' : ''}><span>Whole game so far</span></label></div><div id="blog" class="blog" aria-live="polite"></div></aside>
  </div>`;
  view.innerHTML = o;
  battleUpdate();
  const cv = $('#bcv'); new ResizeObserver(() => drawBattle()).observe(cv.parentElement);
}
function battleUpdate() {
  const R = bt.rep; if (!R || !$('#bcv')) return;
  const f = R.frames[bt.i], last = bt.i === R.frames.length - 1;
  const who = f.unit != null ? R.meta[f.unit] : null;
  $('#bstep').innerHTML = `<b>${f.phase === 'deploy' ? 'Deployment' : 'Turn ' + f.turn + '</b> · ' + esc(PHASE_NAME[f.phase]) + '<b>'}</b>${who ? ` · <span style="color:${R.col[who.side]}">${esc(unitLabel(who))}</span>${f.group && f.group.length > 1 ? ` with ${f.group.length - 1} more (fire-direction centre)` : ''}` : ''}${f.phase === 'move' ? ` · initiative: <span style="color:${R.col[f.first]}">${esc(R.names[f.first])}</span>` : ''}`;
  $('#bscrub').value = bt.i;
  const res = R.result, done = last;
  const vp = done ? res.vp : f.vp;
  $('#bvp').innerHTML = `<div class="bvpr"><span style="--c:${R.col[0]}">${esc(R.names[0])}</span><b>${vp[0]}</b></div><div class="bvpr"><span style="--c:${R.col[1]}">${esc(R.names[1])}</span><b>${vp[1]}</b></div>
    <div class="muted" style="font-size:12px">${done ? (res.result === -1 ? 'Draw (within 10% of the game size)' : `${esc(R.names[res.result])} wins`) + ' · includes holding the field' : 'Victory points so far'} · seed ${R.seed}</div>`;
  renderUnitPanel(); renderRoster(); renderLog(); drawBattle();
}
const unitLabel = m => m.escort && m.n > 1 ? `${m.name} x${m.n}` : m.name;
function renderRoster() {
  const R = bt.rep, f = R.frames[bt.i];
  $('#broster').innerHTML = [0, 1].map(side => `<div class="brs"><h3 style="--c:${R.col[side]}">${esc(R.names[side])}</h3>${f.units.filter(u => R.meta[u.id].side === side).map(u => {
    const m = R.meta[u.id], st = u.dead ? (u.cap ? 'captured' : 'destroyed') : u.wd ? 'left the table' : u.crip ? 'crippled' : '';
    const S = u.sec.reduce((a, s) => a + s.S, 0), d = u.sec.reduce((a, s) => a + Math.min(s.S, s.dmg), 0);
    return `<button type="button" class="bru${bt.sel === u.id ? ' on' : ''}${u.dead || u.wd ? ' gone' : ''}" data-b="sel" data-id="${u.id}"><span>${esc(unitLabel(m))}${m.escort && u.ships < m.n && !u.dead ? ` <small>(${u.ships} left)</small>` : ''}</span><span class="bhp"><i style="width:${S ? Math.round(100 * (S - d) / S) : 0}%"></i></span>${st ? `<small class="bst">${st}</small>` : ''}</button>`;
  }).join('')}</div>`).join('');
}
function renderUnitPanel() {
  const R = bt.rep, f = R.frames[bt.i], el = $('#bunit');
  if (bt.sel == null) { el.innerHTML = `<p class="muted" style="margin:0">Tap a ship on the table or in the lists below to see its state.</p>`; return; }
  const u = f.units.find(x => x.id === bt.sel), m = R.meta[bt.sel];
  const boxes = s => { let h = ''; const crossedW = Math.min(s.S, Math.floor(s.wh / 2)); for (let b = 0; b < s.S; b++) h += `<i class="${b < s.dmg ? 'x' : ''}"></i>`; return `<div class="bbox" title="Structure">${h}</div><div class="muted" style="font-size:12px">${s.S - Math.min(s.S, s.dmg)} of ${s.S} structure left${s.ablMax ? ` · ablative ${s.abl}/${s.ablMax}` : ''} · ${crossedW} weapons box${crossedW === 1 ? '' : 'es'} crossed out</div>${s.crits.length ? `<div class="bcrit">Critical hits: ${s.crits.map(esc).join(', ')}</div>` : ''}${s.boarders ? `<div class="bcrit">${s.boarders} enemy team${s.boarders > 1 ? 's' : ''} aboard</div>` : ''}`; };
  const state = u.dead ? (u.cap ? 'Captured' : 'Destroyed') : u.wd ? 'Left the table' : `${u.v}" a turn, ${u.st}${u.crip ? ' · crippled' : ''}${u.stun ? ` · ${u.stun} ion marker${u.stun > 1 ? 's' : ''}` : ''}`;
  el.innerHTML = `<div class="buh"><h2 style="--c:${R.col[m.side]}">${esc(unitLabel(m))}</h2><span class="muted">${esc(m.type)} · ${m.pts} pts</span></div>
    <div class="muted" style="margin:2px 0 8px">${state}${m.escort ? ` · ${u.ships} of ${m.n} ships` : ''}${u.craft ? ` · ${u.craft} flight${u.craft > 1 ? 's' : ''} aboard` : ''}</div>
    ${u.sec.map(s => `${u.sec.length > 1 ? `<div class="lab" style="margin-top:6px">${esc(s.arc)} section${s.dead ? ' (destroyed)' : ''}</div>` : ''}${boxes(s)}`).join('')}
    <button class="btn sm" data-b="ssd" style="margin-top:8px">Show display</button>`;
}
function evText(e, R) {
  const nm = id => { const m = R.meta[id]; return m ? `<span style="color:${R.col[m.side]}">${esc(unitLabel(m))}</span>` : 'a unit'; };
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
  if (e.t === 'offtable') return `${nm(e.u)} leaves the table.`;
  if (e.t === 'board') return `${e.n} boarding team${e.n > 1 ? 's' : ''} go aboard ${nm(e.u)}.`;
  if (e.t === 'capture') return `<b>${nm(e.u)} is captured.</b>`;
  return '';
}
function renderLog() {
  const R = bt.rep; let evs = [];
  if (bt.full) { for (let k = 0; k <= bt.i; k++) evs = evs.concat(R.frames[k].events); } else evs = R.frames[bt.i].events;
  const f = R.frames[bt.i];
  const lines = evs.map(e => evText(e, R)).filter(Boolean);
  if (!lines.length) lines.push(f.phase === 'move' ? 'Every unit has moved. Dashed lines show where each one came from.' : f.phase === 'deploy' ? 'Both fleets enter from opposite long edges.' : f.phase === 'end' ? 'Fires burn, crews repair, craft land and rearm.' : 'Nothing to report.');
  $('#blog').innerHTML = `<ol>${(bt.full ? lines.slice(-200) : lines).map(l => `<li>${l}</li>`).join('')}</ol>`;
  if (bt.full) $('#blog').scrollTop = 1e6;
}

/* ---------- drawing ---------- */
function bview() {
  const cv = $('#bcv'); if (!cv) return null;
  const wrap = cv.parentElement, W = wrap.clientWidth, H = Math.round(W * BTH / BTW);
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px'; }
  const ppi = W / BTW * bt.zoom;
  return { cv, W, H, dpr, ppi, ox: W / 2 - (BTW / 2 + bt.panX) * ppi, oy: H / 2 - (BTH / 2 + bt.panY) * ppi };
}
// table inches to screen: the player's edge (side 0, which deploys at y = 0 in the simulator) is at the bottom
const sx = (v, x) => v.ox + x * v.ppi, sy = (v, y) => v.oy + (BTH - y) * v.ppi;
const STAR = Array.from({ length: 260 }, (_, i) => [((i * 7919) % 7200) / 100, ((i * 104729) % 4800) / 100, (i % 7) / 7]);
function drawBattle() {
  const R = bt.rep, v = bview(); if (!R || !v) return;
  const x = v.cv.getContext('2d'); x.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  x.fillStyle = '#05070C'; x.fillRect(0, 0, v.W, v.H);
  // table
  x.fillStyle = '#0B1220'; x.fillRect(sx(v, 0), sy(v, BTH), BTW * v.ppi, BTH * v.ppi);
  for (const [a, b, k] of STAR) { x.fillStyle = `rgba(255,255,255,${0.15 + k * 0.35})`; x.fillRect(sx(v, a), sy(v, b), 1 + k, 1 + k); }
  x.strokeStyle = 'rgba(140,170,220,0.10)'; x.lineWidth = 1; x.beginPath();
  for (let g = 6; g < BTW; g += 6) { x.moveTo(sx(v, g), sy(v, 0)); x.lineTo(sx(v, g), sy(v, BTH)); }
  for (let g = 6; g < BTH; g += 6) { x.moveTo(sx(v, 0), sy(v, g)); x.lineTo(sx(v, BTW), sy(v, g)); }
  x.stroke();
  x.setLineDash([4, 6]); x.strokeStyle = 'rgba(200,210,230,0.25)'; x.beginPath(); x.arc(sx(v, 36), sy(v, 24), 18 * v.ppi, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
  x.strokeStyle = 'rgba(200,210,230,0.35)'; x.strokeRect(sx(v, 0), sy(v, BTH), BTW * v.ppi, BTH * v.ppi);
  const f = R.frames[bt.i], prev = bt.i > 0 ? R.frames[bt.i - 1] : null;
  const tw = bt.tween && bt.tween.i === bt.i ? Math.min(1, (performance.now() - bt.tween.t0) / 650) : 1;
  const pos = u => {
    if (tw >= 1 || !prev) return u;
    const p = prev.units.find(q => q.id === u.id); if (!p) return u;
    let dh = ((u.hd - p.hd + 540) % 360) - 180, e = tw < 0.5 ? 2 * tw * tw : 1 - Math.pow(-2 * tw + 2, 2) / 2;
    return { ...u, x: p.x + (u.x - p.x) * e, y: p.y + (u.y - p.y) * e, hd: p.hd + dh * e };
  };
  // movement trails this turn
  if (f.phase === 'move' && prev) for (const u of f.units) {
    const p = prev.units.find(q => q.id === u.id); if (!p || u.dead || p.dead) continue;
    x.strokeStyle = R.col[R.meta[u.id].side] + '66'; x.lineWidth = 1.5; x.setLineDash([3, 4]); x.beginPath(); x.moveTo(sx(v, p.x), sy(v, p.y)); x.lineTo(sx(v, u.x), sy(v, u.y)); x.stroke(); x.setLineDash([]);
  }
  // wrecks, then units
  for (const u of f.units) if (u.dead && !u.wd) drawUnit(x, v, R, pos(u), true);
  for (const u of f.units) if (!u.dead && !u.wd) drawUnit(x, v, R, pos(u), false);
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
  if (tw < 1) requestAnimationFrame(drawBattle);
}
function drawUnit(x, v, R, u, wreck) {
  const m = R.meta[u.id], col = wreck ? '#6B7280' : R.col[m.side];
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
    const sa = Math.atan2(-fy, fx);
    x.fillStyle = col; x.beginPath(); x.moveTo(cx + Math.cos(sa) * (br + 4), cy + Math.sin(sa) * (br + 4)); x.lineTo(cx + Math.cos(sa + 0.25) * (br - 1), cy + Math.sin(sa + 0.25) * (br - 1)); x.lineTo(cx + Math.cos(sa - 0.25) * (br - 1), cy + Math.sin(sa - 0.25) * (br - 1)); x.fill();
    x.translate(cx, cy); x.rotate(sa + Math.PI / 2);
    const img = m.tok && tinted(m.tok.file, col), L = m.len * v.ppi;
    if (img) { const w = L * img.width / img.height; x.drawImage(img, -w / 2, -L / 2, w, L); }
    else { x.fillStyle = col; x.beginPath(); x.moveTo(0, -L / 2); x.lineTo(L * 0.18, L * 0.3); x.lineTo(0, L / 2); x.lineTo(-L * 0.18, L * 0.3); x.closePath(); x.fill(); }
    x.restore();
    if (bt.sel === u.id) { x.strokeStyle = '#FFFFFF'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, br + 5, 0, Math.PI * 2); x.stroke(); }
  }
  if (!wreck) {   // structure bar under the lead ship
    const S = u.sec.reduce((a, s) => a + s.S, 0), d = u.sec.reduce((a, s) => a + Math.min(s.S, s.dmg), 0), fr = S ? (S - d) / S : 0;
    const w = Math.max(18, m.base * v.ppi), cx = sx(v, u.x), cy = sy(v, u.y) + m.base / 2 * v.ppi + 5;
    x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(cx - w / 2, cy, w, 4);
    x.fillStyle = fr > 0.5 ? '#46C26B' : fr > 0.25 ? '#E0A82E' : '#E5483B'; x.fillRect(cx - w / 2, cy, w * fr, 4);
    if (u.stun) { x.fillStyle = '#7FD8FF'; x.font = '700 10px Figtree, sans-serif'; x.textAlign = 'left'; x.fillText('ion ' + u.stun, cx + w / 2 + 3, cy + 5); }
  }
}

/* ---------- controls ---------- */
function bgo(i, animate) {
  const R = bt.rep; if (!R) return;
  i = Math.max(0, Math.min(R.frames.length - 1, i));
  bt.tween = animate && i === bt.i + 1 && R.frames[i].phase === 'move' ? { i, t0: performance.now() } : null;
  bt.i = i; battleUpdate();
}
function stopPlay() { if (bt.playing) clearTimeout(bt.playing); bt.playing = null; const b = $('#bplay'); if (b) b.textContent = 'Play'; }
function playStep() {
  const R = bt.rep; if (!R || bt.i >= R.frames.length - 1) { stopPlay(); return; }
  bgo(bt.i + 1, true);
  const f = R.frames[bt.i];
  bt.playing = setTimeout(playStep, f.phase === 'move' ? 1100 : f.events.length ? 900 : 350);
}
function turnStart(dir) {
  const R = bt.rep, t = R.frames[bt.i].turn;
  if (dir > 0) { const k = R.frames.findIndex((f, j) => j > bt.i && f.turn > t); return k < 0 ? R.frames.length - 1 : k; }
  const cur = R.frames.findIndex(f => f.turn === t);
  if (cur < bt.i) return cur;
  return Math.max(0, R.frames.findIndex(f => f.turn === t - 1));
}
view.addEventListener('click', e => {
  if (route() !== 'battle') return;
  const t = e.target.closest('[data-b]'); if (!t) return;
  const a = t.dataset.b;
  if (a === 'col') { const s = +t.dataset.side; bt.cfg.col[s] = t.dataset.c; if (bt.cfg.col[1 - s] === t.dataset.c) bt.cfg.col[1 - s] = BCOL.find(([, c]) => c !== t.dataset.c)[1]; renderBattle(); }
  else if (a === 'reseed') { bt.cfg.seed = 1 + Math.floor(Math.random() * 99999); renderBattle(); }
  else if (a === 'run') { readBattleCfg(); bt.setup = false; runBattle(); }
  else if (a === 'again') { bt.cfg.seed = 1 + Math.floor(Math.random() * 99999); runBattle(); }
  else if (a === 'setup') { stopPlay(); bt.setup = true; renderBattle(); }
  else if (a === 'first') { stopPlay(); bgo(0); }
  else if (a === 'last') { stopPlay(); bgo(1e9); }
  else if (a === 'prev') { stopPlay(); bgo(bt.i - 1); }
  else if (a === 'next') { stopPlay(); bgo(bt.i + 1, true); }
  else if (a === 'pturn') { stopPlay(); bgo(turnStart(-1)); }
  else if (a === 'nturn') { stopPlay(); bgo(turnStart(1), true); }
  else if (a === 'play') { if (bt.playing) stopPlay(); else { if (bt.i >= bt.rep.frames.length - 1) bgo(0); t.textContent = 'Pause'; bt.playing = setTimeout(playStep, 50); } }
  else if (a === 'zin' || a === 'zout') { bt.zoom = Math.max(1, Math.min(6, bt.zoom * (a === 'zin' ? 1.4 : 1 / 1.4))); clampPan(); drawBattle(); }
  else if (a === 'zfit') { bt.zoom = 1; bt.panX = bt.panY = 0; drawBattle(); }
  else if (a === 'sel') { bt.sel = +t.dataset.id; battleUpdate(); }
  else if (a === 'ssd') { const m = bt.rep.meta[bt.sel]; if (m) showDisplay(m.design, m.escort ? m.n : undefined); }
});
view.addEventListener('change', e => {
  if (route() !== 'battle') return;
  if (e.target.id === 'bfull') { bt.full = e.target.checked; renderLog(); }
  else if (['bfa', 'bfb', 'bseed'].includes(e.target.id)) readBattleCfg();
});
view.addEventListener('input', e => { if (route() === 'battle' && e.target.id === 'bscrub') { stopPlay(); bgo(+e.target.value); } });
function readBattleCfg() {
  const a = $('#bfa'), b = $('#bfb'), s = $('#bseed');
  if (a) bt.cfg.a = a.value; if (b) bt.cfg.b = b.value; if (s) bt.cfg.seed = Math.max(1, Math.min(999999, parseInt(s.value, 10) || 1));
}
document.addEventListener('keydown', e => {
  if (route() !== 'battle' || !bt.rep || bt.setup || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.id !== 'bscrub') return;
  if (e.key === 'ArrowRight') { e.preventDefault(); stopPlay(); bgo(bt.i + 1, true); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stopPlay(); bgo(bt.i - 1); }
  else if (e.key === ' ' && document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); $('#bplay') && $('#bplay').click(); }
});
function clampPan() { const lim = z => (1 - 1 / z) / 2; bt.panX = Math.max(-BTW * lim(bt.zoom), Math.min(BTW * lim(bt.zoom), bt.panX)); bt.panY = Math.max(-BTH * lim(bt.zoom), Math.min(BTH * lim(bt.zoom), bt.panY)); }
// table: click selects, drag pans, wheel and pinch zoom
(() => {
  let drag = null; const pts = new Map();
  const tableAt = (cv, ev) => { const v = bview(), r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left - v.ox) / v.ppi, y: BTH - (ev.clientY - r.top - v.oy) / v.ppi, v }; };
  view.addEventListener('pointerdown', e => { if (e.target.id !== 'bcv') return; pts.set(e.pointerId, e); drag = { x: e.clientX, y: e.clientY, px: bt.panX, py: bt.panY, moved: false, d0: null, z0: bt.zoom }; e.target.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', e => {
    if (!drag || e.target.id !== 'bcv') return; pts.set(e.pointerId, e);
    const v = bview();
    if (pts.size === 2) { const [p, q] = [...pts.values()], d = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); if (!drag.d0) drag.d0 = d; bt.zoom = Math.max(1, Math.min(6, drag.z0 * d / drag.d0)); drag.moved = true; clampPan(); drawBattle(); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved && bt.zoom > 1) { bt.panX = drag.px - dx / v.ppi; bt.panY = drag.py - dy / v.ppi; clampPan(); drawBattle(); }
  });
  view.addEventListener('pointerup', e => {
    if (e.target.id !== 'bcv') return; pts.delete(e.pointerId);
    if (drag && !drag.moved && bt.rep) {
      const p = tableAt(e.target, e), f = bt.rep.frames[bt.i];
      let best = null, bd = 1e9;
      for (const u of f.units) { if (u.wd) continue; const d = Math.hypot(u.x - p.x, u.y - p.y), r = Math.max(bt.rep.meta[u.id].base / 2 + 0.3, bt.rep.meta[u.id].escort ? 2.2 : 0); if (d < r && d < bd) { bd = d; best = u; } }
      bt.sel = best ? best.id : null; battleUpdate();
    }
    if (!pts.size) drag = null;
  });
  view.addEventListener('wheel', e => { if (e.target.id !== 'bcv') return; e.preventDefault(); bt.zoom = Math.max(1, Math.min(6, bt.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); clampPan(); drawBattle(); }, { passive: false });
})();
