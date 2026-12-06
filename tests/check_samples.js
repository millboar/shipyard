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
