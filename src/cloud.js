/* ================================================================ CLOUD (Supabase)
   Optional. Without the library or a connection, the Shipyard works exactly as before.
   Sign-in: email links and Google. Everything a player saves is private until they publish a pack. */
const SB_URL = 'https://ogzfehzggjprrtontwyv.supabase.co';
const SB_KEY = 'sb_publishable_Hsx_Jt50kwtQoUT7HIAp1g_I8RwuhK0';
const cloud = { sb: null, user: null, name: '', packs: new Map(), ready: false, busy: false, browse: { q: '', list: null, err: '' } };
try { if (window.supabase && window.location.protocol.startsWith('http')) cloud.sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } }); } catch (e) { cloud.sb = null; }
const siteBase = () => location.origin + location.pathname;
const cloudErr = e => {
  const m = (e && (e.message || e.error_description || e.msg)) || String(e);
  if (/rate limit/i.test(m)) return 'Too many sign-in emails were sent recently. Try again later, or continue with Google.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Could not reach the Shipyard cloud. Check your connection and try again.';
  if (/JWT|session/i.test(m)) return 'Your sign-in has expired. Sign in again.';
  return m;
};
async function work_(label, fn) {
  if (cloud.busy) { toast('Still working on the last request'); return; }
  cloud.busy = true; const t = label ? toastSticky(label) : null;
  try { return await fn(); } catch (e) { toast(cloudErr(e)); } finally { cloud.busy = false; t && t.remove(); }
}
function toastSticky(text) { const e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = text; document.body.appendChild(e); return e; }
const must = r => { if (r.error) throw r.error; return r.data; };

