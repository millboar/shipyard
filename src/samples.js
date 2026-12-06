/* Sample designs from the Fleet Manual (Appendix E and Chapter 13). */
const BFC_SAMPLES = (() => {
  const H = (o) => Object.assign({ S: 2, A: 2, prow: false, Sh: 0, E: 0, fcx: 0, agile: false, pd: 0, weapons: [], craft: [], sys: {}, marines: 0 }, o);
  const w = (type, af, mount) => mount === 'spinal' || mount === 'charged' ? { type, af, spinal: mount, arcs: [] } : { type, af, spinal: 'none', arcs: mount };
  const PS = ['port', 'stbd'], F = ['fore'], ALL = ['fore', 'port', 'stbd', 'aft'];
  const MER = 'Meridian Directorate', KES = 'Kestrel Free Systems';
  const fl = (role, weight = 'medium') => ({ kind: 'flight', role, weight });
  const list = [
    { id: 'sample-sovereign', name: 'Sovereign', faction: MER, type: 'Battleship', mass: 64, hull: H({ S: 13, A: 5, Sh: 1, E: 2, pd: 6, weapons: [w('massdriver', 16, 'spinal'), w('beam', 16, PS), w('beam', 8, F)] }) },
    { id: 'sample-bastion', name: 'Bastion', faction: MER, type: 'Heavy cruiser', mass: 36, hull: H({ S: 8, A: 5, Sh: 1, E: 3, pd: 4, weapons: [w('massdriver', 12, 'spinal'), w('beam', 7, PS)] }) },
    { id: 'sample-warden', name: 'Warden', faction: MER, type: 'Light cruiser', mass: 24, hull: H({ S: 6, A: 5, Sh: 0, E: 3, pd: 3, weapons: [w('beam', 8, F), w('beam', 6, PS)] }) },
    { id: 'sample-lancer', name: 'Lancer', faction: MER, type: 'Destroyer', mass: 16, squad: 3, hull: H({ S: 5, A: 4, Sh: 0, E: 4, pd: 2, weapons: [w('torpedo', 6, 'spinal'), w('beam', 4, PS)] }) },
    { id: 'sample-picket', name: 'Picket', faction: MER, type: 'Frigate', mass: 8, squad: 4, hull: H({ S: 3, A: 4, Sh: 0, E: 5, pd: 2, weapons: [w('beam', 4, PS)] }) },
    { id: 'sample-aerie', name: 'Aerie', faction: KES, type: 'Fleet carrier', mass: 56, hull: H({ S: 10, A: 3, Sh: 2, E: 3, pd: 8, weapons: [w('beam', 8, ALL)],
      craft: [fl('fighter'), fl('fighter'), fl('bomber'), fl('bomber'), fl('ew')] }) },
    { id: 'sample-talon', name: 'Talon', faction: KES, type: 'Heavy cruiser', mass: 38, hull: H({ S: 8, A: 3, Sh: 2, E: 4, pd: 4, weapons: [w('lance', 10, F), w('ion', 6, F), w('beam', 6, PS)] }) },
    { id: 'sample-harrier', name: 'Harrier', faction: KES, type: 'Light cruiser', mass: 26, hull: H({ S: 5, A: 3, Sh: 2, E: 4, pd: 3, agile: true, weapons: [w('plasma', 10, F), w('beam', 4, PS)] }) },
    { id: 'sample-corsair', name: 'Corsair', faction: KES, type: 'Destroyer', mass: 16, squad: 3, hull: H({ S: 4, A: 3, Sh: 1, E: 5, pd: 2, weapons: [w('missile', 5, PS), w('beam', 4, F)] }) },
    { id: 'sample-swift', name: 'Swift', faction: KES, type: 'Frigate', mass: 8, squad: 4, hull: H({ S: 3, A: 3, Sh: 0, E: 6, pd: 1, weapons: [w('plasma', 5, F)] }) },
    { id: 'sample-colossus', name: 'Colossus', faction: 'Fleet Manual examples', type: 'Titan', mass: 160, sectioned: true, hull: H({ S: 34, A: 5, Sh: 2, E: 1 }),
      sections: {
        fore: H({ S: 10, A: 5, Sh: 2, pd: 6, weapons: [w('massdriver', 18, 'spinal'), w('beam', 10, F)] }),
        port: H({ S: 10, A: 5, Sh: 2, pd: 6, weapons: [w('beam', 24, ['port']), w('torpedo', 7, ['port'])] }),
        stbd: H({ S: 10, A: 5, Sh: 2, pd: 6, weapons: [w('beam', 24, ['stbd']), w('torpedo', 7, ['stbd'])] }),
        aft: H({ S: 8, A: 5, Sh: 2, E: 1, pd: 6, weapons: [w('beam', 16, ['aft'])] }),
      } },
  ];
  for (const d of list) { d.sample = true; d.tech = 0; d.notes = ''; if (!d.sections) d.sectioned = false; }
  const fleets = [
    { id: 'sample-fleet-meridian', name: 'Meridian Directorate, 147 points', player: '', limit: 152, sample: true, units: [
      { design: 'sample-sovereign', n: 1 }, { design: 'sample-bastion', n: 1 }, { design: 'sample-bastion', n: 1 }, { design: 'sample-warden', n: 1 }, { design: 'sample-warden', n: 1 },
      { design: 'sample-lancer', n: 3 }, { design: 'sample-picket', n: 4 }, { design: 'sample-picket', n: 3 }] },
    { id: 'sample-fleet-kestrel', name: 'Kestrel Free Systems, 152 points', player: '', limit: 152, sample: true, units: [
      { design: 'sample-aerie', n: 1 }, { design: 'sample-talon', n: 1 }, { design: 'sample-talon', n: 1 }, { design: 'sample-harrier', n: 1 }, { design: 'sample-harrier', n: 1 },
      { design: 'sample-corsair', n: 3 }, { design: 'sample-corsair', n: 3 }, { design: 'sample-swift', n: 4 }] },
  ];
  return { designs: list, fleets };
})();
if (typeof module !== 'undefined') module.exports = BFC_SAMPLES;
