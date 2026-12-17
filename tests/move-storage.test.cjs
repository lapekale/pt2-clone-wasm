const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let paths = new Set(['/schwember/a.mod','/schwember/folder','/schwember/folder/existing.mod']);
let failStore = false, calls = [];
const context = {
  Module:{}, failedSaves:{}, console,
  enqueueFilesystem: fn => Promise.resolve().then(fn),
  mergeIdbIntoMemfs: () => Promise.resolve(),
  storeFilesystem: () => failStore ? Promise.reject(Error('storage failed')) : Promise.resolve(),
  FS:{ cwd:()=>'/schwember', lstat(path){if (!paths.has(path)) {const err=Error('missing');err.errno=44;throw err;} return {};},
    rename(from,to){calls.push([from,to]); if (!paths.has(from)) throw Error('missing source'); const moved=[...paths].filter(p=>p===from||p.startsWith(from+'/')); for(const p of moved) paths.delete(p); for(const p of moved) paths.add(to+p.slice(from.length));} }
};
vm.createContext(context);
const text=fs.readFileSync('src/slop/shell.html','utf8');
vm.runInContext(text.slice(text.indexOf('    Module.moveStoredPath ='), text.indexOf('    Module.writeStoredFile =')),context);
(async()=>{
  await context.Module.moveStoredPath('/schwember/a.mod','/schwember/folder/a.mod');
  assert(paths.has('/schwember/folder/a.mod')); assert(!paths.has('/schwember/a.mod'));
  await assert.rejects(context.Module.moveStoredPath('/schwember/folder/a.mod','/schwember/folder/existing.mod'),/already exists/);
  failStore=true;
  await assert.rejects(context.Module.moveStoredPath('/schwember/folder/a.mod','/schwember/a.mod'),/storage failed/);
  assert(paths.has('/schwember/folder/a.mod')); assert(!paths.has('/schwember/a.mod'));
  await assert.rejects(context.Module.moveStoredPath('/schwember/folder','/schwember/folder/child/folder'),/Invalid move/);
  console.log('Move: destination, collision, rollback and directory protection passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