async function cloudRefresh() {
  cloud.packs = new Map(); cloud.name = '';
  if (!cloud.user) return;
  const uidv = cloud.user.id;
  const [prof, packs, ds] = await Promise.all([
    cloud.sb.from('profiles').select('display_name').eq('id', uidv).maybeSingle(),
    cloud.sb.from('packs').select('id,name,description,visibility,updated_at,published_at,version,changelog').eq('owner', uidv),
    cloud.sb.from('designs').select('pack_id').eq('owner', uidv)]);
  cloud.name = (must(prof) || {}).display_name || 'Commander';
  const counts = {}; for (const r of must(ds)) counts[r.pack_id || ''] = (counts[r.pack_id || ''] || 0) + 1;
  for (const p of must(packs)) cloud.packs.set(p.name, { ...p, count: counts[p.id] || 0 });
  cloud.unfiled = counts[''] || 0;
}
function renderAcct() {
  const el = $('#acct'); if (!el) return;
  if (!cloud.sb) { el.innerHTML = ''; return; }
  el.innerHTML = cloud.user ? `<button class="acctb" data-acct="menu" aria-label="Account: ${esc(cloud.name)}"><span class="dot"></span>${esc(cloud.name || 'Account')}</button>` : `<button class="acctb" data-acct="in">Sign in</button>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-acct]'); if (!b) return; b.dataset.acct === 'in' ? signInDialog() : accountDialog(); });

function signInDialog() {
  const o = modal('Sign in', `<p style="margin:0">An account backs up your library, keeps it in step across devices and lets you publish Faction Packs. The Shipyard works fully without one.</p>
    <button class="btn" id="g-in" style="min-height:46px"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.4 13.5 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4-13.5-9.6l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>Continue with Google</button>
    <div class="or"><span>or</span></div>
    <label class="lab" for="em-in">Email address</label><input id="em-in" type="email" autocomplete="email" placeholder="you@example.com" style="width:100%;min-height:44px;border:1.5px solid var(--rule);background:var(--panel);padding:6px 10px;font-size:16px">
    <button class="btn pri" id="em-go">Email me a sign-in link</button><div id="em-msg"></div>
    <p class="muted" style="margin:0;font-size:13px">Your email address is never shown to other players. Published packs show only your display name.</p>`, [{ label: 'Close' }]);
  $('#g-in', o).onclick = () => work_('Opening Google...', async () => { must(await cloud.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: siteBase() } })); });
  const send = () => {
    const em = $('#em-in', o).value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { $('#em-msg', o).innerHTML = '<div class="msg bad">Enter a full email address.</div>'; return; }
    work_('Sending your sign-in link...', async () => {
      must(await cloud.sb.auth.signInWithOtp({ email: em, options: { emailRedirectTo: siteBase() } }));
      $('#em-msg', o).innerHTML = `<div class="msg ok">Check your inbox for a link from Supabase. Open it in this browser to finish signing in.</div>`;
    }).then(() => {}, () => {});
  };
  $('#em-go', o).onclick = send;
  $('#em-in', o).addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
}

function accountDialog() {
  const packs = [...cloud.packs.values()].sort((a, b) => a.name.localeCompare(b.name));
  const rows = packs.map(p => `<tr><td><b>${esc(p.name)}</b><div class="muted" style="font-size:12.5px">${p.count} design${p.count === 1 ? '' : 's'} · saved ${esc(new Date(p.updated_at).toLocaleDateString('en-GB'))}</div></td><td>${p.visibility === 'public' ? '<span class="tag pub">Public</span>' : '<span class="tag">Private</span>'}</td><td class="r"><button class="btn sm ghost danger" data-cdel="${esc(p.id)}">Delete from cloud</button></td></tr>`).join('');
  const o = modal('Your account', `<div><label class="lab" for="dn">Display name, shown on packs you publish</label><div class="row"><input id="dn" type="text" maxlength="40" value="${esc(cloud.name)}" style="flex:1 1 200px"><button class="btn" id="dn-save">Save name</button></div></div>
    <div><div class="lab" style="margin-bottom:4px">Your packs in the cloud</div>${packs.length ? `<table class="t"><tbody>${rows}</tbody></table>` : '<p class="muted" style="margin:0">Nothing saved yet. Use Back up to cloud, or Save to cloud on a pack in the Library.</p>'}${cloud.unfiled ? `<p class="muted" style="margin:6px 0 0;font-size:13px">Plus ${cloud.unfiled} design${cloud.unfiled === 1 ? '' : 's'} with no faction.</p>` : ''}</div>
    <div class="row"><button class="btn" id="bk">Back up everything</button><button class="btn" id="rs">Restore from cloud</button></div>
    <p class="muted" style="margin:0;font-size:13px">Signed in as ${esc(cloud.user.email || 'Google account')}. Only you can see this.</p>`,
    [{ label: 'Sign out', cls: 'danger', fn: () => { work_('', async () => { await cloud.sb.auth.signOut(); toast('Signed out'); }); } }, { label: 'Close' }], true);
  $('#dn-save', o).onclick = () => work_('Saving...', async () => {
    const v = $('#dn', o).value.trim(); if (!v) { toast('Enter a display name'); return; }
    must(await cloud.sb.from('profiles').update({ display_name: v.slice(0, 40) }).eq('id', cloud.user.id));
    cloud.name = v.slice(0, 40); renderAcct(); toast('Display name saved');
  });
  $('#bk', o).onclick = () => { o.remove(); backupAll(); };
  $('#rs', o).onclick = () => { o.remove(); restoreDialog(); };
  o.addEventListener('click', e => {
    const b = e.target.closest('[data-cdel]'); if (!b) return;
    const p = packs.find(x => x.id === b.dataset.cdel);
    confirmBox('Delete from cloud?', `Delete <b>${esc(p.name)}</b> and its ${p.count} design${p.count === 1 ? '' : 's'} from the cloud? Your library in this browser keeps its copy.${p.visibility === 'public' ? ' Players who already imported it keep their copies.' : ''}`, 'Delete from cloud', () => {
      work_('Deleting...', async () => { must(await cloud.sb.from('packs').delete().eq('id', p.id)); await cloudRefresh(); o.remove(); toast(`${p.name} deleted from the cloud`); render(); });
    });
  });
}

function designRow(d, packId) {
  const r = B.analyse(d, d.squad), o = clone(d); delete o.sample;
  return { pack_id: packId, name: (d.name || 'Unnamed').slice(0, 80), ship_class: r.cls.name, mass: Math.min(10000, d.mass | 0), points: Math.min(100000, r.pts | 0), data: o };
}
async function uploadGroup(fac) {
  const sb = cloud.sb, me = cloud.user.id;
  const ds = store.designs.filter(d => fac ? !d.link && d.faction === fac : d.link || !d.faction);
  let packId = null;
  if (fac) {
    let p = cloud.packs.get(fac);
    if (!p) p = must(await sb.from('packs').insert({ name: fac.slice(0, 80), rules_version: BFC.RULES_VERSION }).select('id,name,description,visibility,updated_at,published_at,version,changelog').single());
    else must(await sb.from('packs').update({ rules_version: BFC.RULES_VERSION }).eq('id', p.id));
    packId = p.id;
  }
  let del = sb.from('designs').delete().eq('owner', me);
  del = packId ? del.eq('pack_id', packId) : del.is('pack_id', null);
  must(await del);
  if (ds.length) must(await sb.from('designs').insert(ds.map(d => designRow(d, packId))));
  return packId;
}
function savePack(fac) {
  const p = cloud.packs.get(fac);
  if (p && p.visibility === 'public') return updatePublishedDialog(fac);
  return work_(`Saving ${fac} to the cloud...`, async () => { await uploadGroup(fac); await cloudRefresh(); render(); toast(`${fac} saved to the cloud`); });
}
function updatePublishedDialog(fac) {
  const p = cloud.packs.get(fac);
  modal(`Update ${fac}`, `<p style="margin:0">Players linked to <b>${esc(fac)}</b> receive this update the next time they open the Shipyard, as version ${p.version + 1}. Ships they use in fleets update too.</p>
    <label class="lab" for="clog">What changed (shown to players)</label><textarea id="clog" rows="3" maxlength="2000" style="font-family:inherit;font-size:15px" placeholder="e.g. New Vigilant escort carrier; Talon lances raised to 12"></textarea>`,
    [{ label: 'Cancel' }, { label: 'Send update', cls: 'pri', fn: o => {
      const note = $('#clog', o).value.trim().slice(0, 2000);
      work_(`Updating ${fac}...`, async () => { const id = await uploadGroup(fac); must(await cloud.sb.from('packs').update({ version: p.version + 1, changelog: note }).eq('id', id)); await cloudRefresh(); render(); toast(`${fac} updated to version ${p.version + 1}`); });
    } }]);
}
function backupAll() {
  return work_('Backing up your library...', async () => {
    const groups = [...new Set(['', ...store.designs.filter(d => !d.link).map(d => d.faction || '')])];
    for (const g of groups) await uploadGroup(g);
    must(await cloud.sb.from('fleets').delete().eq('owner', cloud.user.id));
    if (store.fleets.length) must(await cloud.sb.from('fleets').insert(store.fleets.map(f => ({ name: (f.name || 'Fleet').slice(0, 120), data: clone(f) }))));
    await cloudRefresh(); render();
    toast(`Backed up ${store.designs.length} designs and ${store.fleets.length} fleets`);
  });
}
function restoreDialog() {
  confirmBox('Restore from cloud?', 'Bring your cloud designs and fleets into this browser. Designs and fleets already here with the same identity are replaced by the cloud copy; everything else here stays.', 'Restore', () => {
    work_('Restoring from the cloud...', async () => {
      const me = cloud.user.id;
      const [packs, ds, fl] = await Promise.all([cloud.sb.from('packs').select('id,name').eq('owner', me), cloud.sb.from('designs').select('pack_id,data').eq('owner', me), cloud.sb.from('fleets').select('data').eq('owner', me)]);
      const names = Object.fromEntries(must(packs).map(p => [p.id, p.name]));
      let nd = 0, nf = 0;
      for (const row of must(ds)) {
        const d = normDesign({ ...row.data, faction: row.pack_id ? names[row.pack_id] || '' : '' });
        const i = store.designs.findIndex(x => x.id === d.id);
        if (i >= 0) store.designs[i] = d; else store.designs.push(d); nd++;
      }
      for (const row of must(fl)) {
        const f = row.data; if (!f || !f.id) continue;
        f.units = (f.units || []).filter(u => byId(u.design));
        const i = store.fleets.findIndex(x => x.id === f.id);
        if (i >= 0) store.fleets[i] = f; else store.fleets.push(f); nf++;
      }
      persist(); render(); toast(`Restored ${nd} designs and ${nf} fleets`);
    });
  }, false);
}
function publishDialog(fac) {
  const p = cloud.packs.get(fac), n = store.designs.filter(d => d.faction === fac).length;
  const o = modal(`Publish ${fac}`, `<p style="margin:0">Anyone can browse and import the ${n} design${n === 1 ? '' : 's'} in <b>${esc(fac)}</b>, shown under your display name <b>${esc(cloud.name)}</b>. Your latest changes are saved to the cloud first. You can make it private again at any time; players who already imported it keep their copies.</p>
    <label class="lab" for="pdesc">Description (optional)</label><textarea id="pdesc" rows="4" maxlength="2000" style="font-family:inherit;font-size:15px" placeholder="Setting, play style, or what the fleet is good at">${esc(p ? p.description : '')}</textarea>`,
    [{ label: 'Cancel' }, { label: 'Publish', cls: 'pri', fn: o => {
      const desc = $('#pdesc', o).value.trim().slice(0, 2000);
      work_(`Publishing ${fac}...`, async () => {
        const id = await uploadGroup(fac), prev = cloud.packs.get(fac);
        const upd = { visibility: 'public', description: desc };
        if (prev && prev.published_at) { upd.version = prev.version + 1; upd.changelog = 'Published again'; }
        must(await cloud.sb.from('packs').update(upd).eq('id', id));
        await cloudRefresh(); render(); toast(`${fac} is now public`);
      });
    } }]);
}
function unpublish(fac) {
  const p = cloud.packs.get(fac);
  work_('Making it private...', async () => { must(await cloud.sb.from('packs').update({ visibility: 'private' }).eq('id', p.id)); await cloudRefresh(); render(); toast(`${fac} is private again`); });
}
/* Library: pack header controls and toolbar line, filled in by renderLib. */
function cloudPackControls(fac) {
  if (!cloud.sb || !cloud.user || !fac) return '';
  const p = cloud.packs.get(fac);
  const st = p ? (p.visibility === 'public' ? '<span class="tag pub">Public</span>' : '<span class="tag">In cloud, private</span>') : '<span class="tag muted">Not in cloud</span>';
  return `${st}<button class="btn sm" data-cl="save" data-f="${esc(fac)}">${p ? 'Update cloud copy' : 'Save to cloud'}</button>` +
    (p && p.visibility === 'public' ? `<button class="btn sm" data-cl="unpub" data-f="${esc(fac)}">Make private</button>` : `<button class="btn sm" data-cl="pub" data-f="${esc(fac)}">Publish</button>`);
}
function cloudLibBar() {
  if (!cloud.sb) return '';
  if (!cloud.user) return `<div class="cloudbar"><span>Sign in to back up your library, use it on other devices and publish Faction Packs.</span><button class="btn sm" data-acct="in">Sign in</button></div>`;
  return `<div class="cloudbar"><span>Signed in as <b>${esc(cloud.name)}</b>. Your designs here are saved in this browser; save them to the cloud to keep them safe.</span><button class="btn sm" data-cl="backup">Back up to cloud</button><button class="btn sm" data-cl="restore">Restore from cloud</button></div>`;
}
view.addEventListener('click', e => {
  if (route() !== 'library') return;
  const t = e.target.closest('[data-cl]'); if (!t) return;
  const a = t.dataset.cl, f = t.dataset.f;
  if (a === 'save') savePack(f); else if (a === 'pub') publishDialog(f); else if (a === 'unpub') unpublish(f);
  else if (a === 'backup') backupAll(); else if (a === 'restore') restoreDialog();
});

/* ---------------------------------------------------------------- Browse public packs */
async function loadBrowse() {
  // Shows what it has at once (official packs, last player list), then refreshes the player list.
  const b = cloud.browse, seq = b.seq = (b.seq || 0) + 1;
  b.err = ''; renderBrowse();
  let list = [], err = '';
  try {
    let q = cloud.sb.from('public_packs').select('id,name,description,rules_version,published_at,updated_at,author,design_count').order('name').limit(60);
    const term = b.q.replace(/[%_\\,()*]/g, ' ').trim();
    if (term) q = q.ilike('name', `%${term}%`);
    list = must(await q);
  } catch (e) { err = cloudErr(e); }
  if (seq !== b.seq) return;
  b.list = list; b.err = err;
  if (route() === 'browse') renderBrowse();
}
function packDesignsModal(title, byline, designs, onImport, description) {
  const ds = designs.map(d => normDesign(d));
  const o = modal(title, `${description ? `<p class="pdesc">${esc(description)}</p>` : ''}<p class="muted" style="margin:0">${byline} Points and displays are worked out by your Shipyard from each design.</p>
    <table class="t"><thead><tr><th>Design</th><th>Class</th><th class="r">Mass</th><th class="r">Points</th><th></th></tr></thead><tbody>${ds.map((d, i) => { const r = B.analyse(d, d.squad);
      return `<tr><td><b>${esc(d.name)}</b>${r.errors.length ? '<span class="tag bad">Illegal</span>' : ''}<div class="muted" style="font-size:12px">${esc(weaponSummary(d))}</div>${optTags(d)}</td><td>${esc(d.type || r.cls.name)}</td><td class="r">${d.mass}</td><td class="r pts-c">${r.escort ? sqGrid(d, { sel: d.squad }) : `<b>${r.pts}</b>`}</td><td class="r"><button class="btn sm" data-pv="${i}">Display</button></td></tr>`; }).join('')}</tbody></table><div id="pvbox"></div>`,
    [{ label: 'Close' }, { label: 'Import pack', cls: 'pri', fn: () => { onImport(); } }], true);
  o.addEventListener('click', ev => { const b = ev.target.closest('[data-pv]'); if (!b) return; const d = ds[+b.dataset.pv]; $('#pvbox', o).innerHTML = `<div class="paper"><div class="paperfit">${SSD.card(d, { n: d.squad })}</div></div>`; fitPaper(); $('#pvbox', o).scrollIntoView({ block: 'nearest' }); });
}
/* Official packs in alphabetical order. Browse buttons refer to packs by their place in this list. */
let _offi = null;
function officialPacks() { if (!_offi) _offi = (typeof BFC_OFFICIAL !== 'undefined' ? BFC_OFFICIAL : []).slice().sort((a, b) => a.name.localeCompare(b.name)); return _offi; }
function renderBrowse() {
  const b = cloud.browse, offi = officialPacks();

  const linkedVer = key => { const d = store.designs.find(x => x.link && x.link.key === key); return d ? d.link.version : 0; };
  let o = `<div class="row" style="justify-content:space-between"><h1>Browse Faction Packs</h1></div>
    <p class="muted" style="margin:6px 0 4px">Import a pack to link it to your library. You can print its ships and build fleets with them, and you receive the author's updates automatically. Clone a ship to make your own version.</p>
    <section class="bsec"><div class="packhd"><h2>Official Faction Packs</h2><span class="muted">From the Battlefleet Commander rulebooks</span></div>
    <div class="cards">${offi.map((p, i) => { const fl = (p.fleets || []).length;
      return `<article class="card official"><h2>${esc(p.name)}<span class="tag off">Official</span></h2><div class="muted" style="font-size:13px">${p.designs.length} design${p.designs.length === 1 ? '' : 's'}${fl ? ` · ${fl} sample fleet${fl > 1 ? 's' : ''}` : ''} · rules v${esc(p.rules_version || '1.0')}</div>
      ${p.description ? `<p class="desc">${esc(p.description)}</p>` : ''}<div class="row" style="margin-top:auto"><button class="btn sm" data-of="view" data-i="${i}">View designs</button>${linkedVer('off:' + p.id) ? `<span class="tag pub">In your library</span><button class="btn sm" data-of="sync" data-i="${i}">Check for updates</button>` : `<button class="btn sm pri" data-of="imp" data-i="${i}">Import</button>`}</div></article>`; }).join('')}</div></section>
    <section class="bsec"><div class="packhd"><h2>Player Created Faction Packs</h2><span class="muted">Published by other players; not checked by the Battlefleet Commander team</span></div>`;
  if (!cloud.sb) { view.innerHTML = o + `<div class="empty">Player packs need the Shipyard cloud, which is not available here. Open the Shipyard at its own address to see them.</div></section>`; return; }
  o += `<div class="lbar" style="margin-top:4px"><div class="grow"><label class="lab" for="bq">Search player packs</label><input id="bq" type="text" value="${esc(b.q)}" placeholder="Pack name"></div><div><button class="btn" id="bgo">Search</button></div></div>`;
  if (b.err) o += `<div class="msg bad">${esc(b.err)}</div>`;
  if (b.list == null) o += `<div class="empty">Loading player packs...</div>`;
  else if (!b.list.length && !b.err) o += `<div class="empty">${b.q ? 'No player packs match that search.' : 'No players have published a pack yet. Publish one from your Library to be the first.'}</div>`;
  else o += `<div class="cards">${b.list.map(p => { const mine = [...cloud.packs.values()].some(x => x.id === p.id);
    return `<article class="card"><h2>${esc(p.name)}${mine ? '<span class="tag pub">Yours</span>' : ''}</h2><div class="muted" style="font-size:13px">by ${esc(p.author)} · ${p.design_count} design${p.design_count == 1 ? '' : 's'} · rules v${esc(p.rules_version)} · ${esc(new Date(p.published_at || p.updated_at).toLocaleDateString('en-GB'))}</div>
      ${p.description ? `<p class="desc">${esc(p.description)}</p>` : ''}<div class="row" style="margin-top:auto"><button class="btn sm" data-bw="view" data-id="${esc(p.id)}">View designs</button>${linkedVer('pub:' + p.id) ? '<span class="tag pub">In your library</span>' : `<button class="btn sm pri" data-bw="imp" data-id="${esc(p.id)}">Import</button>`}${cloud.user && !mine ? `<button class="btn sm ghost" data-bw="rep" data-id="${esc(p.id)}">Report</button>` : ''}</div></article>`; }).join('')}</div>`;
  view.innerHTML = o + '</section>';
  const go = () => { b.q = $('#bq').value; loadBrowse(); };
  $('#bgo').onclick = go; $('#bq').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
}
view.addEventListener('click', e => {
  if (route() !== 'browse') return;
  const t = e.target.closest('[data-of]'); if (!t) return;
  const p = officialPacks()[+t.dataset.i]; if (!p) return;
  if (t.dataset.of === 'sync') { checkLinkedUpdates({ loud: true, force: true }); return; }
  const imp = () => linkImport(officialMeta(p), p.designs, p.fleets);
  if (t.dataset.of === 'view') packDesignsModal(p.name, 'Official Faction Pack.', p.designs, imp, p.description); else imp();
});
async function fetchPackDesigns(id) {
  return must(await cloud.sb.from('designs').select('id,name,ship_class,mass,points,data').eq('pack_id', id).order('mass'));
}
view.addEventListener('click', e => {
  if (route() !== 'browse') return;
  const t = e.target.closest('[data-bw]'); if (!t) return;
  const p = (cloud.browse.list || []).find(x => x.id === t.dataset.id); if (!p) return;
  if (t.dataset.bw === 'view') work_('Loading designs...', async () => {
    const rows = await fetchPackDesigns(p.id);
    packDesignsModal(p.name, `by ${esc(p.author)}.`, rows.map(r => r.data), () => importPublic(p, rows), p.description);
  });
  else if (t.dataset.bw === 'imp') work_('Loading designs...', async () => { importPublic(p, await fetchPackDesigns(p.id)); });
  else if (t.dataset.bw === 'rep') {
    modal(`Report ${p.name}`, `<p style="margin:0">Tell the Shipyard's owner what is wrong with this pack. Reports are private.</p><label class="lab" for="rr">Reason</label><textarea id="rr" rows="4" maxlength="1000" style="font-family:inherit;font-size:15px"></textarea>`,
      [{ label: 'Cancel' }, { label: 'Send report', cls: 'pri', fn: o => { const r = $('#rr', o).value.trim(); if (!r) return false;
        work_('Sending...', async () => { const res = await cloud.sb.from('reports').insert({ pack_id: p.id, reason: r }); if (res.error && /duplicate/i.test(res.error.message)) { toast('You have already reported this pack'); return; } must(res); toast('Report sent. Thank you.'); }); } }]);
  }
});
function importPublic(p, rows) { linkImport(playerMeta(p), rows.map(r => r.data), []); }

