#!/usr/bin/env node
// douyin-find-image-state.js — find React component holding uploaded images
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

  const r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      // Walk ALL fibers looking for arrays containing image-like objects
      var results = [];
      var allElements = [...document.querySelectorAll('*')];

      for (var i=0;i<allElements.length;i++){
        var el = allElements[i];
        var fiberKey = Object.keys(el).find(function(k){return k.startsWith('__reactFiber')});
        if (!fiberKey) continue;
        var fiber = el[fiberKey];

        // Walk up this fiber's tree
        var cur = fiber;
        for (var j=0;j<10&&cur;j++){
          // Check memoizedState chain
          var state = cur.memoizedState;
          var depth = 0;
          while (state && depth < 30){
            if (state.memoizedState && typeof state.memoizedState === 'object' && state.memoizedState !== null){
              var keys = Object.keys(state.memoizedState);
              var looksLikeImages = keys.some(function(k){
                return /images|files|photos|pics|list|items|upload|content/i.test(k);
              });
              if (looksLikeImages){
                results.push({
                  depth: depth,
                  keys: keys.filter(function(k){return /images|files|photos|pics|list|items|upload|content/i.test(k);}),
                  sampleKey: keys.find(function(k){return /images|files|photos|pics|list|items/i.test(k);}),
                  sampleVal: (function(){
                    var k = keys.find(function(k){return /images|files|photos|pics|list|items/i.test(k);});
                    if (!k) return null;
                    var v = state.memoizedState[k];
                    if (Array.isArray(v)) return 'array:'+v.length;
                    if (v&&v.url) return 'obj:url='+v.url.slice(0,40);
                    if (typeof v==='object') return 'obj:'+Object.keys(v).slice(0,5).join(',');
                    return String(v).slice(0,30);
                  })()
                });
              }
            }
            state = state.next;
            depth++;
          }
          cur = cur.return;
        }
        if (results.length > 5) break;
      }
      return JSON.stringify(results.slice(0,20));
    })()`,
    returnByValue: true
  });
  console.log(r.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
