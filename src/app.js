{
const B = BFC, esc = SSD.esc;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const KEY = 'bfc-shipyard-v1', DRAFT = 'bfc-shipyard-draft-v1';
const view = $('#view');

/* ---------------------------------------------------------------- storage */
let store, work, ui = { sec: 'fore', libQ: '', libFac: '', libGroup: '', fleet: null, print: null, back: 'library',
  popts: { roster: true, ssd: true, tracker: true, vp: true }, pickQ: '' };
/* Which faction packs are open in the Library and in the fleet builder's unit picker. Kept in this browser. */
const UIKEY = 'bfc-shipyard-ui-v1';
const prefs = (() => { try { const p = JSON.parse(localStorage.getItem(UIKEY)); return p && typeof p === 'object' ? p : {}; } catch (e) { return {}; } })();
prefs.libOpen = Array.isArray(prefs.libOpen) ? prefs.libOpen : []; prefs.pickOpen = Array.isArray(prefs.pickOpen) ? prefs.pickOpen : [];
if (!prefs.libSort || typeof prefs.libSort !== 'object') prefs.libSort = { k: 'name', dir: 1 };
const savePrefs = () => { try { localStorage.setItem(UIKEY, JSON.stringify(prefs)); } catch (e) { } };
const togglePref = (list, key) => { const a = prefs[list], i = a.indexOf(key); if (i >= 0) a.splice(i, 1); else a.push(key); savePrefs(); };
const clampI = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
function normCraft(c) {
  if (!c || typeof c !== 'object') return null;
  if (c.kind === 'gunship') return B.GUNSHIPS[c.size] ? { kind: 'gunship', size: c.size, variant: B.VARIANTS[c.variant] ? c.variant : 'standard', marine: !!c.marine } : null;
  return B.ROLES[c.role] && B.WEIGHTS[c.weight] ? { kind: 'flight', role: c.role, weight: c.weight, marine: !!c.marine } : null;
}
function normHull(h) {
  h = h && typeof h === 'object' ? h : {};
  const sys = {}; for (const k of Object.keys(B.SYSTEMS)) if (h.sys && h.sys[k]) sys[k] = true;
  return { S: clampI(h.S ?? 2, 1, 200), A: clampI(h.A ?? 2, 0, 6), prow: !!h.prow, Sh: clampI(h.Sh, 0, 3), E: clampI(h.E, 0, 6), fcx: clampI(h.fcx, 0, 2), agile: !!h.agile, pd: clampI(h.pd, 0, 500), marines: clampI(h.marines, 0, 60), abl: clampI(h.abl, 0, 100), btorp: clampI(h.btorp, 0, 4), sys,
    weapons: (Array.isArray(h.weapons) ? h.weapons : []).slice(0, 12).map(w => { const type = w && w.type in B.WEAPONS ? w.type : 'beam';
      return type === 'mine' ? { type, af: clampI(w && w.af, 0, 999), spinal: 'none', arcs: ['aft'] }
        : { type, af: clampI(w && w.af, 0, 999), spinal: ['spinal', 'charged'].includes(w && w.spinal) ? w.spinal : 'none', arcs: B.ARCS.filter(a => ((w && w.arcs) || []).includes(a)) }; }),
    craft: (Array.isArray(h.craft) ? h.craft : []).slice(0, 60).map(normCraft).filter(Boolean) };
}
function normDesign(d) {
  const o = { id: typeof d.id === 'string' && d.id ? d.id.slice(0, 80) : uid(), name: d.name == null ? 'Unnamed' : String(d.name).slice(0, 80), faction: String(d.faction || '').slice(0, 80), type: String(d.type || '').slice(0, 40), notes: String(d.notes || '').slice(0, 2000), mass: clampI(d.mass || 8, 6, 800), tech: [-1, 0, 1, 2].includes(d.tech | 0) ? d.tech | 0 : 0, squad: clampI(d.squad || 3, 2, 6), sectioned: !!d.sectioned && !d.platform, platform: !!d.platform, sample: !!d.sample, hull: normHull(d.hull) };
  if (d.sections && typeof d.sections === 'object') o.sections = Object.fromEntries(B.ARCS.map(a => [a, normHull(d.sections[a])]));
  if (o.sectioned && !o.sections) o.sections = makeSections(o);
  const L = d.link;
  if (L && typeof L === 'object' && typeof L.key === 'string' && /^(off|pub):/.test(L.key)) {
    o.link = { key: L.key.slice(0, 60), kind: L.kind === 'official' ? 'official' : 'player', pack: String(L.pack || '').slice(0, 60), name: String(L.name || o.faction).slice(0, 80),
      author: String(L.author || '').slice(0, 40), version: clampI(L.version || 1, 1, 1000000), withdrawn: !!L.withdrawn, unpublished: !!L.unpublished };
    o.srcId = String(d.srcId || o.id).slice(0, 40);
  }
  return o;
}
function makeSections(d) {
  // Blank sections: the frame and free armour, carrying over the hull's armour, shields and engine (aft only).
  const sec = a => normHull({ S: 2, A: d.hull.A, Sh: d.hull.Sh, E: a === 'aft' ? (d.hull.E | 0) : 0 });
  return Object.fromEntries(B.ARCS.map(a => [a, sec(a)]));
}
function fresh() { return { v: 1, ps: 10, designs: [], fleets: [] }; }
/* Rules 1.7 put points on a scale ten times the old one. Fleets saved or exported before that (no ps: 10 on the
   library or file) have their game size multiplied by 10; unit costs are worked out afresh from the designs. */
function rescaleFleet(f) { if (f && typeof f.limit === 'number') f.limit = Math.min(20000, Math.round(f.limit * 10)); return f; }
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const s = JSON.parse(raw); if (s && Array.isArray(s.designs)) { store = { v: 1, ps: 10, designs: s.designs.map(normDesign), fleets: s.fleets || [] }; if (s.ps !== 10) { store.fleets.forEach(rescaleFleet); try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { } } } } } catch (e) { }
  if (!store) store = fresh();
  // v1.0.1: the sample Colossus moved from 'Fleet Manual examples' into the Meridian Directorate pack.
  for (const d of store.designs) if (d.id === 'sample-colossus' && d.faction === 'Fleet Manual examples') { d.faction = 'Meridian Directorate'; try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { } }
  try { const raw = localStorage.getItem(DRAFT); if (raw) { const w = JSON.parse(raw); work = { d: normDesign(w.d), src: w.src, dirty: !!w.dirty, n: w.n || 3 }; } } catch (e) { }
  if (!work) openDesign(templ('cruiser'), false);
}
let saveFail = false;
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); saveFail = false; } catch (e) { if (!saveFail) toast('This browser would not save. Export your library to keep it.'); saveFail = true; }
}
function persistDraft() { try { localStorage.setItem(DRAFT, JSON.stringify(work)); } catch (e) { } }
const byId = id => store.designs.find(d => d.id === id);

/* ---------------------------------------------------------------- templates */
function templ(kind) {
  // A new design is a bare hull: the mass for the chosen size, 2 free structure boxes, 2 free armour levels, nothing else.
  const mass = { escort: 8, cruiser: 30, capital: 60, titan: 160, platform: 30 }[kind] || 30;
  const d = normDesign({ id: null, name: '', faction: '', type: '', tech: 0, notes: '', mass, squad: 3, sectioned: kind === 'titan', platform: kind === 'platform', hull: { S: 2, A: 2 } });
  if (d.sectioned) d.sections = makeSections(d);
  return d;
}
function openDesign(d, go = true) {
  work = { d: normDesign(clone(d)), src: d.id && byId(d.id) ? d.id : null, dirty: false, n: d.squad || 3 };
  if (!work.src) work.d.id = null;
  ui.sec = 'fore'; persistDraft();
  if (go) nav('shipyard');
}

/* ---------------------------------------------------------------- helpers */
function toast(t) { for (const old of $$('.toast')) old.remove(); const e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 2600); }
function modal(title, body, buttons, wide) {
  const o = document.createElement('div'); o.className = 'ovl';
  o.innerHTML = `<div class="dlg${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header>${esc(title)}</header><div class="body">${body}</div><footer></footer></div>`;
  const close = () => { o.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  o.addEventListener('mousedown', e => { if (e.target === o) close(); });
  const f = $('footer', o);
  for (const b of buttons) { const el = document.createElement('button'); el.className = 'btn ' + (b.cls || ''); el.textContent = b.label; el.onclick = () => { if (b.fn && b.fn(o) === false) return; close(); }; f.appendChild(el); }
  document.body.appendChild(o);
  const first = $('input,select,textarea', o) || $('footer .btn', o); first && first.focus();
  return o;
}
function confirmBox(title, text, label, fn, danger = true) { modal(title, `<p style="margin:0">${text}</p>`, [{ label: 'Cancel' }, { label, cls: danger ? 'danger' : 'pri', fn }]); }
function askText(title, label, val, fn) {
  modal(title, `<label class="lab" for="askt">${esc(label)}</label><input id="askt" type="text" value="${esc(val)}" style="width:100%">`,
    [{ label: 'Cancel' }, { label: 'Save', cls: 'pri', fn: o => { const v = $('#askt', o).value.trim(); if (!v) return false; fn(v); } }]);
  const i = $('#askt'); i.select(); i.addEventListener('keydown', e => { if (e.key === 'Enter') $('.dlg footer .pri').click(); });
}
const factions = () => [...new Set(store.designs.map(d => d.faction).filter(Boolean))].sort((a, b) => a.localeCompare(b));
const getP = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
function setP(o, p, v) { const ks = p.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => a[k], o); t[last] = v; }
function weaponSummary(d) {
  const hs = d.sectioned && d.sections ? B.ARCS.map(a => d.sections[a]) : [d.hull];
  const parts = [];
  for (const h of hs) { for (const w of h.weapons) parts.push(`${B.WEAPONS[w.type].name} ${w.af} ${B.mountInfo(w).label.toLowerCase()}`); }
  const pd = hs.reduce((s, h) => s + (h.pd | 0), 0), bays = hs.reduce((s, h) => s + B.flightsBays(h.craft), 0);
  if (pd) parts.push(`PD ${pd}`); if (bays) parts.push(`${bays} bays`);
  return parts.join('; ');
}
/* Optional rules: a tag per module a design uses; the tooltip lists what needs it. */
const otag = (rule, label) => `<span class="otag" title="${esc('Optional rule: ' + rule)}">${esc(label || ('Optional: ' + B.OPTIONAL[rule].short))}</span>`;
function optTags(d) {
  const o = B.optionalRules(d); if (!o.length) return '';
  return `<span class="otags" title="${esc('Optional rules: ' + o.map(x => `${x.rule} (${x.items.join(', ')})`).join('; '))}"><span class="olab">Optional:</span>${o.map(x => `<span class="otag">${esc(x.short)}</span>`).join('')}</span>`;
}
/* Points for an escort squadron of 2 to 6 ships. With add, each size is a button that adds that squadron to the fleet. */
function sqGrid(d, opts = {}) {
  const sel = opts.sel || 0;
  const cells = [2, 3, 4, 5, 6].map(n => { const p = B.analyse(d, n).pts;
    return opts.add ? `<button type="button" class="sqc${n === sel ? ' on' : ''}" data-f="addn" data-id="${esc(d.id)}" data-n="${n}" aria-label="Add a squadron of ${n}, ${p} points"><i>${n}</i><b>${p}</b></button>`
      : `<span class="sqc${n === sel ? ' on' : ''}" role="listitem"><i>${n}</i><b>${p}</b></span>`; });
  return `<span class="sqg" role="${opts.add ? 'group' : 'list'}" aria-label="Squadron points for 2 to 6 ships">${cells.join('')}</span>`;
}
/* Designs grouped by faction pack, the way the Library shows them: linked packs by their source, own designs by faction. */
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' });
function packGroups(designs, cmp = byName) {
  const groups = new Map();
  for (const d of designs.slice().sort(cmp)) { const g = d.link ? 'L|' + d.link.key : 'F|' + (d.faction || ''); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(d); }
  const name = (g, ds) => g.startsWith('L|') ? ds[0].link.name : (g.slice(2) || 'No faction');
  return [...groups.entries()].map(([key, ds]) => ({ key, ds, linked: key.startsWith('L|'), name: name(key, ds) }))
    .sort((a, b) => (a.name === 'No faction') - (b.name === 'No faction') || a.name.localeCompare(b.name) || (a.key < b.key ? 1 : -1));
}
/* Optional rules a whole fleet uses: its ships' modules plus morale, doctrine and admiral. */
function fleetOptional(f) {
  const out = new Map(), add = (rule, item) => { if (!out.has(rule)) out.set(rule, new Set()); out.get(rule).add(item); };
  for (const u of f.units) { const d = byId(u.design); if (!d) continue; for (const x of B.optionalRules(d)) add(x.rule, `${d.name} (${x.items.join(', ')})`); }
  if (f.morale) add('Morale and withdrawal', 'Crew quality and nerve tests');
  const D = f.doctrine && B.DOCTRINES[f.doctrine];
  if (D) { add('Fleet doctrines', D.name); if (D.module) add(D.module, D.name); }
  if (f.admiral) add('Admirals', 'Admiral aboard a flagship');
  const order = Object.keys(B.OPTIONAL);
  return [...out.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([rule, items]) => ({ rule, short: B.OPTIONAL[rule].short, items: [...items] }));
}
function unitPts(u) {
  const d = byId(u.design); if (!d) return 0;
  const q = d.platform ? 1 : (B.QUALITY[u.q || 'regular'] || B.QUALITY.regular)[1];
  const r = B.analyse(d, u.n);
  if (r.escort) return Math.round(r.pts * q);
  return Math.round(r.pts * q) * (u.n || 1);
}
/* Fleet-level optional costs: one doctrine (a share of the units it covers) and an admiral (3% of the game size). */
function fleetExtras(f) {
  const us = f.units.map(u => ({ u, d: byId(u.design) })).filter(x => x.d).map(x => ({ ...x, r: B.analyse(x.d, x.u.n), pts: unitPts(x.u) }));
  const doc = f.doctrine && B.DOCTRINES[f.doctrine] ? { key: f.doctrine, D: B.DOCTRINES[f.doctrine], ...B.doctrineCost(f.doctrine, us) } : null;
  const adm = f.admiral ? B.admiralCost(f.limit) : 0;
  const flag = us.find(x => x.u.flag);
  return { doc, adm, flag, units: us, pts: (doc ? doc.pts : 0) + adm };
}
const fleetTotal = f => f.units.reduce((s, u) => s + unitPts(u), 0) + fleetExtras(f).pts;
function download(name, text) {
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); } catch (e) { }
}
function exportBox(title, name, obj) {
  const text = JSON.stringify(obj, null, 1);
  modal(title, `<p style="margin:0">Save this file to keep or share it. Anyone can load it with <b>Import</b> in their own Shipyard. If the download does not start, copy the text below into a file named <b>${esc(name)}</b>.</p><textarea rows="9" readonly id="extext">${esc(text)}</textarea>`,
    [{ label: 'Copy text', fn: o => { const t = $('#extext', o); t.select(); try { navigator.clipboard.writeText(text).then(() => toast('Copied'), () => document.execCommand('copy')); } catch (e) { document.execCommand('copy'); } return false; } },
     { label: 'Download file', cls: 'pri', fn: () => { download(name, text); return false; } }, { label: 'Close' }], true);
}
const slug = s => (s || 'shipyard').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'shipyard';
const packFile = (kind, name, designs, fleets = []) => ({ format: 'battlefleet-commander-shipyard', version: 1, ps: 10, kind, name, exported: new Date().toLocaleDateString('en-GB'),
  designs: designs.map(d => { const o = clone(d); delete o.sample; return o; }), fleets: clone(fleets) });

