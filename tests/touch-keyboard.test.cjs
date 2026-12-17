const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const elements = {};
function element(id, key) {
  const listeners = {}, classes = new Set(), attrs = {};
  return elements[id] = {
    dataset: key ? { key } : {}, listeners, classes, attrs,
    classList: { add: x => classes.add(x), remove: x => classes.delete(x), toggle(x,on) { if (on) classes.add(x); else classes.delete(x); } },
    setAttribute(name, value) { attrs[name] = value; }, setPointerCapture() {},
    addEventListener(name, handler) { listeners[name] = handler; },
    fire(type, pointerId) { if (listeners[type]) listeners[type]({ pointerId, preventDefault() {} }); }
  };
}
for (const id of ['shift-key','ctrl-key','alt-key']) element(id);
const f4 = element('f4','F4'), p = element('p','P'), esc = element('esc','ESC'), right = element('right','RIGHT');
const sent = [], timers = [], windowEvents = {}, documentEvents = {};
const context = {
  document: { getElementById: id => elements[id], querySelectorAll: () => [f4,p,esc,right], addEventListener(type, handler) { documentEvents[type] = handler; } },
  window: { addEventListener(type, callback) { windowEvents[type] = callback; } },
  canvas: { focus() {}, dispatchEvent(event) { sent.push({type:event.type, code:event.code, alt:event.altKey, ctrl:event.ctrlKey, shift:event.shiftKey}); } },
  KeyboardEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
  KEYMAP: { F4:{key:'F4',code:'F4',keyCode:115}, P:{key:'p',code:'KeyP',keyCode:80}, ESC:{key:'Escape',code:'Escape',keyCode:27}, RIGHT:{key:'ArrowRight',code:'ArrowRight',keyCode:39} },
  setTimeout(callback) { timers.push(callback); }, Object, String
};
vm.createContext(context);
vm.runInContext(fs.readFileSync('src/shim/pt2-api.js','utf8'), context);
const source = fs.readFileSync('src/slop/pt2-touch-keyboard.js','utf8');
vm.runInContext(source.slice(source.indexOf('var heldKeys = {}')), context);
function flush() { while (timers.length) timers.shift()(); }
function codes() { return sent.map(e => `${e.type}:${e.code}`); }
function reset() { flush(); sent.length = 0; }
const alt=elements['alt-key'], shift=elements['shift-key'], ctrl=elements['ctrl-key'];

function touch(target, type, ids) {
  const event = { changedTouches: ids.map(identifier => ({ identifier })), preventDefault() {} };
  (target ? target.listeners[type] : documentEvents[type])(event);
}
// Hold Alt through two arrow taps; releasing Alt ends the mode.
touch(alt, 'touchstart', [1]);
touch(right, 'touchstart', [2]); touch(null, 'touchend', [2]); flush();
assert.equal(alt.attrs['aria-pressed'], 'true');
touch(right, 'touchstart', [3]); touch(null, 'touchend', [3]); flush();
assert.equal(alt.attrs['aria-pressed'], 'true');
touch(null, 'touchend', [1]); flush();
assert.equal(alt.attrs['aria-pressed'], 'false');
assert.deepEqual(codes(), ['keydown:AltLeft','keydown:ArrowRight','keyup:ArrowRight','keydown:ArrowRight','keyup:ArrowRight','keyup:AltLeft']);
// A short modifier tap latches for one normal key.
reset(); touch(ctrl, 'touchstart', [4]); touch(null, 'touchend', [4]);
assert.equal(ctrl.attrs['aria-pressed'], 'true');
touch(right, 'touchstart', [5]); touch(null, 'touchend', [5]); flush();
assert.equal(ctrl.attrs['aria-pressed'], 'false');
assert.deepEqual(codes(), ['keydown:ControlLeft','keydown:ArrowRight','keyup:ArrowRight','keyup:ControlLeft']);
// The modifier can be released before the second finger: its keydown snapshot survives.
reset(); touch(shift, 'touchstart', [6]); touch(right, 'touchstart', [7]);
touch(null, 'touchend', [6]); touch(null, 'touchend', [7]); flush();
assert.equal(sent.find(e => e.code === 'ArrowRight' && e.type === 'keydown').shift, true);
assert.equal(shift.attrs['aria-pressed'], 'false');
// A modifier touched after the normal key does not apply to that key.
reset(); touch(right, 'touchstart', [8]); touch(alt, 'touchstart', [9]);
touch(null, 'touchend', [8]); flush();
assert.equal(sent.find(e => e.code === 'ArrowRight' && e.type === 'keydown').alt, false);
touch(null, 'touchend', [9]);
// Escape cancels held or latched modifiers.
touch(esc, 'touchstart', [10]); touch(null, 'touchend', [10]); flush();
assert.equal(alt.attrs['aria-pressed'], 'false');
// A second tap cancels a latch.
reset(); touch(alt, 'touchstart', [11]); touch(null, 'touchend', [11]);
touch(alt, 'touchstart', [12]); touch(null, 'touchend', [12]);
assert.equal(alt.attrs['aria-pressed'], 'false');
// Unmodified piano keys send keydown immediately and keyup only on release.
reset(); touch(p, 'touchstart', [13]);
assert.deepEqual(codes(), ['keydown:KeyP','keypress:KeyP']);
touch(null, 'touchend', [13]); assert.deepEqual(codes(), ['keydown:KeyP','keypress:KeyP','keyup:KeyP']);
// Different fingers can hold different keys independently.
reset(); touch(p, 'touchstart', [14]); touch(right, 'touchstart', [15]);
assert.deepEqual(codes(), ['keydown:KeyP','keypress:KeyP','keydown:ArrowRight']);
touch(null, 'touchend', [14]); touch(null, 'touchend', [15]);
assert.deepEqual(codes(), ['keydown:KeyP','keypress:KeyP','keydown:ArrowRight','keyup:KeyP','keyup:ArrowRight']);
// Two fingers on the same key do not release it until the last one lifts.
reset(); touch(p, 'touchstart', [16]); touch(p, 'touchstart', [17]); touch(null, 'touchend', [16]);
assert.deepEqual(codes(), ['keydown:KeyP','keypress:KeyP']);
touch(null, 'touchend', [17]); assert.deepEqual(codes(), ['keydown:KeyP','keypress:KeyP','keyup:KeyP']);
// Cancelling or losing focus releases an already pressed key.
reset(); touch(right, 'touchstart', [18]); touch(null, 'touchcancel', [18]);
assert.deepEqual(codes(), ['keydown:ArrowRight','keyup:ArrowRight']);
reset(); touch(p, 'touchstart', [19]); windowEvents.blur();
assert.deepEqual(codes(), ['keydown:KeyP','keypress:KeyP','keyup:KeyP']);
// Modified actions remain deferred until the ordinary key is released.
reset(); touch(alt, 'touchstart', [20]); touch(right, 'touchstart', [21]);
assert.deepEqual(codes(), ['keydown:AltLeft']); touch(null, 'touchend', [21]); flush(); touch(null, 'touchend', [20]);
assert.deepEqual(codes(), ['keydown:AltLeft','keydown:ArrowRight','keyup:ArrowRight','keyup:AltLeft']);
console.log('Touch keyboard: held modifiers, latched modifiers, release ordering and cancellation passed.');
