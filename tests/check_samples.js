const B = require('../src/engine.js');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'official');
const S = { designs: fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).designs) };
const book = { Sovereign:316, Bastion:158, Warden:114, Aerie:247, Talon:179, Harrier:126, Colossus:721, Sentinel:51, Bulwark:129, Spire:129, Citadel:453 };
/* Meridian Directorate roster beyond the book's sample fleet (official pack version 3). */
Object.assign(book, { Marshal:133, Rampart:114, Veil:174, Steward:107, Portcullis:167, Umbra:101, Vigil:101, Barbican:164, Trebuchet:185, Escalade:178, Vanguard:220, Gauntlet:240, Regent:366, Eclipse:271, Garrison:311, Castellan:430, Monarch:562, Dominion:481 });
const sq = { Picket:[99,148,198,247,297], Lancer:[186,279,372,465,558], Swift:[111,167,223,278,334], Corsair:[161,241,321,401,482] };
Object.assign(sq, { Outrider:[66,99,132,164,197], Dirk:[71,106,142,177,213], Shade:[79,118,157,196,236], Sentry:[124,187,249,311,373], Ward:[144,216,288,360,432], Pike:[94,141,188,235,282],
  Herald:[171,257,343,428,514], Halberd:[166,248,331,414,497], Javelin:[176,265,353,441,529], Shroud:[134,201,268,334,401] });
