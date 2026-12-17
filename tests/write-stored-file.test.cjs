const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const files = new Map(), db = new Map(), timestamp = new Date('2020-01-01T00:00:00Z');
let fail = false, mergeCount = 0;
const failedSaves = {};
const context = {Module:{}, Promise, Error, Date, isNaN, restoringIdb:false, failedSaves, updateSaveStatus(){},
 enqueueFilesystem:fn=>Promise.resolve().then(fn), mergeIdbIntoMemfs:async()=>{mergeCount++},
 verifySave:async(path,bytes,stat)=>{if(fail) throw Error('storage failed');db.set(path,{contents:Uint8Array.from(bytes),timestamp:stat.mtime});},
 FS:{mkdirTree(){},writeFile(path,bytes,opts){assert(context.restoringIdb);assert(opts.canOwn);files.set(path,{bytes,mtime:new Date()});},utime(path,a){files.get(path).mtime=new Date(a)},stat(path){return files.get(path)}}};
vm.createContext(context);
const source=fs.readFileSync('src/slop/shell.html','utf8');
vm.runInContext(source.slice(source.indexOf('    Module.writeStoredFile ='),source.indexOf('    function flush()')),context);
(async()=>{
 db.set('/schwember/archive.zip',{contents:new Uint8Array([9]),timestamp:new Date('2026-01-01')});
 await context.Module.writeStoredFile('/schwember/archive.zip',new Uint8Array([1,2,3]),timestamp);
 assert.deepEqual([...db.get('/schwember/archive.zip').contents],[1,2,3]);
 assert.equal(db.get('/schwember/archive.zip').timestamp.toISOString(),timestamp.toISOString());
 fail=true; await assert.rejects(context.Module.writeStoredFile('/schwember/archive.zip',new Uint8Array([4]),timestamp),/storage failed/);
 assert.match(failedSaves['/schwember/archive.zip'],/storage failed/); assert.equal(mergeCount,2); console.log('Drive write: older file replaces local bytes and save failures propagate.');
})().catch(e=>{console.error(e);process.exitCode=1});