/* ---------------------------------------------------------------- routing */
function nav(r) { if (location.hash !== '#' + r) location.hash = r; else render(); }
window.addEventListener('hashchange', render);
function route() { const h = location.hash.slice(1); return ['shipyard', 'library', 'fleets', 'browse', 'battle', 'print'].includes(h) ? h : 'shipyard'; }
function render() {
  const r = route();
  for (const a of $$('.tabs a')) a.toggleAttribute('aria-current', false), a.getAttribute('href') === '#' + (r === 'print' ? ui.back : r) && a.setAttribute('aria-current', 'page');
  document.title = { shipyard: 'Shipyard', library: 'Library', fleets: 'Fleets', browse: 'Browse', battle: 'Battle', print: 'Print' }[r] + ' · Battlefleet Commander: The Reclamation Age';
  if (r === 'library' && linkState.checked && Date.now() - linkState.checked > 600000) checkLinkedUpdates();
  if (r === 'shipyard') renderYard(); else if (r === 'library') renderLib(); else if (r === 'fleets') renderFleets(); else if (r === 'browse') { if (cloud.sb) loadBrowse(); else renderBrowse(); } else if (r === 'battle') renderBattle(); else renderPrint();
  renderAcct();
}

/* ================================================================ SHIPYARD */
function stepper(k, val, min, max, label, hint, id) {
  return `<div class="fld"><label for="${id}">${label}${hint ? `<small>${hint}</small>` : ''}</label><div class="step"><button type="button" data-st="${k}" data-d="-1" aria-label="Lower ${esc(label)}">&minus;</button><input id="${id}" type="number" inputmode="numeric" data-k="${k}" value="${val}" min="${min}" max="${max}"><button type="button" data-st="${k}" data-d="1" aria-label="Raise ${esc(label)}">+</button></div></div>`;
}
const chk = (k, on, label, hint, dis) => `<label class="chk${dis ? ' dis' : ''}"><input type="checkbox" data-k="${k}"${on ? ' checked' : ''}${dis ? ' disabled' : ''}><span>${label}${hint ? ` <small>${hint}</small>` : ''}</span></label>`;

function hullEditor(h, p, ctx) {
  const M = ctx.M, sec = ctx.section, big = ctx.group === 'Cruiser' || ctx.group === 'Capital';
  const tm = B.TECH[String(work.d.tech)][1];
  const pct = (x, t) => `${B.fmt(B.up(x * M * (t ? tm : 1)))} mass`;
  let o = `<div class="blk"><h2>Hull<span class="lab">${sec ? `Section mass ${B.fmt(M)}` : ''}</span></h2><div class="in">`;
  o += stepper(p + '.S', h.S, 1, B.maxStructure(M), 'Structure', `2 boxes free, 1.5 mass each after. Limit ${B.maxStructure(M)}. Crew teams ${B.crewTeams(h.S)}`, 'f-s');
  o += stepper(p + '.abl', h.abl | 0, 0, Math.floor(h.S / 2), 'Ablative plating', `1 mass per box, up to ${Math.floor(h.S / 2)}. Taken before structure; no crew, no repair; counts 0.75 (1.5 on escorts) of a box in defence`, 'f-abl');
  o += stepper(p + '.A', h.A, 0, 6, 'Armour', `2 free, then ${pct(0.06, 1)} per level`, 'f-a');
  o += stepper(p + '.Sh', h.Sh, 0, 3, 'Shields', `${pct(0.04, 1)} per level`, 'f-sh');
  if ((!sec || sec === 'aft') && !ctx.platform) o += stepper(p + '.E', h.E, 0, 6, 'Engine rating', `${B.fmt(B.up(0.06 * ctx.engineMass * tm))} mass per point${sec ? ' (6% of the whole titan)' : ''}. Top speed ${4 * (h.E | 0)}"`, 'f-e');
  o += stepper(p + '.pd', h.pd, 0, 99, 'Point defence AF', `0.25 mass per AF, all round`, 'f-pd');
  o += stepper(p + '.fcx', h.fcx, 0, 2, 'Extra fire control', `1 mass and 10 points each. Base ${sec ? 4 : ctx.baseFC}`, 'f-fc');
  if (!ctx.platform) o += chk(p + '.prow', h.prow, 'Armoured prow', `${pct(0.06, 1)}, +2 armour from the fore arc`);
  if (!ctx.platform) o += chk(p + '.agile', h.agile, 'Agile thrusters', `${pct(0.05)}, +1 defence with an engine point unspent`);
  o += '</div></div>';

  // weapons
  const nW = h.weapons.length;
  o += `<div class="blk"><h2>Weapon groups<span class="lab">${nW} of 5${sec ? ` · fire into the ${B.ARC_NAMES[sec]} arc only` : ''}</span></h2><div class="in">`;
  h.weapons.forEach((w, i) => {
    const wp = `${p}.weapons.${i}`, W = B.WEAPONS[w.type], mt = B.mountInfo(w);
    const gm = B.up(w.af * W.mass * (mt.builtIn ? 1 : B.ARC_MASS[mt.key]) * tm), gv = w.af * W.value * (mt.builtIn ? 1 : B.ARC_VALUE[mt.key]);
    const mode = w.type === 'flak' ? 'flak' : w.type === 'mine' ? 'mine' : w.spinal && w.spinal !== 'none' ? w.spinal : 'arcs';
    const canSpinal = !sec || sec === 'fore';
    o += `<div class="wg"><div class="top"><select data-k="${wp}.type" aria-label="Weapon type, group ${i + 1}">${Object.entries(B.WEAPONS).map(([k, x]) => `<option value="${k}"${k === w.type ? ' selected' : ''}>${x.name} · ${x.range}${/\d$/.test(x.range) ? '"' : ''}</option>`).join('')}</select>
      <div class="step"><button type="button" data-st="${wp}.af" data-d="-1" aria-label="Lower AF">&minus;</button><input type="number" data-k="${wp}.af" value="${w.af}" min="0" max="200" aria-label="Attack factor, group ${i + 1}"><button type="button" data-st="${wp}.af" data-d="1" aria-label="Raise AF">+</button></div>
      <button type="button" class="btn ghost sm" data-act="delw" data-i="${i}" aria-label="Remove group ${i + 1}">&times;</button></div>
      <div class="arcs"><span class="glyph">${SSD.glyph(mt.glyph, 26)}</span>`;
    if (mode === 'flak') o += `<span class="wro">Always all round; the mass and value include it</span>`;
    else if (mode === 'mine') o += `<span class="wro">Always aft: drops mines behind the ship</span>`;
    else {
      o += `<select data-k="${wp}.spinal" aria-label="Mount, group ${i + 1}" style="min-height:36px;font-size:14px"><option value="none"${mode === 'arcs' ? ' selected' : ''}>Arcs</option>${canSpinal ? `<option value="spinal"${mode === 'spinal' ? ' selected' : ''}>Spinal</option>${B.NO_CHARGE.includes(w.type) ? '' : `<option value="charged"${mode === 'charged' ? ' selected' : ''}>Charged spinal</option>`}` : ''}</select>`;
      if (mode === 'arcs') o += B.ARCS.map(a => `<button type="button" class="arc" data-arc="${a}" data-i="${i}" aria-pressed="${w.arcs.includes(a)}"${sec ? ' disabled' : ''}>${{ fore: 'Fore', port: 'Port', stbd: 'Stbd', aft: 'Aft' }[a]}</button>`).join('');
    }
    o += `</div><div class="wro">${esc(mt.label)}${mode === 'charged' ? ' (double AF every other turn)' : ''} · ${B.fmt(gm)} mass · offence ${B.fmt(gv)} · ${esc(W.rule || 'No special rule')}</div></div>`;
  });
  o += nW < 5 ? `<button type="button" class="btn sm add" data-act="addw">Add weapon group</button>` : '';
  o += '</div></div>';

  // small craft
  const bays = B.flightsBays(h.craft);
  const bc = h.craft.map(B.bayCost), bm = bc.reduce((s, x) => s + x.mass, 0), bo = bc.reduce((s, x) => s + x.O, 0);
  o += `<div class="blk"><h2>Fighter bays<span class="lab">${bays} bay${bays === 1 ? '' : 's'} · ${bm} mass · offence ${bo}</span></h2><div class="in">`;
  h.craft.forEach((c, i) => {
    const cp = `${p}.craft.${i}`;
    o += `<div class="wg"><div class="top" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto"><select data-k="${cp}.kind" aria-label="Craft kind ${i + 1}"><option value="flight"${c.kind !== 'gunship' ? ' selected' : ''}>Flight (1 bay)</option><option value="gunship"${c.kind === 'gunship' ? ' selected' : ''}>Gunship (2 bays)</option></select>`;
    if (c.kind === 'gunship') o += `<select data-k="${cp}.size" aria-label="Gunship size">${Object.entries(B.GUNSHIPS).map(([k, g]) => `<option value="${k}"${c.size === k ? ' selected' : ''}>${g.name}</option>`).join('')}</select>`;
    else if (B.ROLES[c.role] && B.ROLES[c.role].fixed) o += `<span class="wro" style="align-self:center">No weight</span>`;
    else o += `<select data-k="${cp}.weight" aria-label="Weight">${Object.entries(B.WEIGHTS).filter(([k]) => !(k === 'heavy' && B.ROLES[c.role] && B.ROLES[c.role].noHeavy && c.weight !== 'heavy')).map(([k, g]) => `<option value="${k}"${c.weight === k ? ' selected' : ''}>${g.name}</option>`).join('')}</select>`;
    o += `<button type="button" class="btn ghost sm" data-act="delc" data-i="${i}" aria-label="Remove flight ${i + 1}">&times;</button></div>`;
    if (c.kind === 'gunship') o += `<select data-k="${cp}.variant" aria-label="Gunship variant">${Object.entries(B.VARIANTS).map(([k, v]) => `<option value="${k}"${(c.variant || 'standard') === k ? ' selected' : ''}>${v.name}</option>`).join('')}</select>`;
    if (c.kind !== 'gunship') o += `<select data-k="${cp}.role" aria-label="Role">${Object.entries(B.ROLES).map(([k, r]) => `<option value="${k}"${c.role === k ? ' selected' : ''}>${r.name}${k === 'assault' ? ' (optional: Boarding)' : ''}</option>`).join('')}</select>`;
    if (c.kind === 'gunship' || c.role === 'assault') o += chk(`${cp}.marine`, c.marine, 'Marine team aboard ' + otag('Boarding'), '5 points');
    const st = B.craftStats(c);
    const cost = B.bayCost(c);
    o += `<div class="wro">${cost.mass} mass, offence ${cost.O} · Move ${st.move}", defence ${st.def}, hits ${st.hits}, strike ${st.strike ?? '-'}, dogfight ${st.dog}, intercept ${st.icpt}${st.note ? ' · ' + esc(st.note) : ''}</div></div>`;
  });
  o += `<div class="row"><button type="button" class="btn sm" data-act="addc">Add flight</button><button type="button" class="btn sm" data-act="addg">Add gunship</button></div></div></div>`;

  // systems
  o += `<div class="blk"><h2>Systems<span class="lab">Optional-rule systems need agreement before the game</span></h2><div class="in">`;
  for (const [k, s] of Object.entries(B.SYSTEMS)) {
    const capOk = ctx.group === 'Capital' || ctx.group === 'Titan';
    const dis = (s.big && !big) || (s.cap && !capOk) || (ctx.platform && k === 'thrusters');
    const cost = s.hint || `${Math.round(s.pct * 100)}% mass (${B.fmt(B.up(s.pct * M))}), ${s.ppm ? '+' + B.fmt(Math.round(s.ppm * M * 10) / 10) + ' pts (' + B.fmt(s.ppm) + ' per mass)' : s.pts ? '+' + s.pts + ' pts' : 'points x' + s.mult}`;
    o += chk(`${p}.sys.${k}`, h.sys[k], s.name + (s.module && s.module !== 'Core' ? ' ' + otag(s.module) : ''), `${cost}${s.big ? ', cruisers and capitals only' : ''}${s.cap ? ', capitals and titans only' : ''}. ${s.note}`, dis && !h.sys[k]);
  }
  o += stepper(p + '.marines', h.marines, 0, B.marineBoxes(h.S), 'Marine teams', `${otag('Boarding')} 0.5 mass and 5 points each, up to ${B.marineBoxes(h.S)} on this track`, 'f-mar');
  o += stepper(p + '.btorp', h.btorp | 0, 0, 4, 'Boarding torpedoes', `${otag('Boarding')} 1 mass and 10 points each, marine team included; one shot, 12"`, 'f-bt');
  o += '</div></div>';
  return o;
}

