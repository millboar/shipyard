const B = require('../src/engine.js');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'official');
const S = { designs: fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).designs) };
const book = { Sovereign:294, Bastion:175, Warden:130, Aerie:236, Talon:185, Harrier:133, Colossus:794, Sentinel:58, Bulwark:140, Spire:140, Citadel:421 };
/* Meridian Directorate roster beyond the book's sample fleet (official pack version 3). */
Object.assign(book, { Marshal:151, Rampart:165, Veil:187, Steward:141, Portcullis:180, Umbra:113, Vigil:112, Barbican:181, Trebuchet:204, Escalade:251, Vanguard:204, Gauntlet:249, Regent:327, Eclipse:256, Garrison:307, Castellan:379, Monarch:483, Dominion:447 });
const sq = { Picket:[113,166,217,265,315], Lancer:[187,275,363,444,521], Swift:[120,176,230,282,335], Corsair:[160,235,304,380,446] };
Object.assign(sq, { Outrider:[75,111,145,177,211], Dirk:[78,115,150,183,218], Shade:[89,131,171,210,249], Sentry:[182,270,355,438,522], Ward:[163,240,316,389,463], Pike:[106,156,201,251,295],
  Herald:[209,309,403,503,595], Halberd:[168,247,327,400,469], Javelin:[178,261,345,422,495], Shroud:[137,202,261,326,383] });
