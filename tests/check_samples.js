const B = require('../src/engine.js');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'official');
const S = { designs: fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).designs) };
const book = { Sovereign:270, Bastion:161, Warden:119, Aerie:236, Talon:183, Harrier:133, Colossus:730, Sentinel:54, Bulwark:131, Spire:132, Citadel:362 };
/* Meridian Directorate roster beyond the book's sample fleet (official pack version 3). */
Object.assign(book, { Marshal:145, Rampart:125, Veil:182, Steward:115, Portcullis:170, Umbra:107, Vigil:106, Barbican:170, Trebuchet:182, Escalade:240, Vanguard:192, Gauntlet:236, Regent:309, Eclipse:234, Garrison:293, Castellan:348, Monarch:445, Dominion:425 });
const sq = { Picket:[108,158,207,253,300], Lancer:[178,262,346,423,497], Swift:[120,176,230,282,335], Corsair:[160,235,304,380,446] };
Object.assign(sq, { Outrider:[72,106,138,169,201], Dirk:[74,109,143,175,208], Shade:[85,125,163,200,238], Sentry:[177,262,344,425,506], Ward:[157,232,305,375,447], Pike:[98,144,186,233,273],
  Herald:[202,298,389,487,576], Halberd:[156,229,302,370,434], Javelin:[170,249,329,402,472], Shroud:[131,192,249,311,365] });
/* Kestrel Free Systems roster beyond the book's sample fleet (official pack version 2). */
Object.assign(book, { Goshawk:146, Strix:112, Petrel:120, Mockingbird:179, Mews:101, Haven:113, Snare:174, Freebooter:255, Roost:172, Gannet:172, Gyrfalcon:235, Rookery:234, Raven:263, Falconer:314, Harpy:290, Griffon:392, Phoenix:494, Roc:419 });
Object.assign(sq, { Shrike:[69,102,133,163,194], Merlin:[79,117,152,187,222], Nightjar:[100,146,191,234,278], Tern:[146,215,283,348,415], Lanner:[134,196,254,317,373], Kite:[155,230,302,373,445], Nighthawk:[154,226,292,365,429], Sparrowhawk:[141,208,269,336,395], Peregrine:[195,288,376,469,555], Buccaneer:[186,274,361,442,519] });
/* Veyr Ascendancy roster (official pack version 1). */
Object.assign(book, {Orruneth:127,Vethaar:118,Vrennis:112,Vasshen:182,Sarrakh:111,Ishvaren:121,Ommeth:104,Thessakar:223,Zhorrak:143,Ashkarr:173,Vrennath:171,Khaventh:193,Skareth:209,Vrenkesh:262,Vrenhathra:281,Iskarrath:291,Ishmorrath:276,Khassur:309,Varrakhai:416,Thaalvex:522,Vrenossu:459,Vethuun:741});
Object.assign(sq, {Ssith:[54,80,105,128,152],Zhaal:[58,85,111,136,162],Ishkai:[96,141,184,226,268],Tavrek:[116,170,222,272,323],Orrun:[176,260,342,422,503],Kharsa:[97,143,186,232,274],Venthi:[108,159,208,255,302],Ishrasa:[125,184,238,298,350],Vrakkath:[171,251,331,405,476],Kaurath:[168,246,325,398,467],Ruusk:[145,213,280,343,403],Seshari:[182,270,353,441,522]});
/* Thalassan Communion roster (official pack version 1). */
Object.assign(book, {Ommuthal:681,Oruthassa:457,Thalassine:466,Ommarel:364,Thalvoren:284,Nylthassa:237,Ommelune:267,Oruthal:286,Orumaren:263,Esqualis:210,Calameth:161,Oruvel:175,Phareth:172,Quellis:180,Thuvalle:155,Maelith:113,Maressa:114,Nylvane:97,Oruen:113,Sylphae:179,Velumae:109,Lissameth:131});
Object.assign(sq, {Iselle:[195,288,377,471,557],Korral:[167,245,323,395,464],Pharu:[145,213,281,344,404],Saelun:[161,237,312,382,449],Nylmaren:[120,176,227,284,334],Lissa:[169,251,330,407,485],Ormae:[109,160,207,259,304],Vaela:[124,183,240,294,350],Nylsa:[90,133,174,213,252],Seluun:[96,141,185,226,269],Ilsi:[70,103,135,165,196],Kesso:[67,99,129,158,188]});
/* Vantage Consortium roster (official pack version 2: Advanced tech on Proxy, Shell, Offshore, Lobbyist, Boardroom). */
Object.assign(book, {Auditor:123,Underwriter:107,Lobbyist:208,Subsidiary:97,Shell:151,Supervisor:128,Vendor:102,Tariff:149,Foreclosure:186,Leverage:229,Franchise:159,Director:183,Takeover:220,Venture:235,Conglomerate:264,Boardroom:290,Offshore:322,Executive:305,Chairman:377,Multinational:452,Monopoly:544,"Chief Executive":755});
Object.assign(sq, {Temp:[76,112,147,180,214],Intern:[68,100,131,160,190],Associate:[112,164,215,263,312],Insider:[106,156,204,250,297],Concierge:[149,221,290,357,425],Foreman:[137,202,261,326,383],Collector:[164,243,320,394,470],Proxy:[197,290,374,468,550],Manager:[180,265,350,429,505],Externality:[165,242,320,391,459],Enforcer:[186,273,360,441,518],Prospector:[192,284,371,464,549]});
/* Solarian Remnant roster (official pack version 2: Advanced tech on Viceroy, Archduke, Prince, Emperor). */
Object.assign(book, {"Emperor":954,"Prince":632,"Host":443,"Archduke":504,"Duke":304,"Chivalry":237,"Eminence":244,"Viceroy":337,"Cavalcade":201,"Marquess":203,"Constable":166,"Count":167,"Household":142,"Claimant":192,"Usher":158,"Almoner":106,"Cabal":107,"Censor":139,"Paladin":113,"Retinue":101,"Viscount":118,"Provost":128});
Object.assign(sq, {"Armiger":[170,250,330,403,474],"Baron":[182,268,354,433,508],"Champion":[185,272,352,440,517],"Pursuivant":[214,316,412,515,608],"Confidant":[140,206,266,332,390],"Banneret":[139,204,263,329,386],"Equerry":[109,161,208,260,305],"Yeoman":[179,264,348,429,511],"Courtier":[98,144,188,230,273],"Knight":[107,158,207,253,300],"Page":[76,112,147,180,214],"Squire":[76,112,146,179,213]});
/* Peacekeepers roster (official pack version 1). */
Object.assign(book, {"Custodian":122,"Arbiter":137,"Guarantor":161,"Moratorium":130,"Attache":100,"Consulate":96,"Samaritan":140,"Embargo":171,"Warrant":195,"Legation":128,"Magistrate":185,"Verdict":187,"Sanction":232,"Delegation":232,"Commissioner":322,"Discretion":238,"Embassy":247,"Mandate":338,"Jurisdiction":417,"Assembly":441,"Charter":545,"Accord":807});
Object.assign(sq, {"Courier":[81,119,156,191,227],"Caveat":[81,120,156,192,228],"Envoy":[113,166,217,265,315],"Observer":[93,137,179,219,260],"Monitor":[162,240,316,390,465],"Safeguard":[140,207,270,337,399],"Mediator":[139,204,263,329,386],"Inspector":[119,176,227,284,333],"Emissary":[183,269,355,434,510],"Deterrent":[192,283,373,457,536],"Ultimatum":[160,235,311,380,446],"Verifier":[214,318,417,522,619]});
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