function renderYard() {
  const d = work.d, c = d.platform ? B.platformClass(d.mass) : B.classOf(d.mass), titan = c.group === 'Titan';
  const facs = factions();
  let o = `<div class="ybar">
    <div class="f"><label class="lab" for="y-name">Design name</label><input id="y-name" type="text" data-k="name" value="${esc(d.name)}" placeholder="Name this design"></div>
    <div class="f"><label class="lab" for="y-fac">Faction pack</label><input id="y-fac" type="text" data-k="faction" list="facl" value="${esc(d.faction)}" placeholder="e.g. Meridian Directorate"><datalist id="facl">${facs.map(f => `<option value="${esc(f)}">`).join('')}</datalist></div>
    <div class="f"><label class="lab" for="y-type">Type shown on the display</label><input id="y-type" type="text" data-k="type" value="${esc(d.type)}" placeholder="${esc(c.name)}"></div>
    <span class="state${work.dirty ? ' dirty' : ''}">${work.src ? (work.dirty ? 'Unsaved changes' : 'Saved in library') : 'Not in library yet'}</span>
    <div class="acts"><button class="btn" data-act="new">New</button><button class="btn" data-act="print1">Print display</button>${work.src ? '<button class="btn" data-act="saveas">Save as copy</button>' : ''}<button class="btn pri" data-act="save">Save to library</button></div></div>
  <div class="ygrid"><form class="ed" onsubmit="return false" autocomplete="off">
    <div class="blk"><h2>Hull mass<span class="lab" id="clsinfo">${esc(c.name)} · ${c.group} · base fire control ${c.fc}</span></h2><div class="in">
      ${stepper('mass', d.mass, 6, d.platform ? B.PLATFORM_MAX : 400, 'Mass', d.platform ? 'Small platform 6 to 16, medium to 38, large to 120. Fire control and systems follow the size' : 'Frigate 6 to 10, destroyer to 16, light cruiser to 26, heavy cruiser to 38, battlecruiser to 52, battleship to 70, dreadnought to 92, superdreadnought to 120, titan 121 and up', 'f-m')}
      ${titan ? '' : chk('platform', d.platform, 'Defence platform', 'Fixed in place: no engines, agile thrusters, prow or combat thrusters; turns 45 degrees a turn; defence -1; never tests morale')}
      <div class="fld"><label for="f-tech">Tech level <span class="otag-wrap">${otag('Tech levels', 'Optional unless Standard')}</span><small>Changes the mass of weapons, armour, shields, engines and point defence, then multiplies the finished points</small></label><select id="f-tech" data-k="tech">${Object.entries(B.TECH).map(([k, t]) => `<option value="${k}"${String(d.tech) === k ? ' selected' : ''}>${t[0]}: mass x${t[1]}, points x${t[2]}</option>`).join('')}</select></div>
      ${c.group === 'Escort' && !d.platform ? stepper('wn', work.n, 2, 6, 'Squadron size for pricing and the display', 'Escorts serve in squadrons of 2 to 6', 'f-n') : ''}
      ${titan && !d.platform ? `<p class="msg warn" style="margin:0">Titans use the <b>Titans and sections</b> optional rules, so both players must agree to them.</p>` : ''}
      ${titan ? chk('sectioned', d.sectioned, 'Build in four sections', 'Fore, port, starboard and aft, each a quarter of the mass with its own display block') : ''}
      <div class="fld" style="grid-template-columns:1fr"><label for="f-notes">Notes<small>For your own reference; not printed</small></label><textarea id="f-notes" data-k="notes" rows="2" style="font-family:inherit;font-size:15px">${esc(d.notes)}</textarea></div>
    </div></div>`;
  if (titan && d.sectioned) {
    if (!d.sections) d.sections = makeSections(d);
    o += `<div class="blk" style="border-bottom:none"><div class="secs" role="group" aria-label="Section">${B.ARCS.map(a => `<button type="button" data-sec="${a}" aria-pressed="${ui.sec === a}">${B.ARC_NAMES[a]}</button>`).join('')}</div></div>`;
    o += hullEditor(d.sections[ui.sec], 'sections.' + ui.sec, { M: d.mass / 4, engineMass: d.mass, group: 'Titan', baseFC: 4, section: ui.sec });
  } else o += hullEditor(d.hull, 'hull', { M: d.mass, engineMass: d.mass, group: c.group, baseFC: c.fc, section: null, platform: d.platform });
  o += `</form><div class="out" id="out"></div></div>`;
  view.innerHTML = o;
  renderOut();
}

const CATS = [['Structure', ['structure', 'abl'], '#8C8C8C'], ['Protection', ['armour', 'prow', 'shields'], '#BDBDBD'], ['Engines', ['engines', 'agile'], '#6E8BD8'], ['Weapons', ['weapon', 'pd'], '#FFFFFF'], ['Bays and systems', ['bays', 'fc', 'sys', 'marines', 'btorp'], '#E0B24A']];
function renderOut() {
  const d = work.d, r = B.analyse(d, work.n), out = $('#out'); if (!out) return;
  const items = r.hulls.flatMap(h => h.items);
  const tot = Math.max(r.capacity, r.used);
  const seg = CATS.map(([name, keys, col]) => { const m = items.filter(x => keys.includes(x.key)).reduce((s, x) => s + x.mass, 0); return { name, m, col }; });
  const free = r.capacity - r.used;
  let o = `<div class="big"><div><div class="lab">Mass used</div><div class="n">${B.fmt(r.used)} <small>of ${r.capacity}${free > 0 ? ` · ${B.fmt(free)} spare` : ''}</small></div>
    <div class="mbar" role="img" aria-label="Mass by category">${seg.map(s => s.m ? `<span style="width:${s.m / tot * 100}%;background:${s.col}"></span>` : '').join('')}${r.used > r.capacity ? '' : ''}</div>
    <div class="key">${seg.filter(s => s.m).map(s => `<span><i style="background:${s.col}"></i>${s.name} ${B.fmt(s.m)}</span>`).join('')}</div></div>
    <div><div class="lab">Points${r.escort ? ` · squadron of ${r.n}` : ''}</div><div class="n">${r.pts} <small>pts</small></div>
    <div class="key" style="margin-top:10px">${r.cls.name} · DF ${r.sectioned ? 'by section' : (r.hulls[0].A + r.hulls[0].Sh)} · ${r.platform ? 'fixed, turns 45 degrees, defence -1' : `${r.maxSpeed}" · handling ${r.handling[0]}`} · FC ${r.escort ? r.n + ' (1 per ship)' : r.FC}</div></div></div>`;
  const msgs = [...r.errors.map(e => `<div class="msg bad">${esc(e)}</div>`), ...r.warnings.map(e => `<div class="msg warn">${esc(e)}</div>`)];
  if (!msgs.length) msgs.push(`<div class="msg ok">Legal design: within mass and every construction limit.</div>`);
  o += msgs.join('');
  const opt = B.optionalRules(d);
  o += opt.length ? `<div class="optbox"><div class="lab">Uses optional rules</div><ul>${opt.map(x => `<li><b>${esc(x.rule)}:</b> ${esc(x.items.join(', '))}</li>`).join('')}</ul><p>Agree these modules with your opponent before the game.</p></div>`
    : `<div class="optbox core"><div class="lab">Core rules only</div><p>Nothing in this design needs an optional rule, so it is legal in any game.</p></div>`;
  if (r.escort) {
    const pr = [2, 3, 4, 5, 6].map(n => [n, B.analyse(d, n).pts]);
    o += `<div><div class="lab" style="margin-bottom:4px">Squadron prices</div><div class="sqp">${pr.map(([n, p]) => `<div class="${n === r.n ? 'on' : ''}"><span class="lab">${n} ships</span><b>${p}</b></div>`).join('')}</div></div>`;
  }
  // mass and points tables
  let mt = `<table class="t"><thead><tr><th>Item</th><th class="r">Mass</th></tr></thead><tbody>`;
  if (r.sectioned) for (const h of r.hulls) mt += `<tr><td>${B.cap(B.ARC_NAMES[h.arc])} section</td><td class="r">${B.fmt(h.used)} / ${B.fmt(r.sectionMass)}</td></tr>`;
  else for (const x of items) mt += `<tr><td>${esc(x.label)}${x.note ? ` <span class="muted">(${esc(x.note)})</span>` : ''}</td><td class="r">${B.fmt(x.mass)}</td></tr>`;
  mt += `<tr class="tot"><td>Total</td><td class="r">${B.fmt(r.used)} of ${r.capacity}</td></tr></tbody></table>`;
  let pt = `<table class="t"><thead><tr><th>Points</th><th class="r">Value</th></tr></thead><tbody>`;
  if (r.sectioned) {
    for (const h of r.hulls) pt += `<tr><td>${B.cap(B.ARC_NAMES[h.arc])}: offence ${B.fmt(h.O)}, defence ${B.fmt(h.D)}${h.extras ? `, +${h.extras}` : ''}</td><td class="r">${h.pts}</td></tr>`;
    pt += `<tr><td>Speed factor (engine ${r.E})</td><td class="r">x${r.speedF.toFixed(2)}</td></tr>`;
  } else {
    pt += `<tr><td>Offence${r.escort ? ` (${r.n} ships)` : ''}</td><td class="r">${B.fmt(r.O)}</td></tr><tr><td>Defence: ${r.hulls[0].abl ? `(${r.S} structure + ${r.escort ? '1.5' : '0.75'} x ${r.hulls[0].abl * r.n} ablative)` : `${r.S} structure`} x ${B.fmt(r.hulls[0].dPer)}</td><td class="r">${B.fmt(r.D)}</td></tr>
      <tr><td>Half the square root of offence x defence</td><td class="r">${(0.5 * Math.sqrt(r.O * r.D)).toFixed(2)}</td></tr><tr><td>Speed factor (${r.platform ? 'platform, engine 0' : 'engine ' + r.E})</td><td class="r">x${r.speedF.toFixed(2)}</td></tr>
      <tr><td>Hull factor (${esc(r.cls.name)}${r.hulls[0].gunShare < 0.9995 && B.classFactor(r.cls, r.platform) !== 1 ? `, x${B.classFactor(r.cls, r.platform).toFixed(2)} on the ${Math.round(100 * r.hulls[0].gunShare)}% of offence from guns` : ''})</td><td class="r">x${r.hullF.toFixed(r.hullF.toFixed(2) == r.hullF.toFixed(3) ? 2 : 3)}</td></tr>${r.hulls[0].mult !== 1 ? `<tr><td>Multiplier (stealth, escape pods)</td><td class="r">x${B.fmt(r.hulls[0].mult)}</td></tr>` : ''}${r.extras ? `<tr><td>Extras (fire control, systems, marines, torpedoes)</td><td class="r">+${r.extras}</td></tr>` : ''}`;
  }
  if (r.techF && r.techF !== 1) pt += `<tr><td>Tech level x${r.techF} on ${r.basePts}, rounded up</td><td class="r">x${r.techF}</td></tr>`;
  pt += `<tr class="tot"><td>Points${r.sectioned ? ' (sum of sections' + (r.techF !== 1 ? ', then tech level' : '') + ')' : r.techF !== 1 ? '' : ` (${r.raw.toFixed(2)} rounded)`}</td><td class="r">${r.pts}</td></tr></tbody></table>`;
  o += `<div class="brk"><div class="panel">${mt}</div><div class="panel">${pt}</div></div>`;
  o += `<div><div class="lab" style="margin-bottom:4px">Ship display preview</div><div class="paper" id="prev"><div class="paperfit">${SSD.card(d, { n: work.n })}</div></div></div>`;
  out.innerHTML = o;
  fitPaper();
}
function fitPaper() {
  for (const p of $$('.paper')) { const f = $('.paperfit', p); if (!f) continue; const w = p.clientWidth - 28; const s = Math.min(1, w / 672); f.style.transform = `scale(${s})`; f.style.height = (f.scrollHeight * s) + 'px'; f.style.width = '672px'; p.style.height = (f.firstElementChild.offsetHeight * s + 28) + 'px'; }
  for (const w of $$('.pgwrap')) { const pg = $('.pg', w); const s = Math.min(1, w.clientWidth / 816); pg.style.transform = `scale(${s})`; w.style.height = 1056 * s + 'px'; }
}
const ro = new ResizeObserver(() => fitPaper()); ro.observe(document.body);

