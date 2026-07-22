#!/usr/bin/env node
// explore-upload.js - Inspect window.$poster.uploadImage etc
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

  // Get full uploadImage source
  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      return window.$poster.uploadImage.toString();
    })()`,
    returnByValue: true
  });
  console.log('uploadImage source:', r.result.value);

  // callFunc source
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var src = window.$poster.uploadImage.toString();
      // Find callFunc definition
      var p = window.$poster;
      var callFuncSrc = null;
      for (var k in p){
        if (typeof p[k] === 'function' && String(p[k]).includes('callFunc')){
          callFuncSrc = p[k].toString().slice(0,500);
          break;
        }
      }
      return {src: src, callFunc: callFuncSrc};
    })()`,
    returnByValue: true
  });
  console.log(JSON.stringify(r.result.value));

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
