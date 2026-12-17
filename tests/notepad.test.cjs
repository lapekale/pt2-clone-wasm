const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const enc = new TextEncoder();
let stored = {contents:enc.encode('\ufeff[settings]\r\nvalue=1\r\n')};
const nodes = {};
for (const id of ['noteTitle','noteText','noteError','noteDialog','noteSave','noteClose']) nodes[id] = {value:'', textContent:'', hidden:false, disabled:false, addEventListener(){}, showModal(){this.open=true;}, close(){this.open=false;}};
let written, toast;
const context = {$: id=>nodes[id], window:{}, TextDecoder, TextEncoder, Uint8Array, Date, Error, confirm:()=>true,
 getTrackerSaveStatus:()=>null, putEntry:async(key,entry)=>{written=entry.contents;stored=entry;}, refresh:async()=>{}, showFileToast:msg=>{toast=msg;}, MODE_FILE:33188};
context.window.parent=context.window;
vm.createContext(context);
const source=fs.readFileSync('src/slop/files.html','utf8');
vm.runInContext(source.slice(source.indexOf('let notepadFile ='),source.indexOf('let audioItem =')),context);
context.readStoredEntry=async()=>stored;
(async()=>{
 await context.openNotepad({key:'/schwember/test.ini',name:'test.ini'});
 assert(nodes.noteDialog.open); assert(nodes.noteText.value.includes('value=1'));
 // Browsers normalize textarea newlines to LF.
 nodes.noteText.value=nodes.noteText.value.replace(/\r\n/g,'\n').replace('value=1','value=2');
 await nodes.noteSave.onclick();
 assert.equal(Buffer.from(written).toString('hex'),Buffer.from(enc.encode('\ufeff[settings]\r\nvalue=2\r\n')).toString('hex'));
 assert.equal(toast,'Saved /schwember/test.ini'); assert(!nodes.noteDialog.open);
 await context.openNotepad({key:'/schwember/test.ini',name:'test.ini'});
 nodes.noteText.value='changed'; stored={contents:enc.encode('someone else changed it')}; written=null;
 await nodes.noteSave.onclick();
 assert.match(nodes.noteError.textContent,/file changed/i); assert.equal(written,null); assert(nodes.noteDialog.open);
 console.log('Notepad: save, BOM and line-ending preservation, and conflict protection passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
