'use strict';
/* ---- key table: label -> DOM key event fields -------------------------
   code/keyCode are what Emscripten's SDL2 maps to SDL scancodes;
   keyToNote() in pt2_edit.c maps the note-key scancodes to notes. */
var KEYMAP = {
  '1': { key: '1', code: 'Digit1', keyCode: 49 }, '2': { key: '2', code: 'Digit2', keyCode: 50 },
  '3': { key: '3', code: 'Digit3', keyCode: 51 }, '4': { key: '4', code: 'Digit4', keyCode: 52 },
  '5': { key: '5', code: 'Digit5', keyCode: 53 }, '6': { key: '6', code: 'Digit6', keyCode: 54 },
  '7': { key: '7', code: 'Digit7', keyCode: 55 }, '8': { key: '8', code: 'Digit8', keyCode: 56 },
  '9': { key: '9', code: 'Digit9', keyCode: 57 }, '0': { key: '0', code: 'Digit0', keyCode: 48 },
  'SPACE': { key: ' ', code: 'Space', keyCode: 32 },
  'ESC': { key: 'Escape', code: 'Escape', keyCode: 27 },
  'DEL': { key: 'Delete', code: 'Delete', keyCode: 46 },
  'BCS': { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  'RET': { key: 'Enter', code: 'Enter', keyCode: 13 },
  'UP': { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  'DOWN': { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  'LEFT': { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  'RIGHT': { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  'F1': { key: 'F1', code: 'F1', keyCode: 112 },
  'F2': { key: 'F2', code: 'F2', keyCode: 113 },
  'F3': { key: 'F3', code: 'F3', keyCode: 114 },
  'F4': { key: 'F4', code: 'F4', keyCode: 115 },
  'F5': { key: 'F5', code: 'F5', keyCode: 116 },
  'F6': { key: 'F6', code: 'F6', keyCode: 117 },
  'F7': { key: 'F7', code: 'F7', keyCode: 118 },
  'F8': { key: 'F8', code: 'F8', keyCode: 119 },
  'F9': { key: 'F9', code: 'F9', keyCode: 120 },
  'F10': { key: 'F10', code: 'F10', keyCode: 121 },
};
'abcdefghijklmnopqrstuvwxyz'.split('').forEach(function (ch) {
  KEYMAP[ch.toUpperCase()] = {
    key: ch, code: 'Key' + ch.toUpperCase(), keyCode: ch.toUpperCase().charCodeAt(0)
  };
});

/* piano split, same rows as OctaMEDIC ios_overlay.rs; higher notes higher */
var LEFT_KEYS = [
  ['1', '4', '8'], ['I', 'F', 'K'], ['5', 'T', '6'],
  ['Q', '2', 'W'], ['G', 'B', 'H'], ['Z', 'S', 'X']
];
var RIGHT_KEYS = [
  ['9', '0', 'A'], ['L', 'O', 'P'], ['Y', '7', 'U'],
  ['3', 'E', 'R'], ['N', 'J', 'M'], ['D', 'C', 'V']
];
/* black keys (dark) vs white keys (light) in pt2's two piano rows:
   lower row ZSXDCVGBHNJM (notes 0-11) and upper row Q2W3ER5T6Y7U
   (notes 12-23), per scancode2NoteLo/Hi in pt2_edit.c.
   NOTE: I is NOT a piano key in pt2, even though OctaMEDIC colours it
   white as the C above the top octave. In pt2 I is a plain command key
   (Alt+I toggles auto-insert, Ctrl+I pastes the block buffer); the
   Lo table's extra I->24 entry sits outside both piano rows and is
   invalid (-2) in the high octave. So I stays plain fill grey here,
   like the other non-piano keys (1/4/8, F, K, 9/0/A, L/O/P). */
var BLACK = { '2': 1, '3': 1, '5': 1, '6': 1, '7': 1, 'S': 1, 'D': 1, 'G': 1, 'H': 1, 'J': 1 };
var WHITE = { 'Q': 1, 'W': 1, 'E': 1, 'R': 1, 'T': 1, 'Y': 1, 'U': 1, 'Z': 1, 'X': 1, 'C': 1, 'V': 1, 'B': 1, 'N': 1, 'M': 1 };

function buildPiano(el, rows) {
  rows.forEach(function (row) {
    row.forEach(function (label) {
      var b = document.createElement('button');
      b.className = 'key ' + (BLACK[label] ? 'black' : WHITE[label] ? 'white' : 'fill');
      b.textContent = label;
      b.dataset.key = label;
      el.appendChild(b);
    });
  });
}
buildPiano(document.getElementById('piano-left'), LEFT_KEYS);
buildPiano(document.getElementById('piano-right'), RIGHT_KEYS);

/* Pitch classes repeat across octaves; the upper extra keys exist only in F1. */
var scaleKeyNotes = { Z:0,S:1,X:2,D:3,C:4,V:5,G:6,B:7,H:8,N:9,J:10,M:11,Q:0,'2':1,W:2,'3':3,E:4,R:5,'5':6,T:7,'6':8,Y:9,'7':10,U:11,I:0,'9':1,O:2,'0':3,P:4,L:1 };
var highOnlyInvalid = { I:1,'9':1,O:1,'0':1,P:1,L:1 };
var scaleOctaveHigh = true; // editor.keyOctave starts at OCTAVE_HIGH (zero)
var activeScaleGuide = PT2Scales.load();
function applyScaleGuide(settings) {
  activeScaleGuide = settings;
  var scale = PT2Scales.make(settings);
  var pitches = scale && settings.enabled ? scale.notes.map(function (note) { return note.pc; }) : [];
  document.querySelectorAll('.piano .key').forEach(function (key) {
    var label = key.dataset.key, note = scaleKeyNotes[label];
    var validNote = note !== undefined && !(scaleOctaveHigh && highOnlyInvalid[label]);
    key.classList.toggle('scale-tonic', validNote && pitches.indexOf(note) !== -1 && note === scale.tonic);
    key.classList.toggle('scale-tone', validNote && pitches.indexOf(note) !== -1 && note !== scale.tonic);
  });
}
window.addEventListener('storage', function (event) { if (event.key === PT2Scales.STORAGE_KEY) applyScaleGuide(PT2Scales.load()); });
window.addEventListener('keydown', function (event) {
  if (!filesOverlay.hidden || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.code === 'F1' || event.code === 'F2') {
    scaleOctaveHigh = event.code === 'F2';
    applyScaleGuide(activeScaleGuide);
  }
});
applyScaleGuide(activeScaleGuide);

/* ---- synthetic key injection ------------------------------------------
   One dispatch on the canvas, bubbles:true: it passes canvas -> document
   -> window, so it reaches SDL2 whichever of those it listens on, and
   only once (dispatching on several targets would double-toggle keys
   like SPACE). */
/* Each touch is tracked independently. Unmodified keys play while held. */
var heldKeys = {};
var pendingStrokes = [];
var strokeRunning = false;
var shiftLatched = false;
var shiftButton = document.getElementById('shift-key');
var ctrlLatched = false;
var ctrlButton = document.getElementById('ctrl-key');
var altLatched = false;
var altButton = document.getElementById('alt-key');
function sendKeyEvent(type, spec) { PT2Wasm.dispatchKey(canvas, type, spec); }
function keyDown(spec) { PT2Wasm.keyDown(canvas, spec); }
function keyUp(spec) { PT2Wasm.keyUp(canvas, spec); }
function focusCanvas() {
  try { canvas.focus({ preventScroll: true }); } catch (e) { canvas.focus(); }
}
var sentModifiers = { shift:false, ctrl:false, alt:false };
function syncModifiers(target) {
  var defs = { shift:{key:"Shift",code:"ShiftLeft",keyCode:16}, ctrl:{key:"Control",code:"ControlLeft",keyCode:17}, alt:{key:"Alt",code:"AltLeft",keyCode:18} };
  ["shift", "ctrl", "alt"].forEach(function (name) {
    if (sentModifiers[name] && !target[name]) {
      sentModifiers[name] = false;
      sendKeyEvent("keyup", Object.assign({}, defs[name], sentModifiers));
    }
  });
  ["shift", "ctrl", "alt"].forEach(function (name) {
    if (!sentModifiers[name] && target[name]) {
      sentModifiers[name] = true;
      sendKeyEvent("keydown", Object.assign({}, defs[name], sentModifiers));
    }
  });
}
function latchedModifiers() { return { shift:shiftLatched, ctrl:ctrlLatched, alt:altLatched }; }
function syncLatchedModifiers() { if (!strokeRunning) syncModifiers(latchedModifiers()); }
function setShift(on, defer) {
  if (shiftLatched === on) return;
  shiftLatched = on;
  shiftButton.classList.toggle('pressed', on);
  shiftButton.setAttribute('aria-pressed', String(on));
  if (!defer) syncLatchedModifiers();
}
function setCtrl(on, defer) {
  if (ctrlLatched === on) return;
  ctrlLatched = on;
  ctrlButton.classList.toggle('pressed', on);
  ctrlButton.setAttribute('aria-pressed', String(on));
  if (!defer) syncLatchedModifiers();
}
function setAlt(on, defer) {
  if (altLatched === on) return;
  altLatched = on;
  altButton.classList.toggle('pressed', on);
  altButton.setAttribute('aria-pressed', String(on));
  if (!defer) syncLatchedModifiers();
}
/* Touch Events expose every changed finger, including secondary fingers on iOS.
   Pointer events remain the mouse/pen fallback and must not duplicate touches. */
var heldModifiers = {};
function modifierSet(name, on, defer) {
  if (name === 'shift') setShift(on, defer);
  else if (name === 'ctrl') setCtrl(on, defer);
  else setAlt(on, defer);
}
function beginModifier(id, name) {
  if (heldModifiers[id]) return;
  var on = !latchedModifiers()[name];
  heldModifiers[id] = { name:name, used:false, active:on };
  modifierSet(name, on);
}
function endModifier(id, cancelled) {
  var held = heldModifiers[id];
  if (!held) return;
  delete heldModifiers[id];
  if (held.active && (held.used || cancelled)) modifierSet(held.name, false);
}
function bindModifier(button, name) {
  button.addEventListener('touchstart', function (event) {
    event.preventDefault();
    for (var i = 0; i < event.changedTouches.length; i++)
      beginModifier('touch:' + event.changedTouches[i].identifier, name);
  }, { passive:false });
  button.addEventListener('pointerdown', function (event) {
    if (event.pointerType === 'touch') return;
    event.preventDefault();
    focusCanvas();
    beginModifier('pointer:' + event.pointerId, name);
    try { button.setPointerCapture(event.pointerId); } catch (err) {}
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
    button.addEventListener(type, function (event) {
      if (event.pointerType !== 'touch') endModifier('pointer:' + event.pointerId, type !== 'pointerup');
    });
  });
}
bindModifier(altButton, 'alt');
bindModifier(ctrlButton, 'ctrl');
bindModifier(shiftButton, 'shift');
function clearModifiers(defer) {
  Object.keys(heldModifiers).forEach(function (id) { heldModifiers[id].active = false; });
  setShift(false, true); setCtrl(false, true); setAlt(false, true);
  if (!defer) syncLatchedModifiers();
}
/* Keep synthetic modifiers down while SDL processes the key event. Queue
   rapid releases so a following key cannot inherit the previous modifier. */
function sendNextStroke() {
  if (strokeRunning || pendingStrokes.length === 0) return;
  strokeRunning = true;
  var stroke = pendingStrokes.shift(), spec = stroke.spec, mods = stroke.mods;
  syncModifiers(mods);
  keyDown(spec);
  setTimeout(function () {
    keyUp(spec);
    setTimeout(function () {
      strokeRunning = false;
      if (pendingStrokes.length) sendNextStroke();
      else syncLatchedModifiers();
    }, 50);
  }, 35);
}
function queueStroke(spec, mods) {
  if (spec.code === 'Escape') {
    mods = { shift:false, ctrl:false, alt:false };
    clearModifiers(true);
  } else {
    ['shift', 'ctrl', 'alt'].forEach(function (name) {
      var stillHeld = Object.keys(heldModifiers).some(function (id) {
        var held = heldModifiers[id];
        return held.name === name && held.active && held.used;
      });
      if (mods[name] && !stillHeld) modifierSet(name, false, true);
    });
  }
  var activeSpec = Object.assign({}, spec, mods);
  if (mods.shift && spec.key.length === 1) activeSpec.key = spec.key.toUpperCase();
  pendingStrokes.push({ spec:activeSpec, mods:mods });
  sendNextStroke();
}
window.addEventListener('blur', function () {
  clearModifiers();
  var released = {};
  Object.keys(heldKeys).forEach(function (id) {
    var held = heldKeys[id];
    held.el.classList.remove('pressed');
    if (held.immediate && !released[held.spec.code]) { keyUp(held.spec); released[held.spec.code] = true; }
  });
  heldKeys = {};
  heldModifiers = {};
});
window.addEventListener('keydown', function (event) {
  if (event.isTrusted && event.code === 'Escape') clearModifiers();
});

function beginHeldKey(id, el, spec) {
  if (heldKeys[id]) return;
  var mods = latchedModifiers();
  Object.keys(heldModifiers).forEach(function (key) {
    var modifier = heldModifiers[key];
    if (modifier.active && mods[modifier.name]) modifier.used = true;
  });
  var immediate = !mods.shift && !mods.ctrl && !mods.alt;
  var alreadyHeld = immediate && Object.keys(heldKeys).some(function (other) {
    return heldKeys[other].immediate && heldKeys[other].spec.code === spec.code;
  });
  heldKeys[id] = { spec:spec, el:el, mods:mods, immediate:immediate };
  el.classList.add('pressed');
  if (immediate && !alreadyHeld) {
    if (strokeRunning) syncModifiers(mods);
    keyDown(spec);
  }
}
function finishHeldKey(id, trigger) {
  var held = heldKeys[id];
  if (!held) return;
  delete heldKeys[id];
  if (!Object.keys(heldKeys).some(function (other) { return heldKeys[other].el === held.el; })) held.el.classList.remove('pressed');
  if (held.immediate) {
    var stillDown = Object.keys(heldKeys).some(function (other) {
      return heldKeys[other].immediate && heldKeys[other].spec.code === held.spec.code;
    });
    if (!stillDown) keyUp(held.spec);
  } else if (trigger) queueStroke(held.spec, held.mods);
}
document.querySelectorAll('.key, .btn:not(.block-shortcut)').forEach(function (el) {
  var spec = KEYMAP[el.dataset.key];
  if (!spec) return;
  el.addEventListener('touchstart', function (event) {
    event.preventDefault();
    for (var i = 0; i < event.changedTouches.length; i++)
      beginHeldKey('touch:' + event.changedTouches[i].identifier, el, spec);
  }, { passive:false });
  el.addEventListener('pointerdown', function (event) {
    if (event.pointerType === 'touch') return;
    event.preventDefault();
    focusCanvas();
    beginHeldKey('pointer:' + event.pointerId, el, spec);
    try { el.setPointerCapture(event.pointerId); } catch (err) {}
  });
  function finish(event, trigger) {
    if (event.pointerType !== 'touch') finishHeldKey('pointer:' + event.pointerId, trigger);
  }
  el.addEventListener('pointerup', function (event) { finish(event, true); });
  el.addEventListener('pointercancel', function (event) { finish(event, false); });
  el.addEventListener('lostpointercapture', function (event) { finish(event, false); });
  el.addEventListener('contextmenu', function (event) { event.preventDefault(); });
});
function finishTouches(event, trigger) {
  for (var i = 0; i < event.changedTouches.length; i++)
    { var id = 'touch:' + event.changedTouches[i].identifier; finishHeldKey(id, trigger); endModifier(id, !trigger); }
}
document.addEventListener('touchend', function (event) { finishTouches(event, true); }, { passive:false });
document.addEventListener('touchcancel', function (event) { finishTouches(event, false); }, { passive:false });

