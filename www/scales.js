/* Shared scale data for the settings diagram and touch-key highlights. */
(function (root) {
  'use strict';
  const STORAGE_KEY = 'pt2-scale-guide';
  const modes = {
    major: { label: 'Major', intervals: [0,2,4,5,7,9,11] },
    minor: { label: 'Natural minor', intervals: [0,2,3,5,7,8,10] },
    harmonic: { label: 'Harmonic minor', intervals: [0,2,3,5,7,8,11] },
    melodic: { label: 'Melodic minor (ascending)', intervals: [0,2,3,5,7,9,11] },
    dorian: { label: 'Dorian', intervals: [0,2,3,5,7,9,10] },
    phrygian: { label: 'Phrygian', intervals: [0,1,3,5,7,8,10] },
    lydian: { label: 'Lydian', intervals: [0,2,4,6,7,9,11] },
    mixolydian: { label: 'Mixolydian', intervals: [0,2,4,5,7,9,10] },
    locrian: { label: 'Locrian', intervals: [0,1,3,5,6,8,10] }
  };
  const naturals = { C:0, D:2, E:4, F:5, G:7, A:9, B:11 };
  const letters = ['C','D','E','F','G','A','B'];
  const roots = ['C','C♯','D♭','D','D♯','E♭','E','F','F♯','G♭','G','G♯','A♭','A','A♯','B♭','B'];
  const rom = ['I','II','III','IV','V','VI','VII'];
  const mod = n => (n % 12 + 12) % 12;
  function pc(name) { const val = naturals[name[0]]; return mod(val + (name[1] === '♯' ? 1 : name[1] === '♭' ? -1 : 0)); }
  function valid(settings) { return !!(settings && typeof settings.enabled === 'boolean' && roots.includes(settings.root) && Object.prototype.hasOwnProperty.call(modes, settings.mode)); }
  function load() { try { const v = JSON.parse(localStorage.getItem(STORAGE_KEY)); if (valid(v)) return v; } catch (_) {} return { enabled:false, root:'F', mode:'minor' }; }
  function save(v) { if (!valid(v)) return false; try { localStorage.setItem(STORAGE_KEY, JSON.stringify(v)); } catch (_) {} return true; }
  function make(settings) {
    if (!valid(settings)) return null;
    const intervals = modes[settings.mode].intervals, tonic = pc(settings.root), first = letters.indexOf(settings.root[0]);
    const notes = intervals.map((offset,i) => {
      const letter = letters[(first+i)%7], pitch = mod(tonic+offset), delta = mod(pitch-naturals[letter]);
      const accidental = delta === 11 ? '♭' : delta === 10 ? '♭♭' : delta === 1 ? '♯' : delta === 2 ? '𝄪' : '';
      return {name:letter+accidental, pc:pitch};
    });
    const chords = notes.map((note,i) => {
      const third = mod(notes[(i+2)%7].pc-note.pc), fifth = mod(notes[(i+4)%7].pc-note.pc);
      const type = third === 3 && fifth === 6 ? 'dim' : third === 3 ? 'm' : fifth === 8 ? 'aug' : '';
      const numeral = (third === 3 ? rom[i].toLowerCase() : rom[i]) + (type === 'dim' ? '°' : type === 'aug' ? '+' : '');
      return {name:note.name+type, numeral, notes:[note.name,notes[(i+2)%7].name,notes[(i+4)%7].name]};
    });
    return { tonic, notes, chords };
  }
  const api = { STORAGE_KEY, modes, roots, pc, load, save, valid, make };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PT2Scales = api;
})(globalThis);
