/* ================================================================ LINKED PACKS
   An imported Faction Pack stays linked to its source and receives the author's updates.
   Linked ships cannot be edited (clone one to make your own variant). Official packs are
   always linked; a player-made pack can be detached, which freezes it as the player's own.
   Each linked ship keeps the id "<link key>::<source id>", so fleets follow every update. */
const linkKey = (kind, id) => (kind === 'official' ? 'off:' : 'pub:') + id;
const linkedDesigns = key => store.designs.filter(d => d.link && d.link.key === key);
const linkedKeys = () => [...new Set(store.designs.filter(d => d.link).map(d => d.link.key))];
const usedInFleets = id => store.fleets.some(f => f.units.some(u => u.design === id));
const officialMeta = p => ({ key: linkKey('official', p.id), kind: 'official', pack: p.id, name: p.name, author: 'Battlefleet Commander', version: p.pack_version || 1, changelog: p.changelog || '' });
const playerMeta = p => ({ key: linkKey('player', p.id), kind: 'player', pack: p.id, name: p.name, author: p.author || 'a player', version: p.version || 1, changelog: p.changelog || '' });

/* A ship's content without its link details, to tell real changes from version bumps. */
const shipKey = d => { const x = normDesign(clone(d)); delete x.link; delete x.srcId; delete x.notes; return JSON.stringify(x); };
/* Bring a linked pack's ships in line with its source. Returns what changed, for the notice. */
function applyLinked(meta, srcDesigns) {
  const old = new Map(linkedDesigns(meta.key).map(d => [d.srcId, d]));
  const res = { added: [], changed: [], withdrawn: [], removed: [] }, seen = new Set();
  for (const raw of srcDesigns) {
    const srcId = String(raw.id || raw.name || uid()).slice(0, 40);
    if (seen.has(srcId)) continue; seen.add(srcId);
    const d = normDesign({ ...raw, id: `${meta.key}::${srcId}`, faction: meta.name, sample: false, srcId,
      link: { key: meta.key, kind: meta.kind, pack: meta.pack, name: meta.name, author: meta.author, version: meta.version } });
    const prev = old.get(srcId);
    if (prev) {
      const a = B.analyse(prev, prev.squad).pts, b = B.analyse(d, d.squad).pts;
      if (shipKey(prev) !== shipKey(d)) res.changed.push(a !== b ? `${d.name} ${a} to ${b} pts` : d.name);
      store.designs[store.designs.indexOf(prev)] = d;
    } else { store.designs.push(d); res.added.push(d.name); }
  }
  for (const [srcId, prev] of old) {
    if (seen.has(srcId)) continue;
    if (usedInFleets(prev.id)) { if (!prev.link.withdrawn) res.withdrawn.push(prev.name); prev.link = { ...prev.link, withdrawn: true, version: meta.version, author: meta.author, name: meta.name }; }
    else { store.designs.splice(store.designs.indexOf(prev), 1); res.removed.push(prev.name); }
  }
  return res;
}

/* First import of a pack, or an import of a pack already linked (which simply resyncs it). */
function linkImport(meta, designs, fleets) {
  const already = linkedDesigns(meta.key).length > 0;
  const legacy = store.designs.filter(d => !d.link && d.faction === meta.name);
  const go = replaceLegacy => {
    applyLinked(meta, designs);
    let swapped = 0, nf = 0;
    if (replaceLegacy) for (const old of legacy) {
      const nd = linkedDesigns(meta.key).find(x => x.name === old.name); if (!nd) continue;
      for (const f of store.fleets) for (const u of f.units) if (u.design === old.id) u.design = nd.id;
      store.designs.splice(store.designs.indexOf(old), 1); swapped++;
    }
    if (!already) for (const f of fleets || []) {
      if (store.fleets.some(x => x.name === f.name)) continue;
      const units = (f.units || []).map(u => ({ design: `${meta.key}::${String(u.design).slice(0, 40)}`, n: u.n || 1, q: u.q || 'regular' })).filter(u => byId(u.design));
      if (units.length) { store.fleets.push({ id: uid(), name: String(f.name).slice(0, 120), player: '', limit: f.limit || 1500, morale: !!f.morale, units }); nf++; }
    }
    persist();
    toast(already ? `${meta.name} is up to date` : `${meta.name} linked to your library${nf ? ` with ${nf} sample fleet${nf > 1 ? 's' : ''}` : ''}${swapped ? `; ${swapped} older cop${swapped > 1 ? 'ies' : 'y'} replaced` : ''}`);
    ui.libFac = ''; nav('library');
  };
  const same = legacy.filter(o => designs.some(n => n.name === o.name)).length;
  if (!already && same) modal(`Import ${meta.name}`, `<p style="margin:0">Your library already has ${same} unlinked design${same > 1 ? 's' : ''} in a pack called <b>${esc(meta.name)}</b> with the same names, probably from an earlier import. Replace them with the linked ships? Fleets that use them switch over automatically.</p>`,
    [{ label: 'Cancel' }, { label: 'Keep both', fn: () => go(false) }, { label: 'Replace with linked', cls: 'pri', fn: () => go(true) }]);
  else go(false);
}

