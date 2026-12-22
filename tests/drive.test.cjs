const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { webcrypto, createHash } = require('node:crypto');
const { TextEncoder } = require('node:util');
const enc = new TextEncoder();
const elements = Object.fromEntries(['driveClientId','driveConnectBtn','driveSaveClient','driveHelp'].map(id => [id, {value:'', textContent:'', open:false, focus(){}, setAttribute(){}}]));
const store = new Map([['/schwember/a.mod',{mode:0o100644,timestamp:new Date('2026-01-02T00:00:00Z'),contents:enc.encode('hello') }]]);
const remote = []; let nextId = 0; let lastStatus = '';
const mkResponse = (object, content=false) => new Response(content ? object : JSON.stringify(object), {status:200,headers:{'Content-Type':content?'application/octet-stream':'application/json'}});
async function fakeFetch(url, opt={}) {
  const u = new URL(url); const method = opt.method || 'GET';
  if (u.pathname === '/drive/v3/files' && method === 'GET') {
    const parent = /^'([^']+)' in parents/.exec(u.searchParams.get('q'))[1];
    return mkResponse({files:remote.filter(f => f.parent === parent).map(({parent,content,...rest})=>rest)});
  }
  if (u.pathname === '/drive/v3/files' && method === 'POST') {
    const data=JSON.parse(opt.body); const f={id:String(++nextId),name:data.name,mimeType:data.mimeType,parent:data.parents[0]}; remote.push(f); return mkResponse(f);
  }
  if (u.pathname.startsWith('/upload/drive/v3/files')) {
    const parts=(await opt.body.text()).split(/\r\n\r\n/); const meta=JSON.parse(parts[1].split('\r\n--')[0]); const content=parts[2].split('\r\n--')[0];
    const id=u.pathname.split('/').pop(); let f=method==='PATCH'?remote.find(x=>x.id===id):null;
    if (!f) {f={id:String(++nextId),parent:meta.parents[0],mimeType:'application/octet-stream'};remote.push(f)}
    Object.assign(f,{name:meta.name,modifiedTime:meta.modifiedTime,content,sha256Checksum:createHash('sha256').update(content).digest('hex')}); return mkResponse(f);
  }
  if (u.pathname.startsWith('/drive/v3/files/') && method === 'PATCH') { const f=remote.find(x=>x.id===u.pathname.split('/').pop()); Object.assign(f,JSON.parse(opt.body)); return mkResponse(f); }
  if (u.pathname.startsWith('/drive/v3/files/') && u.searchParams.get('alt')==='media') {
    return mkResponse(remote.find(x=>x.id===u.pathname.split('/').pop()).content,true);
  }
  throw Error('unexpected '+method+' '+url);
}
const transferEvents = [];
class MockXHR {
  constructor() { this.upload = {}; this.headers = {}; }
  open(method, url) { this.method=method; this.url=url; }
  setRequestHeader(key,value) { this.headers[key]=value; }
  async send(body) {
    try {
      this.upload.onprogress?.({loaded:body.size, total:body.size, lengthComputable:true});
      this.upload.onload?.();
      const response = await fakeFetch(this.url, {method:this.method, headers:this.headers, body});
      this.status=response.status; this.responseText=await response.text(); this.onload();
    } catch (e) { this.onerror(); }
  }
}
let streamedArchive = null;
const localStorage = {value:'123-abc.apps.googleusercontent.com', getItem(){return this.value},setItem(k,v){this.value=v}};
const context = {console, XMLHttpRequest:MockXHR, URL, URLSearchParams, Response, Headers, Blob, Date, Uint8Array, Number, Map, Array, Error, Promise, crypto:webcrypto, localStorage,
 largeArchives:{saveStream:async(path,body,expected,ts,remote,progress)=>{streamedArchive={path,expected,data:await new Response(body).text()}; progress(5,expected);}},
 document:{createElement:()=>({}),head:{appendChild(){}}},
 $:id=>elements[id], startTransfer:()=>({update(...args){transferEvents.push(['update',...args]);},finish(message){transferEvents.push(['finish',message]);},fail(message){transferEvents.push(['fail',message]);}}), setStatus:msg=>{lastStatus=msg}, CONFIG:{MOUNT:'/schwember'}, MODE_FILE:0o100644,
 getAllEntries:async()=>[...store].map(([key,value])=>({key,value})), readStoredEntry:async key=>store.get(key),
 listCurrentDir:async()=>[...store].filter(([key])=>key.startsWith(context.currentDir+'/') && !key.slice(context.currentDir.length+1).includes('/')).map(([key,value])=>({key,isDir:(value.mode & 0o170000)===0o040000})), showFileToast:()=>{},
 joinPath:(dir,name)=>dir+'/'+name, parentPath:p=>p.slice(0,p.lastIndexOf('/')), currentDir:'/schwember',
 ensureDirEntry:async()=>{}, putEntry:async(k,v)=>store.set(k,v), refresh:async()=>{}, confirm:()=>true, fetch:fakeFetch,
 google:{accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>o.callback({access_token:'test',expires_in:3600})})}}}
};
context.window=context; context.parent=context; context.globalThis=context;
vm.createContext(context); vm.runInContext(fs.readFileSync('src/slop/drive.js','utf8'),context);
(async()=>{
 elements.driveConnectBtn.onclick(); assert.equal(context.driveSync.connected(),true);
 let items=await context.driveSync.mergeItems([{name:'a.mod',key:'/schwember/a.mod',isDir:false,timestamp:store.get('/schwember/a.mod').timestamp}],'/schwember');
 assert.equal(items[0].driveLabel,'Not in Drive');
 await context.driveSync.upload(items[0]); assert(transferEvents.some(e=>e[0]==='update' && e[1]>0)); assert(transferEvents.some(e=>e[0]==='finish' && /Uploaded/.test(e[1]))); assert.match(lastStatus,/Uploaded/); assert.equal(remote[0].name,'schwember'); assert.equal(remote[1].content,'hello');
 store.set('/schwember/samples',{mode:0o040755});
 const localFolder={name:'samples',key:'/schwember/samples',isDir:true};
 await context.driveSync.createRemoteFolder(localFolder);
 assert.equal(remote.filter(f=>f.name==='samples' && f.mimeType==='application/vnd.google-apps.folder').length,1);
 assert.match(lastStatus,/Files were not uploaded/);
 await context.driveSync.createRemoteFolder(localFolder);
 assert.equal(remote.filter(f=>f.name==='samples').length,1);
 assert.match(lastStatus,/already exists/);
 store.set('/schwember/conflict',{mode:0o040755});
 remote.push({id:'conflict',name:'conflict',mimeType:'application/octet-stream',parent:remote[0].id});
 await context.driveSync.createRemoteFolder({name:'conflict',key:'/schwember/conflict',isDir:true});
 assert.equal(remote.filter(f=>f.name==='conflict').length,1);
 remote.splice(remote.findIndex(f=>f.id==='conflict'),1);
 remote.splice(remote.findIndex(f=>f.name==='samples'),1);
 items=await context.driveSync.mergeItems([{name:'a.mod',key:'/schwember/a.mod',isDir:false,timestamp:store.get('/schwember/a.mod').timestamp}],'/schwember');
 assert.equal(items[0].driveClass,'same');
 remote[1].content='older'; remote[1].sha256Checksum=createHash('sha256').update('older').digest('hex'); remote[1].modifiedTime='2026-01-01T00:00:00Z';
 items=await context.driveSync.mergeItems([{name:'a.mod',key:'/schwember/a.mod',isDir:false,timestamp:store.get('/schwember/a.mod').timestamp}],'/schwember');
 assert.equal(items[0].driveClass,'older');
 remote[1].content='new'; remote[1].sha256Checksum=createHash('sha256').update('new').digest('hex'); remote[1].modifiedTime='2026-01-03T00:00:00Z';
 items=await context.driveSync.mergeItems([{name:'a.mod',key:'/schwember/a.mod',isDir:false,timestamp:store.get('/schwember/a.mod').timestamp}],'/schwember');
 assert.equal(items[0].driveClass,'newer');
 await context.driveSync.download(items[0]); assert(transferEvents.some(e=>e[0]==='finish' && /Downloaded/.test(e[1]))); assert.equal(new TextDecoder().decode(store.get('/schwember/a.mod').contents),'new'); assert.equal(store.get('/schwember/a.mod').timestamp.toISOString(),'2026-01-03T00:00:00.000Z');
 items=await context.driveSync.mergeItems([], '/schwember'); assert.equal(items[0].driveOnly,true); assert.equal(items[0].driveClass,'newer');
 remote[1].name='archive.zip'; remote[1].size=33*1024*1024;
 items=await context.driveSync.mergeItems([], '/schwember'); await context.driveSync.download(items[0]);
 assert.equal(streamedArchive.path,'/schwember/archive.zip'); assert.equal(streamedArchive.expected,33*1024*1024); assert.equal(streamedArchive.data,'new');
 remote[1].modifiedTime='2026-01-04T00:00:00Z';
 await assert.rejects(context.driveSync.trash(items[0]), /changed/); assert.equal(remote[1].trashed, undefined);
 items=await context.driveSync.mergeItems([], '/schwember'); await context.driveSync.trash(items[0]);
 assert.equal(remote[1].trashed,true); assert.equal(store.has('/schwember/a.mod'),true);
 console.log('Drive mock: upload, download, status, stale protection and trash passed');
})().catch(e=>{console.error(e);process.exitCode=1});
