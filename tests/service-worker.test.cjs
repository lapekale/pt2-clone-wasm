const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const handlers = {};
const cached = new Map([
  ['https://example.test/files.html', {name:'files'}],
  ['https://example.test/pt2-clone.html', {name:'tracker'}]
]);
const context = {
  URL, Response, Promise,
  self:{location:{origin:'https://example.test'},addEventListener(type,fn){handlers[type]=fn;}},
  fetch:()=>Promise.reject(Error('offline')),
  caches:{match:async (request, options={}) => {
    let url = typeof request === 'string' ? new URL(request,'https://example.test/').href : request.url;
    if (options.ignoreSearch) { const parsed=new URL(url); parsed.search=''; url=parsed.href; }
    return cached.get(url);
  }}
};
vm.createContext(context); vm.runInContext(fs.readFileSync('src/slop/sw.js','utf8'),context);
async function request(url, mode='navigate', accept='text/html') {
  let response;
  handlers.fetch({request:{method:'GET',url,mode,headers:{get:()=>accept}},respondWith(value){response=value;}});
  return await response;
}
(async()=>{
  assert.equal((await request('https://example.test/files.html?embedded=1')).name,'files');
  assert.equal((await request('https://example.test/pt2-clone.html?test=1')).name,'tracker');
  assert.equal((await request('https://example.test/unknown.css','no-cors','text/css')).type,'error');
  cached.delete('https://example.test/files.html');
  assert.equal((await request('https://example.test/files.html?embedded=1')).type,'error');
  console.log('Service worker: offline file manager and asset fallback passed.');
})().catch(error=>{console.error(error);process.exitCode=1});
