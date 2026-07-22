#!/usr/bin/env node
// file-inject.js — inject a file into the first (or only) file input on the page by nodeIds
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const CDP_URL = 'http://127.0.0.1:9222';

async function getJSON(p) {
  const saved = {};
  for (const k of ['http_proxy','https_proxy','HTTP_PROXY','HTTPS_PROXY']) {
    if (process.env[k]) { saved[k] = process.env[k]; delete process.env[k]; }
  }
  try {
    const res = await fetch(`${CDP_URL}${p}`, { signal: AbortSignal.timeout(5000) });
    return await res.json();
  } finally {
    Object.assign(process.env, saved);
  }
}

class CDP {
  constructor(u){this.wsUrl=u;this.ws=null;this.id=0;this.pending=new Map();}
  async connect(){return new Promise((res,rej)=>{this.ws=new WebSocket(this.wsUrl,{max_size:10*1024*1024,perMessageDeflate:false});this.ws.on('open',res);this.ws.on('error',rej);this.ws.on('message',d=>this._on(d.toString()));});}
  _on(raw){let msg;try{msg=JSON.parse(raw);}catch{return;}if(msg.id!==undefined&&this.pending.has(msg.id)){const{resolve,reject,timer}=this.pending.get(msg.id);this.pending.delete(msg.id);clearTimeout(timer);msg.error?reject(new Error(msg.error.message)):resolve(msg.result);}}
  async send(method,params={},sessionId){const id=++this.id;const payload={id,method,params};if(sessionId)payload.sessionId=sessionId;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{if(this.pending.has(id)){this.pending.delete(id);reject(new Error('timeout'));}},30000);this.pending.set(id,{resolve,reject,timer});this.ws.send(JSON.stringify(payload));});}
  close(){try{this.ws&&this.ws.close();}catch{}}
}

async function main() {
  const filePath = process.argv[2];
  if (!filePath || !fs.existsSync(filePath)) { console.error('Usage: node file-inject.js <filepath>'); process.exit(1); }
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const tabs = await getJSON('/json');
  const page = tabs.find(t=>t.type==='page');
  const { sessionId } = await cdp.send('Target.attachToTarget',{targetId:page.id,flatten:true});

  // Create file input dynamically
  const { result: createResult } = await cdp.send('Runtime.evaluate',{
    expression: `(function(){ var inp = document.createElement('input'); inp.type='file'; inp.id='__cdp_inject'; inp.style.cssText='position:fixed;left:-9999px;'; document.body.appendChild(inp); return 'created: '+inp.id; })()`,
    returnByValue: true
  },sessionId);
  console.log(createResult.value);

  // Query its nodeId
  const { root } = await cdp.send('DOM.getDocument',{depth:-1,pierce:true},sessionId);
  const q = await cdp.send('DOM.querySelector',{nodeId: root.nodeId, selector: '#__cdp_inject'},sessionId);
  console.log('nodeId:', q.nodeId);

  // Inject file
  const setResult = await cdp.send('DOM.setFileInputFiles',{
    files: [path.resolve(filePath)],
    nodeId: q.nodeId
  },sessionId);
  console.log('setFileInputFiles:', JSON.stringify(setResult));

  cdp.close();
  console.log('Done — file injected:', filePath);
}
main().catch(e=>{console.error(e.message);process.exit(1);});
