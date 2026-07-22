#!/usr/bin/env node
// douyin-ondrop.js - Call onDrop on container-IRuUu2 directly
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
  send(method,params={}){const id=++this.id;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{if(this.pending.has(id)){this.pending.delete(id);reject(new Error('timeout'));}},60000);this.pending.set(id,{resolve,reject,timer});this.ws.send(JSON.stringify({id,method,params}));});}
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

  // Read image
  const imgPath = path.resolve('C:\\Users\\Administrator\\Desktop\\照片资料\\门店门头.png');
  const imgBuf = fs.readFileSync(imgPath);
  const imgB64 = imgBuf.toString('base64');
  console.log('Image ready:', imgBuf.length);

  // Call onDrop on container-IRuUu2
  const r = await cdp.send('Runtime.evaluate', {
    expression: `(async function(){
      var b64 = ${JSON.stringify(imgB64)};
      var bin = atob(b64);
      var arr = new Uint8Array(bin.length);
      for (var i=0;i<bin.length;i++) arr[i] = bin.charCodeAt(i);
      var file = new File([arr], '门店门头.png', {type:'image/png'});

      var target = document.querySelector('.container-IRuUu2');
      if (!target) return 'NO TARGET';

      // Get React fiber
      var fiberKey = Object.keys(target).find(function(k){return k.startsWith('__reactFiber')});
      if (!fiberKey) return 'NO FIBER';
      var fiber = target[fiberKey];

      // Find onDrop in props by walking up
      var cur = fiber;
      for (var i=0;i<15&&cur;i++){
        if (cur.memoizedProps && cur.memoizedProps.onDrop){
          var onDrop = cur.memoizedProps.onDrop;

          // Create DragEvent with files
          var dt = new DataTransfer();
          dt.items.add(file);

          // Multiple event types to try
          var events = ['drop'];
          for (var evName of events){
            var ev = new DragEvent(evName, {
              bubbles: true,
              cancelable: true,
              dataTransfer: dt
            });
            try {
              onDrop(ev);
              console.log('Called ' + evName);
            } catch(e) {
              console.log('Err calling ' + evName + ': ' + e.message);
            }
          }
          return JSON.stringify({called:true, depth:i});
        }
        cur = cur.return;
      }
      return 'no onDrop found in 15 levels';
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  console.log('Result:', r.result.value);

  // Wait for upload
  await sleep(5000);

  // Check current state
  const check = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var phone = document.querySelector('.phone-screen-emLY2d');
      var imgs = phone ? phone.querySelectorAll('img') : [];
      var realImgs = [...imgs].filter(function(e){
        var s = e.src || '';
        return !s.includes('data:image/svg') && (e.naturalWidth > 50 || s.includes('http'));
      });
      var cache = localStorage.getItem('publish_cache:67220327821:image');
      var parsed = cache ? JSON.parse(cache) : {};
      return JSON.stringify({
        realImgs: realImgs.length,
        imgSrc: realImgs.length > 0 ? realImgs[0].src.slice(0,80) : 'none',
        bodyLen: (document.querySelector('[contenteditable]')||{}).innerText.length || 0,
        filecount: parsed.files ? parsed.files.length : 0
      });
    })()`,
    returnByValue: true
  });
  console.log('Check:', check.result.value);

  cdp.close();
}
main().catch(e=>{console.error('ERR:',e.message);process.exit(1);});
