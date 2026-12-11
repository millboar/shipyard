const B = require('../src/engine.js');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'official');
const S = { designs: fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).designs) };
const book = { Sovereign:270, Bastion:161, Warden:119, Aerie:236, Talon:185, Harrier:133, Colossus:734, Sentinel:54, Bulwark:131, Spire:132, Citadel:412 };
/* Meridian Directorate roster beyond the book's sample fleet (official pack version 3). */
Object.assign(book, { Marshal:145, Rampart:175, Veil:182, Steward:155, Portcullis:170, Umbra:110, Vigil:106, Barbican:170, Trebuchet:190, Escalade:240, Vanguard:192, Gauntlet:236, Regent:309, Eclipse:234, Garrison:293, Castellan:348, Monarch:447, Dominion:425 });
const sq = { Picket:[108,158,207,253,300], Lancer:[183,268,354,433,508], Swift:[120,176,230,282,335], Corsair:[160,235,304,380,446] };
Object.assign(sq, { Outrider:[72,106,138,169,201], Dirk:[78,114,149,183,217], Shade:[88,130,170,208,247], Sentry:[177,262,344,425,506], Ward:[157,232,305,375,447], Pike:[98,144,186,233,273],
  Herald:[202,298,389,487,576], Halberd:[156,229,302,370,434], Javelin:[170,249,329,402,472], Shroud:[135,198,256,320,375] });
/* Kestrel Free Systems roster beyond the book's sample fleet (official pack version 2). */
Object.assign(book, { Goshawk:146, Strix:112, Petrel:170, Mockingbird:179, Mews:101, Haven:153, Snare:178, Freebooter:255, Roost:172, Gannet:179, Gyrfalcon:235, Rookery:234, Raven:263, Falconer:314, Harpy:292, Griffon:395, Phoenix:506, Roc:419 });
Object.assign(sq, { Shrike:[73,107,140,171,203], Merlin:[79,117,152,187,222], Nightjar:[100,146,191,234,278], Tern:[146,215,283,348,415], Lanner:[134,196,254,317,373], Kite:[155,230,302,373,445], Nighthawk:[154,226,292,365,429], Sparrowhawk:[155,228,295,369,433], Peregrine:[195,288,376,469,555], Buccaneer:[186,274,361,442,519] });
/* Veyr Ascendancy roster (official pack version 1). */
Object.assign(book, {Orruneth:124,Vethaar:121,Vrennis:112,Vasshen:179,Sarrakh:161,Ishvaren:119,Ommeth:144,Thessakar:223,Zhorrak:143,Ashkarr:169,Vrennath:171,Khaventh:190,Skareth:209,Vrenkesh:262,Vrenhathra:281,Iskarrath:294,Ishmorrath:272,Khassur:301,Varrakhai:417,Thaalvex:522,Vrenossu:459,Vethuun:726});
Object.assign(sq, {Ssith:[54,80,105,128,152],Zhaal:[66,97,127,155,184],Ishkai:[92,135,177,217,257],Tavrek:[112,164,215,263,312],Orrun:[172,254,335,413,492],Kharsa:[97,143,186,232,274],Venthi:[108,159,208,255,302],Ishrasa:[120,177,229,286,336],Vrakkath:[165,242,319,390,459],Kaurath:[163,239,316,387,454],Ruusk:[161,237,313,383,450],Seshari:[182,270,353,441,522]});
/* Thalassan Communion roster (official pack version 1). */
Object.assign(book, {Ommuthal:713,Oruthassa:458,Thalassine:499,Ommarel:384,Thalvoren:298,Nylthassa:251,Ommelune:313,Oruthal:288,Orumaren:263,Esqualis:217,Calameth:168,Oruvel:176,Phareth:182,Quellis:183,Thuvalle:155,Maelith:156,Maressa:118,Nylvane:102,Oruen:114,Sylphae:181,Velumae:160,Lissameth:134});
Object.assign(sq, {Iselle:[198,293,382,478,565],Korral:[174,255,337,412,484],Pharu:[160,235,310,379,445],Saelun:[167,246,324,397,466],Nylmaren:[125,184,237,296,348],Lissa:[173,256,337,416,495],Ormae:[114,167,216,270,317],Vaela:[125,184,242,297,353],Nylsa:[94,139,181,222,263],Seluun:[100,148,193,236,280],Ilsi:[73,108,141,172,205],Kesso:[70,103,135,165,196]});
/* Vantage Consortium roster (official pack version 2: Advanced tech on Proxy, Shell, Offshore, Lobbyist, Boardroom). */
Object.assign(book, {Auditor:123,Underwriter:157,Lobbyist:208,Subsidiary:97,Shell:151,Supervisor:128,Vendor:142,Tariff:149,Foreclosure:186,Leverage:229,Franchise:159,Director:183,Takeover:220,Venture:235,Conglomerate:264,Boardroom:293,Offshore:322,Executive:305,Chairman:384,Multinational:452,Monopoly:544,"Chief Executive":755});
Object.assign(sq, {Temp:[80,118,154,188,224],Intern:[68,100,131,160,190],Associate:[112,164,215,263,312],Insider:[106,156,204,250,297],Concierge:[149,221,290,357,425],Foreman:[137,202,261,326,383],Collector:[164,243,320,394,470],Proxy:[197,290,374,468,550],Manager:[180,265,350,429,505],Externality:[165,242,320,391,459],Enforcer:[186,273,360,441,518],Prospector:[192,284,371,464,549]});
/* Solarian Remnant roster (official pack version 2: Advanced tech on Viceroy, Archduke, Prince, Emperor). */
Object.assign(book, {"Emperor":945,"Prince":626,"Host":441,"Archduke":501,"Duke":301,"Chivalry":237,"Eminence":240,"Viceroy":336,"Cavalcade":200,"Marquess":201,"Constable":174,"Count":164,"Household":141,"Claimant":189,"Usher":157,"Almoner":144,"Cabal":106,"Censor":137,"Paladin":162,"Retinue":101,"Viscount":116,"Provost":127});
Object.assign(sq, {"Armiger":[170,250,330,403,474],"Baron":[180,265,350,428,502],"Champion":[184,271,350,437,514],"Pursuivant":[214,316,412,515,608],"Confidant":[140,206,266,332,390],"Banneret":[139,204,263,329,386],"Equerry":[109,161,208,260,305],"Yeoman":[177,263,346,426,508],"Courtier":[98,144,188,230,273],"Knight":[106,156,204,250,297],"Page":[80,118,154,188,224],"Squire":[76,112,146,179,213]});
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