/* Check every linked pack against its source; official packs need no network. */
async function checkLinkedUpdates(opts = {}) {
  const notes = [];
  const note = (meta, from, res, extra) => {
    const parts = [];
    if (res.changed.length) parts.push('Updated: ' + res.changed.join(', '));
    if (res.added.length) parts.push('New: ' + res.added.join(', '));
    if (res.removed.length) parts.push('Removed: ' + res.removed.join(', '));
    if (res.withdrawn.length) parts.push('Withdrawn by the author, kept because your fleets use them: ' + res.withdrawn.join(', '));
    notes.push({ name: meta.name, by: meta.kind === 'official' ? 'Official' : `by ${meta.author}`, from, to: meta.version, changelog: meta.changelog, parts, extra });
  };
  for (const p of officialPacks()) {
    const meta = officialMeta(p), ds = linkedDesigns(meta.key);
    if (!ds.length || ds.every(d => d.link.version === meta.version)) continue;
    const from = ds[0].link.version; note(meta, from, applyLinked(meta, p.designs));
  }
  const keys = linkedKeys().filter(k => k.startsWith('pub:'));
  if (keys.length && cloud.sb) {
    try {
      const ids = keys.map(k => k.slice(4));
      const rows = must(await cloud.sb.from('public_packs').select('id,name,author,version,changelog').in('id', ids));
      for (const k of keys) {
        const ds = linkedDesigns(k), row = rows.find(r => r.id === k.slice(4));
        if (!row) {
          if (!ds[0].link.unpublished) { for (const d of ds) d.link = { ...d.link, unpublished: true }; notes.push({ name: ds[0].link.name, by: `by ${ds[0].link.author}`, parts: ['The author no longer publishes this pack. Your copy stays in your library; detach it to keep it as your own.'] }); }
          continue;
        }
        if (ds[0].link.unpublished) for (const d of ds) d.link = { ...d.link, unpublished: false };
        if (row.version === ds[0].link.version && !opts.force) continue;
        const meta = playerMeta(row), from = ds[0].link.version;
        const src = must(await cloud.sb.from('designs').select('data').eq('pack_id', row.id));
        note(meta, from, applyLinked(meta, src.map(r => r.data)));
      }
    } catch (e) { if (opts.loud) toast(cloudErr(e)); }
  }
  if (notes.length) { persist(); if (['library', 'fleets', 'browse'].includes(route())) render(); updateNotice(notes); }
  else if (opts.loud) toast('Every linked pack is up to date');
  linkState.checked = Date.now();
}
const linkState = { checked: 0 };
function updateNotice(notes) {
  modal('Faction Pack updates', notes.map(n => `<div class="upd"><h2>${esc(n.name)} <span class="muted" style="font-weight:600;text-transform:none;letter-spacing:0">${esc(n.by)}${n.to ? ` · version ${n.from} to ${n.to}` : ''}</span></h2>
    ${n.changelog ? `<p class="clog">${esc(n.changelog)}</p>` : ''}${n.parts.length ? `<ul>${n.parts.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:4px 0 0">No ship changes.</p>'}</div>`).join('') +
    (notes.some(n => n.to) ? `<p class="muted" style="margin:0;font-size:13px">Fleets that use these ships now use the updated versions. Check the Fleets tab for any fleet now over its game size.</p>` : ''), [{ label: 'Got it', cls: 'pri' }], true);
}

/* Library: header controls for a linked pack. */
function linkedPackControls(key) {
  const ds = linkedDesigns(key), l = ds[0].link;
  return `<span class="tag ${l.kind === 'official' ? 'off' : 'pub'}">Linked${l.kind === 'official' ? ', official' : ''}</span><span class="muted" style="font-size:13px">${l.kind === 'official' ? '' : `by ${esc(l.author)} · `}version ${l.version}</span>${l.unpublished ? '<span class="tag bad">No longer published</span>' : ''}` +
    `<button class="btn sm" data-lk="check" data-k="${esc(key)}">Check for updates</button>` + (l.kind === 'player' ? `<button class="btn sm" data-lk="detach" data-k="${esc(key)}">Detach</button>` : '') + `<button class="btn sm ghost danger" data-lk="remove" data-k="${esc(key)}">Remove</button>`;
}
view.addEventListener('click', e => {
  if (route() !== 'library') return;
  const t = e.target.closest('[data-lk]'); if (!t) return;
  const key = t.dataset.k, ds = linkedDesigns(key); if (!ds.length) return;
  const l = ds[0].link;
  if (t.dataset.lk === 'check') { checkLinkedUpdates({ loud: true, force: true }); return; }
  if (t.dataset.lk === 'detach') confirmBox(`Detach ${l.name}?`, `Your ${ds.length} ${esc(l.name)} ship${ds.length > 1 ? 's' : ''} become your own designs: you can edit them, and they stop receiving ${esc(l.author)}'s updates. Fleets keep using them. To link again later, import the pack from Browse.`, 'Detach', () => {
    for (const d of ds) { delete d.link; delete d.srcId; }
    persist(); render(); toast(`${l.name} detached; the ships are now yours to edit`);
  }, false);
  if (t.dataset.lk === 'remove') {
    const inFleets = ds.filter(d => usedInFleets(d.id)).length;
    confirmBox(`Remove ${l.name}?`, `Remove the ${ds.length} linked ship${ds.length > 1 ? 's' : ''} from your library?${inFleets ? ` ${inFleets} of them ${inFleets > 1 ? 'are' : 'is'} used in your fleets; those units will be removed from the fleets.` : ''} You can import the pack again from Browse at any time.`, 'Remove', () => {
      const ids = new Set(ds.map(d => d.id));
      store.designs = store.designs.filter(d => !ids.has(d.id));
      for (const f of store.fleets) f.units = f.units.filter(u => !ids.has(u.design));
      persist(); render(); toast(`${l.name} removed`);
    });
  }
});
