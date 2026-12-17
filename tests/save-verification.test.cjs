const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const data = new Map();
let rejectWrites = false;
function transaction() {
  const tx = { objectStore() { return {
    put(value, path) { setImmediate(() => { if (rejectWrites) { tx.error = Error('storage failed'); tx.onabort(); } else { data.set(path, value); tx.oncomplete(); } }); },
    get(path) { const request = {}; setImmediate(() => { request.result = data.get(path); request.onsuccess(); tx.oncomplete(); }); return request; }
  }; } };
  return tx;
}
const classNames = new Set();
const classes = { add: s => classNames.add(s), remove: s => classNames.delete(s), toggle(s, b) { if (b) classNames.add(s); else classNames.delete(s); } };
const entries = new Map([['/schwember/a.mod', new Uint8Array([1,2])], ['/schwember/b.mod', new Uint8Array([3])]]);
const context = {
  Module:{persistenceReady:true}, document:{body:{classList:classes,dataset:{}}},
  FS:{close() {}, stat() {return {mtime:new Date(), mode:0o100666};}, readFile(path) {return entries.get(path);}},
  indexedDB:{open() {const req={}; setImmediate(() => { req.result={transaction,close(){}}; req.onsuccess(); }); return req;}},
  restoringIdb:false, Uint8Array, Object, String, Error, Date, Promise, console:{error(){},warn(){}},
  setTimeout(){return 1;}, clearTimeout(){}, setInterval(){}
};
let queue = Promise.resolve();
context.enqueueFilesystem = fn => { const result=queue.then(fn); queue=result.catch(()=>{}); return result; };
vm.createContext(context);
const source=fs.readFileSync('src/slop/shell.html','utf8');
vm.runInContext(source.slice(source.indexOf('    var pendingSaves ='), source.indexOf('    function storeFilesystem()')),context);
const turn = () => new Promise(resolve=>setImmediate(resolve));
async function settle() { for (let i=0;i<12;i++) await turn(); }
(async () => {
  context.FS.close({path:'/schwember/a.mod',flags:1});
  context.FS.close({path:'/schwember/b.mod',flags:1});
  assert.equal(context.document.body.dataset.savePending,'2'); assert(classNames.has('save-pending'));
  assert.deepEqual(Array.from(context.Module.getSaveStatus().pendingPaths).sort(), ['/schwember/a.mod','/schwember/b.mod']);
  await settle();
  assert.equal(context.document.body.dataset.saveVerified,'2'); assert.equal(context.document.body.dataset.saveFailed,'0');
  assert.deepEqual([...data.get('/schwember/a.mod').contents],[1,2]);
  rejectWrites=true; context.FS.close({path:'/schwember/a.mod',flags:1}); await settle();
  assert.equal(context.document.body.dataset.saveFailed,'1'); assert(classNames.has('save-pending'));
  assert.deepEqual(Array.from(context.Module.getSaveStatus().failed), ['/schwember/a.mod']);
  rejectWrites=false; context.FS.close({path:'/schwember/a.mod',flags:1}); await settle();
  assert.equal(context.document.body.dataset.saveFailed,'0'); assert.equal(context.document.body.dataset.saveVerified,'3');
  console.log('Save verification: concurrent files, failure, and retry passed.');
})().catch(error=>{console.error(error); process.exitCode=1;});