/* Kestrel Free Systems roster beyond the book's sample fleet (official pack version 2). */
Object.assign(book, { Goshawk:146, Strix:112, Petrel:150, Mockingbird:179, Mews:101, Haven:133, Snare:178, Freebooter:255, Roost:172, Gannet:179, Gyrfalcon:235, Rookery:234, Raven:263, Falconer:314, Harpy:292, Griffon:395, Phoenix:498, Roc:419 });
Object.assign(sq, { Shrike:[69,102,133,163,194], Merlin:[79,117,152,187,222], Nightjar:[100,146,191,234,278], Tern:[146,215,283,348,415], Lanner:[134,196,254,317,373], Kite:[155,230,302,373,445], Nighthawk:[154,226,292,365,429], Sparrowhawk:[141,208,269,336,395], Peregrine:[195,288,376,469,555], Buccaneer:[186,274,361,442,519] });
/* Veyr Ascendancy roster (official pack version 1). */
Object.assign(book, {Orruneth:132,Vethaar:124,Vrennis:118,Vasshen:186,Sarrakh:146,Ishvaren:126,Ommeth:130,Thessakar:229,Zhorrak:146,Ashkarr:179,Vrennath:179,Khaventh:200,Skareth:218,Vrenkesh:274,Vrenhathra:293,Iskarrath:300,Ishmorrath:285,Khassur:320,Varrakhai:431,Thaalvex:541,Vrenossu:481,Vethuun:779});
Object.assign(sq, {Ssith:[54,80,105,128,152],Zhaal:[58,85,111,136,162],Ishkai:[100,148,193,236,280],Tavrek:[121,178,232,284,338],Orrun:[181,268,352,434,518],Kharsa:[100,148,192,240,284],Venthi:[113,166,217,266,316],Ishrasa:[131,193,249,312,366],Vrakkath:[178,262,346,423,497],Kaurath:[180,265,350,428,502],Ruusk:[151,222,293,359,421],Seshari:[188,278,363,454,537]});
/* Thalassan Communion roster (official pack version 1). */
Object.assign(book, {Ommuthal:699,Oruthassa:458,Thalassine:481,Ommarel:375,Thalvoren:293,Nylthassa:243,Ommelune:293,Oruthal:288,Orumaren:263,Esqualis:217,Calameth:166,Oruvel:176,Phareth:173,Quellis:183,Thuvalle:155,Maelith:136,Maressa:118,Nylvane:100,Oruen:114,Sylphae:181,Velumae:140,Lissameth:134});
Object.assign(sq, {Iselle:[198,293,382,478,565],Korral:[174,255,337,412,484],Pharu:[145,213,281,344,404],Saelun:[167,246,324,397,466],Nylmaren:[125,184,237,296,348],Lissa:[173,256,337,416,495],Ormae:[114,167,216,270,317],Vaela:[125,184,242,297,353],Nylsa:[94,139,181,222,263],Seluun:[100,148,193,236,280],Ilsi:[73,108,141,172,205],Kesso:[67,99,129,158,188]});
/* Vantage Consortium roster (official pack version 2: Advanced tech on Proxy, Shell, Offshore, Lobbyist, Boardroom). */
Object.assign(book, {Auditor:131,Underwriter:141,Lobbyist:213,Subsidiary:102,Shell:164,Supervisor:139,Vendor:127,Tariff:157,Foreclosure:196,Leverage:245,Franchise:173,Director:198,Takeover:235,Venture:246,Conglomerate:274,Boardroom:307,Offshore:346,Executive:332,Chairman:410,Multinational:482,Monopoly:594,"Chief Executive":828});
Object.assign(sq, {Temp:[76,112,147,180,214],Intern:[68,100,131,160,190],Associate:[117,172,224,275,326],Insider:[111,163,213,261,310],Concierge:[154,228,299,369,439],Foreman:[148,217,280,351,412],Collector:[168,250,328,405,483],Proxy:[206,303,391,489,575],Manager:[187,275,364,446,525],Externality:[172,253,334,408,480],Enforcer:[200,293,387,474,556],Prospector:[198,293,382,478,565]});
/* Solarian Remnant roster (official pack version 2: Advanced tech on Viceroy, Archduke, Prince, Emperor). */
Object.assign(book, {"Emperor":1031,"Prince":670,"Host":462,"Archduke":537,"Duke":324,"Chivalry":247,"Eminence":262,"Viceroy":354,"Cavalcade":209,"Marquess":217,"Constable":185,"Count":181,"Household":149,"Claimant":202,"Usher":166,"Almoner":134,"Cabal":116,"Censor":144,"Paladin":150,"Retinue":106,"Viscount":127,"Provost":136});
Object.assign(sq, {"Armiger":[178,261,344,421,495],"Baron":[190,280,369,452,531],"Champion":[198,291,376,471,553],"Pursuivant":[220,326,425,531,627],"Confidant":[146,215,278,347,408],"Banneret":[149,219,283,353,415],"Equerry":[114,168,217,271,319],"Yeoman":[184,272,358,442,526],"Courtier":[102,150,196,240,286],"Knight":[112,165,216,264,314],"Page":[76,112,147,180,214],"Squire":[79,117,153,187,222]});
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
/* Every official sample fleet must total 1470 to 1500 points with a 1500-point limit, and no unit may cost more than
   40% of it (rules 1.7, Riley, 11 December 2026; before that, exactly 150 of 150). */
let fleetBad = 0;
for (const f of require('fs').readdirSync(__dirname + '/../official').filter(f => f.endsWith('.json'))) {
  const p = JSON.parse(require('fs').readFileSync(__dirname + '/../official/' + f, 'utf8'));
  for (const fl of p.fleets || []) {
    let tot = 0, big = 0;
    for (const u of fl.units) { const d = p.designs.find(x => x.id === u.design); const pts = B.analyse(d, (u.n || 1) > 1 ? u.n : undefined).pts; tot += pts; big = Math.max(big, pts); }
    const ok = tot >= 1470 && tot <= 1500 && fl.limit === 1500 && big <= 600;
    if (!ok) fleetBad++;
    console.log('Fleet', fl.name, tot, 'points, limit', fl.limit, ok ? 'OK' : 'NOT 1470 TO 1500');
  }
}
if (bad || fleetBad) process.exitCode = 1;
console.log(fleetBad ? fleetBad + ' SAMPLE FLEETS NOT 1470 TO 1500' : 'all sample fleets are 1470 to 1500 points');