/* ---------------------------------------------------------------- start-up */
async function cloudInit() {
  if (!cloud.sb) return;
  const h = location.hash;
  const params = new URLSearchParams(h.replace(/^#/, ''));
  if (params.get('error_description')) setTimeout(() => toast('Sign-in failed: ' + params.get('error_description').replace(/\+/g, ' ')), 300);
  try { const { data } = await cloud.sb.auth.getSession(); cloud.user = data.session ? data.session.user : null; } catch (e) { cloud.user = null; }
  try { await cloudRefresh(); } catch (e) { }
  cloud.ready = true;
  // a join link opened while already signed in: go straight to the game it names
  if (cloud.user && typeof onlineCheckLink === 'function') { let pend = null; try { pend = localStorage.getItem(JOIN_KEY); } catch (e) { } if (pend) { if (route() !== 'battle') nav('battle'); else { renderBattle(); onlineCheckLink(); } } }
  cloud.sb.auth.onAuthStateChange((ev, session) => {
    const before = cloud.user && cloud.user.id, now = session ? session.user : null;
    cloud.user = now;
    if ((now && now.id) === before && ev !== 'USER_UPDATED') return;
    setTimeout(async () => { try { await cloudRefresh(); } catch (e) { } renderAcct(); if (['library', 'browse'].includes(route())) render(); if (typeof bcloud !== 'undefined') { bcloud.list = null; ON.list = null; let pend = null; try { pend = localStorage.getItem(JOIN_KEY); } catch (e) { } if (now && pend && route() !== 'battle') nav('battle'); else if (route() === 'battle') { renderBattle(); onlineCheckLink(); } } if (ev === 'SIGNED_IN' && now) toast(`Signed in as ${cloud.name}`); }, 0);
  });
}