function markDirty(full) { work.dirty = true; persistDraft(); if (full) renderYard(); else { renderOut(); const st = $('.state'); if (st) { st.className = 'state dirty'; st.textContent = work.src ? 'Unsaved changes' : 'Not in library yet'; } } }
function hullPath() { const d = work.d; return d.sectioned && !d.platform && B.classOf(d.mass).group === 'Titan' ? 'sections.' + ui.sec : 'hull'; }
function applyValue(k, el) {
  const d = work.d;
  if (k === 'wn') { work.n = Math.min(6, Math.max(2, +el.value || 2)); d.squad = work.n; return; }
  let v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.max(+el.min || 0, Math.min(+el.max || 9999, Math.round(+el.value || 0))) : el.value;
  if (k === 'tech') v = +v;
  setP(d, k, v);
  if (/\.type$/.test(k) && v === 'flak') { const w = getP(d, k.replace(/\.type$/, '')); w.spinal = 'none'; w.arcs = B.ARCS.slice(); }
  if (/\.type$/.test(k) && v === 'mine') { const w = getP(d, k.replace(/\.type$/, '')); w.spinal = 'none'; w.arcs = ['aft']; }
  if (/\.S$/.test(k)) { const h = getP(d, k.replace(/\.S$/, '')); if ((h.abl | 0) > Math.floor(v / 2)) h.abl = Math.floor(v / 2); }
  if (/\.type$/.test(k) && B.NO_CHARGE.includes(v)) { const w = getP(d, k.replace(/\.type$/, '')); if (w.spinal === 'charged') w.spinal = 'spinal'; }
  if (/\.spinal$/.test(k) && v === 'none') { const w = getP(d, k.replace(/\.spinal$/, '')); if (!w.arcs.length) w.arcs = [ui.sec && hullPath() !== 'hull' ? ui.sec : 'fore']; }
  if (/\.kind$/.test(k)) { const c = getP(d, k.replace(/\.kind$/, '')); if (v === 'gunship') { c.size = c.size || 'medium'; c.variant = c.variant || 'standard'; } else { c.role = c.role || 'fighter'; c.weight = c.weight || 'medium'; } }
  if (k === 'sectioned' && v && !d.sections) d.sections = makeSections(d);
  if (k === 'platform' && v) { d.sectioned = false; d.hull.E = 0; d.hull.agile = false; d.hull.prow = false; delete d.hull.sys.thrusters; if (d.mass > B.PLATFORM_MAX) d.mass = B.PLATFORM_MAX; }
  if (k === 'mass' && B.classOf(v).group === 'Titan' && d.sectioned && !d.sections) d.sections = makeSections(d);
}
function yardInput(e) {
  const el = e.target, k = el.dataset.k; if (!k || route() !== 'shipyard') return;
  const typed = el.type === 'number' || el.type === 'text' || el.tagName === 'TEXTAREA';
  if (e.type === 'input' && typed) {
    if (el.type === 'number' && el.value === '') return;
    applyValue(k, el); markDirty(false);
  } else if (e.type === 'change') {
    if (el.type === 'text' || el.tagName === 'TEXTAREA') return;
    applyValue(k, el); work.dirty = true; persistDraft();
    setTimeout(() => {
      const ae = document.activeElement, key = ae && ae !== document.body ? (ae.dataset.k || ae.id) : (el.type === 'number' ? null : k);
      const sel = ae && ae.selectionStart != null && ae.type === 'text' ? ae.selectionStart : null;
      renderYard();
      if (key) { const f = $(`[data-k="${CSS.escape(key)}"]`) || document.getElementById(key); if (f) { f.focus(); if (sel != null) try { f.setSelectionRange(sel, sel); } catch (x) { } } }
    }, 0);
  }
}
view.addEventListener('input', yardInput);
view.addEventListener('change', yardInput);
view.addEventListener('click', e => {
  if (route() !== 'shipyard') return;
  const t = e.target.closest('button'); if (!t) return;
  const d = work.d, hp = hullPath(), h = getP(d, hp);
  if (t.dataset.st) {
    const k = t.dataset.st, inp = $(`input[data-k="${CSS.escape(k)}"]`);
    inp.value = Math.max(+inp.min || 0, Math.min(+inp.max || 9999, (+inp.value || 0) + +t.dataset.d));
    applyValue(k, inp); markDirty(true); const again = $(`button[data-st="${CSS.escape(k)}"][data-d="${t.dataset.d}"]`); again && again.focus(); return;
  }
  if (t.dataset.sec) { ui.sec = t.dataset.sec; renderYard(); $(`[data-sec="${ui.sec}"]`).focus(); return; }
  if (t.dataset.arc) { const w = h.weapons[+t.dataset.i], a = t.dataset.arc; w.arcs = w.arcs.includes(a) ? w.arcs.filter(x => x !== a) : [...w.arcs, a]; markDirty(true); $(`[data-arc="${a}"][data-i="${t.dataset.i}"]`).focus(); return; }
  const act = t.dataset.act;
  if (act === 'addw') { const sec = hp !== 'hull' ? ui.sec : null; h.weapons.push({ type: 'beam', af: 6, spinal: 'none', arcs: [sec || 'fore'] }); markDirty(true); }
  else if (act === 'delw') { h.weapons.splice(+t.dataset.i, 1); markDirty(true); }
  else if (act === 'addc') { h.craft.push({ kind: 'flight', role: 'fighter', weight: 'medium' }); markDirty(true); }
  else if (act === 'addg') { h.craft.push({ kind: 'gunship', size: 'medium', variant: 'standard' }); markDirty(true); }
  else if (act === 'delc') { h.craft.splice(+t.dataset.i, 1); markDirty(true); }
  else if (act === 'save') saveWork(false);
  else if (act === 'saveas') saveWork(true);
  else if (act === 'new') newDesignDialog();
  else if (act === 'print1') printDesigns([{ d: work.d, n: work.n }], work.d.name || 'Ship display');
});
function saveWork(asCopy) {
  const d = clone(work.d);
  if (!d.name.trim()) { toast('Give the design a name first'); const n = $('#y-name'); if (n) n.focus(); return; }
  if (asCopy || !work.src) {
    d.id = uid(); d.sample = false;
    if (asCopy && store.designs.some(x => x.name === d.name && x.faction === d.faction)) d.name += ' (copy)';
    store.designs.push(d); work.src = d.id; work.d.id = d.id; work.d.name = d.name;
  } else { d.id = work.src; const i = store.designs.findIndex(x => x.id === work.src); if (i >= 0) store.designs[i] = d; else store.designs.push(d); }
  work.dirty = false; persist(); persistDraft(); renderYard(); toast(`${d.name} saved to the library`);
}
function newDesignDialog() {
  const go = k => { const fn = () => { openDesign(templ(k)); }; if (work.dirty) confirmBox('Discard changes?', `${esc(work.d.name)} has unsaved changes.`, 'Discard and start new', fn); else fn(); };
  const o = modal('New design', `<p style="margin:0">Pick a hull size. The design starts empty: just the mass, the 2 free structure boxes and the 2 free armour levels. To start from an existing ship instead, use <b>Clone</b> in the Library.</p><div class="row">${[['escort', 'Escort squadron'], ['cruiser', 'Cruiser'], ['capital', 'Capital ship'], ['titan', 'Titan in sections'], ['platform', 'Defence platform']].map(([k, l]) => `<button class="btn" data-nk="${k}">${l}</button>`).join('')}</div>`, [{ label: 'Cancel' }]);
  o.addEventListener('click', e => { const b = e.target.closest('[data-nk]'); if (b) { o.remove(); go(b.dataset.nk); } });
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's' && route() === 'shipyard') { e.preventDefault(); saveWork(false); } });

