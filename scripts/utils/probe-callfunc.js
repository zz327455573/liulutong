#!/usr/bin/env node
// probe-callfunc.js - find callFunc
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

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('creator.douyin.com'));
  if (!page) { console.error('No douyin tab'); process.exit(1); }
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');
  await cdp.send('Debugger.enable');

  // Set a breakpoint on $poster.uploadImage to see what data it receives
  // First, find the function location
  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      // Use the Debugger to set breakpoint
      // Alternative: temporarily wrap $poster.uploadImage
      var origUpload = window.$poster.uploadImage;
      window.__uploadCalls = [];
      window.$poster.uploadImage = function(data, cb){
        window.__uploadCalls.push({data: JSON.stringify(Object.keys(data || {})), stack: new Error().stack.split('\\n').slice(0,4).join('\\n')});
        return origUpload.call(this, data, cb);
      };
      return 'patched';
    })()`,
    returnByValue: true
  });
  console.log('Patch result:', r.result.value);

  // Now trigger the real upload via click
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var el = document.querySelector('.content-upload-go676U .mycard-ixFFfp');
      if (el) el.click();
      return 'clicked';
    })()`,
    returnByValue: true
  });
  console.log('Click result:', r.result.value);

  // Wait
  await new Promise(r=>setTimeout(r,2000));

  // Check what data was captured
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      return JSON.stringify(window.__uploadCalls);
    })()`,
    returnByValue: true
  });
  console.log('Captured calls:', r.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});