/* Kestrel Free Systems roster beyond the book's sample fleet (official pack version 2). */
Object.assign(book, { Goshawk:131, Strix:103, Petrel:106, Mockingbird:170, Mews:93, Haven:104, Snare:169, Freebooter:190, Roost:161, Gannet:170, Gyrfalcon:257, Rookery:232, Raven:301, Falconer:372, Harpy:338, Griffon:493, Phoenix:631, Roc:470 });
Object.assign(sq, { Shrike:[65,98,130,163,196], Merlin:[72,109,145,181,217], Nightjar:[92,137,183,229,275], Tern:[132,198,264,330,396], Lanner:[130,195,260,325,390], Kite:[105,158,210,263,315], Nighthawk:[157,236,314,393,471], Sparrowhawk:[139,209,279,348,418], Peregrine:[164,246,328,410,492], Buccaneer:[194,291,389,486,583] });
/* Veyr Ascendancy roster (official pack version 1). */
Object.assign(book, {Orruneth:120,Vethaar:113,Vrennis:101,Vasshen:174,Sarrakh:96,Ishvaren:100,Ommeth:97,Thessakar:166,Zhorrak:132,Ashkarr:183,Vrennath:154,Khaventh:164,Skareth:232,Vrenkesh:250,Vrenhathra:270,Iskarrath:314,Ishmorrath:260,Khassur:327,Varrakhai:443,Thaalvex:584,Vrenossu:488,Vethuun:660});
Object.assign(sq, {Ssith:[53,80,107,134,160],Zhaal:[50,75,100,124,149],Ishkai:[95,142,190,237,285],Tavrek:[111,166,221,276,332],Orrun:[131,196,261,326,392],Kharsa:[89,133,178,222,266],Venthi:[94,141,188,235,282],Ishrasa:[133,199,266,332,399],Vrakkath:[180,270,360,451,541],Kaurath:[184,275,367,459,551],Ruusk:[134,202,269,336,403],Seshari:[154,231,309,386,463]});
/* Thalassan Communion roster (official pack version 1). */
Object.assign(book, {Ommuthal:653,Oruthassa:516,Thalassine:596,Ommarel:453,Thalvoren:335,Nylthassa:274,Ommelune:300,Oruthal:296,Orumaren:262,Esqualis:237,Calameth:157,Oruvel:170,Phareth:177,Quellis:159,Thuvalle:150,Maelith:106,Maressa:112,Nylvane:97,Oruen:108,Sylphae:171,Velumae:96,Lissameth:122});
Object.assign(sq, {Iselle:[174,260,347,434,521],Korral:[196,294,392,491,589],Pharu:[159,239,318,398,477],Saelun:[174,261,348,435,523],Nylmaren:[132,198,264,329,395],Lissa:[129,194,258,323,387],Ormae:[116,174,233,291,349],Vaela:[119,178,238,297,357],Nylsa:[86,129,173,216,259],Seluun:[101,151,201,252,302],Ilsi:[67,101,134,168,201],Kesso:[64,96,128,160,192]});
/* Vantage Consortium roster (official pack version 2: Advanced tech on Proxy, Shell, Offshore, Lobbyist, Boardroom). */
Object.assign(book, {Auditor:107,Underwriter:96,Lobbyist:195,Subsidiary:87,Shell:145,Supervisor:123,Vendor:95,Tariff:143,Foreclosure:145,Leverage:236,Franchise:151,Director:178,Takeover:249,Venture:233,Conglomerate:278,Boardroom:314,Offshore:378,Executive:358,Chairman:466,Multinational:506,Monopoly:685,"Chief Executive":719});
Object.assign(sq, {Temp:[73,110,146,183,219],Intern:[65,98,130,163,195],Associate:[107,160,213,267,320],Insider:[101,152,203,253,304],Concierge:[134,202,269,336,403],Foreman:[136,204,272,340,408],Collector:[115,172,230,287,345],Proxy:[197,296,395,494,592],Manager:[185,278,371,464,556],Externality:[171,256,342,427,512],Enforcer:[197,296,395,493,592],Prospector:[160,240,321,401,481]});
/* Solarian Remnant roster (official pack version 2: Advanced tech on Viceroy, Archduke, Prince, Emperor). */
Object.assign(book, {"Emperor":920,"Prince":879,"Host":502,"Archduke":667,"Duke":366,"Chivalry":242,"Eminence":286,"Viceroy":384,"Cavalcade":195,"Marquess":238,"Constable":176,"Count":167,"Household":135,"Claimant":151,"Usher":162,"Almoner":98,"Cabal":101,"Censor":128,"Paladin":99,"Retinue":91,"Viscount":116,"Provost":120});
Object.assign(sq, {"Armiger":[174,262,349,436,523],"Baron":[188,282,376,470,564],"Champion":[198,297,396,495,594],"Pursuivant":[183,275,366,458,550],"Confidant":[138,207,277,346,415],"Banneret":[133,199,265,332,398],"Equerry":[93,139,186,232,279],"Yeoman":[151,226,301,377,452],"Courtier":[93,140,187,234,280],"Knight":[103,154,205,257,308],"Page":[73,110,146,183,219],"Squire":[73,109,145,182,218]});
/* Peacekeepers roster (official pack version 1). */
Object.assign(book, {"Custodian":109,"Arbiter":131,"Guarantor":117,"Moratorium":126,"Attache":93,"Consulate":87,"Samaritan":113,"Embargo":163,"Warrant":150,"Legation":121,"Magistrate":179,"Verdict":183,"Sanction":265,"Delegation":229,"Commissioner":368,"Discretion":359,"Embassy":254,"Mandate":395,"Jurisdiction":518,"Assembly":494,"Charter":730,"Accord":781});
Object.assign(sq, {"Courier":[73,110,146,183,219],"Caveat":[78,117,156,194,233],"Envoy":[104,156,207,259,311],"Observer":[89,133,177,222,266],"Monitor":[109,163,217,271,326],"Safeguard":[122,182,243,304,365],"Mediator":[133,199,265,332,398],"Inspector":[117,175,233,291,350],"Emissary":[181,271,362,452,542],"Deterrent":[199,299,399,499,598],"Ultimatum":[160,240,320,400,479],"Verifier":[165,248,330,413,495]});
/* Aurelian Synod roster (official pack version 1: Advanced tech on every hull). */
Object.assign(book, {"Index":170,"Folio":173,"Reliquary":163,"Cipher":157,"Palimpsest":151,"Corona":140,"Lantern":135,"Threshold":241,"Intercession":220,"Pleiad":218,"Codex":258,"Ephemeris":260,"Solstice":361,"Constellation":296,"Conclave":457,"Occultation":458,"Firmament":358,"Zenith":535,"Equinox":725,"Empyrean":677,"Aeon":952,"Remembrance":1055});
Object.assign(sq, {"Lumen":[106,159,211,263,316],"Glint":[95,142,190,237,284],"Facet":[126,187,250,313,376],"Mirage":[117,175,234,292,350],"Gnomon":[150,225,300,376,450],"Prism":[139,208,279,348,417],"Lens":[146,217,290,362,435],"Shimmer":[182,272,363,454,545],"Stylus":[258,387,516,645,774],"Parallax":[222,332,443,553,664],"Quill":[219,329,439,548,658],"Astrolabe":[234,351,468,585,701]});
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
