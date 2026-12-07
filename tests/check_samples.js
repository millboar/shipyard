const B = require('../src/engine.js');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'official');
const S = { designs: fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).designs) };
const book = { Sovereign:27, Bastion:16, Warden:12, Aerie:27, Talon:17, Harrier:12, Colossus:75, Sentinel:5, Bulwark:13, Spire:13, Citadel:44 };
/* Meridian Directorate roster beyond the book's sample fleet (official pack version 3). */
Object.assign(book, { Marshal:14, Rampart:18, Veil:20, Steward:19, Portcullis:21, Umbra:12, Vigil:14, Barbican:20, Trebuchet:19, Escalade:28, Vanguard:19, Gauntlet:28, Regent:31, Eclipse:25, Garrison:34, Castellan:35, Monarch:45, Dominion:53 });
const sq = { Picket:[11,16,21,25,30], Lancer:[19,27,36,44,52], Swift:[10,15,19,23,28], Corsair:[16,24,30,38,45] };
Object.assign(sq, { Outrider:[7,11,14,17,20], Dirk:[8,12,16,19,23], Shade:[10,14,18,23,27], Sentry:[18,26,34,42,51], Ward:[16,23,30,38,45], Pike:[10,14,19,23,27],
  Herald:[24,36,46,58,68], Halberd:[16,23,30,37,43], Javelin:[17,25,33,40,47], Shroud:[14,21,28,34,40] });
/* Kestrel Free Systems roster beyond the book's sample fleet (official pack version 2). */
Object.assign(book, { Goshawk:14, Strix:10, Petrel:17, Mockingbird:20, Mews:13, Haven:19, Snare:21, Freebooter:27, Roost:19, Gannet:18, Gyrfalcon:21, Rookery:28, Raven:24, Falconer:30, Harpy:27, Griffon:37, Phoenix:48, Roc:54 });
Object.assign(sq, { Shrike:[8,11,15,18,21], Merlin:[7,10,13,16,19], Nightjar:[9,13,17,21,24], Tern:[15,22,28,35,41], Lanner:[11,16,21,26,30], Kite:[15,23,30,37,45], Nighthawk:[13,19,25,31,37], Sparrowhawk:[16,23,29,37,43], Peregrine:[23,34,45,56,66], Buccaneer:[15,22,29,36,42] });
/* Veyr Ascendancy roster (official pack version 1). */
Object.assign(book, {Orruneth:13,Vethaar:12,Vrennis:15,Vasshen:20,Sarrakh:16,Ishvaren:12,Ommeth:19,Thessakar:27,Zhorrak:14,Ashkarr:17,Vrennath:21,Khaventh:19,Skareth:21,Vrenkesh:30,Vrenhathra:34,Iskarrath:30,Ishmorrath:29,Khassur:31,Varrakhai:43,Thaalvex:53,Vrenossu:56,Vethuun:75});
Object.assign(sq, {Ssith:[6,9,12,15,18],Zhaal:[7,10,13,16,18],Ishkai:[10,14,19,23,27],Tavrek:[11,16,21,26,31],Orrun:[17,25,33,41,49],Kharsa:[11,16,21,26,31],Venthi:[11,16,21,26,31],Ishrasa:[13,19,24,30,35],Vrakkath:[16,24,32,39,46],Kaurath:[17,25,33,41,48],Ruusk:[16,24,31,38,45],Seshari:[24,35,46,57,67]});
/* Thalassan Communion roster (official pack version 1). */
Object.assign(book, {Ommuthal:67,Oruthassa:52,Thalassine:47,Ommarel:36,Thalvoren:28,Nylthassa:25,Ommelune:30,Oruthal:32,Orumaren:26,Esqualis:20,Calameth:16,Oruvel:19,Phareth:19,Quellis:22,Thuvalle:16,Maelith:19,Maressa:11,Nylvane:10,Oruen:13,Sylphae:20,Velumae:16,Lissameth:13});
Object.assign(sq, {Iselle:[24,35,46,57,67],Korral:[16,23,31,38,44],Pharu:[16,23,31,38,45],Saelun:[15,23,30,37,43],Nylmaren:[12,18,23,28,33],Lissa:[17,25,32,40,47],Ormae:[10,15,20,25,29],Vaela:[12,18,24,29,35],Nylsa:[9,13,17,21,25],Seluun:[9,14,18,22,26],Ilsi:[7,10,13,16,19],Kesso:[7,11,14,17,20]});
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
