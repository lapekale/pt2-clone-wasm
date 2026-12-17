const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const stores = {files:new Map(),chunks:new Map()};
const db={createObjectStore(){},transaction(names){
  const tx={pending:0,objectStore(name){return {
    get(key){return request(()=>stores[name].get(key));},getAll(){return request(()=>[...stores[name].values()]);},
    put(value,key){return request(()=>stores[name].set(key ?? value.path,value));},
    add(value,key){return request(()=>{key ??= value.path;if(stores[name].has(key))throw Error('duplicate');stores[name].set(key,value);});},
    delete(key){return request(()=>stores[name].delete(key));}
  }}};
  function request(fn){const r={}; tx.pending++; setImmediate(()=>{try{r.result=fn();r.onsuccess?.();}catch(e){r.error=e;r.onerror?.();tx.error=e;tx.onerror?.();}if(!--tx.pending)setImmediate(()=>{if(!tx.pending)tx.oncomplete?.()});});return r;}
  setImmediate(()=>{if(!tx.pending)tx.oncomplete?.()});return tx;
}};
const indexedDB={open(){const req={};setImmediate(()=>{req.result=db;req.onupgradeneeded?.();req.onsuccess?.();});return req;}};
const ctx={indexedDB, Blob, Uint8Array, Uint32Array, crypto:webcrypto, Date, Error, Promise, console};vm.createContext(ctx);
vm.runInContext(fs.readFileSync('src/slop/large-archives.js','utf8')+'\nthis.archives=largeArchives;',ctx);
const streamOf = bytes => new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=65536)c.enqueue(bytes.subarray(i,i+65536));c.close();}});
(async()=>{
 const bytes=new Uint8Array(5*1024*1024+17);for(let i=0;i<bytes.length;i++)bytes[i]=i%251;
 let progress=0; const remote={id:'123',sha256Checksum:'abc',modifiedTime:'2026-01-01T00:00:00Z'};
 const record=await ctx.archives.saveStream('/schwember/a.zip',streamOf(bytes),bytes.length,remote.modifiedTime,remote,(n)=>{progress=Math.max(progress,n)});
 assert.equal(record.size,bytes.length);assert.equal(record.chunks,2);assert.equal(progress,bytes.length);
 assert.deepEqual(new Uint8Array(await (await ctx.archives.blob(record)).arrayBuffer()),bytes);
 await assert.rejects(ctx.archives.saveStream('/schwember/a.zip',streamOf(bytes),bytes.length+1,remote.modifiedTime,remote,()=>{}),/size/);
 assert.equal((await ctx.archives.get('/schwember/a.zip')).id,record.id);
 await ctx.archives.move('/schwember/a.zip','/schwember/b.zip');assert.equal(await ctx.archives.get('/schwember/a.zip'),null);
 await ctx.archives.remove('/schwember/b.zip');assert.equal(stores.files.size,0);assert.equal(stores.chunks.size,0);
 console.log('Large archives: chunked save, verification, failed download, move and delete passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
