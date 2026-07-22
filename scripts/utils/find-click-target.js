#!/usr/bin/env node
// find-click-target.js - Walk parent chain + check event listeners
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
  send(method,params={}){const id=++this.id;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{if(this.pending.has(id)){this.pending.delete(id);reject(new Error('timeout'));}},60000);this.pending.set(id,{resolve,reject,timer});this.ws.send(JSON.stringify({id,method,params}));});}
  close(){try{this.ws&&this.ws.close();}catch{}}
}

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('creator.douyin.com'));
  if (!page) { console.error('No douyin tab'); process.exit(1); }
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');

  // Use DOMDebugger.getEventListeners to find all elements with click handlers in the upload area
  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      // Walk up from upload area and its parents
      var el = document.querySelector('.content-upload-go676U');
      if (!el) return {err:'no upload area'};
      var results = [];
      var cur = el;
      for (var i=0;i<10&&cur;i++){
        results.push({
          tag: cur.tagName,
          cls: (cur.className||'').slice(0,50),
          x: Math.round(cur.getBoundingClientRect().x),
          y: Math.round(cur.getBoundingClientRect().y),
          w: Math.round(cur.getBoundingClientRect().width),
          h: Math.round(cur.getBoundingClientRect().height)
        });
        cur = cur.parentElement;
      }
      return JSON.stringify(results);
    })()`,
    returnByValue: true
  });
  console.log(r.result.value);

  // Get the nodeId of the upload area for DOMDebugger
  let doc = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  let uploadNode = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '.content-upload-go676U' });
  console.log('Upload nodeId:', uploadNode.nodeId);

  // Try to get event listeners
  try {
    let listeners = await cdp.send('DOMDebugger.getEventListeners', { objectId: uploadNode.nodeId });
    console.log('Listeners:', JSON.stringify(listeners).slice(0,500));
  } catch(e) {
    console.log('Listener fetch err:', e.message);
  }

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
