#!/usr/bin/env node
// douyin-drag-upload.js — DragEvent + DataTransfer image upload for douyin 图文 mode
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

  // Step 1: Read image as base64 (to inject into page)
  const imgPath = path.resolve('C:\\Users\\Administrator\\Desktop\\照片资料\\门店门头.png');
  const imgBuf = fs.readFileSync(imgPath);
  const imgB64 = imgBuf.toString('base64');
  console.log('Image size:', imgBuf.length, 'bytes');

  // Step 2: Inject base64 into page, then create File + DataTransfer + Dispatch drop
  const r = await cdp.send('Runtime.evaluate', {
    expression: `(async function(){
      // Decode base64 to Uint8Array
      var b64 = ${JSON.stringify(imgB64)};
      var bin = atob(b64);
      var arr = new Uint8Array(bin.length);
      for (var i=0;i<bin.length;i++) arr[i] = bin.charCodeAt(i);
      var file = new File([arr], '门店门头.png', {type:'image/png'});

      // Find drop targets
      var targets = [
        document.querySelector('.content-right-ik9gts'),
        document.querySelector('.phone-screen-emLY2d'),
        document.querySelector('.phone-container-Eh_FJc'),
        document.querySelector('.content-upload-kVVDpn'),
        document.querySelector('.mycard-h6yh6K'),
      ].filter(Boolean);

      var dt = new DataTransfer();
      dt.items.add(file);

      var results = [];
      for (var t of targets){
        var dragEvent = new DragEvent('drop', {bubbles:true,cancelable:true,dataTransfer:dt});
        try {
          t.dispatchEvent(dragEvent);
          results.push({cls:(t.className||'').slice(0,30), dispatched:true});
        } catch(e) {
          results.push({cls:(t.className||'').slice(0,30), err:e.message});
        }
      }
      return JSON.stringify(results);
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  console.log('Drop result:', r.result.value);

  // Step 3: Wait and check
  await sleep(5000);
  const check = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var phone = document.querySelector('.phone-screen-emLY2d');
      var imgs = phone ? [...phone.querySelectorAll('img')].filter(e=>e.src&&!e.src.includes('data:image/svg')).length : 0;
      var body = document.body.innerText;
      return JSON.stringify({phoneImgs: imgs, bodyLen: body.length, hasNewImages: body.includes('图片上传成功') || phone.innerHTML.includes('img')});
    })()`,
    returnByValue: true
  });
  console.log('Check after upload:', check.result.value);

  cdp.close();
}
main().catch(e=>{console.error('ERR:',e.message);process.exit(1);});
