#!/usr/bin/env node
// zhihu-force-publish.js — force publish + check error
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
  constructor(u){this.wsUrl=u;this.ws=null;this.id=0;this.pending=new Map();}
  connect(){return new Promise((res,rej)=>{this.ws=new WebSocket(this.wsUrl,{max_size:10*1024*1024,perMessageDeflate:false});this.ws.on('open',()=>res());this.ws.on('error',rej);this.ws.on('message',d=>this._on(d.toString()));});}
  _on(raw){let msg;try{msg=JSON.parse(raw);}catch{return;}if(msg.id!==undefined&&this.pending.has(msg.id)){const{resolve,reject,timer}=this.pending.get(msg.id);this.pending.delete(msg.id);clearTimeout(timer);msg.error?reject(new Error(msg.error.message)):resolve(msg.result);}}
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

  // Try React fiber onClick - capture error
  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var btns = [...document.querySelectorAll('button')].filter(function(e){return e.textContent.trim()==='发布'&&e.offsetWidth>0;});
      if (!btns.length) return 'no btn';
      var b = btns[0];
      var fk = Object.keys(b).find(function(k){return k.startsWith('__reactFiber')});
      var fiber = b[fk];
      var cur = fiber;
      for (var i=0;i<15&&cur;i++){
        if (cur.memoizedProps && cur.memoizedProps.onClick){
          try {
            var ev = new MouseEvent('click', {bubbles:true, cancelable:true, view:window, target:b, currentTarget:b});
            cur.memoizedProps.onClick(ev);
            return JSON.stringify({clicked:true, depth:i});
          } catch(e){
            return JSON.stringify({error:e.message, stack:e.stack.slice(0,300)});
          }
        }
        cur = cur.return || cur.next;
        if (!cur) break;
      }
      return 'no onClick';
    })()`,
    returnByValue: true
  });
  console.log('Force publish:', r.result.value);

  // Wait and check if there's an error popup or page change
  await sleep(3000);

  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var text = document.body.innerText.substring(0,400);
      return JSON.stringify({url:location.href, text:text});
    })()`,
    returnByValue: true
  });
  console.log('After:', r.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
