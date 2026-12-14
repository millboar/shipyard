/* Ship display (SSD) renderer in the Fleet Manual's Figure 2-1 style. Returns HTML strings for 672px-wide cards. */
const SSD = (() => {
  const B = BFC;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ARC_PATHS = {
    fore: 'M14 14 L5.5 5.5 A12 12 0 0 1 22.5 5.5 Z', port: 'M14 14 L5.5 5.5 A12 12 0 0 0 5.5 22.5 Z',
    stbd: 'M14 14 L22.5 5.5 A12 12 0 0 1 22.5 22.5 Z', aft: 'M14 14 L5.5 22.5 A12 12 0 0 0 22.5 22.5 Z',
    spinal: 'M14 14 L9.4 2.9 A12 12 0 0 1 18.6 2.9 Z',
  };
  function glyph(g, size = 24) {
    const ring = (fill) => `<circle cx="14" cy="14" r="12" fill="${fill}" stroke="#777777" stroke-width="1"></circle>`;
    if (g.arcs && g.arcs.length === 4) return `<svg width="${size}" height="${size}" viewBox="0 0 28 28" aria-label="All arcs">${ring('#111111')}</svg>`;
    const parts = g.spinal ? ['spinal'] : (g.arcs || []);
    const paths = parts.map(p => `<path d="${ARC_PATHS[p]}" fill="#111111"></path>`).join('');
    const dot = g.charged ? '<circle cx="14" cy="14" r="3.2" fill="#FFFFFF" stroke="#111111" stroke-width="1.5"></circle>' : '';
    return `<svg width="${size}" height="${size}" viewBox="0 0 28 28" aria-label="${parts.join(' ') || 'no'} arc">${ring('none')}${paths}${dot}</svg>`;
  }
  function icon(kind, s) {
    if (kind === 'crew') return `<circle cx="${s / 2}" cy="${s * 0.34}" r="${s * 0.13}" fill="#111111"></circle><path d="M${s * 0.24} ${s * 0.8} Q${s * 0.24} ${s * 0.5} ${s / 2} ${s * 0.5} Q${s * 0.76} ${s * 0.5} ${s * 0.76} ${s * 0.8} Z" fill="#111111"></path>`;
    if (kind === 'marine') return `<path d="M${s / 2} ${s * 0.18} L${s * 0.76} ${s * 0.28} L${s * 0.76} ${s * 0.5} Q${s * 0.76} ${s * 0.74} ${s / 2} ${s * 0.84} Q${s * 0.24} ${s * 0.74} ${s * 0.24} ${s * 0.5} L${s * 0.24} ${s * 0.28} Z" fill="#111111"></path>`;
    return '';
  }
  const iconSvg = (k, s) => `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true" style="display:block">${icon(k, s)}</svg>`;
  const abox = s => `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true" style="display:block"><rect x="0.75" y="0.75" width="${s - 1.5}" height="${s - 1.5}" fill="#FFFFFF" stroke="#111111" stroke-width="1.5" stroke-dasharray="3 2"></rect><path d="M${s * 0.3} ${s * 0.7} L${s * 0.7} ${s * 0.3}" stroke="#9A9A9A" stroke-width="1"></path></svg>`;
  const ablRow = (n, size, labelMin) => n ? `<div class="sd-row"><span class="sd-l" style="min-width:${labelMin}px">Ablative</span><div class="sd-boxes">${Array.from({ length: n }, () => abox(size)).join('')}</div><span class="sd-note" style="margin-left:auto">Mark first; no crew, no repair</span></div>` : '';
  const CRIP = '#E6E6E6';
  const cripKey = '<span class="sd-cripkey"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style="display:block"><rect x="0.75" y="0.75" width="10.5" height="10.5" fill="#E6E6E6" stroke="#111111" stroke-width="1.5"></rect></svg><span class="sd-l">Crippled when only shaded boxes are left</span></span>';   // shaded structure boxes: the ship is crippled once only these are left (half its points in VP)
  const box = (s, ic, shade) => `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true" style="display:block"><rect x="0.75" y="0.75" width="${s - 1.5}" height="${s - 1.5}" fill="${shade ? CRIP : '#FFFFFF'}" stroke="#111111" stroke-width="1.5"></rect>${ic ? icon(ic, s) : ''}</svg>`;
  const track = (S, AF) => { const o = []; for (let b = S; b >= 1; b--) o.push(Math.floor(AF * b / S)); return o; };
  const crits = () => '<div class="sd-crit">' + ['COMMAND', 'TARGETING', 'POWER', 'DRIVES', 'SHIELDS', 'FIRE'].map(c => `<span><span class="sd-cb"></span>${c}</span>`).join('') + '</div>';

  // crip: shade from the box that cripples the ship (it has then lost at least half its structure) to the end
  function structBoxes(S, marines, size, crip = true) {
    let marinesLeft = marines, out = '';
    const icons = [];
    for (let i = S; i >= 1; i--) {
      let ic = (S - i) % 4 === 0 ? 'crew' : null;
      if (!ic && (S - i) % 4 === 2 && marinesLeft > 0) { ic = 'marine'; marinesLeft--; }
      icons[i] = ic;
    }
    const from = Math.ceil(S / 2) + 1;
    for (let i = 1; i <= S; i++) out += box(size, icons[i], crip && i >= from);
    return `<div class="sd-boxes">${out}</div>`;
  }
  function legend(marines, size = 20) {
    const item = (k, t) => `<span class="sd-leg">${iconSvg(k, size)}<span class="sd-l">${t}</span></span>`;
    return `<div class="sd-legend">${item('crew', 'Crew team')}${marines ? item('marine', 'Marine team') : ''}</div>`;
  }
  const strip = cells => `<div class="sd-strip" style="grid-template-columns:${cells.map(([a]) => a.length > 16 ? '1.45fr' : '1fr').join(' ')}">${cells.map(([a, b]) => `<div class="sd-cell"><div class="sd-l">${a}</div><div class="sd-v">${b}</div></div>`).join('')}</div>`;

  /* One-line reminders of each weapon's special rules, printed under its name. */
  const BRIEF = {
    beam: '', kinetic: 'Shields -1', massdriver: 'Ignores shields; agile, fast x2', lance: 'Armour -1; higher die is hull',
    plasma: '', scatter: 'Escort, fast bonuses don\'t count', ion: 'Shields -1; stun per hull box, max 3',
    disruptor: 'Hull die hits weapons instead', graviton: 'Damage pushes 2" or turns 45°', thermal: 'Hull die 5 or 6 starts a fire',
    siege: 'Blast 2"; never combines fire', torpedo: 'Reload; never combines fire', swarm: 'Point defence at half; reload',
    missile: 'Salvo next turn; ignores shields', smart: 'Salvo; only decoys intercept', nuclear: 'One shot; double AF; blast 2"',
    mine: 'Drops mines; up to 3 at once', flak: 'Intercepts within 6"; not ships', pd: 'Intercepts; no fire control',
  };
  function weaponRows(h, mult) {
    const rows = h.groups.map(g => {
      let sub = g.mount.label;
      const charged = g.mount.key === 'charged';
      if (charged) sub += ' · fires alternate turns';
      if (g.type === 'flak') sub = 'All round';
      if (g.type === 'mine') sub = 'Astern';
      return { name: g.W.name, sub, rule: BRIEF[g.type] || '', glyph: g.mount.glyph, bands: B.bands(g.type), af: g.af * mult, k: charged ? 2 : 1, oneShot: g.type === 'nuclear' };
    });
    if (h.pd) rows.push({ name: 'Point defence', sub: 'All round', rule: BRIEF.pd, glyph: { arcs: B.ARCS }, bands: B.bands('pd'), af: h.pd * mult, k: 1 });
    return rows;
  }
  /* The weapons track; split into bands when there are too many columns for the page. */
  function wgrid(S, rows, labelW, compact) {
    const bands = S <= 20 ? 1 : Math.ceil(S / 16);
    const per = Math.ceil(S / bands);
    const bs = S <= 12 ? 20 : S <= 16 ? 18 : 16;
    /* three-digit firepower needs the tight numbers from 13 columns up */
    const wide = S > 12 && rows.some(r => r.bands.some(bd => Math.max(...B.firepower(S, r.af, bd.mult * r.k)) >= 100));
    let out = '';
    for (let b = 0; b < bands; b++) {
      const cols = []; for (let i = b * per; i < Math.min(S, (b + 1) * per); i++) cols.push(i);
      const tmpl = `${labelW}px 36px 66px repeat(${per},minmax(0,1fr))`;
      const pad = per - cols.length;
      const fill = n => '<span></span>'.repeat(n);
      out += `<div class="sd-tbl${compact ? ' sd-tc' : ''}${S > 16 || wide ? ' sd-tight' : ''}${S > 16 && wide ? ' sd-tighter' : ''}" style="grid-template-columns:${tmpl}">`;
      out += `<span class="sd-l">Weapon</span><span class="sd-l">Arc</span><span class="sd-l">Range</span>` + cols.map(i => `<span class="sd-colh">${S - i}</span>`).join('') + fill(pad);
      out += `<span class="sd-l" style="grid-column:span 3">Damage track</span>` + cols.map(() => `<span class="sd-af">${box(bs)}</span>`).join('') + fill(pad);
      for (const r of rows) {
        const n = r.bands.length;
        const sp = `grid-row:span ${n};height:auto;align-self:stretch`;
        out += `<span class="sd-wn sd-wg" style="${sp}"><span>${esc(r.name)}${r.oneShot ? ' <span class="sd-cb" style="vertical-align:-1px;margin-left:4px"></span>' : ''}</span><span class="sd-wsub">${esc(r.sub)}</span>${r.rule ? `<span class="sd-wrule">${esc(r.rule)}</span>` : ''}</span>` +
          `<span class="sd-wg sd-gl" style="${sp}">${glyph(r.glyph, compact ? 18 : 24)}</span>`;
        r.bands.forEach((bd, j) => {
          const cls = `sd-bd${n === 1 ? (r.rule ? ' sd-b1 sd-b1r' : ' sd-b1') : ''}${j === n - 1 ? ' sd-blast' : ''}`;
          const t = B.firepower(S, r.af, bd.mult * r.k);
          out += `<span class="sd-band ${cls}"><b>${bd.band}</b><span>${esc(bd.reach)}</span></span>` +
            cols.map(i => `<span class="sd-af ${cls}">${t[i]}</span>`).join('') + `<span class="${cls}"></span>`.repeat(pad);
        });
      }
      out += '</div>';
    }
    return out;
  }

  function extrasRows(h, d, labelMin) {
    let out = '';
    const notes = [];
    if (h.prow || (h.items || []).some(x => x.key === 'prow')) notes.push('<b>Armoured prow:</b> armour +2 against attacks from the fore arc');
    const raw = h.src || {};
    if (raw.agile) notes.push('<b>Agile thrusters:</b> +1 defence while an engine point is left unspent; may turn at the end of its move');
    for (const [k, s] of Object.entries(B.SYSTEMS)) if ((raw.sys || {})[k]) notes.push(`<b>${s.name}:</b> ${s.note}${s.oneShot ? ' <span class="sd-cb" style="vertical-align:-2px;margin-left:3px"></span>' : ''}`);
    if (raw.marines) notes.push(`<b>Marines:</b> ${raw.marines} team${raw.marines > 1 ? 's' : ''} for boarding`);
    if (raw.btorp) notes.push(`<b>Boarding torpedoes:</b> ${'<span class="sd-cb" style="vertical-align:-2px;margin-right:3px"></span>'.repeat(raw.btorp)} one shot each, 12", one marine team`);
    if (notes.length) out += `<div class="sd-row"><span class="sd-l" style="min-width:${labelMin}px">Systems</span><div class="sd-notes">${notes.map(n => `<span class="sd-note">${n}</span>`).join('')}</div></div>`;
    const craft = raw.craft || [];
    if (craft.length) {
      const chips = craft.map(c => `<span class="sd-bay"><span class="sd-cb"></span>${esc(B.craftStats(c).label)}${c.kind === 'gunship' ? ' <small>(2 bays)</small>' : ''}</span>`).join('');
      out += `<div class="sd-row"><span class="sd-l" style="min-width:${labelMin}px">Bays (${B.flightsBays(craft)})</span><div class="sd-chips">${chips}</div></div>`;
      const seen = new Map();
      for (const c of craft) { const st = B.craftStats(c); if (!seen.has(st.label)) seen.set(st.label, st); }
      const v = x => x == null ? '-' : x;
      out += `<div class="sd-craft"><div class="sd-crh"><span>Craft</span><span>Move</span><span>Def</span><span>Hits</span><span>Strike</span><span>Dogfight</span><span>Intercept</span><span>Notes</span></div>` +
        [...seen.values()].map(s => `<div class="sd-crr"><span><b>${esc(s.label[0].toUpperCase() + s.label.slice(1))}</b></span><span>${s.move}"</span><span>${s.def}</span><span>${s.hits}</span><span>${v(s.strike)}</span><span>${v(s.dog)}</span><span>${s.icpt}</span><span class="sd-crn">${esc([s.op === 'Strike' ? 'Strikes once, then rearms' : 'Sustained', s.note].filter(Boolean).join('. '))}</span></div>`).join('') + '</div>';
    }
    return out;
  }

  function head(name, sub, fac, pts) {
    return `<div class="sd-hd"><span class="sd-hl"><span class="sd-name">${esc(name.toUpperCase())}</span><span class="sd-sub">${esc(sub.toUpperCase())}</span></span><span class="sd-right">${fac ? `<span class="sd-fac">${esc(fac.toUpperCase())}</span>` : ''}<span class="sd-pts">${pts} PTS</span></span></div>`;
  }
  const typeLabel = (d, r) => (d.type && d.type.trim()) || r.cls.name;
  const plural = s => /s$/i.test(s) ? s : /y$/i.test(s) ? s.slice(0, -1) + 'ies' : s + 's';
  const DF = (A, Sh) => `${A + Sh} <small>(${A}+${Sh})</small>`;

  /* opts: { n, copy: 'Ship 1 of 2', pts } */
  function card(d, opts = {}) {
    const r = B.analyse(d, opts.n);
    const pts = opts.pts ?? r.pts;
    if (r.sectioned) return titanCard(d, r, pts, opts);
    const h = { ...r.hulls[0], src: d.hull };
    const S1 = d.hull.S | 0;
    const tl = typeLabel(d, r);
    if (r.escort) {
      const n = r.n, S = S1 * n;
      const cells = [['Engine', r.E], ['Max speed', `${r.maxSpeed}"`], ['Defence', DF(h.A, h.Sh)], ['Fire control', `${n * (1 + h.fcx)} <small>(${1 + h.fcx} per ship)</small>`]];
      const size = S1 <= 6 ? 20 : 16;
      const ab = h.abl ? `<div class="sd-boxes" style="margin-right:4px">${Array.from({ length: h.abl }, () => abox(size)).join('')}</div>` : '';
      const rows = Array.from({ length: n }, (_, k) => `<div class="sd-shiprow"><span class="sd-l" style="min-width:46px">Ship ${k + 1}</span>${ab}${structBoxes(S1, h.marines, size)}</div>`).join('');
      return `<div class="sd-card">${head(d.name || 'Unnamed', `Squadron of ${n} ${plural(tl)} · mass ${r.M}${opts.copy ? ' · ' + opts.copy : ''}`, d.faction, pts)}
  ${strip(cells)}
  <div class="sd-row sd-top"><span class="sd-l" style="min-width:126px;padding-top:4px">Structure,<br>one row per ship</span><div class="sd-ships${S1 + (h.abl | 0) > 8 ? ' one' : ''}">${rows}</div>${legend(h.marines)}</div>
  ${extrasRows(h, d, 126)}
  <div class="sd-fp">${cripKey}<span class="sd-l">Shared firepower by boxes left</span></div>
  ${wgrid(S, weaponRows(h, n), 160)}
  <div class="sd-row sd-critrow"><span class="sd-l" style="min-width:126px">Critical hits</span>${crits()}</div></div>`;
    }
    const cells = r.platform ? [['Engine', 'Fixed'], ['Turning', '45° <small>a turn</small>'], ['Defence', DF(h.A, h.Sh)], ['Defence modifier', '-1'], ['Fire control', r.FC]]
      : [['Engine', r.E], ['Max speed', `${r.maxSpeed}"`], ['Defence', DF(h.A, h.Sh)], ['Fire control', r.FC]];
    if (r.titan) cells.push(['Handling', '1 <small>(2 slow)</small>'], ['Titan defence modifier', '-1']);
    const S = S1, size = S <= 16 ? 20 : S <= 24 ? 18 : 16;
    return `<div class="sd-card">${head(d.name || 'Unnamed', `${tl} · mass ${r.M}${opts.copy ? ' · ' + opts.copy : ''}`, d.faction, pts)}
  ${strip(cells)}
  ${ablRow(h.abl, size, 100)}
  <div class="sd-row"><span class="sd-l" style="min-width:100px">Structure</span>${structBoxes(S, h.marines, size)}${legend(h.marines)}</div>
  ${extrasRows(h, d, 100)}
  <div class="sd-fp">${cripKey}<span class="sd-l">Firepower by boxes left</span></div>
  ${wgrid(S, weaponRows(h, 1), 170)}
  <div class="sd-row sd-critrow"><span class="sd-l" style="min-width:100px">Critical hits</span>${crits()}</div></div>`;
  }

  function titanCard(d, r, pts, opts = {}) {
    const cells = [['Engine', r.E], ['Max speed', `${r.maxSpeed}"`], ['Fire control', r.FC], ['Handling', '1 <small>(2 slow)</small>'], ['Titan defence modifier', '-1']];
    /* opts.mirror: print the port section once when starboard matches it (used for book figures). */
    const same = (a, b) => a && b && a.S === b.S && a.pts === b.pts && JSON.stringify(a.groups.map(g => [g.type, g.af])) === JSON.stringify(b.groups.map(g => [g.type, g.af]));
    const portS = r.hulls.find(s => s.arc === 'port'), stbdS = r.hulls.find(s => s.arc === 'stbd');
    const skip = opts.mirror && same(portS, stbdS);
    const secs = r.hulls.filter(s => !(skip && s.arc === 'stbd')).map(s => {
      const src = d.sections[s.arc];
      const h = { ...s, src };
      const S = s.S;
      return `<div class="sd-sec"><div class="sd-sechd"><span class="sd-sht">${glyph({ arcs: [s.arc] }, 18)}<span class="sd-st">${B.ARC_NAMES[s.arc].toUpperCase()} SECTION</span><span class="sd-l">Mass ${B.fmt(r.sectionMass)} · ${s.pts} pts${s.arc === 'aft' ? ' · carries the engines' : ''}${skip && s.arc === 'port' ? ' · starboard identical' : ''}</span></span>
      <span class="sd-l" style="color:#111111">Defence ${s.A + s.Sh} <span style="color:#4A4A4A">(${s.A}+${s.Sh})</span></span></div>
      ${s.abl ? `<div class="sd-row sd-srow"><span class="sd-l" style="min-width:92px">Ablative</span><div class="sd-boxes">${Array.from({ length: s.abl }, () => abox(16)).join('')}</div></div>` : ''}
      <div class="sd-row sd-srow"><span class="sd-l" style="min-width:92px">Structure</span>${structBoxes(S, s.marines, 16, false)}</div>
      ${extrasRows(h, d, 92)}
      <div class="sd-secbody">${wgrid(S, weaponRows(h, 1), 140, true)}</div>
      <div class="sd-row sd-srow sd-critrow"><span class="sd-l" style="min-width:92px">Critical hits</span>${crits()}</div></div>`;
    }).join('');
    const anyMar = r.hulls.some(s => s.marines);
    return `<div class="sd-card sd-ti">${head(d.name || 'Unnamed', `${typeLabel(d, r)} · mass ${r.M} · 4 sections`, d.faction, pts)}
  ${strip(cells)}<div class="sd-tileg">${legend(anyMar, 16)}</div>${secs}<div style="height:10px"></div></div>`;
  }

  const CSS = `
.sd-card{width:672px;box-sizing:border-box;border:2px solid #111111;background:#FFFFFF;color:#111111;font-family:'Proxima Nova','Figtree',system-ui,sans-serif;text-align:left;line-height:1.2}
.sd-card *{box-sizing:border-box}
.sd-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#111111;color:#FFFFFF;padding:0 14px;min-height:44px}
.sd-hl{display:flex;align-items:baseline;flex-wrap:wrap;column-gap:12px;min-width:0}
.sd-name{font-weight:800;font-size:24px;letter-spacing:0.04em;line-height:1.1}
.sd-sub{font-size:11px;font-weight:700;letter-spacing:0.1em;color:#D9D9D9}
.sd-right{display:flex;align-items:center;gap:12px;flex:none}
.sd-fac{font-size:11px;font-weight:700;letter-spacing:0.1em;color:#D9D9D9;white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis}
.sd-pts{background:#FFFFFF;color:#111111;font-size:13px;font-weight:800;padding:3px 9px;white-space:nowrap}
.sd-strip{margin:9px 12px 0;border:1.5px solid #111111;display:grid}
.sd-cell{border-right:1px solid #BBBBBB;padding:5px 10px}
.sd-cell:last-child{border-right:none}
.sd-l{font-size:10px;font-weight:700;letter-spacing:0.09em;color:#4A4A4A;text-transform:uppercase;white-space:nowrap;flex:none}
.sd-v{font-size:22px;font-weight:800;line-height:1.1;color:#111111;font-variant-numeric:tabular-nums}
.sd-v small{font-size:12px;font-weight:600;color:#4A4A4A}
.sd-row{margin:9px 12px 0;display:flex;align-items:center;gap:12px}
.sd-row.sd-top{align-items:flex-start;gap:16px}
.sd-boxes{display:flex;flex-wrap:wrap;gap:4px}
.sd-legend{margin-left:auto;display:flex;flex-direction:column;gap:4px;flex:none}
.sd-cripkey{display:flex;align-items:center;gap:6px}
.sd-leg{display:flex;align-items:center;gap:6px}
.sd-ships{display:grid;grid-template-columns:auto auto;gap:6px 28px}
.sd-ships.one{grid-template-columns:auto}
.sd-shiprow{display:flex;align-items:center;gap:8px}
.sd-fp{margin:8px 12px 0;display:flex;justify-content:space-between;align-items:center}
.sd-tbl{margin:4px 12px 0;display:grid;align-items:center}
.sd-tbl + .sd-tbl{margin-top:10px;padding-top:4px;border-top:1.5px dashed #9A9A9A}
.sd-tbl > span{height:27px;display:flex;align-items:center;font-variant-numeric:tabular-nums;border-bottom:1px solid #DDDDDD;min-width:0}
.sd-tbl > span.sd-bd{height:20px;border-bottom:1px solid #EEEEEE}
.sd-tbl > span.sd-b1{height:30px}
.sd-tbl > span.sd-b1r{height:40px}
.sd-wrule{display:block;font-size:10px;font-weight:600;color:#111111;line-height:1.15;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.sd-tbl > span.sd-blast,.sd-tbl > span.sd-wg{border-bottom:1px solid #AAAAAA}
.sd-gl{justify-content:center}
.sd-band{gap:6px;font-size:11.5px;font-weight:600;color:#4A4A4A;white-space:nowrap}
.sd-band b{font-size:12.5px;font-weight:800;color:#111111;min-width:20px}
.sd-af{justify-content:center;font-size:13.5px;font-weight:700}
.sd-tight .sd-af{font-size:11.5px;letter-spacing:-0.02em}
.sd-tighter .sd-af{font-size:10px;letter-spacing:-0.04em}
.sd-colh{justify-content:center;font-size:11px;font-weight:700;color:#4A4A4A}
.sd-wn{font-size:13.5px;font-weight:700;color:#111111;flex-direction:column;align-items:flex-start !important;justify-content:center;line-height:1.1}
.sd-wsub{display:block;font-size:10.5px;font-weight:500;color:#4A4A4A;line-height:1.15;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.sd-critrow{padding:7px 0 9px;margin-top:0;gap:16px}
.sd-crit{display:flex;gap:10px;font-size:9.5px;font-weight:700;letter-spacing:0.05em;color:#111111;flex-wrap:wrap}
.sd-crit span{display:flex;align-items:center;gap:4px;white-space:nowrap}
.sd-cb{display:inline-block;width:12px;height:12px;border:1.5px solid #111111;background:#FFFFFF;flex:none}
.sd-notes{display:flex;flex-direction:column;gap:2px}
.sd-note{font-size:11.5px;font-weight:500;color:#2A2A2A;line-height:1.3}
.sd-note b{font-weight:700;color:#111111}
.sd-chips{display:flex;flex-wrap:wrap;gap:5px}
.sd-bay{display:flex;align-items:center;gap:5px;font-size:11px;font-weight:700;color:#111111;border:1px solid #BBBBBB;padding:3px 7px}
.sd-bay small{font-weight:500;color:#4A4A4A}
.sd-craft{margin:6px 12px 0;border:1px solid #BBBBBB;font-size:11px}
.sd-crh,.sd-crr{display:grid;grid-template-columns:150px 44px 34px 34px 46px 58px 60px minmax(0,1fr);align-items:center}
.sd-crh{background:#EDEDED;font-size:9px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#4A4A4A}
.sd-crh span,.sd-crr span{padding:3px 6px}
.sd-crr{border-top:1px solid #DDDDDD;font-variant-numeric:tabular-nums}
.sd-crn{font-size:10px;color:#4A4A4A;line-height:1.2}
.sd-sec{margin:8px 12px 0;border:1.5px solid #111111}
.sd-sechd{display:flex;justify-content:space-between;align-items:center;background:#E6E6E6;padding:3px 10px;border-bottom:1.5px solid #111111}
.sd-sht{display:flex;align-items:center;gap:8px}
.sd-st{font-size:13px;font-weight:800;letter-spacing:0.04em}
.sd-ti .sd-v{font-size:17px}
.sd-ti .sd-cell{padding:3px 10px}
.sd-ti .sd-srow{margin:5px 10px 0}
.sd-ti .sd-secbody .sd-tbl{margin:4px 10px 0}
.sd-ti .sd-tbl > span{height:19px}
.sd-ti .sd-tbl > span.sd-bd{height:15px}
.sd-ti .sd-tbl > span.sd-b1{height:20px}
.sd-ti .sd-tbl > span.sd-b1r{height:24px}
.sd-ti .sd-wrule{font-size:9px;margin-top:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.sd-ti .sd-band{font-size:10px}
.sd-ti .sd-band b{font-size:11px;min-width:16px}
.sd-ti .sd-wsub{display:none}
.sd-ti .sd-af{font-size:12px}
.sd-ti .sd-wn{font-size:12.5px}
.sd-ti .sd-critrow{padding:4px 0 5px}
.sd-ti .sd-row{margin-left:10px;margin-right:10px}
.sd-tileg{margin:6px 12px 0;display:flex;justify-content:flex-end}
.sd-tileg .sd-legend{flex-direction:row;gap:14px}
`;
  return { card, glyph, CSS, esc, track };
})();
