const B = require('../src/engine.js');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'official');
const S = { designs: fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).designs) };
const book = { Sovereign:324, Bastion:161, Warden:116, Aerie:253, Talon:183, Harrier:129, Colossus:741, Sentinel:53, Bulwark:131, Spire:132, Citadel:379 };
/* Meridian Directorate roster beyond the book's sample fleet (official pack version 3). */
Object.assign(book, { Marshal:143, Rampart:124, Veil:180, Steward:113, Portcullis:170, Umbra:105, Vigil:104, Barbican:170, Trebuchet:182, Escalade:180, Vanguard:226, Gauntlet:248, Regent:341, Eclipse:280, Garrison:317, Castellan:440, Monarch:574, Dominion:478 });
const sq = { Picket:[105,158,211,263,316], Lancer:[191,287,382,478,573], Swift:[118,176,235,294,353], Corsair:[168,252,336,420,504] };
Object.assign(sq, { Outrider:[70,106,141,176,211], Dirk:[73,109,146,182,219], Shade:[83,125,167,208,250], Sentry:[174,262,349,436,523], Ward:[155,232,309,387,464], Pike:[98,147,196,245,294],
  Herald:[207,311,414,518,621], Halberd:[167,251,334,418,501], Javelin:[182,273,363,454,545], Shroud:[137,206,275,343,412] });
/* Kestrel Free Systems roster beyond the book's sample fleet (official pack version 2). */
Object.assign(book, { Goshawk:143, Strix:109, Petrel:118, Mockingbird:177, Mews:98, Haven:111, Snare:172, Freebooter:193, Roost:168, Gannet:170, Gyrfalcon:270, Rookery:240, Raven:308, Falconer:348, Harpy:347, Griffon:495, Phoenix:635, Roc:462 });
Object.assign(sq, { Shrike:[68,102,136,170,204], Merlin:[78,117,156,194,233], Nightjar:[98,146,195,244,293], Tern:[144,215,287,359,431], Lanner:[134,200,267,334,401], Kite:[153,230,306,383,459], Nighthawk:[161,242,323,403,484], Sparrowhawk:[148,223,297,371,445], Peregrine:[199,299,399,499,598], Buccaneer:[200,299,399,499,599] });
/* Veyr Ascendancy roster (official pack version 1). */
Object.assign(book, {Orruneth:127,Vethaar:118,Vrennis:105,Vasshen:179,Sarrakh:110,Ishvaren:102,Ommeth:103,Thessakar:166,Zhorrak:134,Ashkarr:175,Vrennath:161,Khaventh:166,Skareth:234,Vrenkesh:260,Vrenhathra:275,Iskarrath:317,Ishmorrath:260,Khassur:324,Varrakhai:441,Thaalvex:581,Vrenossu:484,Vethuun:697});
Object.assign(sq, {Ssith:[55,82,109,136,164],Zhaal:[51,76,102,127,152],Ishkai:[96,144,192,240,288],Tavrek:[115,173,231,289,346],Orrun:[175,263,351,439,526],Kharsa:[88,132,176,220,264],Venthi:[108,162,216,270,324],Ishrasa:[134,201,268,335,403],Vrakkath:[186,279,373,466,559],Kaurath:[182,274,365,456,547],Ruusk:[141,212,283,354,424],Seshari:[189,283,377,471,566]});
/* Thalassan Communion roster (official pack version 1). */
Object.assign(book, {Ommuthal:693,Oruthassa:504,Thalassine:602,Ommarel:460,Thalvoren:341,Nylthassa:278,Ommelune:296,Oruthal:301,Orumaren:272,Esqualis:246,Calameth:165,Oruvel:175,Phareth:172,Quellis:160,Thuvalle:155,Maelith:111,Maressa:114,Nylvane:100,Oruen:111,Sylphae:177,Velumae:107,Lissameth:132});
Object.assign(sq, {Iselle:[210,315,421,526,631],Korral:[198,297,396,495,594],Pharu:[165,248,331,413,496],Saelun:[184,275,367,459,551],Nylmaren:[135,203,271,338,406],Lissa:[177,266,355,443,532],Ormae:[117,176,235,293,352],Vaela:[132,197,263,329,395],Nylsa:[89,133,177,221,266],Seluun:[103,155,207,258,310],Ilsi:[69,103,138,172,207],Kesso:[66,99,132,165,197]});
/* Vantage Consortium roster (official pack version 2: Advanced tech on Proxy, Shell, Offshore, Lobbyist, Boardroom). */
Object.assign(book, {Auditor:121,Underwriter:105,Lobbyist:206,Subsidiary:94,Shell:148,Supervisor:126,Vendor:101,Tariff:149,Foreclosure:146,Leverage:229,Franchise:159,Director:183,Takeover:256,Venture:242,Conglomerate:288,Boardroom:327,Offshore:385,Executive:363,Chairman:473,Multinational:500,Monopoly:700,"Chief Executive":767});
Object.assign(sq, {Temp:[75,112,150,187,225],Intern:[67,100,134,167,200],Associate:[110,164,219,274,329],Insider:[104,156,208,260,312],Concierge:[147,221,294,368,441],Foreman:[137,206,275,343,412],Collector:[162,243,324,405,485],Proxy:[207,311,414,517,621],Manager:[191,287,383,478,574],Externality:[177,265,353,441,530],Enforcer:[199,299,398,498,598],Prospector:[197,295,393,491,590]});
/* Solarian Remnant roster (official pack version 2: Advanced tech on Viceroy, Archduke, Prince, Emperor). */
Object.assign(book, {"Emperor":975,"Prince":822,"Host":498,"Archduke":651,"Duke":363,"Chivalry":248,"Eminence":292,"Viceroy":389,"Cavalcade":208,"Marquess":242,"Constable":169,"Count":170,"Household":139,"Claimant":152,"Usher":166,"Almoner":103,"Cabal":104,"Censor":137,"Paladin":110,"Retinue":98,"Viscount":117,"Provost":128});
Object.assign(sq, {"Armiger":[182,273,364,456,547],"Baron":[195,293,391,488,586],"Champion":[197,296,394,493,592],"Pursuivant":[219,329,439,548,658],"Confidant":[147,220,294,367,441],"Banneret":[139,208,277,346,416],"Equerry":[109,164,219,274,328],"Yeoman":[197,296,395,493,592],"Courtier":[96,144,192,240,288],"Knight":[105,158,211,263,316],"Page":[75,112,150,187,225],"Squire":[75,112,149,186,224]});
/* Peacekeepers roster (official pack version 1). */
Object.assign(book, {"Custodian":120,"Arbiter":134,"Guarantor":128,"Moratorium":135,"Attache":98,"Consulate":93,"Samaritan":118,"Embargo":171,"Warrant":155,"Legation":125,"Magistrate":185,"Verdict":179,"Sanction":272,"Delegation":237,"Commissioner":374,"Discretion":265,"Embassy":258,"Mandate":398,"Jurisdiction":527,"Assembly":495,"Charter":686,"Accord":820});
Object.assign(sq, {"Courier":[80,119,159,199,239],"Caveat":[80,120,160,200,240],"Envoy":[111,166,221,276,332],"Observer":[91,137,182,228,273],"Monitor":[160,240,320,400,480],"Safeguard":[140,210,280,350,420],"Mediator":[139,208,277,346,416],"Inspector":[125,188,251,314,376],"Emissary":[196,294,392,490,588],"Deterrent":[206,309,412,516,619],"Ultimatum":[172,258,343,429,515],"Verifier":[218,326,435,544,653]});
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