/* ================================================================ LIBRARY */
/* Library column sorting. Ties fall back to the design name. Class sorts by hull size bracket, then name. */
let _rank = null;
const classRank = () => { if (!_rank) { _rank = new Map(); for (let m = 1; m <= 1000; m++) { const c = B.classOf(m); if (c && !_rank.has(c.name)) _rank.set(c.name, _rank.size); } } return _rank; };
const LIBSORT = {
  name: { label: 'Design', v: () => 0 },
  cls: { label: 'Class', v: d => { const r = B.analyse(d, d.squad); return (r.platform ? 1000 : 0) + (classRank().get(r.cls.name) ?? 500); } },
  mass: { label: 'Mass', v: d => d.mass },
  pts: { label: 'Points', v: d => B.analyse(d, d.squad).pts },
  str: { label: 'Str', v: d => { const r = B.analyse(d, d.squad); return r.sectioned ? r.S : r.hulls[0].S; } },
  df: { label: 'DF', v: d => { const r = B.analyse(d, d.squad); return r.sectioned ? -1 : r.hulls[0].A + r.hulls[0].Sh; } },
  eng: { label: 'Eng', v: d => B.analyse(d, d.squad).E },
};
function libCmp() {
  const { k, dir } = prefs.libSort, S = LIBSORT[k] || LIBSORT.name, cache = new Map(), v = d => { if (!cache.has(d)) cache.set(d, S.v(d)); return cache.get(d); };
  return (a, b) => k === 'name' || !LIBSORT[k] ? dir * byName(a, b) : dir * (v(a) - v(b)) || byName(a, b);
}
function sortTh(k, cls = '') {
  const on = prefs.libSort.k === k, dir = prefs.libSort.dir;
  return `<th class="${cls}"${on ? ` aria-sort="${dir > 0 ? 'ascending' : 'descending'}"` : ''}><button type="button" class="sorth${on ? ' on' : ''}" data-l="sort" data-k="${k}" title="Sort by ${LIBSORT[k].label.toLowerCase()}">${LIBSORT[k].label}<span class="sarr" aria-hidden="true">${on ? (dir > 0 ? '▲' : '▼') : '↕'}</span></button></th>`;
}
function renderLib() {
  const q = ui.libQ.toLowerCase(), facs = factions();
  const list = store.designs.filter(d => (!ui.libFac || d.faction === ui.libFac) && (!ui.libGroup || (d.platform ? 'Platform' : B.classOf(d.mass).group) === ui.libGroup) && (!q || (d.name + ' ' + d.type + ' ' + d.faction).toLowerCase().includes(q)));
  let o = `<div class="row" style="justify-content:space-between"><h1>Library</h1><div class="row"><button class="btn" data-l="import">Import</button><button class="btn" data-l="exportall">Export library</button><a class="btn" href="#browse">Official packs</a><button class="btn pri" data-l="new">New design</button></div></div>
  ${cloudLibBar()}<div class="lbar"><div class="grow"><label class="lab" for="lq">Search</label><input id="lq" type="text" value="${esc(ui.libQ)}" placeholder="Name, type or faction"></div>
   <div><label class="lab" for="lf">Faction pack</label><br><select id="lf"><option value="">All packs</option>${facs.map(f => `<option${f === ui.libFac ? ' selected' : ''}>${esc(f)}</option>`).join('')}${store.designs.some(d => !d.faction) ? `<option value="__none"${ui.libFac === '__none' ? ' selected' : ''}>No faction</option>` : ''}</select></div>
   <div class="row" style="align-self:flex-end;gap:6px"><button class="btn sm" data-l="openall">Open all packs</button><button class="btn sm" data-l="closeall">Close all</button></div>
   <div><label class="lab" for="ls">Sort by</label><br><select id="ls">${Object.entries(LIBSORT).flatMap(([k, S]) => [1, -1].map(dir => `<option value="${k}|${dir}"${prefs.libSort.k === k && prefs.libSort.dir === dir ? ' selected' : ''}>${S.label === 'Design' ? 'Name' : S.label === 'Str' ? 'Structure' : S.label === 'Eng' ? 'Engine' : S.label === 'DF' ? 'Defence' : S.label}, ${k === 'name' ? (dir > 0 ? 'A to Z' : 'Z to A') : k === 'cls' ? (dir > 0 ? 'smallest first' : 'largest first') : (dir > 0 ? 'low to high' : 'high to low')}</option>`)).join('')}</select></div>
   <div><label class="lab" for="lg">Size</label><br><select id="lg"><option value="">All sizes</option>${['Escort', 'Cruiser', 'Capital', 'Titan', 'Platform'].map(g => `<option${g === ui.libGroup ? ' selected' : ''}>${g}</option>`).join('')}</select></div></div>`;
  const filtered = ui.libFac === '__none' ? store.designs.filter(d => !d.faction) : list;
  if (!filtered.length) o += `<div class="empty">${store.designs.length ? 'No designs match these filters.' : 'Your library is empty. <a href="#browse">Browse the official Faction Packs</a> to import the Meridian Directorate, the Kestrel Free Systems and their sample fleets, or start a new design of your own.'}</div>`;
  const forced = !!(q || ui.libFac);
  for (const g of packGroups(filtered, libCmp())) {
    const { key, ds, linked } = g, f = linked ? '' : key.slice(2);
    const open = forced || prefs.libOpen.includes(key);
    const nOpt = ds.filter(d => B.optionalRules(d).length).length;
    const acts = linked ? linkedPackControls(ds[0].link.key) : `${cloudPackControls(f)}${f ? `<button class="btn sm" data-l="renpack" data-f="${esc(f)}">Rename pack</button><button class="btn sm" data-l="exppack" data-f="${esc(f)}">Export pack</button>` : ''}`;
    o += `<section class="pack${linked ? ' linked' : ''}${open ? ' open' : ''}"><div class="packhd"><h2><button type="button" class="pk" data-l="pk" data-pk="${esc(key)}" aria-expanded="${open}"${forced ? ' aria-disabled="true" title="Clear the search or pack filter to close packs"' : ''}><span class="chev" aria-hidden="true"></span>${esc(g.name)}</button></h2>
      <span class="muted">${ds.length} design${ds.length === 1 ? '' : 's'}${nOpt ? ` · ${nOpt} use${nOpt === 1 ? 's' : ''} optional rules` : ''}</span><div class="acts">${acts}</div></div>`;
    if (!open) { o += '</section>'; continue; }
    o += `<table class="lt"><thead><tr>${sortTh('name')}${sortTh('cls')}${sortTh('mass', 'r')}${sortTh('pts', 'r')}${sortTh('str', 'r hm')}${sortTh('df', 'r hm')}${sortTh('eng', 'r hm')}<th class="r">Actions</th></tr></thead><tbody>`;
    for (const d of ds) {
      const r = B.analyse(d, d.squad), h = r.hulls[0];
      const pts = r.escort ? sqGrid(d, { sel: d.squad }) : `<b>${r.pts}</b>`;
      const acts = d.link ? `<button class="btn sm" data-l="view" data-id="${esc(d.id)}">Display</button><button class="btn sm" data-l="clone" data-id="${esc(d.id)}">Clone to edit</button><button class="btn sm" data-l="tofleet" data-id="${esc(d.id)}">Add to fleet</button>`
        : `<button class="btn sm" data-l="edit" data-id="${esc(d.id)}">Edit</button><button class="btn sm" data-l="view" data-id="${esc(d.id)}">Display</button><button class="btn sm" data-l="clone" data-id="${esc(d.id)}">Clone</button><button class="btn sm" data-l="tofleet" data-id="${esc(d.id)}">Add to fleet</button><button class="btn sm ghost" data-l="ren" data-id="${esc(d.id)}">Rename</button><button class="btn sm ghost danger" data-l="del" data-id="${esc(d.id)}">Delete</button>`;
      o += `<tr><td><button class="nm" data-l="${d.link ? 'view' : 'edit'}" data-id="${esc(d.id)}">${esc(d.name)}</button>${r.errors.length ? '<span class="tag bad">Illegal</span>' : ''}${d.link && d.link.withdrawn ? '<span class="tag bad">Withdrawn by author</span>' : ''}<div class="muted" style="font-size:12.5px">${esc(d.type || r.cls.name)}</div><div class="wpn">${esc(weaponSummary(d))}</div>${optTags(d)}</td>
        <td>${r.cls.name}${r.sectioned ? ', 4 sections' : ''}</td><td class="r">${d.mass}</td><td class="r pts-c">${pts}</td><td class="r hm">${r.sectioned ? r.S : h.S}${r.escort ? ' each' : ''}</td><td class="r hm">${r.sectioned ? '-' : `${h.A + h.Sh} (${h.A}+${h.Sh})`}</td><td class="r hm">${r.E}</td>
        <td class="acts-c"><div class="acts">${acts}</div></td></tr>`;
    }
    o += '</tbody></table></section>';
  }
  view.innerHTML = o;
  $('#lq').addEventListener('input', e => { ui.libQ = e.target.value; const pos = e.target.selectionStart; renderLib(); const i = $('#lq'); i.focus(); i.setSelectionRange(pos, pos); });
  $('#lf').addEventListener('change', e => { ui.libFac = e.target.value; renderLib(); });
  $('#lg').addEventListener('change', e => { ui.libGroup = e.target.value; renderLib(); });
  $('#ls').addEventListener('change', e => { const [k, dir] = e.target.value.split('|'); prefs.libSort = { k, dir: +dir }; savePrefs(); renderLib(); });
}
view.addEventListener('click', e => {
  if (route() !== 'library') return;
  const t = e.target.closest('[data-l]'); if (!t) return;
  const a = t.dataset.l, d = t.dataset.id ? byId(t.dataset.id) : null;
  if (a === 'pk') { if (t.getAttribute('aria-disabled') === 'true') return; const y = window.scrollY; togglePref('libOpen', t.dataset.pk); renderLib(); window.scrollTo(0, y); const b = $(`[data-pk="${CSS.escape(t.dataset.pk)}"]`); b && b.focus(); return; }
  if (a === 'sort') { const k = t.dataset.k, y = window.scrollY; prefs.libSort = { k, dir: prefs.libSort.k === k ? -prefs.libSort.dir : 1 }; savePrefs(); renderLib(); window.scrollTo(0, y); const b = $(`.pack.open [data-l="sort"][data-k="${k}"]`); b && b.focus(); return; }
  if (a === 'openall' || a === 'closeall') { prefs.libOpen = a === 'openall' ? packGroups(store.designs).map(g => g.key) : []; savePrefs(); renderLib(); return; }
  if (a === 'edit' && d && d.link) { toast('Linked ships update from their pack. Clone one to make your own version.'); return; }
  if (a === 'edit') { const go = () => openDesign(d); if (work.dirty && work.src !== d.id) confirmBox('Discard changes?', `${esc(work.d.name)} in the Shipyard has unsaved changes.`, 'Discard and open', go); else if (work.src === d.id) nav('shipyard'); else go(); }
  else if (a === 'clone') { const c = clone(d); delete c.link; delete c.srcId; c.id = uid(); c.sample = false; c.name = d.name + ' (copy)'; store.designs.push(c); persist(); toast(`Cloned as ${c.name}`); openDesign(c); }
  else if (a === 'ren') askText('Rename design', 'New name', d.name, v => { d.name = v; persist(); if (work.src === d.id) { work.d.name = v; persistDraft(); } renderLib(); });
  else if (a === 'del') {
    const used = store.fleets.filter(f => f.units.some(u => u.design === d.id));
    confirmBox('Delete design?', `Delete <b>${esc(d.name)}</b> from the library? This cannot be undone.${used.length ? ` It is used in ${used.length} fleet${used.length > 1 ? 's' : ''} (${used.map(f => esc(f.name)).join(', ')}); those units will be removed.` : ''}`, 'Delete', () => {
      store.designs = store.designs.filter(x => x !== d); for (const f of used) f.units = f.units.filter(u => u.design !== d.id);
      if (work.src === d.id) { work.src = null; work.d.id = null; persistDraft(); } persist(); renderLib(); toast(`${d.name} deleted`); });
  }
  else if (a === 'view') {
    const r = B.analyse(d, d.squad);
    const o = modal(d.name, `<div class="paper"><div class="paperfit">${SSD.card(d, { n: d.squad })}</div></div>`, [{ label: 'Close' }, { label: 'Print', cls: 'pri', fn: () => printDesigns([{ d, n: d.squad }], d.name) }], true);
    fitPaper();
  }
  else if (a === 'tofleet') addToFleetDialog(d);
  else if (a === 'new') { if (work.dirty) confirmBox('Discard changes?', `${esc(work.d.name)} has unsaved changes.`, 'Discard', () => { work.dirty = false; nav('shipyard'); newDesignDialog(); }); else { nav('shipyard'); setTimeout(newDesignDialog, 30); } }
  else if (a === 'exportall') exportBox('Export library', 'shipyard-library.json', packFile('library', 'Library', store.designs, store.fleets));
  else if (a === 'exppack') { const f = t.dataset.f; exportBox(`Export ${f}`, slug(f) + '.json', packFile('pack', f, store.designs.filter(x => x.faction === f))); }
  else if (a === 'renpack') { const f = t.dataset.f; askText('Rename faction pack', 'New pack name', f, v => { for (const x of store.designs) if (x.faction === f) x.faction = v; if (work.d.faction === f) work.d.faction = v; if (ui.libFac === f) ui.libFac = v; persist(); persistDraft(); renderLib(); }); }
  else if (a === 'import') importDialog();
});
function importDialog() {
  const o = modal('Import designs', `<p style="margin:0">Load a faction pack, library or fleet file exported from any Shipyard.</p>
    <input type="file" id="impf" accept=".json,application/json"><label class="lab" for="impt">Or paste the file's text</label><textarea id="impt" rows="6"></textarea>
    ${chk('x', true, 'Replace designs with the same name and faction', 'Otherwise they are added as extra copies').replace('data-k="x"', 'id="imprep"')}<div id="impmsg"></div>`,
    [{ label: 'Cancel' }, { label: 'Import', cls: 'pri', fn: o => { doImport($('#impt', o).value, $('#imprep', o).checked, o); return false; } }], true);
  $('#impf', o).addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { $('#impt', o).value = t; }); });
}
function doImport(text, replace, o) {
  let data; try { data = JSON.parse(text); } catch (e) { $('#impmsg', o).innerHTML = '<div class="msg bad">That is not a valid Shipyard file.</div>'; return; }
  const designs = Array.isArray(data) ? data : data.designs;
  if (!Array.isArray(designs)) { $('#impmsg', o).innerHTML = '<div class="msg bad">No designs found in that file.</div>'; return; }
  const map = {}; let added = 0, replaced = 0;
  for (const raw of designs) {
    const d = normDesign(raw); d.sample = false; const old = raw.id;
    const hit = replace && store.designs.find(x => x.name === d.name && x.faction === d.faction);
    if (hit) { d.id = hit.id; store.designs[store.designs.indexOf(hit)] = d; replaced++; } else { d.id = uid(); store.designs.push(d); added++; }
    if (old) map[old] = d.id;
  }
  let fl = 0;
  for (const f of (data.fleets || [])) { const nf = clone(f); if (data.ps !== 10) rescaleFleet(nf); nf.id = uid(); nf.sample = false; nf.units = (nf.units || []).map(u => ({ ...u, design: map[u.design] || u.design })).filter(u => byId(u.design)); store.fleets.push(nf); fl++; }
  persist(); o.remove(); render(); toast(`Imported: ${added} new, ${replaced} replaced${fl ? `, ${fl} fleet${fl > 1 ? 's' : ''}` : ''}`);
}
function addToFleetDialog(d) {
  const r = B.analyse(d);
  const o = modal(`Add ${d.name} to a fleet`, `<label class="lab" for="atf">Fleet</label><select id="atf">${store.fleets.map(f => `<option value="${f.id}"${f.id === ui.fleet ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}<option value="__new">New fleet</option></select>`,
    [{ label: 'Cancel' }, { label: 'Add', cls: 'pri', fn: o => { let id = $('#atf', o).value; if (id === '__new') { id = newFleet(d.faction ? d.faction + ' fleet' : 'New fleet').id; }
      const f = store.fleets.find(x => x.id === id); f.units.push({ design: d.id, n: r.escort ? (d.squad || 3) : 1, q: 'regular' }); ui.fleet = id; persist(); toast(`${d.name} added to ${f.name}`); } }]);
}
function newFleet(name) { const f = { id: uid(), name, player: '', limit: 1500, morale: false, units: [] }; store.fleets.push(f); persist(); return f; }

/* ================================================================ FLEETS */
/* Fleet builder: faction packs to open, each listing its ships with points; escorts add by squadron size. */
function unitPicker() {
  const q = ui.pickQ.trim().toLowerCase();
  const match = d => !q || (d.name + ' ' + d.type + ' ' + (d.faction || '') + ' ' + (d.link ? d.link.name : '')).toLowerCase().includes(q);
  const groups = packGroups(store.designs).map(g => ({ ...g, ds: g.ds.filter(match) })).filter(g => g.ds.length);
  let o = `<section class="panel picker" aria-label="Add units"><div class="pkbar"><h2>Add units</h2><input id="pq" type="text" value="${esc(ui.pickQ)}" placeholder="Search ships" aria-label="Search ships"><button class="btn sm" data-f="pkall">Open all</button><button class="btn sm" data-f="pknone">Close all</button></div>`;
  if (!store.designs.length) return o + `<div class="empty" style="margin:10px">Your library is empty. <a href="#browse">Import an official Faction Pack</a> or design a ship first.</div></section>`;
  if (!groups.length) return o + `<div class="empty" style="margin:10px">No ships match that search.</div></section>`;
  for (const g of groups) {
    const open = !!q || prefs.pickOpen.includes(g.key);
    o += `<div class="pgrp${open ? ' open' : ''}"><button type="button" class="pk" data-f="pk" data-pk="${esc(g.key)}" aria-expanded="${open}"${q ? ' aria-disabled="true"' : ''}><span class="chev" aria-hidden="true"></span><b>${esc(g.name)}</b><span class="muted">${g.ds.length} design${g.ds.length === 1 ? '' : 's'}</span>${g.linked ? `<span class="tag ${g.ds[0].link.kind === 'official' ? 'off' : 'pub'}">Linked</span>` : ''}</button>`;
    if (open) o += `<div class="prows">${g.ds.map(d => { const r = B.analyse(d, d.squad);
      return `<div class="prow" data-pv="${esc(d.id)}"><div class="pn"><button type="button" class="nm" data-f="pv" data-id="${esc(d.id)}" title="Show the ship display">${esc(d.name)}</button>${r.errors.length ? '<span class="tag bad">Illegal</span>' : ''}<span class="muted">${esc(d.type || r.cls.name)} · mass ${d.mass}</span>${optTags(d)}</div>
        <div class="pp">${r.escort ? `<span class="lab">Squadron of</span>${sqGrid(d, { add: true })}` : `<span class="ppts"><b>${r.pts}</b> pts</span><button type="button" class="btn sm" data-f="addid" data-id="${esc(d.id)}">Add</button>`}</div></div>`; }).join('')}</div>`;
    o += '</div>';
  }
  return o + '</section>';
}
/* Hover preview of a unit's ship display in the Add units picker. Mouse and pen hover, or keyboard focus,
   show a floating card; hovering a squadron size shows that size. Touch users tap the name for the full display. */
const pv = { el: null, key: '', timer: 0, row: null };
function pvHide() { clearTimeout(pv.timer); pv.key = ''; pv.row = null; if (pv.el) pv.el.hidden = true; }
function pvReset() { pvHide(); pv.quiet = true; }
function pvShow(row, n) {
  const d = byId(row.dataset.pv); if (!d) return pvHide();
  const o = row.tagName === 'TR' ? { n, pts: +row.dataset.pts || undefined, copy: row.dataset.copy || '' } : { n };
  if (!pv.el) { pv.el = document.createElement('div'); pv.el.className = 'pvpop'; pv.el.setAttribute('aria-hidden', 'true'); pv.el.hidden = true; document.body.appendChild(pv.el); }
  const key = d.id + '|' + (o.pts || '') + (o.copy || '') + '|' + (n || '');
  if (key !== pv.key) { pv.key = key; pv.el.innerHTML = `<div class="pvfit">${SSD.card(d, o)}</div>`; }
  pv.row = row; pv.el.hidden = false; pvPlace();
}
function pvPlace() {
  const el = pv.el, fit = el.firstElementChild, card = fit && fit.firstElementChild; if (!card || !pv.row || !pv.row.isConnected) return pvHide();
  const m = 10, pad = 8, vw = document.documentElement.clientWidth, vh = window.innerHeight, rr = pv.row.getBoundingClientRect();
  fit.style.transform = 'none'; fit.style.width = fit.style.height = '';
  const nw = card.offsetWidth, nh = card.offsetHeight, maxW = Math.min(vw - 2 * m, 600) - 2 * pad;
  const below = vh - rr.bottom - 2 * m, above = rr.top - 2 * m, room = Math.max(below, above) - 2 * pad;
  let s = Math.min(1, maxW / nw, room / nh), top, left;
  if (s >= 0.5) { /* above or below the row, so the row and its buttons stay visible */
    const h = nh * s + 2 * pad; top = below >= above ? rr.bottom + m : rr.top - m - h;
    left = rr.left;
  } else { /* tall displays (titans): beside the pointer side of the screen, using the full height */
    s = Math.min(1, (Math.min(600, vw / 2 - 2 * m) - 2 * pad) / nw, (vh - 2 * m - 2 * pad) / nh);
    const h = nh * s + 2 * pad; top = Math.max(m, Math.min(vh - m - h, rr.top + rr.height / 2 - h / 2));
    left = pv.side === 'left' ? m : vw - m - (nw * s + 2 * pad);
  }
  const w = nw * s + 2 * pad;
  fit.style.transform = `scale(${s})`; fit.style.width = nw + 'px'; fit.style.height = nh * s + 'px';
  el.style.width = w + 'px'; el.style.left = Math.max(m, Math.min(vw - m - w, left)) + 'px'; el.style.top = Math.max(m, top) + 'px';
}
function pvTarget(t) {
  const row = t.closest && t.closest('.picker .prow[data-pv], .ut tr[data-pv]'); if (!row) return null;
  const d = byId(row.dataset.pv); if (!d) return null;
  if (row.tagName === 'TR') return t.closest('td') === row.cells[0] ? { row, n: +row.dataset.n || undefined } : null;
  const c = t.closest('[data-n]');
  return { row, n: c ? +c.dataset.n : B.analyse(d, d.squad).escort ? d.squad : undefined };
}
function pvHover(e) {
  if (e.pointerType === 'touch' || route() !== 'fleets') return;
  if (pv.quiet) { if (e.type !== 'pointermove' || (!e.movementX && !e.movementY)) return; pv.quiet = false; }
  const h = pvTarget(e.target); if (!h) { pvHide(); return; }
  pv.side = e.clientX > document.documentElement.clientWidth / 2 ? 'left' : 'right';
  if (pv.row === h.row && pv.key.endsWith('|' + (h.n || ''))) return;
  clearTimeout(pv.timer);
  if (pv.el && !pv.el.hidden) pvShow(h.row, h.n); else { pv.row = h.row; pv.key = '?|' + (h.n || ''); pv.timer = setTimeout(() => { pv.key = ''; pvShow(h.row, h.n); }, 160); }
}
/* the list shifts after an add or a re-render; wait for the pointer to move before previewing what slid under it */
view.addEventListener('pointerover', pvHover);
view.addEventListener('pointermove', pvHover);
view.addEventListener('pointerleave', pvHide);
view.addEventListener('focusin', e => { if (route() !== 'fleets' || !e.target.matches(':focus-visible')) return; const h = pvTarget(e.target); if (h) { pv.side = 'right'; pvShow(h.row, h.n); } else pvHide(); });
view.addEventListener('focusout', e => { if (!e.relatedTarget || !pvTarget(e.relatedTarget)) pvHide(); });
window.addEventListener('scroll', () => { if (pv.el && !pv.el.hidden) pvPlace(); }, { passive: true });
window.addEventListener('resize', pvHide);
document.addEventListener('keydown', e => { if (e.key === 'Escape') pvHide(); });
function showDisplay(d, n, extra = {}) {
  modal(d.name, `<div class="paper"><div class="paperfit">${SSD.card(d, { n, ...extra })}</div></div>`, [{ label: 'Close' }, { label: 'Print', cls: 'pri', fn: () => printDesigns([{ d, n }], d.name) }], true);
  fitPaper();
}
function renderFleets() {
  pvReset();
  if (!store.fleets.find(f => f.id === ui.fleet)) ui.fleet = store.fleets[0] ? store.fleets[0].id : null;
  const f = store.fleets.find(x => x.id === ui.fleet);
  let o = `<div class="row" style="justify-content:space-between;margin-bottom:16px"><h1>Fleets</h1><div class="row"><button class="btn pri" data-f="newf">New fleet</button></div></div><div class="fgrid"><div class="flist">`;
  for (const x of store.fleets) { const tot = fleetTotal(x); o += `<button class="fitem" data-f="pick" data-id="${x.id}" aria-current="${x.id === ui.fleet}"><b>${esc(x.name)}</b><span>${tot} of ${x.limit} pts · ${x.units.length} unit${x.units.length === 1 ? '' : 's'}</span></button>`; }
  if (!store.fleets.length) o += `<div class="empty">No fleets yet.</div>`;
  o += `</div><div>`;
  if (f) {
    const fx = fleetExtras(f), tot = fleetTotal(f), cap40 = f.limit * 0.4;
    o += `<div class="fhd"><div class="fields"><div class="f" style="flex:1 1 260px"><label class="lab" for="fn">Fleet name</label><input id="fn" type="text" data-fk="name" value="${esc(f.name)}"></div>
      <div class="f"><label class="lab" for="fp">Player</label><input id="fp" type="text" data-fk="player" value="${esc(f.player || '')}"></div>
      <div class="f"><label class="lab" for="fl">Game size</label><input id="fl" type="number" data-fk="limit" value="${f.limit}" min="100" max="20000" step="50" style="width:110px"></div>
      <div class="f" style="justify-content:flex-end">${chk('m', f.morale, 'Morale rules ' + otag('Morale and withdrawal', 'Optional'), 'crew quality').replace('data-k="m"', 'data-fk="morale"')}</div></div>
      <div class="ftot"><div class="lab" style="color:#BDBDBD">Fleet points</div><div class="n">${tot} <small>/ ${f.limit}</small></div></div></div>`;
    const msgs = [];
    if (tot > f.limit) msgs.push(`<div class="msg bad">Over the game size by ${tot - f.limit} points.</div>`);
    for (const u of f.units) { const d = byId(u.design); if (!d) continue; const p = unitPts(u); if (p > cap40) msgs.push(`<div class="msg bad">${esc(d.name)} costs ${p} points, more than 40% of a ${f.limit}-point game (${Math.floor(cap40)}).</div>`); if (B.analyse(d, u.n).errors.length) msgs.push(`<div class="msg warn">${esc(d.name)} is not a legal design. Open it in the Shipyard to fix it.</div>`); }
    o += `<div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px">${msgs.join('')}</div>`;
    const fo = fleetOptional(f);
    o += `<div class="optline">${fo.length ? `<span class="lab">Optional rules in this fleet</span>${fo.map(x => `<span class="otag" title="${esc(x.items.join('; '))}">${esc(x.rule)}</span>`).join('')}<span class="muted">Agree them with your opponent before the game.</span>` : '<span class="lab">Core rules only</span><span class="muted">This fleet needs no optional rules.</span>'}</div>`;
    o += `<div class="panel" style="overflow-x:auto"><table class="t ut"><thead><tr><th>Unit</th><th>Ships</th>${f.morale ? '<th>Crew</th>' : ''}<th class="r">Points</th><th class="r">Order</th></tr></thead><tbody>`;
    f.units.forEach((u, i) => {
      const d = byId(u.design); if (!d) return;
      const r = B.analyse(d, u.n), p = unitPts(u);
      const opts = r.escort ? [2, 3, 4, 5, 6] : r.titan || r.platform ? [1] : [1, 2, 3, 4];
      const q = d.platform ? 1 : (B.QUALITY[u.q || 'regular'] || B.QUALITY.regular)[1];
      const pvp = r.escort ? p : Math.round(r.pts * q), pvc = !r.escort && (u.n || 1) > 1 ? `one of ${u.n} ships` : '';
      o += `<tr data-pv="${esc(d.id)}" data-n="${r.escort ? u.n : ''}" data-pts="${pvp}" data-copy="${esc(pvc)}"><td><button type="button" class="nm unm" data-f="upv" data-i="${i}" title="Show the ship display">${esc(d.name)}</button> <span class="muted">${esc(d.type || r.cls.name)}, mass ${d.mass}</span>${optTags(d)}<span class="pct${p > cap40 ? ' over' : ''}"><span style="width:${Math.min(100, p / f.limit * 100)}%"></span></span></td>
        <td><select data-u="${i}" data-uk="n" aria-label="Ships in unit ${i + 1}">${opts.map(n => `<option value="${n}"${(u.n || 1) === n ? ' selected' : ''}>${r.escort ? `Squadron of ${n}` : n === 1 ? 'Single ship' : `Squadron of ${n}`}</option>`).join('')}</select></td>
        ${f.morale && r.platform ? '<td class="muted">Never tests</td>' : ''}${f.morale && !r.platform ? `<td><select data-u="${i}" data-uk="q" aria-label="Crew quality">${Object.entries(B.QUALITY).map(([k, q]) => `<option value="${k}"${(u.q || 'regular') === k ? ' selected' : ''}>${q[0]} (${q[2]}, x${q[1]})</option>`).join('')}</select></td>` : ''}
        <td class="r"><b>${p}</b></td><td class="r" style="white-space:nowrap"><button class="btn sm ghost" data-f="up" data-i="${i}" aria-label="Move up"${i ? '' : ' disabled'}>&uarr;</button><button class="btn sm ghost" data-f="down" data-i="${i}" aria-label="Move down"${i < f.units.length - 1 ? '' : ' disabled'}>&darr;</button><button class="btn sm ghost danger" data-f="rm" data-i="${i}" aria-label="Remove unit">&times;</button></td></tr>`;
    });
    if (!f.units.length) o += `<tr><td colspan="5" class="muted" style="padding:16px 8px">No units yet. Add ships from the library below.</td></tr>`;
    if (fx.doc) o += `<tr><td colspan="${f.morale ? 3 : 2}"><b>${esc(fx.doc.D.name)}</b> <span class="muted">doctrine: ${Math.round(fx.doc.D.pct * 100)}% of ${fx.doc.base} points of ${esc(fx.doc.D.units)}</span></td><td class="r"><b>${fx.doc.pts}</b></td><td></td></tr>`;
    if (f.admiral) o += `<tr><td colspan="${f.morale ? 3 : 2}"><b>Admiral</b> <span class="muted">3% of the game size${fx.flag ? `, aboard ${esc(fx.flag.d.name)}` : ', no flagship chosen'}</span></td><td class="r"><b>${fx.adm}</b></td><td></td></tr>`;
    o += `<tr class="tot"><td colspan="${f.morale ? 3 : 2}">Total</td><td class="r">${tot}</td><td></td></tr></tbody></table></div>`;
    const dsel = `<select id="fdoc" data-fk="doctrine" aria-label="Fleet doctrine"><option value="">No doctrine</option>${Object.entries(B.DOCTRINES).map(([k, D]) => `<option value="${k}"${f.doctrine === k ? ' selected' : ''}>${esc(D.name)} (${Math.round(D.pct * 100)}% of ${esc(D.units)})${D.module ? ' · ' + D.module : ''}</option>`).join('')}</select>`;
    const fsel = `<select data-fk="flag" aria-label="Flagship"><option value="">Choose the flagship</option>${f.units.map((u, i) => { const d = byId(u.design); return d ? `<option value="${i}"${u.flag ? ' selected' : ''}>${esc(d.name)}</option>` : ''; }).join('')}</select>`;
    o += `<div class="panel" style="margin-top:14px;padding:12px 14px"><h2 style="margin-bottom:8px">Doctrine and admiral <span class="lab">Optional rules, agreed before the game</span></h2>
      <div class="fld" style="grid-template-columns:1fr"><label for="fdoc">Fleet doctrine<small>One per fleet. It costs a share of the points of the units it covers, rounded up, at least 1</small></label>${dsel}</div>
      ${fx.doc ? `<div class="wro" style="margin:6px 0 10px"><b>Benefit:</b> ${esc(fx.doc.D.benefit)}<br><b>Drawback:</b> ${esc(fx.doc.D.drawback)}<br>Covers ${fx.doc.covered} unit${fx.doc.covered === 1 ? '' : 's'} worth ${fx.doc.base} points, so it costs ${fx.doc.pts}.</div>` : ''}
      <div class="row" style="align-items:center;gap:12px">${chk('adm', f.admiral, 'Admiral', `${B.admiralCost(f.limit)} points: once per game, one re-roll or one seized initiative`).replace('data-k="adm"', 'data-fk="admiral"')}${f.admiral ? fsel : ''}</div></div>`;
    o += unitPicker();
    o += `<div class="panel" style="margin-top:18px;padding:12px 14px"><h2 style="margin-bottom:8px">Print this fleet</h2><div class="popts">${[['roster', 'Fleet roster'], ['ssd', 'Ship displays'], ['tracker', 'Fleet tracker'], ['vp', 'Victory points tracker']].map(([k, l]) => chk('p' + k, ui.popts[k], l).replace(`data-k="p${k}"`, `data-po="${k}"`)).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="btn pri" data-f="print">Print fleet</button><button class="btn" data-f="export">Export fleet</button><button class="btn" data-f="dup">Duplicate</button><button class="btn ghost danger" data-f="delf">Delete fleet</button></div></div>`;
  } else o += `<div class="empty">Create a fleet, then add ships from your library.</div>`;
  o += '</div></div>';
  view.innerHTML = o;
  const pq = $('#pq');
  if (pq) pq.addEventListener('input', e => { ui.pickQ = e.target.value; const pos = e.target.selectionStart, y = window.scrollY; renderFleets(); window.scrollTo(0, y); const i = $('#pq'); i.focus(); i.setSelectionRange(pos, pos); });
}
view.addEventListener('change', e => {
  if (route() !== 'fleets') return;
  const f = store.fleets.find(x => x.id === ui.fleet), t = e.target;
  if (t.dataset.po) { ui.popts[t.dataset.po] = t.checked; return; }
  if (!f) return;
  if (t.dataset.fk === 'flag') { f.units.forEach((u, i) => { u.flag = String(i) === t.value; }); persist(); renderFleets(); return; }
  if (t.dataset.fk) { const k = t.dataset.fk; f[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Math.max(100, +t.value || 1500) : t.value; persist(); renderFleets(); }
  if (t.dataset.uk) { const u = f.units[+t.dataset.u]; u[t.dataset.uk] = t.dataset.uk === 'n' ? +t.value : t.value; persist(); renderFleets(); }
});
view.addEventListener('click', e => {
  if (route() !== 'fleets') return;
  const t = e.target.closest('[data-f]'); if (!t) return;
  const a = t.dataset.f, f = store.fleets.find(x => x.id === ui.fleet), i = +t.dataset.i;
  if (a === 'pick') { ui.fleet = t.dataset.id; renderFleets(); }
  else if (a === 'newf') askText('New fleet', 'Fleet name', 'New fleet', v => { ui.fleet = newFleet(v).id; renderFleets(); });
  else if (a === 'pk') { if (t.getAttribute('aria-disabled') === 'true') return; const y = window.scrollY; togglePref('pickOpen', t.dataset.pk); renderFleets(); window.scrollTo(0, y); const b = $(`[data-f="pk"][data-pk="${CSS.escape(t.dataset.pk)}"]`); b && b.focus(); }
  else if (a === 'pkall' || a === 'pknone') { const y = window.scrollY; prefs.pickOpen = a === 'pkall' ? packGroups(store.designs).map(g => g.key) : []; savePrefs(); renderFleets(); window.scrollTo(0, y); }
  else if (a === 'pv') { const d = byId(t.dataset.id); if (d) { pvHide(); showDisplay(d, B.analyse(d, d.squad).escort ? d.squad : undefined); } }
  else if (a === 'upv') { const u = f && f.units[i], d = u && byId(u.design); if (d) { pvHide(); const row = t.closest('tr'); showDisplay(d, +row.dataset.n || undefined, { pts: +row.dataset.pts || undefined, copy: row.dataset.copy || '' }); } }
  else if (a === 'addn' || a === 'addid') {
    const d = byId(t.dataset.id); if (!d || !f) return;
    const n = a === 'addn' ? Math.min(6, Math.max(2, +t.dataset.n || 2)) : 1;
    f.units.push({ design: d.id, n, q: 'regular' }); persist();
    const y = window.scrollY; renderFleets(); window.scrollTo(0, y);
    toast(`Added ${d.name}${a === 'addn' ? `, squadron of ${n}` : ''}`);
  }
  else if (a === 'rm') { f.units.splice(i, 1); persist(); renderFleets(); }
  else if (a === 'up' || a === 'down') { const j = a === 'up' ? i - 1 : i + 1; [f.units[i], f.units[j]] = [f.units[j], f.units[i]]; persist(); renderFleets(); }
  else if (a === 'dup') { const c = clone(f); c.id = uid(); c.sample = false; c.name += ' (copy)'; store.fleets.push(c); ui.fleet = c.id; persist(); renderFleets(); }
  else if (a === 'delf') confirmBox('Delete fleet?', `Delete <b>${esc(f.name)}</b>? The ship designs stay in your library.`, 'Delete', () => { store.fleets = store.fleets.filter(x => x !== f); persist(); renderFleets(); });
  else if (a === 'export') { const ids = new Set(f.units.map(u => u.design)); exportBox('Export fleet', slug(f.name) + '.json', packFile('fleet', f.name, store.designs.filter(d => ids.has(d.id)), [f])); }
  else if (a === 'print') printFleet(f);
});

/* ================================================================ PRINTING */
function footer(left, mid, n, total) { return `<div class="foot"><span><b>Battlefleet Commander</b> · The Reclamation Age · Shipyard</span><span>${esc(mid)}</span><span>${n} / ${total}</span></div>`; }
function packCards(cards) {
  const m = document.createElement('div'); m.className = 'measure'; document.body.appendChild(m);
  const pages = []; let cur = [], h = 0; const MAX = 920, GAP = 18;
  for (const c of cards) {
    m.innerHTML = c; const ch = m.firstElementChild.offsetHeight;
    if (cur.length && h + GAP + ch > MAX) { pages.push(cur); cur = []; h = 0; }
    cur.push(c); h += (cur.length > 1 ? GAP : 0) + ch;
  }
  if (cur.length) pages.push(cur);
  m.remove();
  return pages.map(p => `<div class="flow">${p.join('')}</div>`);
}
function printDesigns(list, title) {
  const cards = []; for (const { d, n } of list) cards.push(SSD.card(d, { n }));
  ui.print = { title, pages: packCards(cards) }; ui.back = route() === 'print' ? ui.back : route(); nav('print');
}
function printFleet(f) {
  const units = f.units.map(u => ({ u, d: byId(u.design) })).filter(x => x.d);
  if (!units.length) { toast('Add some units first'); return; }
  const fx = fleetExtras(f), tot = fleetTotal(f);
  const pages = [];
  const meta = (fields) => `<div class="pmeta">${fields.map(([l, v]) => `<div class="pf"><span>${l}</span><b>${esc(v ?? '')}</b></div>`).join('')}</div>`;
  if (ui.popts.roster) {
    let rows = '';
    for (const { u, d } of units) {
      const r = B.analyse(d, u.n), h = r.hulls[0], q = B.QUALITY[u.q || 'regular'];
      const nm = r.escort || (u.n || 1) > 1 ? `${d.name} x${u.n}` : d.name;
      rows += `<tr><td><b>${esc(nm)}</b>${f.admiral && u.flag ? ' <span class="w">(flagship)</span>' : ''}<div class="w">${esc(d.type || r.cls.name)}${f.morale ? ` · ${r.platform ? 'never tests morale' : q[0]}` : ''}</div></td><td class="r">${d.mass}</td><td class="c">${r.sectioned ? 'sections' : `${h.A + h.Sh} (${h.A}+${h.Sh})`}</td><td class="c">${r.platform ? 'Fixed' : `${r.E} (${r.maxSpeed}")`}</td><td class="c">${r.escort ? r.n : r.FC}</td><td class="w">${esc(weaponSummary(d))}</td><td class="r"><b>${unitPts(u)}</b></td></tr>`;
    }
    const opt = new Set(fleetOptional(f).map(x => x.rule));
    pages.push(`<div class="flow"><div class="ph1">Fleet roster</div>${meta([['Fleet', f.name], ['Player', f.player], ['Game size', f.limit + ' pts'], ['Fleet total', tot + ' pts']])}
      <table class="rt"><thead><tr><th>Unit</th><th class="r">Mass</th><th class="c">Defence</th><th class="c">Engine</th><th class="c">FC</th><th>Weapons</th><th class="r">Pts</th></tr></thead><tbody>${rows}${fx.doc ? `<tr><td><b>${esc(fx.doc.D.name)}</b><div class="w">Doctrine: ${esc(fx.doc.D.benefit)} Drawback: ${esc(fx.doc.D.drawback)}</div></td><td colspan="5" class="w">${Math.round(fx.doc.D.pct * 100)}% of ${fx.doc.base} points of ${esc(fx.doc.D.units)}</td><td class="r"><b>${fx.doc.pts}</b></td></tr>` : ''}${f.admiral ? `<tr><td><b>Admiral</b><div class="w">Aboard ${esc(fx.flag ? fx.flag.d.name : 'the flagship')}. Once per game: one re-roll or one seized initiative.</div></td><td colspan="5" class="w">3% of the game size</td><td class="r"><b>${fx.adm}</b></td></tr>` : ''}<tr class="tot"><td colspan="6">Total, ${units.length} units</td><td class="r">${tot}</td></tr></tbody></table>
      <p class="pnote">No single unit may cost more than 40% of the game size (${Math.floor(f.limit * 0.4)} points here). Escorts serve in squadrons of 2 to 6, which share one display. Cruiser and capital squadrons keep a display per ship and share one movement plot.${opt.size ? `<br><b>Optional rules this fleet uses:</b> ${[...opt].join(', ')}.` : '<br><b>Core rules only:</b> this fleet needs no optional rules.'}${units.some(x => x.d.platform) ? '<br><b>Defence platforms</b> are used only in scenarios that allow them.' : ''}</p></div>`);
  }
  if (ui.popts.ssd) {
    const cards = [];
    for (const { u, d } of units) {
      const r = B.analyse(d, u.n), q = d.platform ? 1 : (B.QUALITY[u.q || 'regular'])[1];
      if (r.escort) cards.push(SSD.card(d, { n: u.n, pts: unitPts(u) }));
      else for (let k = 1; k <= (u.n || 1); k++) cards.push(SSD.card(d, { pts: Math.round(r.pts * q), copy: (u.n || 1) > 1 ? `ship ${k} of ${u.n}` : '' }));
    }
    pages.push(...packCards(cards));
  }
  if (ui.popts.tracker) {
    const per = 22;
    for (let s = 0; s < units.length; s += per) {
      const slice = units.slice(s, s + per);
      const W = 896, nameW = 150, ptsW = 40, ooW = 34, resW = 30, turnW = (W - nameW - ptsW - 3 * ooW - 4 * resW - 3) / 10;
      const head = Array.from({ length: 10 }, (_, t) => `<div style="width:${turnW}px">Turn ${t + 1}</div>`).join('');
      const res = ['Destroyed', 'Captured', 'Crippled', 'Withdrawn'].map(x => `<div class="tk-res" style="width:${resW}px"><span>${x}</span></div>`).join('');
      const oo = ['Entry', 'Speed', 'Arrives'].map(x => `<div class="tk-res" style="width:${ooW}px"><span>${x}</span></div>`).join('');
      const row = x => `<div class="tk-tr"><div style="width:${nameW}px">${x ? esc((x.d.name) + (B.analyse(x.d).escort || (x.u.n || 1) > 1 ? ` x${x.u.n}` : '')) : ''}</div><div style="width:${ptsW}px;background:#F7F7F7;justify-content:flex-end">${x ? unitPts(x.u) : ''}</div>${('<div class="tk-oo" style="width:' + ooW + 'px"></div>').repeat(3)}${('<div class="tk-turn" style="width:' + turnW + 'px"><span class="tk-mf"><i>M</i><i>F</i></span></div>').repeat(10)}${('<div class="tk-rc" style="width:' + resW + 'px"></div>').repeat(4)}</div>`;
      let body = ''; for (let k = 0; k < per; k++) body += row(slice[k]);
      const fld = (l, v, w) => `<div class="tk-f" style="width:${w}px"><span>${l}</span><b>${esc(v || '')}</b></div>`;
      pages.push(`<div class="tk-rot"><div class="tk-top"><div class="tk-title">Fleet tracker</div><div style="display:flex;gap:10px">${fld('Player', f.player, 140)}${fld('Fleet', f.name, 160)}${fld('Scenario', '', 120)}${fld('Game size', f.limit + ' pts', 70)}</div></div>
        <div class="tk-tbl"><div class="tk-tr tk-hd"><div style="width:${nameW}px">Ship or squadron</div><div style="width:${ptsW}px">Pts</div>${oo}${head}${res}</div>${body}
        <div class="tk-tr tk-tot"><div style="width:${W - 4 * resW - 3}px;justify-content:space-between;padding:0 10px"><span class="tk-key">Entry: inches from your left corner. Each turn, tick <b>M</b> when a unit moves and <b>F</b> when it fires.</span><span>VP given away</span></div><div style="width:${4 * resW}px;background:#FFFFFF"></div></div></div></div>`);
    }
  }
  if (ui.popts.vp) {
    /* Whole-number VP: squadron ships split the points with the first ships 1 higher; half values round up. */
    const split = (p, n) => { const b = Math.floor(p / n), x = p - b * n; return Array.from({ length: n }, (_, k) => b + (k < x ? 1 : 0)); };
    const half = v => Math.ceil(v / 2);
    const share = pct => Math.floor(f.limit * pct / 100 + 0.5);
    /* Up to 18 units a page; the notes need the lower part of a page, so the last page holds at most 8 units. */
    const chunks = [];
    for (let s = 0; s < units.length; s += 18) chunks.push(units.slice(s, s + 18));
    if (chunks[chunks.length - 1].length > 8) chunks.push([]);
    chunks.forEach((chunk, ci) => {
      let rows = '';
      for (const { u, d } of chunk) {
        const p = unitPts(u), n = u.n || 1, r = B.analyse(d, u.n);
        const vals = split(p, n);
        const cell = fn => `<td class="c"><div class="vpb">${vals.map(v => `<span class="vps"><span class="vpv">${fn(v)}</span><i></i></span>`).join('')}</div></td>`;
        rows += `<tr><td><b>${esc(d.name)}</b><div class="w">${esc(d.type || r.cls.name)}${n > 1 ? `, ${n} ships` : ''}</div></td><td class="r">${p}</td>${cell(v => v)}${cell(half)}${cell(half)}<td></td></tr>`;
      }
      const last = ci === chunks.length - 1;
      pages.push(`<div class="flow"><div class="ph1">Victory points tracker</div>${meta([['Fleet', f.name], ['Player', f.player], ['Opponent', ''], ['Scenario', ''], ['Game size', f.limit + ' pts']])}
        <table class="rt"><thead><tr><th>Unit</th><th class="r">Pts</th><th class="c">Destroyed or captured<br>(full)</th><th class="c">Crippled<br>(half, rounded up)</th><th class="c">Withdrawn<br>(half, rounded up)</th><th class="r" style="width:84px">VP given away</th></tr></thead><tbody>${rows}${last ? `<tr class="tot"><td colspan="5">Total VP given away to the enemy</td><td></td></tr>` : ''}</tbody></table>
        ${last ? `<p class="pnote">Tick the box under each ship lost; the number above it is the VP it gives away. Crippled: half its structure or every weapons box lost, still on the table. Withdrawn: left the table or failed a morale test. Escape pods: 75% of full value, rounded to the nearest point.</p>
        <div class="lab" style="color:#111111">Scenario objectives scored <span style="font-weight:600;color:#4A4A4A;letter-spacing:0.04em">(${f.limit}-point game: 5% = ${share(5)} VP, 10% = ${share(10)} VP, 25% = ${share(25)} VP)</span></div><div class="objl">${'<div><span style="border:none"></span><span></span></div>'.repeat(3)}</div>
        <div class="objbox"><div><span>Your objectives VP</span></div><div><span>VP from enemy losses</span></div><div><span>Your total VP</span></div></div>
        <p class="pnote">The higher total wins. A difference of less than ${share(10)} VP (10% of the game size) is a draw.</p>` : ''}</div>`);
    });
  }
  ui.print = { title: f.name, pages }; ui.back = 'fleets'; nav('print');
}
function renderPrint() {
  if (!ui.print) { nav(ui.back || 'library'); return; }
  const { title, pages } = ui.print, n = pages.length;
  const html = pages.map((p, i) => `<div class="pg">${p}${footer('', title, i + 1, n)}</div>`).join('');
  view.innerHTML = `<div class="pbar"><button class="btn" data-p="back">Back</button><button class="btn pri" data-p="print">Print or save as PDF</button><span class="note">${n} page${n === 1 ? '' : 's'}, US Letter. Print at 100% with margins set to none and background graphics on. Choose "Save as PDF" as the printer to keep a file.</span></div>
    <div class="pages">${pages.map((p, i) => `<div class="pgwrap"><div class="pg">${p}${footer('', title, i + 1, n)}</div></div>`).join('')}</div>`;
  $('#printroot').innerHTML = html;
  fitPaper();
}
view.addEventListener('click', e => {
  if (route() !== 'print') return;
  const t = e.target.closest('[data-p]'); if (!t) return;
  if (t.dataset.p === 'back') nav(ui.back || 'library');
  else { try { window.print(); } catch (err) { } if (window.self !== window.top) toast('If no print dialog opened, open the Shipyard on its own site to print.'); }
});

/*CLOUD*/

/*BATTLE*/

/* ---------------------------------------------------------------- start */
load();
(async () => {
  const fromSignIn = /access_token|error_description|refresh_token/.test(location.hash);
  if (!fromSignIn) { if (!location.hash) history.replaceState(null, '', '#shipyard'); render(); }
  await cloudInit();
  checkLinkedUpdates();
  if (fromSignIn || !route()) { history.replaceState(null, '', location.pathname + '#library'); render(); }
  else renderAcct();
  if (['library', 'browse'].includes(route())) render();
})();
}
