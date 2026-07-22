#!/usr/bin/env node
// find-upload-api.js - Look for upload API config on page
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
      var ls = {};
      for (var i=0;i<localStorage.length;i++){
        var k = localStorage.key(i);
        ls[k] = localStorage.getItem(k).slice(0,50);
      }
      return JSON.stringify(Object.keys(ls));
    })()`,
    returnByValue: true
  });
  console.log('LS keys:', r.result.value);

  const r2 = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var all={};
      for (var k in window){
        try{
          var v = window[k];
          if (v && typeof v === 'object' && !Array.isArray(v)){
            var vkeys = Object.keys(v);
            if (vkeys.some(function(x){return /upload|cdn|image|photo|tos/i.test(x)})){
              all[k] = vkeys.filter(function(x){return /upload|cdn|image|photo|tos/i.test(x)}).slice(0,5);
            }
          }
        }catch(e){}
      }
      return JSON.stringify(all);
    })()`,
    returnByValue: true
  });
  console.log('Window upload keys:', r2.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});

