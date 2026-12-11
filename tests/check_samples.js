const B = require('../src/engine.js');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'official');
const S = { designs: fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).designs) };
const book = { Sovereign:27, Bastion:16, Warden:12, Aerie:24, Talon:18, Harrier:13, Colossus:73, Sentinel:5, Bulwark:13, Spire:13, Citadel:41 };
/* Meridian Directorate roster beyond the book's sample fleet (official pack version 3). */
Object.assign(book, { Marshal:14, Rampart:18, Veil:18, Steward:16, Portcullis:17, Umbra:11, Vigil:11, Barbican:17, Trebuchet:19, Escalade:24, Vanguard:19, Gauntlet:24, Regent:31, Eclipse:23, Garrison:29, Castellan:35, Monarch:45, Dominion:43 });
const sq = { Picket:[11,16,21,25,30], Lancer:[18,27,35,43,51], Swift:[12,18,23,28,34], Corsair:[16,24,30,38,45] };
Object.assign(sq, { Outrider:[7,11,14,17,20], Dirk:[8,11,15,18,22], Shade:[9,13,17,21,25], Sentry:[18,26,34,42,51], Ward:[16,23,30,38,45], Pike:[10,14,19,23,27],
  Herald:[20,30,39,49,58], Halberd:[16,23,30,37,43], Javelin:[17,25,33,40,47], Shroud:[13,20,26,32,38] });
