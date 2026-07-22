#!/usr/bin/env node
// douyin-upload.js — CDP Page.setInterceptFileChooserDialog
// V2: click via CDP Input.dispatchMouseEvent (trusted) instead of Runtime.evaluate
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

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

async function clickPhysical(ws, x, y) {
  // Use CDP Input.dispatchMouseEvent for trusted user gesture
  await ws.send(JSON.stringify({id:9998,method:'Input.dispatchMouseEvent',params:{type:'mousePressed',x,y,button:'left',clickCount:1}}));
  await ws.send(JSON.stringify({id:9999,method:'Input.dispatchMouseEvent',params:{type:'mouseReleased',x,y,button:'left',clickCount:1}}));
}

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('creator.douyin.com'));
  if (!page) { console.error('No douyin tab'); process.exit(1); }
  console.log('Found:', page.url.slice(0, 80));

  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  console.log('CDP connected');

  // 1. Enable file chooser interception
  await cdp.send('Page.setInterceptFileChooserDialog', { enabled: true });
  console.log('File chooser interception enabled');

  // 2. Get upload area coords BEFORE clicking
  const coords = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var el = document.querySelector('.content-upload-go676U .mycard-ixFFfp');
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return JSON.stringify({x:Math.round(r.x+r.width/2), y:Math.round(r.y+r.height/2)});
    })()`,
    returnByValue: true
  });
  console.log('Upload coords:', coords.result.value);
  const { x, y } = JSON.parse(coords.result.value);

  // 3. Physical click for trusted user gesture
  await clickPhysical(cdp.ws, x, y);
  console.log(`Physical clicked at (${x}, ${y})`);

  // 4. Wait for fileChooserOpened
  console.log('Waiting for fileChooserOpened...');
  const fileChooserBackendNodeId = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('fileChooserTimeout after 15s')), 15000);
    cdp.on('Page.fileChooserOpened', (params) => {
      clearTimeout(timer);
      console.log('fileChooserOpened! backendNodeId=' + params.backendNodeId + ' mode=' + params.mode);
      resolve(params.backendNodeId);
    });
  });

  // 5. Feed the file
  const imgPath = path.resolve('C:\\Users\\Administrator\\Desktop\\照片资料\\门店门头.png');
  console.log('Feeding file:', imgPath);
  await cdp.send('Page.handleFileChooser', {
    action: 'accept',
    files: [imgPath]
  });
  console.log('File injected via CDP');

  // 6. Wait upload to propagate
  await sleep(4000);

  // 7. Verify in page
  const checkResult = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var area = document.querySelector('.content-upload-go676U');
      var hasImg = area && area.querySelector('img') !== null;
      var txt = area ? area.innerText.trim().slice(0, 60) : 'no area';
      return JSON.stringify({hasImg: hasImg, text: txt, bodyLen: document.querySelector('.tiptap.ProseMirror').innerText.length});
    })()`,
    returnByValue: true
  });
  console.log('Upload area state:', checkResult.result.value);

  cdp.close();
  console.log('Done');
}
main().catch(e=>{console.error('ERR:',e.message);process.exit(1);});
