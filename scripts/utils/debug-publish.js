#!/usr/bin/env node
// debug-publish.js — use CDP Debugger to inspect onClick closure scope
const http = require('http');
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

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('creator.douyin.com'));
  if (!page) { console.error('No douyin tab'); process.exit(1); }
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');
  await cdp.send('Debugger.enable');
  console.log('CDP connected, debugger enabled');

  // Get the onClick source location
  const src = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var b = document.querySelector("button.primary-cECiOJ");
      var p = b[Object.keys(b).find(k=>k.startsWith("__reactProps"))];
      return p.onClick.toString();
    })()`,
    returnByValue: true
  });
  console.log('onClick source:', src.result.value);

  // Set a breakpoint on line 1 of any script that has the onClick
  // First, get the script source
  cdp.on('Debugger.scriptParsed', async (params) => {
    if (params.url && params.url.includes('creator')) {
      // Try to find the line with our onClick
    }
  });

  // Alternative: set breakpoint by condition
  // Actually, let's use a different approach: override the onClick to capture closure vars
  const injectResult = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var b = document.querySelector("button.primary-cECiOJ");
      var p = b[Object.keys(b).find(k=>k.startsWith("__reactProps"))];
      var origClick = p.onClick;
      window.__origClick = origClick;
      window.__clickCalled = false;
      // We can't easily access closure vars, but we can check if calling it works
      try {
        origClick(new MouseEvent("click",{bubbles:true,cancelable:true,view:window}));
        return "called at " + new Date().toISOString();
      } catch(e) {
        return "error: " + e.message;
      }
    })()`,
    returnByValue: true
  });
  console.log('Inject result:', injectResult.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