/* Kestrel Free Systems roster beyond the book's sample fleet (official pack version 2). */
Object.assign(book, { Goshawk:15, Strix:11, Petrel:17, Mockingbird:18, Mews:10, Haven:15, Snare:18, Freebooter:26, Roost:17, Gannet:18, Gyrfalcon:23, Rookery:23, Raven:26, Falconer:31, Harpy:29, Griffon:40, Phoenix:51, Roc:42 });
Object.assign(sq, { Shrike:[7,11,14,17,20], Merlin:[8,12,15,19,22], Nightjar:[10,15,19,23,28], Tern:[15,22,28,35,41], Lanner:[13,20,25,32,37], Kite:[15,23,30,37,45], Nighthawk:[15,23,29,37,43], Sparrowhawk:[16,23,29,37,43], Peregrine:[19,29,38,47,56], Buccaneer:[19,27,36,44,52] });
/* Veyr Ascendancy roster (official pack version 1). */
Object.assign(book, {Orruneth:12,Vethaar:12,Vrennis:11,Vasshen:18,Sarrakh:16,Ishvaren:12,Ommeth:14,Thessakar:22,Zhorrak:14,Ashkarr:17,Vrennath:17,Khaventh:19,Skareth:21,Vrenkesh:26,Vrenhathra:28,Iskarrath:29,Ishmorrath:27,Khassur:30,Varrakhai:42,Thaalvex:52,Vrenossu:46,Vethuun:73});
Object.assign(sq, {Ssith:[5,8,10,13,15],Zhaal:[7,10,13,16,18],Ishkai:[9,14,18,22,26],Tavrek:[11,16,21,26,31],Orrun:[17,25,33,41,49],Kharsa:[10,14,19,23,27],Venthi:[11,16,21,25,30],Ishrasa:[12,18,23,29,34],Vrakkath:[16,24,32,39,46],Kaurath:[16,24,32,39,45],Ruusk:[16,24,31,38,45],Seshari:[18,27,35,44,52]});
/* Thalassan Communion roster (official pack version 1). */
Object.assign(book, {Ommuthal:71,Oruthassa:46,Thalassine:50,Ommarel:38,Thalvoren:30,Nylthassa:25,Ommelune:31,Oruthal:29,Orumaren:26,Esqualis:22,Calameth:17,Oruvel:18,Phareth:18,Quellis:18,Thuvalle:16,Maelith:16,Maressa:12,Nylvane:10,Oruen:11,Sylphae:18,Velumae:16,Lissameth:13});
Object.assign(sq, {Iselle:[20,29,38,48,57],Korral:[17,26,34,41,48],Pharu:[16,23,31,38,45],Saelun:[17,25,32,40,47],Nylmaren:[12,18,24,30,35],Lissa:[17,26,34,42,50],Ormae:[11,17,22,27,32],Vaela:[13,18,24,30,35],Nylsa:[9,14,18,22,26],Seluun:[10,15,19,24,28],Ilsi:[7,11,14,17,20],Kesso:[7,10,14,17,20]});
/* Vantage Consortium roster (official pack version 2: Advanced tech on Proxy, Shell, Offshore, Lobbyist, Boardroom). */
Object.assign(book, {Auditor:12,Underwriter:16,Lobbyist:21,Subsidiary:10,Shell:16,Supervisor:13,Vendor:14,Tariff:15,Foreclosure:19,Leverage:23,Franchise:16,Director:18,Takeover:22,Venture:23,Conglomerate:26,Boardroom:30,Offshore:32,Executive:30,Chairman:38,Multinational:45,Monopoly:54,"Chief Executive":75});
Object.assign(sq, {Temp:[8,12,15,19,22],Intern:[7,10,13,16,19],Associate:[11,16,21,26,31],Insider:[11,16,20,25,30],Concierge:[15,22,29,36,43],Foreman:[14,20,26,33,38],Collector:[16,24,32,39,47],Proxy:[20,29,38,48,55],Manager:[18,26,35,43,51],Externality:[16,24,32,39,46],Enforcer:[19,27,36,44,52],Prospector:[19,28,37,46,55]});
/* Solarian Remnant roster (official pack version 2: Advanced tech on Viceroy, Archduke, Prince, Emperor). */
Object.assign(book, {"Emperor":94,"Prince":63,"Host":44,"Archduke":50,"Duke":30,"Chivalry":24,"Eminence":24,"Viceroy":35,"Cavalcade":20,"Marquess":20,"Constable":17,"Count":16,"Household":14,"Claimant":19,"Usher":16,"Almoner":14,"Cabal":11,"Censor":14,"Paladin":16,"Retinue":10,"Viscount":12,"Provost":13});
Object.assign(sq, {"Armiger":[17,25,33,40,47],"Baron":[18,26,35,43,50],"Champion":[18,27,35,44,51],"Pursuivant":[21,32,41,51,61],"Confidant":[14,21,27,33,39],"Banneret":[14,20,26,33,39],"Equerry":[11,16,21,26,31],"Yeoman":[18,26,35,43,51],"Courtier":[10,14,19,23,27],"Knight":[11,16,20,25,30],"Page":[8,12,15,19,22],"Squire":[8,11,15,18,21]});
let bad = 0;
for (const d of S.designs) {
  if (sq[d.name]) {
    const got = [2,3,4,5,6].map(n => B.analyse(d, n).pts);
    const r = B.analyse(d, 2);
    const ok = JSON.stringify(got) === JSON.stringify(sq[d.name]) && r.used <= r.M && !r.errors.length;
    if (!ok) bad++;
    console.log(d.name.padEnd(10), 'mass', r.used, '/', r.M, got.join(','), ok ? 'OK' : 'BOOK ' + sq[d.name], r.errors.join('; '));
  } else {
    const r = B.analyse(d);
    const ok = r.pts === book[d.name] && r.used <= r.M && !r.errors.length;
    if (!ok) bad++;
    console.log(d.name.padEnd(10), 'mass', r.used, '/', r.M, 'pts', r.pts, '(raw', r.raw.toFixed(2) + ')', ok ? 'OK' : 'BOOK ' + book[d.name], r.errors.join('; '));
    if (r.sectioned) console.log('   sections', r.hulls.map(h => h.arc + ' ' + h.used + 'm ' + h.pts + 'p').join(' | '));
  }
}
console.log(bad ? bad + ' MISMATCHES' : 'all official designs match their expected points');
/* Every official sample fleet must be exactly 150 points with a 150-point limit (Riley, 6 December 2026). */
let fleetBad = 0;
for (const f of require('fs').readdirSync(__dirname + '/../official').filter(f => f.endsWith('.json'))) {
  const p = JSON.parse(require('fs').readFileSync(__dirname + '/../official/' + f, 'utf8'));
  for (const fl of p.fleets || []) {
    let tot = 0, big = 0;
    for (const u of fl.units) { const d = p.designs.find(x => x.id === u.design); const pts = B.analyse(d, (u.n || 1) > 1 ? u.n : undefined).pts; tot += pts; big = Math.max(big, pts); }
    const ok = tot === 150 && fl.limit === 150 && big <= 60;
    if (!ok) fleetBad++;
    console.log('Fleet', fl.name, tot, 'points, limit', fl.limit, ok ? 'OK' : 'NOT 150');
  }
}
if (bad || fleetBad) process.exitCode = 1;
console.log(fleetBad ? fleetBad + ' SAMPLE FLEETS NOT 150' : 'all sample fleets are 150 points');
