#!/usr/bin/env node
// douyin-drag-upload-v2.js — Full drag event sequence + dispatch at document level
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const http = require('http');

const CDP_URL = 'http://127.0.0.1:9222';

async function getTabs() {
  return new Promise((res, rej) => {
    http.get(`${CDP_URL}/json`, (r) => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
}

class CDP {
  constructor(u){this.wsUrl=u;this.ws=null;this.id=0;this.pending=new Map();this.handlers=new Map();}
  connect(){return new Promise((res,rej)=>{this.ws=new WebSocket(this.wsUrl,{max_size:10*1024*1024,perMessageDeflate:false});this.ws.on('open',()=>res());this.ws.on('error',rej);this.ws.on('message',d=>this._on(d.toString()));});}
  _on(raw){let msg;try{msg=JSON.parse(raw);}catch{return;}
    if(msg.id!==undefined&&this.pending.has(msg.id)){const{resolve,reject,timer}=this.pending.get(msg.id);this.pending.delete(msg.id);clearTimeout(timer);msg.error?reject(new Error(msg.error.message)):resolve(msg.result);}
    else if(msg.method){const hs=this.handlers.get(msg.method)||[];for(const h of hs)h(msg.params);}
  }
  on(method,h){if(!this.handlers.has(method))this.handlers.set(method,[]);this.handlers.get(method).push(h);}
  send(method,params={}){const id=++this.id;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{if(this.pending.has(id)){this.pending.delete(id);reject(new Error('timeout'));}},30000);this.pending.set(id,{resolve,reject,timer});this.ws.send(JSON.stringify({id,method,params}));});}
  close(){try{this.ws&&this.ws.close();}catch{}}
}
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('creator.douyin.com'));
  if (!page) { console.error('No douyin tab'); process.exit(1); }
  console.log('Found:', page.url.slice(0, 60));

  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');

  // Read image
  const imgPath = path.resolve('C:\\Users\\Administrator\\Desktop\\照片资料\\门店门头.png');
  const imgBuf = fs.readFileSync(imgPath);
  const imgB64 = imgBuf.toString('base64');
  console.log('Image ready, size:', imgBuf.length);

  // V2: Full drag sequence at browser-use mouse position
  const r = await cdp.send('Runtime.evaluate', {
    expression: `(async function(){
      var b64 = ${JSON.stringify(imgB64)};
      var bin = atob(b64);
      var arr = new Uint8Array(bin.length);
      for (var i=0;i<bin.length;i++) arr[i] = bin.charCodeAt(i);
      var file = new File([arr], '门店门头.png', {type:'image/png'});

      // Create a DataTransfer with the file
      var dt = new DataTransfer();
      dt.items.add(file);
      dt.items.add(file);  // add twice to satisfy some checks

      var events = ['dragenter', 'dragover', 'dragstart', 'drop'];
      var results = {};

      for (var evName of events){
        var ev;
        if (evName === 'drop'){
          ev = new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer: dt});
        } else {
          ev = new DragEvent(evName, {bubbles:true, cancelable:true, dataTransfer: dt});
        }

        // Dispatch at multiple targets
        document.dispatchEvent(ev);
        document.body.dispatchEvent(ev);
        var phone = document.querySelector('.phone-screen-emLY2d');
        if (phone) phone.dispatchEvent(ev);
        var phoneContainer = document.querySelector('.phone-container-Eh_FJc');
        if (phoneContainer) phoneContainer.dispatchEvent(ev);
        var uploadArea = document.querySelector('.content-right-ik9gts');
        if (uploadArea) uploadArea.dispatchEvent(ev);
        var uploadArea2 = document.querySelector('.content-upload-kVVDpn');
        if (uploadArea2) uploadArea2.dispatchEvent(ev);
      }
      return JSON.stringify({ok: true, eventCount: events.length});
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  console.log('Drag V2 result:', r.result.value);

  // Wait for upload
  await sleep(5000);

  // Check
  const check = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var phone = document.querySelector('.phone-screen-emLY2d');
      var imgs = phone ? phone.querySelectorAll('img') : [];
      var realImgs = [...imgs].filter(e=>{
        var s = e.src || '';
        return !s.includes('data:image/svg') && e.naturalWidth > 50;
      });
      var bodyText = document.body.innerText.substring(0, 200);
      return JSON.stringify({totalImgs: imgs.length, realImgs: realImgs.length, body: bodyText});
    })()`,
    returnByValue: true
  });
  console.log('Check:', check.result.value);

  cdp.close();
}
main().catch(e=>{console.error('ERR:',e.message);process.exit(1);});
