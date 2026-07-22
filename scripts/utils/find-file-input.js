#!/usr/bin/env node
// find-file-input.js — use CDP DOM with pierce+depth to find input[type=file] anywhere
const WebSocket = require('ws');
const { execSync } = require('child_process');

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
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const tabs = await getJSON('/json');
  const page = tabs.find(t=>t.type==='page');
  console.log('Page:', page.url.slice(0,80));
  const { sessionId } = await cdp.send('Target.attachToTarget',{targetId:page.id,flatten:true});

  // Get full doc with pierce
  const doc = await cdp.send('DOM.getDocument',{depth:-1, pierce:true},sessionId);
  const root = doc.root;

  // Walk all nodes, find input[type=file]
  const found = [];
  function walk(node){
    if (node.nodeName === 'INPUT') {
      const typeAttr = node.attributes && node.attributes.type;
      const isFile = typeAttr === 'file' || (node.backendNodeId !== undefined && JSON.stringify(node).includes('"type":"file"'));
      if (isFile) found.push({
        backendNodeId: node.backendNodeId,
        type: typeAttr,
        name: node.attributes && node.attributes.name
      });
    }
    if (node.children) for (const c of node.children) walk(c);
    if (node.contentDocument) walk(node.contentDocument);
    if (node.shadowRoots) for (const s of node.shadowRoots) walk(s);
  }
  walk(root);
  console.log('File inputs found via pierce+depth:', JSON.stringify(found));
  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
