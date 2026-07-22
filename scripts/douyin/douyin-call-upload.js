#!/usr/bin/env node
// douyin-call-upload.js - Call $poster.uploadImage directly
const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');
const CDP_URL = 'http://127.0.0.1:9222';

async function getTabs() {
  return new Promise((res, rej) => {
    http.get(`${CDP_URL}/json`, (r) => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
}

class CDP {
  constructor(u){this.wsUrl=u;this.ws=null;this.id=0;this.pending=new Map();}
  connect(){return new Promise((res,rej)=>{this.ws=new WebSocket(this.wsUrl,{max_size:10*1024*1024,perMessageDeflate:false});this.ws.on('open',()=>res());this.ws.on('error',rej);this.ws.on('message',d=>this._on(d.toString()));});}
  _on(raw){let msg;try{msg=JSON.parse(raw);}catch{return;}if(msg.id!==undefined&&this.pending.has(msg.id)){const{resolve,reject,timer}=this.pending.get(msg.id);this.pending.delete(msg.id);clearTimeout(timer);msg.error?reject(new Error(msg.error.message)):resolve(msg.result);}}
  send(method,params={}){const id=++this.id;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{if(this.pending.has(id)){this.pending.delete(id);reject(new Error('timeout'));}},30000);this.pending.set(id,{resolve,reject,timer});this.ws.send(JSON.stringify({id,method,params}));});}
  close(){try{this.ws&&this.ws.close();}catch{}}
}
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('creator.douyin.com'));
  if (!page) { console.error('No douyin tab'); process.exit(1); }
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');

  // Read image file
  const imgPath = path.resolve('C:\\Users\\Administrator\\Desktop\\照片资料\\门店门头.png');
  const imgBuf = fs.readFileSync(imgPath);
  const imgB64 = imgBuf.toString('base64');
  console.log('Image ready:', imgBuf.length, 'bytes');

  // Explore different data shapes
  const r = await cdp.send('Runtime.evaluate', {
    expression: `(async function(){
      var b64 = ${JSON.stringify(imgB64)};
      var bin = atob(b64);
      var arr = new Uint8Array(bin.length);
      for (var i=0;i<bin.length;i++) arr[i] = bin.charCodeAt(i);
      var file = new File([arr], '门店门头.png', {type:'image/png'});

      // Multiple shapes to try
      var shapes = [
        {file: file},
        {files: [file]},
        {image: file},
        {images: [file]},
        {file: file, type: 'image'},
        {content: file},
        {data: file},
        {file: file, filename: '门店门头.png'},
        {filelist: [file]},
      ];

      var results = [];
      for (var s of shapes){
        var ok = await new Promise(function(resolve){
          window.$poster.uploadImage(s, function(err, result){
            if (err) {
              var e = (err && err.error) || err;
              results.push({shape: JSON.stringify(Object.keys(s)), err: JSON.stringify(e).slice(0,100)});
            } else {
              results.push({shape: JSON.stringify(Object.keys(s)), ok: JSON.stringify(result).slice(0,100)});
            }
            resolve();
          });
          setTimeout(function(){resolve();}, 1500);
        });
      }
      return JSON.stringify(results);
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  console.log('Result:', r.result.value);

  await sleep(3000);

  // Check current state
  const check = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var cache = localStorage.getItem('publish_cache:67220327821:image');
      var parsed = cache ? JSON.parse(cache) : {};
      return JSON.stringify({
        files: parsed.files ? parsed.files.length : 0,
        firstFile: parsed.files && parsed.files[0] ? Object.keys(parsed.files[0]).join(',') : 'none'
      });
    })()`,
    returnByValue: true
  });
  console.log('Cache check:', check.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
