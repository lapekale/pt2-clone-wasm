const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const zlib = require('node:zlib');

function zipFile(name, contents) {
  const filename = Buffer.from(name), packed = zlib.deflateRawSync(contents);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(contents.length, 22); local.writeUInt16LE(filename.length, 26);
  const directory = Buffer.alloc(46); directory.writeUInt32LE(0x02014b50); directory.writeUInt16LE(8, 10); directory.writeUInt32LE(packed.length, 20); directory.writeUInt32LE(contents.length, 24); directory.writeUInt16LE(filename.length, 28);
  const centralOffset = local.length + filename.length + packed.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(directory.length + filename.length, 12); end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, filename, packed, directory, filename, end]);
}
const source = fs.readFileSync('src/slop/files.html', 'utf8');
const code = source.slice(source.indexOf('function readZipDirectory('), source.indexOf('/* --- Tree model built'));
const saved = new Map([['/schwember/test.wav', {}]]), messages = [], progress = [];
const context = {DataView, TextDecoder, Uint8Array, Blob, Response, DecompressionStream, Promise, Error, Date, Set,
  archive:null, archiveDir:'', currentDir:'/schwember', MODE_FILE:33188,
  getAllEntries:async()=>[...saved].map(([key,value])=>({key,value})),
  getTrackerSaveStatus:()=>null, joinPath:(a,b)=>a+'/'+b,
  withStore:async(_,fn)=>fn({add(value,key) { if (saved.has(key)) throw Error('Already exists'); saved.set(key,value); }}),
  startTransfer:()=>({update(...args){progress.push(args)},finish(){},fail(){}}), setStatus:()=>{}, showFileToast:(message)=>messages.push(message), updateStorageUsage:()=>{}, refresh:()=>{}, stopInlineAudio:()=>{}
};
vm.createContext(context); vm.runInContext(code, context);
(async () => {
  const contents = Buffer.from('wave test data'), bytes = zipFile('samples/test.wav', contents);
  const entries = context.readZipDirectory(bytes); context.archive = {bytes, entries};
  const blob = new Blob([bytes]); const blobEntries = await context.readZipBlobDirectory(blob);
  assert.equal(blobEntries[0].name, 'samples/test.wav');
  assert.deepEqual(Buffer.from(await context.readArchiveFile(blobEntries[0], blob)), contents);
  assert.equal(context.archiveItems()[0].name, 'samples');
  context.archiveDir = 'samples'; const item = context.archiveItems()[0];
  assert.deepEqual(Buffer.from(await context.readArchiveFile(item.zipEntry, bytes)), contents);
  await context.extractArchiveFile(item);
  assert.deepEqual(Buffer.from(saved.get('/schwember/test (2).wav').contents), contents);
  assert.equal(messages.at(-1), 'Extracted to /schwember/test (2).wav');
  assert.equal(saved.size, 2); assert(progress.some(([loaded,total]) => loaded === contents.length && total === contents.length));
  console.log('ZIP: browse, preview data, collision-safe extraction and toast passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
