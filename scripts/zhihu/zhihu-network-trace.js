#!/usr/bin/env node
// zhihu-network-trace.js - Trace publish button network calls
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
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('zhuanlan.zhihu.com'));
  if (!page) { console.error('No zhihu tab'); process.exit(1); }
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');

  // Collect network requests
  const requests = [];
  cdp.on('Network.requestWillBeSent', function(p){ requests.push({url:p.request.url, method:p.request.method}); });

  // Enable Network + click publish
  console.log('Clicking publish button — tracing network...');

  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var b = [...document.querySelectorAll('button')].find(function(e){return e.textContent.trim()==='发布'&&e.offsetWidth>0;});
      b.click();
      return 'clicked at ' + Date.now();
    })()`,
    returnByValue: true
  });
  console.log('Click:', r.result.value);

  // Wait
  await sleep(5000);

  console.log('Network requests:', JSON.stringify(requests, null, 2));

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
