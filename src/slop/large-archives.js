/* Large ZIPs are stored separately from IDBFS so the tracker never has to
   load hundreds of megabytes into its in-memory filesystem. */
const largeArchives = (() => {
  const DB = 'pt2-large-archives', VERSION = 1, CHUNK = 4 * 1024 * 1024;
  let dbPromise;
  function open() {
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, VERSION);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('files', {keyPath:'path'});
        request.result.createObjectStore('chunks');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { dbPromise = null; reject(request.error); };
      request.onblocked = () => { dbPromise = null; reject(new Error('Archive storage is blocked')); };
    });
    return dbPromise;
  }
  async function transaction(stores, mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode); let result;
      try { result = action(tx); } catch (e) { reject(e); return; }
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Archive storage failed'));
    });
  }
  async function get(path) {
    const db = await open();
    return new Promise((resolve,reject) => {
      const tx = db.transaction(['files'],'readonly'), req = tx.objectStore('files').get(path);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }
  async function list() {
    const db = await open();
    return new Promise((resolve,reject) => {
      const req = db.transaction(['files'],'readonly').objectStore('files').getAll();
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
    });
  }
  async function removeChunks(id, count) {
    await transaction(['chunks'],'readwrite',tx => { const store=tx.objectStore('chunks'); for(let i=0;i<count;i++) store.delete(id + ':' + i); });
  }
  const crcTable = new Uint32Array(256);
  for (let n=0;n<256;n++) { let c=n; for(let i=0;i<8;i++) c=(c >>> 1) ^ (0xedb88320 & -(c & 1)); crcTable[n]=c >>> 0; }
  function crcStep(crc, bytes) { for (const byte of bytes) crc=(crc >>> 8) ^ crcTable[(crc ^ byte) & 255]; return crc >>> 0; }
  async function saveStream(path, stream, expected, timestamp, remote, progress) {
    if (!stream?.getReader) throw new Error('Streaming downloads are unavailable in this browser');
    const id = crypto.randomUUID(), reader = stream.getReader();
    let chunks=0, size=0, checksum=0xffffffff, pieces=[], buffered=0;
    async function flush() {
      if (!buffered) return;
      const blob = new Blob(pieces); pieces=[]; buffered=0;
      await transaction(['chunks'],'readwrite',tx => tx.objectStore('chunks').add(blob, id + ':' + chunks));
      chunks++;
    }
    try {
      while (true) {
        const part=await reader.read(); if (part.done) break;
        const bytes=part.value; checksum=crcStep(checksum,bytes); size+=bytes.length;
        pieces.push(bytes); buffered+=bytes.length;
        if (buffered >= CHUNK) await flush();
        progress(size, expected);
      }
      await flush();
      if (expected && size !== expected) throw new Error('Download size does not match Drive');
      // Read back each committed chunk before replacing the existing archive.
      let actual=0xffffffff, verifiedSize=0;
      const db=await open();
      for(let i=0;i<chunks;i++) {
        const blob = await new Promise((resolve,reject)=>{ const r=db.transaction(['chunks'],'readonly').objectStore('chunks').get(id + ':' + i); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error); });
        if (!blob) throw new Error('A downloaded chunk is missing');
        const bytes=new Uint8Array(await blob.arrayBuffer()); verifiedSize+=bytes.length; actual=crcStep(actual,bytes);
        progress(0,0,'Verifying ' + Math.floor(verifiedSize / Math.max(size,1) * 100) + '%…');
      }
      if (verifiedSize !== size || actual !== checksum) throw new Error('Saved archive verification failed');
      const previous=await get(path);
      const record={path,id,chunks,size,timestamp:new Date(timestamp).toISOString(),driveId:remote?.id || null,driveChecksum:remote?.sha256Checksum || null,driveModified:remote?.modifiedTime || null};
      await transaction(['files'],'readwrite',tx=>tx.objectStore('files').put(record));
      if (previous) removeChunks(previous.id,previous.chunks).catch(console.warn);
      return record;
    } catch (error) {
      try { await reader.cancel(); } catch (_) {}
      try { await removeChunks(id,chunks); } catch (_) {}
      throw error;
    }
  }
  async function blob(record) {
    const db=await open(), parts=[];
    for(let i=0;i<record.chunks;i++) {
      const part=await new Promise((resolve,reject)=>{const r=db.transaction(['chunks'],'readonly').objectStore('chunks').get(record.id + ':' + i);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      if (!part) throw new Error('An archive chunk is missing'); parts.push(part);
    }
    return new Blob(parts, {type:'application/zip'});
  }
  async function remove(path) {
    const record=await get(path); if (!record) return;
    await transaction(['files'],'readwrite',tx=>tx.objectStore('files').delete(path));
    await removeChunks(record.id,record.chunks);
  }
  async function move(source,destination) {
    const record=await get(source); if (!record) throw new Error('Archive no longer exists');
    if (await get(destination)) throw new Error('An item with that name already exists');
    await transaction(['files'],'readwrite',tx=>{const store=tx.objectStore('files');store.add({...record,path:destination});store.delete(source);});
  }
  return {get,list,saveStream,blob,remove,move};
})();
