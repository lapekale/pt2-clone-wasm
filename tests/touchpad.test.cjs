const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const events=[], timers=[], windowEvents={};
function element() {
  return {listeners:{}, style:{}, addEventListener(type, handler){this.listeners[type]=handler;}, setPointerCapture(){}, getBoundingClientRect(){return {left:0,top:0,width:320,height:320};}, dispatchEvent(event){events.push(event); if (event.type === 'mousemove') this.listeners.mousemove(event);}, fire(type,x,y,id=1){this.listeners[type]({pointerId:id,clientX:x,clientY:y,preventDefault(){}});} };
}
const window={addEventListener(type,handler){windowEvents[type]=handler;}};
let now=100;
const context={window, performance:{now:()=>now}, MouseEvent:class {constructor(type,init){this.type=type;Object.assign(this,init);}}, PointerEvent:class {constructor(type,init){this.type=type;Object.assign(this,init);}}, setTimeout:fn=>timers.push(fn), Math};
vm.createContext(context); vm.runInContext(fs.readFileSync('src/touchpad.js','utf8'),context);
const canvas=element(), pad=element();
window.createPT2Touchpad({canvas,pad,width:320,height:320,focus(){}});
function lastMove(){return events.filter(e=>e.type==='mousemove').at(-1);}
pad.fire('pointerdown',280,160); events.length=0;
pad.fire('pointermove',276,162); assert.equal(lastMove().clientX,157); assert.equal(lastMove().clientY,161.5);
const afterFirst=events.length; pad.fire('pointermove',276,162); assert.equal(events.length,afterFirst,'stationary finger cannot cause drift');
pad.fire('pointermove',260,162); assert.equal(lastMove().clientX,145); pad.fire('pointerup',260,162); assert.equal(timers.length,0);
// A new swipe continues from the existing pointer, regardless of where it starts.
pad.fire('pointerdown',50,50); pad.fire('pointermove',60,50); assert.equal(lastMove().clientX,152.5); pad.fire('pointerup',60,50);
// A tap clicks the position captured at the tap, and cancellation never clicks.
pad.fire('pointerdown',160,160); pad.fire('pointerup',160,160); assert.equal(timers.length,1);
canvas.dispatchEvent({type:'mousemove',clientX:10,clientY:10}); timers.shift()();
assert.equal(events.findLast(e=>e.type==='mousedown').clientX,152.5);
pad.fire('pointerdown',160,160); pad.fire('pointercancel',160,160); assert.equal(timers.length,0);
console.log('Touchpad: precise relative motion, no drift, repeated swipes, tap and cancellation passed.');
